// Janela "Estilos de edição": ver, duplicar, criar, editar e apagar os estilos que o Claude segue.
import React, { useEffect, useMemo, useState } from 'react';
import { api, type EditStyle } from '../api';
import { closeModal, openModal } from '../modals';

const NEW_TEMPLATE = (nome: string) => `---
nome: ${nome}
descricao: Uma frase sobre o estilo
---

## Formato
- 9:16, preenchimento: cortar
- Duração: 30–60 s

## Ritmo
- Cortar pausas acima de 0,2 s
- Tirar enganos e repetições

## Zoom
- Punch-in a 115% nas frases fortes

## Legendas
- Estilo: caixa
- Cor de destaque: #F2B33D

## Texto
- Título curto no topo nos primeiros segundos

## Música
- Volume 25%, com ducking

## Instruções
Descreve aqui, com as tuas palavras, o gosto que as regras não apanham.
`;

/** Troca o nome no cabeçalho (ao duplicar) */
const withName = (texto: string, nome: string) => (/^---\r?\n[\s\S]*?nome:/.test(texto) ? texto.replace(/(^---\r?\n[\s\S]*?nome:\s*)(.*)/, `$1${nome}`) : texto);

export const StylesModal: React.FC<{ select?: string }> = ({ select }) => {
  const [list, setList] = useState<EditStyle[]>([]);
  const [cur, setCur] = useState<string | null>(select ?? null);
  const [draft, setDraft] = useState('');
  const [isNew, setIsNew] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [fromEx, setFromEx] = useState<{ nome: string; files: string[] } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async (pick?: string) => {
    const l = await api().stylesList();
    setList(l);
    const id = pick ?? cur ?? l[0]?.id ?? null;
    const s = l.find((x) => x.id === id) ?? l[0];
    if (s) { setCur(s.id); setDraft(s.texto); setIsNew(false); }
  };
  useEffect(() => {
    void load(select);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const style = useMemo(() => list.find((s) => s.id === cur) ?? null, [list, cur]);
  const editable = isNew || (style && !style.builtin);
  const dirty = isNew || (style ? draft !== style.texto : false);

  const exPrompt = fromEx ? `Cria no VidCut um estilo de edição chamado "${fromEx.nome.trim() || 'O meu estilo'}" a partir ${fromEx.files.length === 1 ? 'deste vídeo de exemplo' : `destes ${fromEx.files.length} vídeos de exemplo`}:\n${fromEx.files.map((f) => `- ${f}`).join('\n')}\nUsa analisar_exemplo em cada um, vê o que têm em comum (ritmo, pausas, legendas, zooms, textos, música, formato) e grava o estilo com guardar_estilo.` : '';
  const pickVideos = async () => { const f = await api().pickVideos(); if (f.length && fromEx) setFromEx({ ...fromEx, files: [...new Set([...fromEx.files, ...f])].slice(0, 5) }); };
  const pick = (s: EditStyle) => { setFromEx(null); setCur(s.id); setDraft(s.texto); setIsNew(false); setMsg(null); setAskDelete(false); };
  const save = async () => {
    const r = await api().stylesSave(style?.nome || 'Novo estilo', draft);
    if ('error' in r) { setMsg({ ok: false, text: r.error }); return; }
    // mudou o nome no cabeçalho: o ficheiro antigo sai
    if (!isNew && style && !style.builtin && r.id !== style.id) await api().stylesRemove(style.id);
    setMsg({ ok: true, text: `"${r.nome}" guardado.` });
    await load(r.id);
  };
  const duplicate = () => {
    if (!style) return;
    const nome = style.builtin ? `${style.nome} (meu)` : `${style.nome} (cópia)`;
    setDraft(withName(style.texto, nome));
    setIsNew(true);
    setCur(null);
    setMsg({ ok: true, text: 'Cópia pronta para editar — carrega em Guardar.' });
  };
  const create = () => { setFromEx(null); setDraft(NEW_TEMPLATE('O meu estilo')); setIsNew(true); setCur(null); setMsg(null); };
  const remove = async () => {
    if (!style || style.builtin) return;
    await api().stylesRemove(style.id);
    setAskDelete(false);
    setMsg({ ok: true, text: style.substitui ? 'Apagado: volta a valer o estilo incluído.' : 'Estilo apagado.' });
    setCur(null);
    await load();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
      <div className="modal styles-modal" role="dialog" aria-modal="true" aria-labelledby="styles-title">
        <h3 id="styles-title">Estilos de edição</h3>
        <p className="hint">Regras que o Claude segue quando lhe pedes um estilo ("edita no estilo Reel dinâmico"). Escreve como explicarias a um editor: formato, ritmo, zoom, legendas, música e, em Instruções, o teu gosto.</p>
        <div className="styles-body">
          <div className="styles-list" role="listbox" aria-label="Estilos">
            {list.map((s) => (
              <button key={s.id} role="option" aria-selected={!isNew && !fromEx && s.id === cur} className={`styles-item${!isNew && !fromEx && s.id === cur ? ' on' : ''}`} onClick={() => pick(s)}>
                <b>{s.nome}</b>
                <small>{s.builtin ? 'Incluído' : s.substitui ? 'Teu (substitui o incluído)' : 'Teu'}</small>
              </button>
            ))}
            {isNew && <div className="styles-item on"><b>Novo estilo</b><small>Por guardar</small></div>}
            <button className="btn block" onClick={create}>+ Novo estilo</button>
            <button className="btn block" onClick={() => { setFromEx({ nome: 'O meu estilo', files: [] }); setIsNew(false); setMsg(null); }} title="O Claude vê vídeos de que gostas e escreve um estilo parecido">+ A partir de vídeos de exemplo</button>
          </div>
          {fromEx ? (
            <div className="styles-edit styles-ex">
              <p className="hint">Escolhe 1 a 5 vídeos de que gostas (do mesmo tipo: por exemplo, três reels). O Claude mede o ritmo dos cortes, as pausas, a música e o formato, vê imagens das legendas, textos e zooms, e escreve um estilo parecido para reveres aqui.</p>
              <label className="field"><span className="field-label">Nome do estilo</span>
                <input type="text" value={fromEx.nome} onChange={(e) => setFromEx({ ...fromEx, nome: e.target.value })} /></label>
              <div className="field">
                <span className="field-label">Vídeos de exemplo</span>
                {fromEx.files.length ? (
                  <ul className="ex-files">{fromEx.files.map((f) => <li key={f}><span title={f}>{f.split(/[\\/]/).pop()}</span><button className="btn small ghost" onClick={() => setFromEx({ ...fromEx, files: fromEx.files.filter((x) => x !== f) })} aria-label="Tirar">✕</button></li>)}</ul>
                ) : <p className="hint">Ainda nenhum.</p>}
                <button className="btn" onClick={pickVideos} disabled={fromEx.files.length >= 5}>Escolher vídeos…</button>
              </div>
              {fromEx.files.length > 0 && (
                <div className="field">
                  <span className="field-label">Pede ao Claude (com o VidCut ligado — botão Claude na barra de cima)</span>
                  <textarea readOnly value={exPrompt} className="readonly ex-prompt" aria-label="Pedido para o Claude" />
                  <button className="btn primary" onClick={() => { navigator.clipboard.writeText(exPrompt).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }}>{copied ? 'Copiado ✓' : 'Copiar pedido'}</button>
                  <p className="hint">Quando o Claude acabar, o estilo aparece nesta lista como "Teu".</p>
                </div>
              )}
            </div>
          ) : (
          <div className="styles-edit">
            <textarea
              value={draft} onChange={(e) => setDraft(e.target.value)} readOnly={!editable} spellCheck={false}
              aria-label="Regras do estilo" className={editable ? '' : 'readonly'}
            />
            {!editable && style?.builtin && <p className="hint">Estilo incluído na app: duplica-o para o afinar ao teu gosto (a tua versão passa a ser a usada).</p>}
            {msg && <p className={msg.ok ? 'hint ok' : 'error-box'}>{msg.text}</p>}
          </div>
          )}
        </div>
        <div className="modal-actions">
          {askDelete ? (
            <>
              <span className="claude-ask">Apagar "{style?.nome}"?</span>
              <button className="btn" onClick={() => setAskDelete(false)}>Não</button>
              <button className="btn danger" onClick={remove}>Apagar</button>
            </>
          ) : (
            <>
              <button className="btn ghost" onClick={() => openModal({ kind: 'claude' })}>← Edição com o Claude</button>
              <span className="spacer" />
              {!fromEx && style && !isNew && <button className="btn" onClick={duplicate}>Duplicar</button>}
              {!fromEx && style && !style.builtin && !isNew && <button className="btn" onClick={() => setAskDelete(true)}>Apagar</button>}
              {!fromEx && editable && <button className="btn primary" onClick={save} disabled={!dirty}>Guardar</button>}
              <button className="btn" onClick={closeModal}>Fechar</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
