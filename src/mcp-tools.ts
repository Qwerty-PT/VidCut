// Ferramentas da edição automática com o Claude (MCP). Cada chamada chega do processo principal,
// corre aqui (onde estão o projeto e as operações) e aplica as alterações com commit: o utilizador vê
// tudo na timeline e pode desfazer cada passo.
import { api, type McpContent, type McpResult } from './api';
import type { EditorCtx } from './editor-context';
import {
  addCaptionTrack, addEffect, addTrack, audioTrackFor, deleteClips, findClip, removeRanges, setTransition, sourceTimeAt, updateClip, updateTransform,
} from './ops';
import { clipEnvelope, duckMusic, normalizeClips, reframeClips, removeBackgroundClip, silenceFrames } from './analysis-ui';
import { transcribe, captionPrefs } from './transcribe';
import { beginStep, endStep, jobEnded, jobStarted, setStep } from './claude-session';
import { uid } from './util';
import { groupIntoPages, normalizeWordTimes, pagesToClips, planTranscription, speechClips, wordsToTimeline, CAPTION_STYLES, type TimedWord } from '../shared/captions';
import { silenceRanges, voiceRanges } from '../shared/speech';
import { valuesAt } from '../shared/keyframes';
import { defaultTextAnims } from '../shared/anim';
import { ASPECTS, aspectLabel, sizeFor } from '../shared/aspect';
import { TRANSITIONS } from '../shared/transitions';
import { EFFECTS } from '../shared/effects';
import { projectDuration, type AnimPreset, type CaptionStyle, type Clip, type Keyframe, type MediaItem, type Project, type TextContent, type Track, type TransitionType } from '../shared/types';

export interface McpEditor {
  project: () => Project;
  mediaBase: () => string;
  commit: EditorCtx['commit'];
  undo: () => void;
  importPaths: (paths: string[]) => Promise<void>;
  select: (ids: string[]) => void;
}

type Args = Record<string, unknown>;
class ToolError extends Error {}

const text = (t: string): McpResult => ({ content: [{ type: 'text', text: t }] });
const fail = (msg: string): never => { throw new ToolError(msg); };
const s2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const sec = (v: number) => `${s2(v)} s`;
const numArg = (a: Args, k: string, def?: number): number | undefined => {
  const v = a[k];
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`"${k}" tem de ser um número.`);
  return n;
};
const strArg = (a: Args, k: string): string | undefined => (typeof a[k] === 'string' && (a[k] as string).trim() ? (a[k] as string).trim() : undefined);
const listArg = (a: Args, k: string): string[] | undefined => (Array.isArray(a[k]) ? (a[k] as unknown[]).map(String) : undefined);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------------------
// Utilitários sobre o projeto
// ---------------------------------------------------------------------------
const isVisualMediaClip = (p: Project, c: Clip) => { const m = p.media.find((x) => x.id === c.mediaId); return !!m && (m.kind === 'video' || m.kind === 'image') && !c.text && !c.template && !c.lottie && !c.sticker; };
const isCaptionTrack = (t: Track) => t.kind === 'text' && t.clips.length > 0 && t.clips.every((c) => !!c.caption);

/** Pista principal: a pista de vídeo com mais clips de vídeo/imagem (a de baixo, em caso de empate) */
function mainTrack(p: Project): Track | null {
  let best: Track | null = null, n = -1;
  for (const t of p.tracks) {
    if (t.kind !== 'video') continue;
    const k = t.clips.filter((c) => isVisualMediaClip(p, c)).length;
    if (k >= n) { best = t; n = k; }
  }
  return best;
}

function getMedia(p: Project, id: unknown): MediaItem {
  const m = p.media.find((x) => x.id === id) || p.media.find((x) => x.name === id);
  if (!m) fail(`Não há media com id "${String(id)}". Usa estado_projeto para ver os ids.`);
  return m!;
}

const KIND: Record<string, string> = { video: 'vídeo', audio: 'áudio', image: 'imagem' };

function describeClip(p: Project, c: Clip): string {
  const fps = p.fps;
  const parts = [`${c.id} · ${s2(c.start / fps)}–${s2((c.start + c.duration) / fps)} s`];
  const m = p.media.find((x) => x.id === c.mediaId);
  if (m && m.kind !== 'image') {
    const span = c.speedRamp ? c.speedRamp.src : c.duration * (c.speed ?? 1);
    parts.push(`fonte "${m.name}" ${s2(c.trimStart / fps)}–${s2((c.trimStart + span) / fps)} s`);
  } else if (m) parts.push(`imagem "${m.name}"`);
  if (c.text && !c.caption) parts.push(`texto "${c.text.text.slice(0, 60)}"`);
  if (c.caption) parts.push(`legenda "${c.text?.text.slice(0, 40) ?? ''}"`);
  if (c.template) parts.push(`modelo ${c.template.id}`);
  if (c.sticker) parts.push(`sticker ${c.sticker.name}`);
  if (c.speed && c.speed !== 1) parts.push(`velocidade ${c.speed}×`);
  if (c.speedRamp) parts.push('curva de velocidade');
  if (c.keyframes?.length) parts.push(`${c.keyframes.length} keyframes`);
  if (c.volume !== 1 && m && m.kind !== 'image') parts.push(`volume ${Math.round(c.volume * 100)}%`);
  if (c.volKeys?.length) parts.push('volume com pontos (ducking)');
  if (c.audioDetached) parts.push('som separado');
  if (c.transition) parts.push(`transição ${c.transition.type}`);
  if (c.effects?.length) parts.push(`efeitos ${c.effects.map((e) => e.id).join(', ')}`);
  return parts.join(' · ');
}

