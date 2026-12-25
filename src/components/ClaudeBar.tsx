// Barra "O Claude está a editar…": passo atual, repor como estava antes, pausar.
import React, { useEffect, useState } from 'react';
import { useEditor } from '../editor-context';
import { clearBefore, closeBar, isBusy, setPaused, useClaudeSession } from '../claude-session';
import { Icon } from './Icon';

export const ClaudeBar: React.FC = () => {
  const s = useClaudeSession();
  const { commit, notify } = useEditor();
  const [confirm, setConfirm] = useState(false);
  const [, tick] = useState(0);
  // volta a desenhar de vez em quando: "a editar" passa a "editou" quando o Claude acaba
  useEffect(() => { if (!s.active) return; const t = setInterval(() => tick((n) => n + 1), 3000); return () => clearInterval(t); }, [s.active]);
  if (!s.active && !s.paused) return null;
  const busy = isBusy(s);

  const restore = () => {
    if (!s.before) return;
    const snap = s.before;
    commit(() => ({ project: snap, select: [] }));
    clearBefore();
    setConfirm(false);
    notify('Projeto reposto como estava antes do Claude. Se mudares de ideias: Cmd+Z.');
  };

  return (
    <div className={`claude-bar${busy ? ' working' : ''}${s.paused ? ' paused' : ''}`} role="status" aria-live="polite">
      <span className="claude-dot" aria-hidden><Icon name="sparkle" size={15} /></span>
      <div className="claude-text" title={s.step}>
        <b>{s.paused ? 'Claude em pausa' : busy ? 'O Claude está a editar…' : 'O Claude editou'}</b>
        <span>{s.paused ? 'não mexe no projeto até retomares' : s.step}{!s.paused && s.edits > 0 ? ` · ${s.edits} ${s.edits === 1 ? 'alteração' : 'alterações'}` : ''}</span>
      </div>
      {confirm ? (
        <>
          <span className="claude-ask">Repor tudo como estava antes?</span>
          <button className="btn small" onClick={() => setConfirm(false)}>Não</button>
          <button className="btn small primary" onClick={restore}>Repor</button>
        </>
      ) : (
        <>
          {s.before && s.edits > 0 && (
            <button className="btn small" onClick={() => setConfirm(true)} title="Volta ao projeto como estava antes da primeira alteração do Claude (dá para desfazer com Cmd+Z)">
              <Icon name="undo" size={13} /> Repor como estava antes
            </button>
          )}
          <button className="btn small" onClick={() => setPaused(!s.paused)} title={s.paused ? 'Deixar o Claude continuar' : 'Impede o Claude de fazer mais alterações'}>
            {s.paused ? <><Icon name="play" size={13} /> Retomar</> : <><Icon name="pause" size={13} /> Pausar</>}
          </button>
          {!busy && !s.paused && <button className="btn small ghost icon" onClick={closeBar} title="Esconder" aria-label="Esconder"><Icon name="close" size={14} /></button>}
        </>
      )}
    </div>
  );
};
