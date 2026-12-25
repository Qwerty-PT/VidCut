import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { api } from './api';
import { EditorProvider, type EditorCtx } from './editor-context';
import { initialState, reducer } from './state';
import { addClip, addMedia, addTextClip, copyClips, deleteClips, pasteClips, rippleDelete, selectAllIds, type ClipboardData } from './ops';
import { probeMedia, refreshThumbs } from './media';
import { playhead } from './playhead';
import { isTyping } from './util';
import { newProject, projectDuration, type MediaItem, type Project } from '../shared/types';
import { MediaBin } from './components/MediaBin';
import { Preview } from './components/Preview';
import { Inspector, cutAtPlayhead, splitAtPlayhead } from './components/Inspector';
import { Timeline } from './components/Timeline';
import { ExportModal, type ExportState } from './components/ExportModal';
import { UpdateBanner } from './components/UpdateBanner';
import { ExportOptionsModal, loadExportOptions } from './components/ExportOptions';
import { FORMATS, buildSpec, exportFps, rangeFrames, type ExportOptions } from '../shared/export';
import { changeFps } from './ops';
import { pruneLotties } from '../shared/lottie';
import { pruneFonts } from '../shared/userfonts';
import { CaptionsModal } from './components/CaptionsModal';
import { ProjectSettingsModal } from './components/ProjectSettings';
import { openProjectSettings, useProjectSettingsOpen } from './project-settings-ui';
import { aspectLabel } from '../shared/aspect';
import { useCaptionsTarget } from './captions-ui';
import { pagesToClips, parseSrt, srtToPages, toSrt } from '../shared/captions';
import { addCaptionTrack } from './ops';
import { Icon } from './components/Icon';
import { openModal, useModal } from './modals';
import { SilenceModal } from './components/SilenceModal';
import { RelinkModal } from './components/RelinkModal';
import { clearProxies, proxyState, setProxiesEnabled } from './proxies';
import { ProjectTemplatesModal } from './components/ProjectTemplatesModal';
import { placeholdersLeft } from './project-templates';
import { ClaudeBar } from './components/ClaudeBar';
import { ClaudeModal } from './components/ClaudeModal';
import { StylesModal } from './components/StylesModal';
import { runMcpTool, type McpEditor } from './mcp-tools';
import { clearBefore } from './claude-session';
import type { Action } from './state';

type Toast = { id: number; msg: string; kind: 'info' | 'error' };