function projectSummary(p: Project): string {
  const fps = p.fps;
  const main = mainTrack(p);
  const lines = [
    `Projeto "${p.name}" · ${p.width}×${p.height} (${aspectLabel(p.width, p.height)}) · ${fps} fps · duração ${sec(projectDuration(p) / fps)}`,
    '',
    `Media (${p.media.length}):`,
  ];
  if (!p.media.length) lines.push('- (vazio — usa importar_media)');
  for (const m of p.media) {
    const extra = [KIND[m.kind] || m.kind, m.kind !== 'image' ? sec(m.durationSec) : '', m.width ? `${m.width}×${m.height}` : '', m.kind === 'video' && m.hasAudio === false ? 'sem som' : '', m.bpm ? `${m.bpm} BPM` : ''].filter(Boolean);
    lines.push(`- ${m.id} · "${m.name}" · ${extra.join(' · ')}`);
  }
  lines.push('', 'Pistas (de cima para baixo; as de cima ficam por cima na imagem):');
  for (const t of p.tracks) {
    const tag = t === main ? ', principal' : isCaptionTrack(t) ? ', legendas' : '';
    lines.push(`- ${t.id} · ${t.name} (${t.kind}${tag}${t.muted ? ', sem som' : ''}${t.hidden ? ', escondida' : ''}): ${t.clips.length} clips`);
    if (isCaptionTrack(t)) {
      if (t.clips.length) lines.push(`    ${t.clips.length} legendas, ${s2(t.clips[0].start / fps)}–${s2((t.clips[t.clips.length - 1].start + t.clips[t.clips.length - 1].duration) / fps)} s, estilo ${t.clips[0].caption!.style}`);
      continue;
    }
    const cs = t.clips;
    const show = cs.length > 50 ? [...cs.slice(0, 30), null, ...cs.slice(-10)] : cs;
    for (const c of show) lines.push(c ? `    - ${describeClip(p, c)}` : `    … (${cs.length - 40} clips não mostrados)`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Tarefas longas (transcrição): esperam até ~40 s; se não acabarem, o Claude chama outra vez
// ---------------------------------------------------------------------------
interface Job<T> { promise: Promise<T>; done: boolean; result?: T; error?: string; started: number }
const jobs = new Map<string, Job<unknown>>();
let captionsProgress = { stage: '', progress: 0, message: '' };
let progressWired = false;
const WAIT_MS = 40000;

async function waitJob<T>(key: string, make: () => Promise<T>, label: string): Promise<{ done: true; result: T } | { done: false; msg: string }> {
  if (!progressWired && window.vidcut) {
    progressWired = true;
    api().onCaptionsProgress((pr) => { captionsProgress = pr; setStep(`${label} ${pr.message ? `— ${pr.message}` : ''}`); });
  }
  let j = jobs.get(key) as Job<T> | undefined;
  if (j && j.done && j.error) { jobs.delete(key); j = undefined; }
  if (!j) {
    const job: Job<T> = { promise: Promise.resolve() as Promise<never>, done: false, started: Date.now() };
    jobStarted();
    job.promise = make().then((r) => { job.done = true; job.result = r; jobEnded(); return r; }, (e) => { job.done = true; job.error = String(e?.message || e); jobEnded(); throw e; });
    job.promise.catch(() => {});
    jobs.set(key, job);
    j = job;
  }
  if (!j.done) await Promise.race([j.promise.catch(() => {}), new Promise((r) => setTimeout(r, WAIT_MS))]);
  if (j.done) {
    if (j.error) { jobs.delete(key); fail(j.error); }
    return { done: true, result: j.result as T };
  }
  const pct = captionsProgress.stage === 'transcribe' ? ` (${Math.round(captionsProgress.progress * 100)}%)` : '';
  const what = (captionsProgress.message || 'a trabalhar').replace(/[….\s]+$/, '');
  return { done: false, msg: `Ainda a decorrer${pct}: ${what}. Passaram ${Math.round((Date.now() - j.started) / 1000)} s. Chama outra vez esta ferramenta com os mesmos argumentos para ver o resultado (não começa de novo).` };
}

/** Contexto para as ações de analysis-ui, sempre com o projeto atual */
const ctxOf = (ed: McpEditor, notes: string[] = []) => ({
  get project() { return ed.project(); }, commit: ed.commit, notify: (m: string) => { notes.push(m); }, mediaBase: ed.mediaBase(),
});
let aiProg = { task: '', p: 0 };
let aiWired = false;
const AI_LABEL: Record<string, string> = { model: 'a descarregar o modelo de IA (só na 1.ª vez)', matting: 'a recortar a pessoa', track: 'a procurar a pessoa' };
function wireAi() {
  if (aiWired || !window.vidcut) return;
  aiWired = true;
  api().onMediaProgress((e) => { if (e.task in AI_LABEL) { aiProg = e; setStep(`IA: ${AI_LABEL[e.task]} ${Math.round(e.p * 100)}%`); } });
}
const aiMsg = (msg: string) => msg.replace(/Ainda a decorrer[^:]*: [^.]*\./, `Ainda a decorrer: ${AI_LABEL[aiProg.task] || 'a trabalhar'} ${Math.round(aiProg.p * 100)}%.`);

const PRECISAO: Record<string, string> = { rapido: 'base', equilibrado: 'small', preciso: 'medium' };
const modelFrom = (a: Args) => PRECISAO[strArg(a, 'precisao') || ''] || captionPrefs().model;
const langFrom = (a: Args) => strArg(a, 'lingua') || captionPrefs().language;

// ---------------------------------------------------------------------------
// Ferramentas
// ---------------------------------------------------------------------------
type Tool = (ed: McpEditor, a: Args) => Promise<McpResult & { changed?: boolean }>;

const TOOLS: Record<string, { label: string; mutates: boolean; run: Tool }> = {
  estado_projeto: {
    label: 'A ver o projeto', mutates: false,
    run: async (ed) => text(projectSummary(ed.project())),
  },

  listar_estilos: {
    label: 'A ver os estilos', mutates: false,
    run: async () => {
      const all = await api().stylesList();
      if (!all.length) return text('Não há estilos.');
      return text(all.map((s) => `- ${s.nome} (id: ${s.id}${s.builtin ? ', incluído' : ', do utilizador'}): ${s.descricao}`).join('\n'));
    },
  },

  ler_estilo: {
    label: 'A ler o estilo', mutates: false,
    run: async (_ed, a) => {
      const q = slug(strArg(a, 'nome') || '');
      const all = await api().stylesList();
      const s = all.find((x) => x.id === q) || all.find((x) => slug(x.nome) === q) || all.find((x) => slug(x.nome).includes(q) || x.id.includes(q));
      if (!s) fail(`Não encontrei o estilo "${strArg(a, 'nome')}". Estilos: ${all.map((x) => x.nome).join(', ')}.`);
      setStep(`A ler o estilo "${s!.nome}"`);
      return text(s!.texto);
    },
  },

  guardar_estilo: {
    label: 'A guardar o estilo', mutates: false,
    run: async (_ed, a) => {
      const r = await api().stylesSave(strArg(a, 'nome') || 'Estilo', String(a.conteudo ?? ''));
      if ('error' in r) fail(r.error);
      const ok = r as { id: string; nome: string };
      return text(`Estilo "${ok.nome}" guardado (id: ${ok.id}). O utilizador pode vê-lo e editá-lo em Ajuda → Estilos de edição.`);
    },
  },

  importar_media: {
    label: 'A importar ficheiros', mutates: true,
    run: async (ed, a) => {
      const paths = listArg(a, 'caminhos') || [];
      if (!paths.length) fail('Indica os caminhos dos ficheiros.');
      const before = new Set(ed.project().media.map((m) => m.path));
      await ed.importPaths(paths);
      await new Promise((r) => setTimeout(r, 50));
      const p = ed.project();
      const got = p.media.filter((m) => paths.includes(m.path));
      const missing = paths.filter((x) => !got.some((m) => m.path === x));
      const lines = got.map((m) => `- ${m.id} · "${m.name}" · ${KIND[m.kind]} · ${m.kind !== 'image' ? sec(m.durationSec) : ''}${before.has(m.path) ? ' (já estava)' : ''}`);
      if (missing.length) lines.push(`Não consegui importar: ${missing.join(', ')}`);
      return { ...text(lines.join('\n') || 'Nada importado.'), changed: got.some((m) => !before.has(m.path)) };
    },
  },

  transcrever: {
    label: 'A transcrever', mutates: false,
    run: async (ed, a) => {
      const p = ed.project();
      const m = getMedia(p, a.media_id);
      if (m.kind === 'image') fail('As imagens não têm som.');
      const from = clamp(numArg(a, 'inicio', 0)!, 0, m.durationSec);
      const to = clamp(numArg(a, 'fim', m.durationSec)!, from, m.durationSec);
      if (to - from < 0.3) fail('O excerto é demasiado curto.');
      const model = modelFrom(a), lang = langFrom(a);
      setStep(`A transcrever "${m.name}"`);
      const r = await waitJob(`tr|${m.path}|${from}|${to}|${model}|${lang}`, () => transcribe(m, from, to - from, { model, language: lang }), `A transcrever "${m.name}"`);
      if (!r.done) return text(r.msg);
      const words = r.result.words;
      if (!words.length) return text(`Não foi detetada fala em "${m.name}" entre ${sec(from)} e ${sec(to)}.`);
      const LIMIT = 45000;
      const out: string[] = [`Transcrição de "${m.name}" (${m.id}), fonte ${sec(from)}–${sec(to)}${r.result.language ? `, língua ${r.result.language}` : ''}. Tempos em segundos da fonte.`];
      let size = out[0].length, cutAt: number | null = null;
      if (a.palavras) {
        out.push('Palavras (início–fim palavra):');
        for (const w of words) {
          const line = `${s2(w.startMs / 1000)}–${s2(w.endMs / 1000)} ${w.text}`;
          if (size + line.length > LIMIT) { cutAt = w.startMs / 1000; break; }
          out.push(line); size += line.length + 1;
        }
      } else {
        out.push('Frases [início–fim]:');
        for (const pg of groupIntoPages(words, { maxWords: 16, maxChars: 110, maxGapMs: 900, maxMs: 8000 })) {
          const line = `[${s2(pg.startMs / 1000)}–${s2(pg.endMs / 1000)}] ${pg.words.map((w) => w.text).join(' ')}`;
          if (size + line.length > LIMIT) { cutAt = pg.startMs / 1000; break; }
          out.push(line); size += line.length + 1;
        }
      }
      if (cutAt !== null) out.push(`… (resposta cortada por ser longa: continua com inicio=${s2(cutAt)})`);
      return text(out.join('\n'));
    },
  },

  analisar_media: {
    label: 'A analisar', mutates: false,
    run: async (ed, a) => {
      const p = ed.project();
      const m = getMedia(p, a.media_id);
      const kinds = listArg(a, 'analises') || [];
      if (!kinds.length) fail('Indica as análises: silencios, cenas, batidas, volume.');
      const from = clamp(numArg(a, 'inicio', 0)!, 0, m.durationSec || 0);
      const to = clamp(numArg(a, 'fim', m.durationSec)!, from, m.durationSec || 0);
      const out: string[] = [`"${m.name}" (${m.id}), fonte ${sec(from)}–${sec(to)}:`];
      for (const k of kinds) {
        if (k === 'silencios') {
          if (m.kind === 'image') { out.push('Silêncios: imagem sem som.'); continue; }
          setStep(`A ouvir as pausas de "${m.name}"`);
          const env = await api().envelope(m.path, from, to - from);
          if (env.error) { out.push(`Silêncios: erro — ${env.error}`); continue; }
          const minSilence = numArg(a, 'pausa_minima', 0.3)!;
          const rs = silenceRanges(env.db, env.hop, { sensitivity: 0.5, minSilence, pad: 0 });
          const total = rs.reduce((x, [s, e]) => x + e - s, 0);
          out.push(`Silêncios (pausas ≥ ${s2(minSilence)} s): ${rs.length}, total ${sec(total)}`);
          out.push(rs.slice(0, 500).map(([s, e]) => `${s2(from + s)}–${s2(from + e)}`).join(', ') + (rs.length > 500 ? ` … (+${rs.length - 500})` : ''));
        } else if (k === 'cenas') {
          if (m.kind !== 'video') { out.push('Cenas: só em vídeos.'); continue; }
          setStep(`A procurar mudanças de cena em "${m.name}"`);
          const r = await api().scenes({ file: m.path, start: from, dur: to - from, fps: p.fps, sensitivity: 0.5 });
          if (r.error) { out.push(`Cenas: erro — ${r.error}`); continue; }
          out.push(`Mudanças de cena: ${r.cuts.length}${r.cuts.length ? ` — ${r.cuts.slice(0, 300).map(s2).join(', ')}` : ''}`);
        } else if (k === 'batidas') {
          if (m.kind === 'image') { out.push('Batidas: imagem sem som.'); continue; }
          setStep(`A ouvir o ritmo de "${m.name}"`);
          const r = await api().beats(m.path);
          if (r.error) { out.push(`Batidas: erro — ${r.error}`); continue; }
          const bs = r.beats.filter((b) => b >= from && b <= to);
          out.push(`Batidas: ${r.bpm} BPM, ${bs.length} batidas — ${bs.slice(0, 200).map(s2).join(', ')}${bs.length > 200 ? ' …' : ''}`);
        } else if (k === 'volume') {
          if (m.kind === 'image') { out.push('Volume: imagem sem som.'); continue; }
          const r = await api().loudness(m.path, from, to - from);
          out.push(r.error ? `Volume: erro — ${r.error}` : `Volume: ${r.lufs.toFixed(1)} LUFS, pico ${r.peakDb.toFixed(1)} dB (alvo das redes: −14 LUFS)`);
        } else out.push(`Análise desconhecida: ${k}`);
      }
      return text(out.join('\n'));
    },
  },

  ver_imagens: {
    label: 'A ver o vídeo', mutates: false,
    run: async (ed, a) => {
      const p = ed.project();
      const width = numArg(a, 'largura', 480)!;
      const req: { media: MediaItem; t: number; label: string }[] = [];
      const tl = (Array.isArray(a.tempos_timeline) ? a.tempos_timeline : []).map(Number).filter(Number.isFinite);
      if (tl.length) {
        const main = mainTrack(p);
        if (!main) fail('Não há vídeo na timeline.');
        for (const t of tl.slice(0, 12)) {
          const f = Math.round(t * p.fps);
          const c = main!.clips.find((x) => f >= x.start && f < x.start + x.duration && isVisualMediaClip(p, x));
          if (!c) { req.push({ media: null as unknown as MediaItem, t, label: `timeline ${sec(t)}: sem vídeo` }); continue; }
          const m = p.media.find((x) => x.id === c.mediaId)!;
          const src = m.kind === 'image' ? 0 : sourceTimeAt(p, c.id, f) ?? 0;
          req.push({ media: m, t: src, label: `timeline ${sec(t)} (clip ${c.id}, "${m.name}" ${sec(src)})` });
        }
      } else {
        const m = getMedia(p, a.media_id);
        if (m.kind === 'audio') fail('Isto é um áudio, não tem imagem.');
        const ts = (Array.isArray(a.tempos) ? a.tempos : []).map(Number).filter(Number.isFinite);
        if (!ts.length) fail('Indica tempos (fonte) ou tempos_timeline.');
        for (const t of ts.slice(0, 12)) req.push({ media: m, t: m.kind === 'image' ? 0 : clamp(t, 0, Math.max(0, m.durationSec - 0.05)), label: `"${m.name}" ${sec(t)}` });
      }
      const content: McpContent[] = [];
      for (const r of req) {
        if (!r.media) { content.push({ type: 'text', text: r.label }); continue; }
        const got = await api().framesJpeg(r.media.path, [r.t], width);
        const fr = Array.isArray(got) ? got[0] : null;
        content.push({ type: 'text', text: r.label });
        if (fr?.data) content.push({ type: 'image', data: fr.data, mimeType: 'image/jpeg' });
        else content.push({ type: 'text', text: '(não consegui tirar a imagem)' });
      }
      return { content };
    },
  },

  montar_sequencia: {
    label: 'A montar a sequência', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const fps = p.fps;
      const segs = Array.isArray(a.segmentos) ? (a.segmentos as Args[]) : [];
      if (!segs.length) fail('Indica pelo menos um excerto em "segmentos".');
      if (segs.length > 2000) fail('Demasiados excertos (máximo 2000).');
      const plan = segs.map((s, i) => {
        const m = getMedia(p, s.media_id);
        if (m.kind === 'audio') fail(`Excerto ${i + 1}: "${m.name}" é um áudio — a pista principal é de vídeo. Usa adicionar_musica para áudio.`);
        const inicio = numArg(s, 'inicio')!, fim = numArg(s, 'fim')!;
        if (inicio === undefined || fim === undefined) fail(`Excerto ${i + 1}: faltam inicio e fim.`);
        const speed = clamp(numArg(s, 'velocidade', 1)!, 0.25, 4);
        const a0 = m.kind === 'image' ? 0 : clamp(inicio, 0, m.durationSec);
        const b0 = m.kind === 'image' ? Math.max(0.2, fim - inicio) : clamp(fim, 0, m.durationSec);
        if (b0 - a0 < 1 / fps) fail(`Excerto ${i + 1}: fim (${s2(fim)}) tem de ser depois do início (${s2(inicio)}) e dentro do ficheiro (${sec(m.durationSec)}).`);
        return { m, a0, b0, speed };
      });
      let main = mainTrack(p);
      let q = p;
      if (!main) { const r = addTrack(q, 'video'); q = r.project; main = q.tracks.find((t) => t.id === r.trackId)!; }
      const old = main.clips;
      // o som separado dos clips antigos também sai; o aspeto (enquadramento, fundo desfocado, cor) passa para os novos
      const detached = old.map((c) => c.detachedAudioId).filter(Boolean) as string[];
      const lookFor = (mediaId: string) => {
        const c = old.find((x) => x.mediaId === mediaId) || old.find((x) => isVisualMediaClip(p, x));
        return c ? { ...(c.transform ? { transform: c.transform } : {}), ...(c.bgBlur ? { bgBlur: c.bgBlur } : {}), ...(c.color ? { color: c.color } : {}) } : {};
      };
      let cursor = 0;
      const created: Clip[] = [];
      for (const s of plan) {
        const srcFrames = Math.max(1, Math.round((s.b0 - s.a0) * fps));
        const duration = Math.max(1, Math.round(srcFrames / s.speed));
        const clip: Clip = {
          id: uid('c'), mediaId: s.m.id, start: cursor, duration, trimStart: Math.round(s.a0 * fps), volume: 1, fadeIn: 0, fadeOut: 0,
          ...(s.speed !== 1 ? { speed: s.speed } : {}), ...lookFor(s.m.id),
        };
        created.push(clip);
        cursor += duration;
      }
      const mainId = main.id;
      ed.commit((cur) => {
        let r = detached.length ? deleteClips(cur, detached) : cur;
        r = { ...r, tracks: r.tracks.map((t) => (t.id === mainId ? { ...t, clips: created } : t)) };
        return { project: r, select: created.map((c) => c.id) };
      });
      const lines = [`Pista principal montada: ${created.length} excertos, ${sec(cursor / fps)} no total (antes: ${old.length} clips, ${sec(old.reduce((x, c) => Math.max(x, c.start + c.duration), 0) / fps)}).`];
      created.forEach((c, i) => lines.push(`${i + 1}. ${c.id} · timeline ${s2(c.start / fps)}–${s2((c.start + c.duration) / fps)} s ← "${plan[i].m.name}" ${s2(plan[i].a0)}–${s2(plan[i].b0)} s${plan[i].speed !== 1 ? ` a ${plan[i].speed}×` : ''}`));
      const after = ed.project();
      const longer = after.tracks.filter((t) => t.id !== mainId && t.clips.some((c) => c.start + c.duration > cursor + fps));
      if (longer.length) lines.push(`Atenção: ${longer.map((t) => t.name).join(', ')} passa(m) do novo fim do vídeo (${sec(cursor / fps)}). Ajusta ou apaga esses clips (legendas: gera de novo).`);
      if (lines.length > 400) lines.splice(300, lines.length - 310, `… (${lines.length - 310} excertos não mostrados)`);
      return { ...text(lines.join('\n')), changed: true };
    },
  },

  cortar_silencios: {
    label: 'A cortar as pausas', mutates: true,
    run: async (ed, a) => {
      let p = ed.project();
      const ids = listArg(a, 'clip_ids') || speechClips(p).map((c) => c.id);
      if (!ids.length) fail('Não há clips com som para cortar.');
      const o = { sensitivity: clamp(numArg(a, 'sensibilidade', 0.5)!, 0, 1), minSilence: Math.max(0.1, numArg(a, 'pausa_minima', 0.4)!), pad: clamp(numArg(a, 'margem', 0.1)!, 0, 1) };
      // da direita para a esquerda: cortar um clip não mexe na posição dos que estão antes
      const targets = ids.map((id) => findClip(p, id)?.clip).filter(Boolean).sort((x, y) => y!.start - x!.start) as Clip[];
      let removed = 0, cuts = 0;
      for (const [i, c0] of targets.entries()) {
        setStep(`A ouvir as pausas (${i + 1}/${targets.length})`);
        p = ed.project();
        const c = findClip(p, c0.id)?.clip;
        if (!c) continue;
        const env = await clipEnvelope(p, c);
        if ('error' in env) continue;
        const ranges = silenceFrames(p, c, env, o);
        if (!ranges.length) continue;
        const r = removeRanges(p, c.id, ranges);
        if (!r.removed) continue;
        ed.commit(() => ({ project: r.project, select: r.select }));
        removed += r.removed; cuts += ranges.length;
      }
      if (!cuts) return text('Não encontrei pausas para cortar com estas definições.');
      return { ...text(`${cuts} pausas cortadas em ${targets.length} clip(s): o vídeo ficou ${sec(removed / p.fps)} mais curto.`), changed: true };
    },
  },

  gerar_legendas: {
    label: 'A pôr legendas', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const fps = p.fps;
      const ids = listArg(a, 'clip_ids');
      const clips = ids ? ids.map((id) => findClip(p, id)?.clip).filter((c): c is Clip => !!c) : speechClips(p);
      if (!clips.length) fail('Não há clips de vídeo com som para legendar.');
      const map: Record<string, CaptionStyle> = { classico: 'classic', karaoke: 'karaoke', caixa: 'box', palavra: 'pop' };
      const style = map[strArg(a, 'estilo') || 'caixa'] || 'box';
      const highlight = /^#[0-9a-f]{6}$/i.test(strArg(a, 'cor_destaque') || '') ? strArg(a, 'cor_destaque')! : '#F2B33D';
      const model = modelFrom(a), lang = langFrom(a);
      const by = new Map<string, Clip[]>();
      for (const c of clips) by.set(c.mediaId, [...(by.get(c.mediaId) ?? []), c]);
      const parts = [...by].flatMap(([mid, cs]) => {
        const media = p.media.find((m) => m.id === mid)!;
        return planTranscription(cs, fps, { mediaDurSec: media.durationSec }).map((r) => ({ media, clips: cs, ...r }));
      });
      const key = `cap|${model}|${lang}|${parts.map((x) => `${x.media.path}:${x.startSec.toFixed(2)}:${x.durSec.toFixed(2)}`).join(',')}`;
      const r = await waitJob(key, async () => {
        const words: TimedWord[] = [];
        for (const [i, part] of parts.entries()) {
          setStep(`A transcrever para as legendas${parts.length > 1 ? ` (parte ${i + 1} de ${parts.length})` : ''}`);
          const t = await transcribe(part.media, part.startSec, part.durSec, { model, language: lang });
          words.push(...wordsToTimeline(t.words, 0, part.clips, fps));
        }
        return words;
      }, 'A transcrever para as legendas');
      if (!r.done) return text(r.msg);
      const words = [...r.result].sort((x, y) => x.startMs - y.startMs);
      const pages = groupIntoPages(normalizeWordTimes(words));
      if (!pages.length) return text('Não foi detetada fala nestes clips.');
      const endFrame = Math.max(...clips.map((c) => c.start + c.duration));
      const caps = pagesToClips(pages, { fps, startFrame: 0, style, highlight, endFrame });
      ed.commit((cur) => {
        const kept = { ...cur, tracks: cur.tracks.filter((t) => !isCaptionTrack(t)) };
        const t = addCaptionTrack(kept, caps);
        return { project: t.project, select: [caps[0].id] };
      });
      const label = CAPTION_STYLES.find((c) => c.style === style)?.label ?? style;
      return { ...text(`${caps.length} legendas criadas (estilo ${label}${style !== 'classic' && style !== 'pop' ? `, destaque ${highlight}` : ''}), de ${sec(caps[0].start / fps)} a ${sec((caps[caps.length - 1].start + caps[caps.length - 1].duration) / fps)}.`), changed: true };
    },
  },

  adicionar_texto: {
    label: 'A pôr um texto', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const fps = p.fps;
      const t = strArg(a, 'texto');
      if (!t) fail('Indica o texto.');
      const start = Math.max(0, Math.round(numArg(a, 'inicio', 0)! * fps));
      const duration = Math.max(Math.round(0.3 * fps), Math.round(numArg(a, 'duracao', 3)! * fps));
      const pos = strArg(a, 'posicao') || 'topo';
      const y = pos === 'centro' ? 50 : pos === 'baixo' ? 74 : 15;
      const color = /^#[0-9a-f]{6}$/i.test(strArg(a, 'cor') || '') ? strArg(a, 'cor')! : '#ffffff';
      const bg = /^#[0-9a-f]{6}$/i.test(strArg(a, 'fundo') || '') ? strArg(a, 'fundo')! : null;
      const presets: AnimPreset[] = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale', 'reveal', 'typewriter', 'words', 'lines'];
      const anim = presets.includes(strArg(a, 'animacao') as AnimPreset) ? (strArg(a, 'animacao') as AnimPreset) : null;
      const content: TextContent = {
        text: t!, font: 'sans', size: clamp(numArg(a, 'tamanho', 72)!, 16, 300), weight: 700, color, align: 'center',
        x: 50, y, maxWidth: 84, background: bg, bgOpacity: 0.85, shadow: !bg,
      };
      const anims = defaultTextAnims(fps);
      const clip: Clip = {
        id: uid('c'), mediaId: '', start, duration, trimStart: 0, volume: 1, fadeIn: 0, fadeOut: 0, text: content,
        animIn: anim ? { preset: anim, duration: Math.min(duration, Math.round((anim === 'typewriter' || anim === 'words' ? 0.8 : 0.4) * fps)), style: 'expressive' } : anims.animIn,
        animOut: anims.animOut,
      };
      ed.commit((cur) => {
        const free = (tr: Track) => tr.kind === 'text' && !isCaptionTrack(tr) && !tr.clips.some((c) => c.start < start + duration && c.start + c.duration > start);
        let q = cur;
        let tr = q.tracks.find(free);
        if (!tr) { const r = addTrack(q, 'text', true); q = r.project; tr = q.tracks.find((x) => x.id === r.trackId)!; }
        const id = tr.id;
        q = { ...q, tracks: q.tracks.map((x) => (x.id === id ? { ...x, clips: [...x.clips, clip].sort((m, n) => m.start - n.start) } : x)) };
        return { project: q, select: [clip.id] };
      });
      return { ...text(`Texto "${t}" posto: ${clip.id}, ${sec(start / fps)}–${sec((start + duration) / fps)}, ${pos}.`), changed: true };
    },
  },

  listar_sons: {
    label: 'A ver as músicas', mutates: false,
    run: async () => {
      const lib = await api().soundsList();
      const l = ['Músicas:', ...lib.musicas.map((m) => `- ${m.id} · "${m.name}" · ${sec(m.durationSec)}${m.bpm ? ` · ${m.bpm} BPM` : ''} · ${m.tags.join(', ')}`),
        '', 'Efeitos sonoros:', ...lib.efeitos.map((m) => `- ${m.id} · "${m.name}" · ${sec(m.durationSec)}`)];
      return text(l.join('\n'));
    },
  },

  adicionar_musica: {
    label: 'A pôr música', mutates: true,
    run: async (ed, a) => {
      let p = ed.project();
      const fps = p.fps;
      let media: MediaItem | undefined;
      const som = strArg(a, 'som'), mid = strArg(a, 'media_id'), file = strArg(a, 'ficheiro');
      if (mid) media = getMedia(p, mid);
      else {
        let path: string | undefined;
        if (som) {
          const lib = await api().soundsList();
          const k = slug(som);
          const s = [...lib.musicas, ...lib.efeitos].find((x) => x.id === k || slug(x.name) === k) || lib.musicas.find((x) => slug(x.name).includes(k) || x.tags.some((t) => slug(t) === k));
          if (!s) fail(`Não encontrei "${som}" na biblioteca. Usa listar_sons.`);
          const u = await api().soundsUse(s!.file);
          if (!u.path) fail(u.error || 'Não consegui usar esse som.');
          path = u.path;
        } else if (file) path = file;
        else fail('Indica som (biblioteca), media_id ou ficheiro.');
        await ed.importPaths([path!]);
        await new Promise((r) => setTimeout(r, 50));
        p = ed.project();
        media = p.media.find((m) => m.path === path);
        if (!media) fail('Não consegui importar a música.');
      }
      if (media!.kind !== 'audio' && !(media!.kind === 'video' && media!.hasAudio !== false)) fail('Esse ficheiro não tem som.');
      const videoEnd = Math.max(1, ...p.tracks.filter((t) => t.kind !== 'audio').flatMap((t) => t.clips).map((c) => c.start + c.duration));
      const start = Math.max(0, Math.round(numArg(a, 'inicio', 0)! * fps));
      const end = Math.max(start + fps, Math.round((numArg(a, 'fim', videoEnd / fps)!) * fps));
      const vol = clamp(numArg(a, 'volume', 0.3)!, 0, 2);
      const fadeOut = Math.round(clamp(numArg(a, 'fade_out', 1.5)!, 0, 10) * fps);
      const srcLen = Math.max(1, Math.floor(media!.durationSec * fps));
      const created: Clip[] = [];
      for (let at = start; at < end; at += srcLen) {
        const duration = Math.min(srcLen, end - at);
        created.push({ id: uid('c'), mediaId: media!.id, start: at, duration, trimStart: 0, volume: vol, fadeIn: at === start ? Math.round(0.5 * fps) : 0, fadeOut: 0 });
      }
      created[created.length - 1].fadeOut = Math.min(fadeOut, created[created.length - 1].duration);
      ed.commit((cur) => {
        const r = audioTrackFor(cur, start, end - start);
        const q = { ...r.project, tracks: r.project.tracks.map((t) => (t.id === r.trackId ? { ...t, clips: [...t.clips, ...created].sort((m, n) => m.start - n.start) } : t)) };
        return { project: q, select: created.map((c) => c.id) };
      });
      const notes: string[] = [];
      if (a.ducking !== false) {
        setStep('A baixar a música quando há voz');
        await new Promise((r) => setTimeout(r, 30));
        const ctx = { project: ed.project(), commit: ed.commit, notify: (m: string) => { notes.push(m); } };
        await duckMusic(ctx, created.map((c) => c.id), 0.3);
      }
      return { ...text([`Música "${media!.name}" de ${sec(start / fps)} a ${sec(end / fps)} (${created.length > 1 ? `repetida ${created.length}×, ` : ''}volume ${Math.round(vol * 100)}%, fade out ${sec(fadeOut / fps)}).`, ...notes].join('\n')), changed: true };
    },
  },

  zoom: {
    label: 'A pôr zoom', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const fps = p.fps;
      const a0 = Math.round(numArg(a, 'inicio')! * fps), b0 = Math.round(numArg(a, 'fim')! * fps);
      if (!(b0 > a0)) fail('O fim tem de ser depois do início.');
      const s = clamp(numArg(a, 'escala', 1.15)!, 1.01, 4);
      const smooth = strArg(a, 'tipo') === 'suave';
      const fx = clamp(numArg(a, 'x', 50)!, 0, 100), fy = clamp(numArg(a, 'y', 45)!, 0, 100);
      const main = mainTrack(p);
      const targets = main?.clips.filter((c) => isVisualMediaClip(p, c) && c.start < b0 && c.start + c.duration > a0) ?? [];
      if (!targets.length) fail('Não há vídeo na pista principal nesse intervalo.');
      ed.commit((cur) => {
        let q = cur;
        for (const t of targets) {
          const c = findClip(q, t.id)!.clip;
          const ra = Math.max(0, a0 - c.start), rb = Math.min(c.duration, b0 - c.start);
          const base = valuesAt(c, ra);
          const after = valuesAt(c, Math.min(c.duration - 1, rb));
          // zoom à volta de (fx, fy): o centro do clip afasta-se desse ponto na proporção da escala
          const zx = fx + (base.x - fx) * s, zy = fy + (base.y - fy) * s;
          const zoomed = { ...base, scale: base.scale * s, x: zx, y: zy };
          const kept = (c.keyframes ?? []).filter((k) => k.frame < ra || k.frame > rb);
          const mk = (frame: number, values: typeof base, easing: Keyframe['easing']): Keyframe => ({ id: uid('k'), frame, values: { ...values }, easing });
          const add: Keyframe[] = [];
          if (ra > 0 && !kept.some((k) => k.frame < ra)) add.push(mk(0, base, 'hold'));
          if (smooth) { add.push(mk(ra, base, 'linear')); add.push(mk(Math.max(ra + 1, rb - 1), zoomed, 'hold')); }
          else add.push(mk(ra, zoomed, 'hold'));
          if (rb < c.duration) add.push(mk(rb, after, 'hold'));
          const keyframes = [...kept, ...add].sort((m, n) => m.frame - n.frame);
          q = updateClip(q, c.id, { keyframes });
        }
        return { project: q, select: targets.map((c) => c.id) };
      });
      return { ...text(`Zoom ${smooth ? 'suave' : 'em corte'} a ${Math.round(s * 100)}% de ${sec(a0 / fps)} a ${sec(b0 / fps)} (${targets.length} clip${targets.length > 1 ? 's' : ''}).`), changed: true };
    },
  },

  definir_formato: {
    label: 'A mudar o formato', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const asp = ASPECTS.find((x) => x.id === strArg(a, 'proporcao'));
      if (!asp) fail(`Formato desconhecido. Opções: ${ASPECTS.map((x) => x.id).join(', ')}.`);
      const fill = strArg(a, 'preenchimento') || 'cortar';
      const size = sizeFor(asp!, Math.min(p.width, p.height));
      if (fill === 'seguir' && (p.width !== size.w || p.height !== size.h)) {
        ed.commit((cur) => ({ ...cur, width: size.w, height: size.h }));
      }
      if (fill === 'seguir') {
        wireAi();
        const q = ed.project();
        const main = mainTrack(q);
        const ids = main?.clips.filter((c) => q.media.find((m) => m.id === c.mediaId)?.kind === 'video').map((c) => c.id) ?? [];
        const r = await waitJob(`rf|${ids.join(',')}|${size.w}x${size.h}`, () => reframeClips(ctxOf(ed), ids, setStep), 'A seguir a pessoa');
        if (!r.done) return { ...text(aiMsg(r.msg)), changed: true };
        return { ...text(`Formato ${asp!.label}: ${size.w}×${size.h}, a seguir a pessoa:\n${r.result.join('\n')}`), changed: true };
      }
      ed.commit((cur) => {
        let q: Project = { ...cur, width: size.w, height: size.h };
        for (const t of q.tracks) for (const c of t.clips) {
          if (!isVisualMediaClip(q, c)) continue;
          q = updateTransform(q, c.id, { fit: fill === 'cortar' ? 'cover' : 'contain' });
          q = updateClip(q, c.id, { bgBlur: fill === 'desfocado' ? 40 : undefined });
        }
        return q;
      });
      return { ...text(`Formato ${asp!.label}: ${size.w}×${size.h}, vídeos ${fill === 'cortar' ? 'a encher o ecrã (cortados nas laterais)' : fill === 'desfocado' ? 'inteiros com fundo desfocado' : 'inteiros com barras'}.`), changed: true };
    },
  },

  reenquadrar: {
    label: 'A seguir a pessoa', mutates: true,
    run: async (ed, a) => {
      wireAi();
      const p = ed.project();
      const main = mainTrack(p);
      const ids = listArg(a, 'clip_ids') || (main?.clips.filter((c) => p.media.find((m) => m.id === c.mediaId)?.kind === 'video').map((c) => c.id) ?? []);
      if (!ids.length) fail('Não há clips de vídeo para reenquadrar.');
      const r = await waitJob(`rf|${ids.join(',')}|${p.width}x${p.height}`, () => reframeClips(ctxOf(ed), ids, setStep), 'A seguir a pessoa');
      if (!r.done) return text(aiMsg(r.msg));
      return { ...text(r.result.join('\n')), changed: true };
    },
  },

  remover_fundo: {
    label: 'A remover o fundo', mutates: true,
    run: async (ed, a) => {
      wireAi();
      const p = ed.project();
      const ids = listArg(a, 'clip_ids') || [];
      if (!ids.length) fail('Indica os clips (clip_ids).');
      const todo = ids.filter((id) => { const c = findClip(p, id)?.clip; return c && (a.repor ? !!c.bgRemoved : !c.bgRemoved); });
      if (!todo.length) return text(a.repor ? 'Esses clips já têm o fundo original.' : 'Esses clips já estão sem fundo.');
      const r = await waitJob(`bg|${a.repor ? 'r' : ''}|${todo.join(',')}`, async () => {
        const out: string[] = [];
        for (const [i, id] of todo.entries()) {
          setStep(`A remover o fundo (${i + 1}/${todo.length})`);
          out.push(`${id}: ${await removeBackgroundClip(ctxOf(ed), id)}`);
        }
        return out;
      }, 'A remover o fundo');
      if (!r.done) return text(aiMsg(r.msg));
      return { ...text(r.result.join('\n')), changed: true };
    },
  },

  analisar_exemplo: {
    label: 'A analisar um vídeo de exemplo', mutates: false,
    run: async (_ed, a) => {
      const file = strArg(a, 'caminho');
      if (!file) fail('Indica o caminho do vídeo.');
      const info = await api().probeFile(file!);
      if ('error' in info) fail(`${info.error} (${file})`);
      const inf = info as Exclude<typeof info, { error: string }>;
      const dur = inf.duration;
      setStep(`A analisar "${inf.name}"`);
      await api().registerMedia([file!]);
      const out: string[] = [`Exemplo "${inf.name}": ${sec(dur)}, ${inf.width}×${inf.height} (${inf.width && inf.height ? aspectLabel(inf.width, inf.height) : '?'}), ${inf.fps} fps${inf.hasAudio ? '' : ', sem som'}.`];
      // ritmo dos cortes
      const sc = await api().scenes({ file: file!, start: 0, dur, fps: Math.round(inf.fps) || 30, sensitivity: 0.5 });
      let cuts: number[] = [];
      if (!sc.error) {
        cuts = sc.cuts;
        const bounds = [0, ...cuts, dur];
        const shots = bounds.slice(1).map((b, i) => b - bounds[i]).filter((x) => x > 0.05);
        const sorted = [...shots].sort((x, y) => x - y);
        const med = sorted[Math.floor(sorted.length / 2)] ?? dur;
        out.push(`Cortes (mudanças de plano): ${cuts.length} — ${shots.length} planos, duração média ${sec(dur / Math.max(1, shots.length))}, mediana ${sec(med)}, mais curto ${sec(sorted[0] ?? dur)}, mais longo ${sec(sorted[sorted.length - 1] ?? dur)}; ${Math.round((shots.filter((x) => x < 1).length / Math.max(1, shots.length)) * 100)}% dos planos com menos de 1 s.`);
        out.push(`Primeiros cortes: ${cuts.slice(0, 20).map(s2).join(', ') || '(nenhum)'}`);
      } else out.push(`Cortes: não consegui medir (${sc.error})`);
      if (inf.hasAudio) {
        // fala e pausas
        const env = await api().envelope(file!, 0, dur);
        if (!env.error) {
          const voice = voiceRanges(env.db, env.hop, 0.5, 0.15);
          const talk = voice.reduce((x, [b, e]) => x + e - b, 0);
          const gaps = voice.slice(1).map(([b], i) => b - voice[i][1]).filter((g) => g > 0.02).sort((x, y) => x - y);
          const gmed = gaps[Math.floor(gaps.length / 2)];
          out.push(`Som: há voz/som forte em ${Math.round((talk / dur) * 100)}% do tempo; ${gaps.length ? `pausas entre falas: mediana ${sec(gmed)}, ${Math.round((gaps.filter((g) => g > 0.4).length / gaps.length) * 100)}% acima de 0,4 s` : 'quase sem pausas'} (com música por baixo, as pausas medidas são menos fiáveis).`);
        }
        const bt = await api().beats(file!);
        if (!bt.error && bt.beats.length > 8) {
          const onBeat = cuts.filter((c) => bt.beats.some((b) => Math.abs(b - c) < 0.09)).length;
          out.push(`Ritmo do som: ~${bt.bpm} BPM${cuts.length ? `; ${Math.round((onBeat / cuts.length) * 100)}% dos cortes caem numa batida` : ''} (se não houver música, o BPM não quer dizer nada).`);
        }
        const ld = await api().loudness(file!, 0, dur);
        if (!ld.error) out.push(`Volume: ${ld.lufs.toFixed(1)} LUFS, pico ${ld.peakDb.toFixed(1)} dB.`);
      }
      // imagens: espalhadas + logo a seguir aos primeiros cortes
      const n = clamp(Math.round(numArg(a, 'imagens', 8)!), 2, 12);
      const after = cuts.slice(0, Math.floor(n / 3)).map((c) => Math.min(dur - 0.1, c + 0.3));
      const even = Array.from({ length: n - after.length }, (_, i) => ((i + 0.5) / (n - after.length)) * dur);
      const times = [...even, ...after].sort((x, y) => x - y);
      const content: McpContent[] = [{ type: 'text', text: out.join('\n') + '\nImagens a seguir (tempo de cada uma):' }];
      const got = await api().framesJpeg(file!, times, 480);
      if (Array.isArray(got)) for (const fr of got) {
        content.push({ type: 'text', text: `${sec(fr.time)}${after.includes(fr.time) ? ' (logo a seguir a um corte)' : ''}` });
        if (fr.data) content.push({ type: 'image', data: fr.data, mimeType: 'image/jpeg' });
      }
      return { content };
    },
  },

  normalizar_volume: {
    label: 'A normalizar o volume', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const ids = listArg(a, 'clip_ids') || speechClips(p).map((c) => c.id);
      const notes: string[] = [];
      await normalizeClips({ project: p, commit: ed.commit, notify: (m: string) => { notes.push(m); } }, ids);
      return { ...text(notes.filter((n) => !/^A medir/.test(n)).join('\n') || 'Feito.'), changed: true };
    },
  },

  transicao: {
    label: 'A pôr transições', mutates: true,
    run: async (ed, a) => {
      const p = ed.project();
      const type = strArg(a, 'tipo') as TransitionType;
      if (!TRANSITIONS.some((x) => x.type === type)) fail(`Transição desconhecida. Opções: ${TRANSITIONS.map((x) => x.type).join(', ')}.`);
      const dur = Math.max(2, Math.round(clamp(numArg(a, 'duracao', 0.4)!, 0.1, 3) * p.fps));
      const main = mainTrack(p);
      const ids = a.todos_os_cortes ? (main?.clips.slice(1).map((c) => c.id) ?? []) : (listArg(a, 'clip_ids') || []);
      if (!ids.length) fail('Indica clip_ids ou todos_os_cortes.');
      ed.commit((cur) => { let q = cur; for (const id of ids) q = setTransition(q, id, { type, duration: dur }); return q; });
      return { ...text(`Transição ${type} (${sec(dur / p.fps)}) em ${ids.length} corte(s).`), changed: true };
    },
  },

  efeito: {
    label: 'A pôr efeitos', mutates: true,
    run: async (ed, a) => {
      const id = strArg(a, 'efeito');
      if (!EFFECTS.some((e) => e.id === id)) fail(`Efeito desconhecido. Opções: ${EFFECTS.map((e) => e.id).join(', ')}.`);
      const ids = listArg(a, 'clip_ids') || [];
      const val = clamp(numArg(a, 'intensidade', 50)!, 0, 100);
      ed.commit((cur) => { let q = cur; for (const c of ids) q = addEffect(q, c, id!, val); return q; });
      return { ...text(`Efeito ${id} (${val}) em ${ids.length} clip(s).`), changed: true };
    },
  },

  apagar_clips: {
    label: 'A apagar clips', mutates: true,
    run: async (ed, a) => {
      const ids = listArg(a, 'clip_ids') || [];
      const p = ed.project();
      const found = ids.filter((id) => findClip(p, id));
      if (!found.length) fail('Nenhum desses clips existe.');
      ed.commit((cur) => ({ project: deleteClips(cur, found), select: [] }));
      return { ...text(`${found.length} clip(s) apagado(s).`), changed: true };
    },
  },

  desfazer: {
    label: 'A desfazer', mutates: true,
    run: async (ed, a) => {
      const n = clamp(Math.round(numArg(a, 'passos', 1)!), 1, 50);
      for (let i = 0; i < n; i++) { ed.undo(); await new Promise((r) => setTimeout(r, 20)); }
      return text(`${n} passo(s) desfeito(s).`);
    },
  },

  catalogo: {
    label: 'A ver o catálogo', mutates: false,
    run: async () => text([
      `Transições: ${TRANSITIONS.map((t) => `${t.type} (${t.label})`).join(', ')}`,
      `Efeitos: ${EFFECTS.map((e) => `${e.id} (${e.name})`).join(', ')}`,
      'Animações de texto: none, fade, slide-up, slide-down, slide-left, slide-right, scale, reveal, typewriter, words, lines',
      `Estilos de legenda: classico, karaoke, caixa, palavra`,
      `Formatos: ${ASPECTS.map((x) => `${x.id} (${x.hint})`).join(', ')}`,
    ].join('\n')),
  },
};

/** Executa uma ferramenta pedida pelo Claude */
export async function runMcpTool(ed: McpEditor, name: string, args: Args): Promise<McpResult> {
  const tool = TOOLS[name];
  if (!tool) return { content: [{ type: 'text', text: `Ferramenta desconhecida: ${name}` }], isError: true };
  if (!beginStep(tool.label, tool.mutates, ed.project())) {
    return { content: [{ type: 'text', text: 'O utilizador pôs a edição em pausa no VidCut. Espera que ele a retome (ou pergunta-lhe) antes de continuar.' }], isError: true };
  }
  let changed = false;
  try {
    const r = await tool.run(ed, args || {});
    changed = !!r.changed;
    const { changed: _c, ...res } = r;
    return res;
  } catch (e) {
    const msg = e instanceof ToolError ? e.message : `Erro: ${String((e as Error)?.message || e)}`;
    return { content: [{ type: 'text', text: msg }], isError: true };
  } finally {
    endStep(changed);
  }
}

export const MCP_TOOL_NAMES = Object.keys(TOOLS);
