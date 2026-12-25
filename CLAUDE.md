# VidCut — contexto para o Claude

Editor de vídeo pessoal ao estilo do CapCut (Electron + React + Remotion), do Nuno (Qwerty-PT). Projeto independente: **não tem nada a ver com a Funtasia nem com a Estrela Cromática**.

## Regras
- Tudo em **português de Portugal** (interface, mensagens, documentação, commits). Respostas ao Nuno curtas e por tópicos.
- TypeScript estrito. A **mesma composição** (`shared/VidCutComposition.tsx`) serve a pré-visualização e o export: o que se vê é o que sai.
- Tempos do projeto em **frames** à taxa do projeto; nas ferramentas MCP, em **segundos**.
- Operações de edição puras em `src/ops.ts`; aplicadas com `commit` (histórico, Cmd+Z).
- Alterações visíveis só estão feitas depois de usadas de ponta a ponta na app real (Electron em ecrã virtual), com capturas de cada estado e uma caixa vermelha no que interessa.

## Arquitetura
- `electron/` processo principal: janela, menus, IPC, render (`render.cjs`, `@remotion/renderer`), servidor de media local, análise de áudio/imagem (ffmpeg do Remotion — sem filtros `select`, `showinfo`, `ebur128`, `reverse`; usar image2pipe/rawvideo), legendas (whisper.cpp local), atualizações, proxies, projetos portáteis.
- Edição com o Claude (MCP): `mcp-server.cjs` (HTTP 127.0.0.1 + token, `mcp.json` na pasta de dados), ponte stdio `mcp-bridge.cjs` gravada como `vidcut-mcp.cjs` na pasta de dados e corrida com o executável do VidCut em `ELECTRON_RUN_AS_NODE=1`; ferramentas em `mcp-defs.cjs`, implementadas em `src/mcp-tools.ts`. Estilos em `estilos/*.md` (incluídos) e `<dados>/estilos/` (do utilizador).
- IA no computador: `ai-matting.cjs` (modelo RVM descarregado para `<dados>/modelos/`, `onnxruntime-node` só com os binários da plataforma — ver `build.*.files`): remover fundo → WebM VP9 com alfa (`MediaItem.alpha`, `Clip.bgRemoved`, `<OffthreadVideo transparent>`); seguir a pessoa → `shared/reframe.ts`. O ffmpeg do Remotion não tem muxer/demuxer rawvideo: ler com `-f image2pipe -c:v rawvideo`, escrever PNG por pipe.
- Depois de mexer na composição, refazer `npm run bundle:remotion` antes de testar exports.
- `src/` interface React; `shared/` tipos, composição, utilitários partilhados com o export.

## Versões e publicação
- Mudar `version` no `package.json` e acrescentar `## X.Y.Z` ao `NOVIDADES.md` (vai para a página da versão e para o aviso de atualização). Push para `main` → GitHub Actions compila Mac/Windows/Linux e publica.
- Atualizar também `LEIA-ME.md` (técnico) e `README.md` (página do GitHub) quando houver funcionalidades novas.
- O artefacto de comparação com a concorrência (claude.ai) é atualizado a cada versão com funcionalidades novas, backlog e marcação do que precisa de IA.

## Testar
- `npx tsc --noEmit -p .` e `npx vite build`; `npm run bundle:remotion` antes de exportar.
- App real: `xvfb-run node …` com Electron `--no-sandbox --remote-debugging-port` e CDP (cliques reais); trocar `window.confirm`.
- MCP: arrancar a app e falar com `<dados>/vidcut-mcp.cjs` por stdio (JSON-RPC por linhas).