export const App: React.FC = () => {
  const [state, rawDispatch] = useReducer(reducer, undefined, initialState);
  /** Ao abrir outro projeto, a cópia "antes do Claude" deixa de fazer sentido */
  const dispatch = useCallback((a: Action) => { if (a.type === 'load') clearBefore(); rawDispatch(a); }, []);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [mediaBase, setMediaBase] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExportState | null>(null);
  const [exportSetup, setExportSetup] = useState(false);
  const captionsTarget = useCaptionsTarget();
  const projectSettingsOpen = useProjectSettingsOpen();
  const modal = useModal();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const clipboard = useRef<ClipboardData | null>(null);
  const dirty = state.savedProject !== state.project;
  const inElectron = !!window.vidcut;

  const notify = useCallback((msg: string, kind: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);

  const commit = useCallback<EditorCtx['commit']>((fn, select) => {
    const r = fn(stateRef.current.project);
    const project = 'tracks' in r ? r : r.project;
    const sel = 'tracks' in r ? select : r.select ?? select;
    stateRef.current = { ...stateRef.current, project };
    dispatch({ type: 'apply', project, select: sel });
  }, []);

  // ---------- arranque ----------
  useEffect(() => {
    if (!inElectron) return;
    (async () => {
      const info = await api().info();
      setMediaBase(info.mediaBase);
      const saved = await api().autosaveRead();
      if (saved?.project?.version === 1) {
        dispatch({ type: 'load', project: saved.project, filePath: saved.filePath, saved: !saved.dirty });
        refreshThumbs(saved.project.media, info.mediaBase);
        if (saved.missing?.length) openModal({ kind: 'relink', missing: saved.missing });
      }
    })().catch((e) => notify(String(e), 'error'));
  }, [inElectron, notify]);

  // gravação automática
  useEffect(() => {
    if (!inElectron || !mediaBase) return;
    const t = setTimeout(() => {
      api().autosaveWrite({ project: state.project, filePath: state.filePath, dirty }).catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [state.project, state.filePath, dirty, inElectron, mediaBase]);

  useEffect(() => {
    const name = state.filePath ? state.filePath.split(/[\\/]/).pop() : state.project.name;
    document.title = `${dirty ? '• ' : ''}${name} — VidCut`;
  }, [state.project.name, state.filePath, dirty]);

  // ---------- importar ----------
  const importPaths = useCallback<EditorCtx['importPaths']>(async (paths, place) => {
    if (!mediaBase || !paths.length) return;
    await api().registerMedia(paths);
    setBusy(`A ler ${paths.length} ficheiro${paths.length > 1 ? 's' : ''}…`);
    const items: MediaItem[] = [];
    try {
      const existing = new Map(stateRef.current.project.media.map((m) => [m.path, m]));
      for (const p of paths) {
        const known = existing.get(p);
        if (known) { items.push(known); continue; }
        try { items.push(await probeMedia(p, mediaBase)); }
        catch (e) { notify(String((e as Error).message || e), 'error'); }
      }
    } finally { setBusy(null); }
    if (!items.length) return;
    commit((proj) => {
      let p = addMedia(proj, items);
      const select: string[] = [];
      if (place) {
        let start = place.start;
        for (const m of items) {
          const id = p.media.find((x) => x.path === m.path)!.id;
          const r = addClip(p, id, { trackId: place.trackId, start, newTrack: place.newTrack && select.length === 0, magnet: place.magnet });
          p = r.project;
          if (r.clipId) {
            select.push(r.clipId);
            const c = p.tracks.flatMap((t) => t.clips).find((x) => x.id === r.clipId)!;
            start = c.start + c.duration;
            place = { ...place, trackId: p.tracks.find((t) => t.clips.some((x) => x.id === r.clipId))!.id, newTrack: false };
          }
        }
      }
      return { project: p, select: select.length ? select : undefined };
    });
    notify(`${items.length} ficheiro${items.length > 1 ? 's' : ''} importado${items.length > 1 ? 's' : ''}`);
  }, [mediaBase, commit, notify]);

  // ---------- ficheiro ----------
  const confirmDiscard = () => !dirty || confirm('Há alterações por guardar. Continuar sem guardar?');

  const doNew = () => {
    if (!confirmDiscard()) return;
    playhead.seek(0);
    dispatch({ type: 'load', project: newProject(), filePath: null, saved: true });
  };

  const doOpen = async () => {
    if (!confirmDiscard()) return;
    const r = await api().openProject();
    if (!r) return;
    if (r.project?.version !== 1) return notify('Ficheiro de projeto inválido', 'error');
    playhead.seek(0);
    dispatch({ type: 'load', project: r.project, filePath: r.path, saved: !r.moved });
    if (mediaBase) refreshThumbs(r.project.media, mediaBase);
    if (r.missing?.length) openModal({ kind: 'relink', missing: r.missing });
    else if (r.moved) notify(`O projeto mudou de sítio: ${r.moved} ${r.moved === 1 ? 'ficheiro reencontrado' : 'ficheiros reencontrados'} ao lado do projeto.`);
  };

  const doSave = async (saveAs = false) => {
    const s = stateRef.current;
    const path = await api().saveProject(pruneFonts(pruneLotties(s.project)), s.filePath, saveAs);
    if (path) { dispatch({ type: 'saved', filePath: path }); notify('Projeto guardado'); }
  };

  const doExport = () => {
    const p = stateRef.current.project;
    if (p.tracks.every((t) => t.clips.length === 0)) return notify('A timeline está vazia.', 'error');
    const left = placeholdersLeft(p);
    if (left && !confirm(`Ainda há ${left} ${left === 1 ? 'espaço' : 'espaços'} do modelo por preencher (aparecem às riscas no vídeo). Exportar mesmo assim?`)) return;
    playhead.pause();
    setExportSetup(true);
  };

  /** Intervalo [início, fim) dos clips selecionados, em frames do projeto */
  const selectionRange = (): [number, number] | null => {
    const s = stateRef.current;
    const ids = new Set(s.selection);
    let a = Infinity, b = -Infinity;
    for (const t of s.project.tracks) for (const c of t.clips) {
      if (!ids.has(c.id)) continue;
      a = Math.min(a, c.start); b = Math.max(b, c.start + c.duration);
    }
    return a < b ? [a, b] : null;
  };

  const runExport = async (o: ExportOptions) => {
    setExportSetup(false);
    const p0 = stateRef.current.project;
    const r0 = rangeFrames(p0, o, selectionRange());
    const fps = exportFps(p0, o);
    const p = changeFps(p0, fps);
    const k = fps / p0.fps;
    const range: [number, number] | null = r0 ? [Math.round(r0[0] * k), Math.max(Math.round(r0[0] * k), Math.round((r0[1] + 1) * k) - 1)] : null;
    const spec = buildSpec(p, o, range);
    const off = api().onExportProgress((progress) => setExporting((e) => (e?.phase === 'running' ? { phase: 'running', progress } : e)));
    setExporting({ phase: 'running', progress: null, audioOnly: !!FORMATS[o.format].audioOnly });
    try {
      const r = await api().exportVideo(p, spec);
      if (r.ok && r.path) setExporting({ phase: 'done', path: r.path });
      else if (r.canceled) setExporting(null);
      else setExporting({ phase: 'error', error: r.error || 'Erro desconhecido' });
    } finally { off(); }
  };

  const doPack = async () => {
    const p = stateRef.current.project;
    if (!p.media.length) return notify('O projeto ainda não tem media para empacotar.', 'error');
    setBusy('A copiar o projeto e a media…');
    try {
      const r = await api().packProject(pruneFonts(pruneLotties(p)));
      if (!r) return;
      if (r.error) return notify(r.error, 'error');
      notify(`Pacote criado: ${r.count} ficheiros (${(r.bytes / 1048576).toFixed(0)} MB). Copia a pasta para outro computador e abre o .vidcut que está lá dentro.${r.missing.length ? ` Faltavam ${r.missing.length}: ${r.missing.join(', ')}.` : ''}`);
      void api().showItem(r.file);
    } finally { setBusy(null); }
  };

  const doImportSrt = async () => {
    const r = await api().captionsOpenSrt();
    if (!r) return;
    const items = parseSrt(r.text);
    if (!items.length) return notify('Não encontrei legendas válidas nesse ficheiro .srt', 'error');
    const clips = pagesToClips(srtToPages(items), { fps: stateRef.current.project.fps, startFrame: 0, style: 'classic' });
    commit((p) => { const t = addCaptionTrack(p, clips); return { project: t.project, select: [clips[0].id] }; });
    notify(`${clips.length} legendas importadas de ${r.name}`);
  };

  const doExportSrt = async () => {
    const s = stateRef.current;
    const sel = s.project.tracks.find((t) => t.clips.some((c) => s.selection.includes(c.id) && c.text));
    const track = sel ?? s.project.tracks.find((t) => t.clips.some((c) => c.caption)) ?? s.project.tracks.find((t) => t.kind === 'text' && t.clips.length);
    if (!track) return notify('Não há legendas nem texto para exportar', 'error');
    const out = await api().captionsSaveSrt(toSrt(track.clips, s.project.fps), `${s.project.name} - ${track.name}`);
    if (out) notify('Legendas exportadas para .srt');
  };

  const doImport = async () => {
    const paths = await api().pickMedia();
    if (paths.length) await importPaths(paths);
  };

  // ---------- atalhos ----------
  const actions = useRef({ doNew, doOpen, doSave, doExport, doImport, doImportSrt, doExportSrt, doPack });
  actions.current = { doNew, doOpen, doSave, doExport, doImport, doImportSrt, doExportSrt, doPack };

  useEffect(() => {
    if (!inElectron) return;
    const run = (cmd: string) => {
      const a = actions.current;
      const typing = isTyping({ target: document.activeElement } as unknown as Event);
      switch (cmd) {
        case 'new': a.doNew(); break;
        case 'newFromTemplate': openModal({ kind: 'templates' }); break;
        case 'pack': void a.doPack(); break;
        case 'claude': openModal({ kind: 'claude' }); break;
        case 'styles': openModal({ kind: 'styles' }); break;
        case 'toggleProxies': setProxiesEnabled(!proxyState().enabled, stateRef.current.project); notify(proxyState().enabled ? 'Proxies ligados: a pré-visualização usa cópias leves (o export usa os originais).' : 'Proxies desligados.'); break;
        case 'clearProxies': if (confirm('Apagar todos os proxies? Voltam a ser criados quando precisares.')) void clearProxies().then((b) => notify(`Proxies apagados (${(b / 1048576).toFixed(0)} MB libertados).`)); break;
        case 'open': a.doOpen(); break;
        case 'save': a.doSave(false); break;
        case 'saveAs': a.doSave(true); break;
        case 'import': a.doImport(); break;
        case 'export': a.doExport(); break;
        case 'importSrt': a.doImportSrt(); break;
        case 'projectSettings': openProjectSettings(); break;
        case 'exportSrt': a.doExportSrt(); break;
        case 'undo': if (typing) api().nativeEdit('undo'); else dispatch({ type: 'undo' }); break;
        case 'redo': if (typing) api().nativeEdit('redo'); else dispatch({ type: 'redo' }); break;
        case 'copy': case 'cut': case 'paste': case 'selectAll': case 'duplicate': {
          if (typing) { if (cmd !== 'duplicate') api().nativeEdit(cmd); break; }
          const s = stateRef.current;
          if (cmd === 'selectAll') { dispatch({ type: 'select', ids: selectAllIds(s.project) }); break; }
          if (cmd === 'copy' || cmd === 'cut' || cmd === 'duplicate') {
            const cb = copyClips(s.project, s.selection);
            if (!cb) break;
            if (cmd === 'duplicate') {
              commit((p) => { const r = pasteClips(p, cb, cb.maxEnd); return { project: r.project, select: r.created }; });
              break;
            }
            clipboard.current = cb;
            if (cmd === 'cut') commit((p) => deleteClips(p, s.selection), []);
            notify(`${cb.items.length} clip${cb.items.length > 1 ? 's' : ''} ${cmd === 'cut' ? 'cortado' : 'copiado'}${cb.items.length > 1 ? 's' : ''}`);
            break;
          }
          const cb = clipboard.current;
          if (cb) commit((p) => { const r = pasteClips(p, cb, playhead.frame); return { project: r.project, select: r.created }; });
          break;
        }
      }
    };
    // também acessível como window.__vidcutCommand('copy') (útil para testes e atalhos futuros)
    (window as unknown as { __vidcutCommand?: (c: string) => void }).__vidcutCommand = run;
    return api().onMenu(run);
  }, [inElectron]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || exporting || exportSetup || captionsTarget || projectSettingsOpen) return;
      const s = stateRef.current;
      const dur = projectDuration(s.project);
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); dispatch({ type: 'redo' }); return; }
      if (mod) return; // resto dos atalhos com Ctrl vem do menu
      switch (e.key) {
        case ' ': e.preventDefault(); playhead.toggle(); break;
        case 's': case 'S': {
          e.preventDefault();
          const r = splitAtPlayhead(s.project, s.selection);
          if (r) commit(() => r);
          break;
        }
        case 't': case 'T': {
          e.preventDefault();
          commit((p) => { const r = addTextClip(p, playhead.frame); return { project: r.project, select: [r.clipId] }; });
          break;
        }
        case 'q': case 'Q': case 'w': case 'W': {
          e.preventDefault();
          const side = e.key.toLowerCase() === 'q' ? 'left' : 'right';
          const r = cutAtPlayhead(s.project, s.selection, side);
          if (r) { commit(() => r.project); playhead.seek(r.seekTo); }
          break;
        }
        case 'Delete': case 'Backspace':
          // Shift+Delete: apaga e fecha o espaço (ripple)
          if (s.selection.length) { e.preventDefault(); commit((p) => (e.shiftKey ? rippleDelete(p, s.selection) : deleteClips(p, s.selection)), []); }
          break;
        case 'ArrowLeft': e.preventDefault(); playhead.pause(); playhead.seek(Math.max(0, playhead.frame - (e.shiftKey ? s.project.fps : 1))); break;
        case 'ArrowRight': e.preventDefault(); playhead.pause(); playhead.seek(Math.min(dur - 1, playhead.frame + (e.shiftKey ? s.project.fps : 1))); break;
        case 'Home': e.preventDefault(); playhead.seek(0); break;
        case 'End': e.preventDefault(); playhead.seek(dur - 1); break;
        case 'Escape': dispatch({ type: 'select', ids: [] }); break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commit, exporting, exportSetup, captionsTarget, projectSettingsOpen]);

  // ---------- edição com o Claude (MCP) ----------
  useEffect(() => {
    if (!inElectron || !mediaBase) return;
    const ed: McpEditor = {
      project: () => stateRef.current.project,
      mediaBase: () => mediaBase,
      commit,
      undo: () => dispatch({ type: 'undo' }),
      importPaths: (paths) => importPaths(paths),
      select: (ids) => dispatch({ type: 'select', ids }),
    };
    return api().onMcpCall((name, args) => runMcpTool(ed, name, args));
  }, [inElectron, mediaBase, commit, importPaths, dispatch]);

  const ctx = useMemo<EditorCtx | null>(
    () => (mediaBase === null ? null : { state, dispatch, commit, mediaBase, importPaths, notify }),
    [state, dispatch, commit, mediaBase, importPaths, notify],
  );

  if (!inElectron) {
    return (
      <div className="boot">
        <h1>VidCut</h1>
        <p>Esta interface tem de correr dentro da app. Usa <code>npm run dev</code>.</p>
      </div>
    );
  }
  if (!ctx) return <div className="boot"><p>A iniciar…</p></div>;

  return (
    <EditorProvider value={ctx}>
      <div className="app">
        <header className="topbar">
          <div className="brand"><span className="logo" aria-hidden>▶</span> VidCut</div>
          <button className="project-name" onClick={openProjectSettings} title={`${state.filePath ?? 'Ainda não guardado'}\nClica para as definições do projeto (Cmd+,)`}>
            {state.project.name}{dirty && <span className="dirty" title="Alterações por guardar">•</span>}
            <span className="project-meta">{aspectLabel(state.project.width, state.project.height)} · {state.project.width}×{state.project.height} · {state.project.fps} fps</span>
          </button>
          <ClaudeBar />
          <div className="top-actions">
            <button className="btn ghost" onClick={() => openModal({ kind: 'claude' })} title="Pedir ao Claude para editar o vídeo, num estilo ou com as tuas palavras"><Icon name="sparkle" size={16} /> Claude</button>
            <button className="btn ghost" onClick={() => openModal({ kind: 'templates' })} title="Novo projeto a partir de um modelo (Ctrl+Shift+N)"><Icon name="layers" size={16} /> Modelos</button>
            <button className="btn ghost" onClick={doOpen} title="Abrir projeto (Ctrl+O)"><Icon name="open" size={16} /> Abrir</button>
            <button className="btn ghost" onClick={() => doSave(false)} title="Guardar (Ctrl+S)"><Icon name="save" size={16} /> Guardar</button>
            <button className="btn primary" onClick={doExport} title="Exportar vídeo, GIF ou áudio (Ctrl+E)"><Icon name="export" size={16} /> Exportar</button>
          </div>
        </header>

        <main className="workspace">
          <MediaBin />
          <Preview />
          <Inspector />
        </main>

        <Timeline />

        {busy && <div className="busy">{busy}</div>}
        <div className="toasts">
          {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}
        </div>
        {captionsTarget && <CaptionsModal ids={captionsTarget} />}
        {projectSettingsOpen && <ProjectSettingsModal />}
        {modal?.kind === 'silence' && <SilenceModal clipId={modal.clipId} />}
        {modal?.kind === 'templates' && <ProjectTemplatesModal />}
        {modal?.kind === 'relink' && <RelinkModal missing={modal.missing} />}
        {modal?.kind === 'claude' && <ClaudeModal />}
        {modal?.kind === 'styles' && <StylesModal key={modal.select ?? ''} select={modal.select} />}
        {exportSetup && (
          <ExportOptionsModal
            project={state.project}
            selectionRange={selectionRange()}
            initial={loadExportOptions()}
            onCancel={() => setExportSetup(false)}
            onExport={runExport}
          />
        )}
        {exporting && <ExportModal state={exporting} onClose={() => setExporting(null)} />}
        <UpdateBanner beforeInstall={async () => { await api().autosaveWrite({ project: state.project, filePath: state.filePath, dirty }).catch(() => {}); }} />
      </div>
    </EditorProvider>
  );
};

export type { Project };
