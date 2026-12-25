// Janela "Edição automática com o Claude": ligar ao Claude Desktop / Claude Code e exemplos de pedidos.
import React, { useEffect, useState } from 'react';
import { api, type EditStyle, type McpStatus } from '../api';
import { closeModal, openModal } from '../modals';
import { Icon } from './Icon';

const EXAMPLES = [
  'Edita o vídeo aberto no VidCut no estilo Reel dinâmico.',
  'No VidCut, corta as pausas e os enganos do vídeo e põe legendas.',
  'Escolhe o melhor minuto do vídeo aberto no VidCut e faz um short vertical.',
];

const CopyBtn: React.FC<{ text: string; label?: string }> = ({ text, label = 'Copiar' }) => {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn" onClick={() => { navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {}); }}>
      {ok ? 'Copiado ✓' : label}
    </button>
  );
};

export const ClaudeModal: React.FC = () => {
  const [st, setSt] = useState<McpStatus | null>(null);
  const [styles, setStyles] = useState<EditStyle[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const refresh = () => { api().mcpStatus().then(setSt).catch(() => {}); };
  useEffect(() => {
    refresh();
    api().stylesList().then(setStyles).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeModal(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const addDesktop = async () => {
    const r = await api().mcpAddDesktop();
    if ('error' in r) setMsg({ ok: false, text: r.error });
    else setMsg({ ok: true, text: 'Feito. Fecha o Claude Desktop por completo (Sair) e volta a abri-lo: o VidCut aparece nas ferramentas.' });
    refresh();
  };

  const d = st?.desktop;
  const linux = st?.platform === 'linux';
  const desktopState = !d ? '' : d.current ? 'Ligado ✓' : d.configured ? 'Ligado a outra cópia do VidCut — atualiza a ligação' : d.claudeInstalled ? 'Ainda não ligado' : 'Claude Desktop não encontrado neste computador';

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
      <div className="modal claude-modal" role="dialog" aria-modal="true" aria-labelledby="claude-title">
        <h3 id="claude-title"><Icon name="sparkle" size={18} /> Edição automática com o Claude</h3>
        <p className="hint">Pedes ao Claude, com as tuas palavras ou com um estilo, e ele edita o projeto aberto no VidCut: corta, monta, põe legendas, zooms e música. Vês tudo a acontecer na timeline e podes desfazer qualquer passo. Usa a tua conta do Claude — não precisas de chave da API.</p>

        <section className="claude-step">
          <h4><span className="num">1</span> Liga o VidCut ao Claude <small>(só uma vez)</small></h4>
          {!st?.running && st && <p className="error-box">O servidor do VidCut para o Claude não arrancou. Fecha e volta a abrir o VidCut.</p>}
          <div className="claude-cards">
            <div className="claude-card">
              <b>Claude Desktop</b>
              <span className="claude-state" data-ok={d?.current || undefined}>{linux ? 'Não há Claude Desktop para Linux — usa o Claude Code' : desktopState}</span>
              {!linux && (
                <button className="btn primary" onClick={addDesktop} disabled={!st?.running}>
                  {d?.configured ? 'Atualizar a ligação' : 'Ligar ao Claude Desktop'}
                </button>
              )}
              {msg && <p className={msg.ok ? 'hint ok' : 'error-box'}>{msg.text}</p>}
            </div>
            <div className="claude-card">
              <b>Claude Code</b>
              <span className="claude-state">Corre este comando num terminal:</span>
              <code className="claude-cmd">{st?.command || '…'}</code>
              {st?.command && <CopyBtn text={st.command} label="Copiar comando" />}
            </div>
          </div>
          {st?.portable && <p className="hint">Estás a usar a versão portátil: se mudares o VidCut de sítio, volta aqui e liga outra vez.</p>}
        </section>

        <section className="claude-step">
          <h4><span className="num">2</span> Pede ao Claude</h4>
          <p className="hint">Com o VidCut aberto (se estiver fechado, o Claude abre-o), escreve no Claude, por exemplo:</p>
          <ul className="claude-examples">
            {EXAMPLES.map((e) => <li key={e}><span>“{e}”</span><CopyBtn text={e} /></li>)}
          </ul>
        </section>

        <section className="claude-step">
          <h4><span className="num">3</span> Estilos</h4>
          <p className="hint">Regras de edição que o Claude segue quando lhe pedes um estilo. Podes afinar os incluídos ou criar os teus.</p>
          <div className="claude-styles">
            {styles.map((s) => <button key={s.id} className="chip" onClick={() => openModal({ kind: 'styles', select: s.id })} title={s.descricao}>{s.nome}</button>)}
          </div>
        </section>

        <div className="modal-actions">
          <button className="btn" onClick={() => openModal({ kind: 'styles' })}>Gerir estilos…</button>
          <button className="btn primary" onClick={closeModal}>Fechar</button>
        </div>
      </div>
    </div>
  );
};
