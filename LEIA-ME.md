# VidCut

Editor de vídeo e áudio para uso pessoal, ao estilo CapCut, feito com **Electron + React + Remotion**. Corre em Windows, macOS e Linux.

Estado: **fase 1 concluída** (base do editor). Ver o plano no fim.

## O que já faz

- Importar vídeo (MP4, MOV, WebM, MKV), áudio (MP3, WAV, M4A, AAC, OGG, FLAC) e imagens (PNG, JPG, WebP, GIF), pelo botão ou a arrastar ficheiros do sistema
- Timeline multi-pista (vídeo e áudio), pistas de vídeo de cima ficam por cima da imagem
- Mover clips (também entre pistas do mesmo tipo), aparar pelas pontas, dividir, apagar
- Três tipos de divisão, como no CapCut: dividir (`S`), dividir e eliminar à esquerda (`Q`) e dividir e eliminar à direita (`W`). Nos dois últimos, o espaço que fica é fechado (os clips seguintes da mesma pista encostam)
- Cabeça de leitura arrastável: pela pega no topo (na régua) ou agarrando a própria linha em qualquer ponto (o cursor muda ao passar por cima)
- **Seleção múltipla**: arrastar numa zona vazia da timeline desenha um retângulo que seleciona os clips que toca (`Shift`/`Cmd` para juntar à seleção); `Cmd+A` seleciona tudo. Arrastar um dos clips selecionados move o grupo todo (cada um na sua pista, sem saltar por cima de outros)
- **Copiar / cortar / colar / duplicar**: `Cmd+C`, `Cmd+X`, `Cmd+V` (cola na cabeça de leitura, mantendo as posições relativas; se não houver espaço cria pistas novas), `Cmd+D` (duplica logo a seguir). Num campo de texto, estes atalhos funcionam no texto
- **Apagar e fechar espaço** (ripple): `Shift+Delete` ou botão direito → "Apagar e fechar espaço"; os clips seguintes da mesma pista encostam
- **Forma de onda real** nos clips de áudio e numa faixa por baixo dos vídeos com som (calculada com o ffmpeg, guardada em cache)
- Íman: encaixa nas pontas de outros clips e na cabeça de leitura
- Magnet ao largar media: o clip cola-se ao fim do clip anterior nessa pista (ou ao início, se a pista estiver vazia). Com o íman desligado, fica onde o largaste
- Zoom da timeline até ao frame (cerca de 0,3 s visíveis; a régua passa a mostrar frames): arrastar as pontas da barra de navegação (por baixo das pistas), pinça no trackpad, `Ctrl`/`Cmd` + roda, slider, `+` / `-` / `0`
- Barra de navegação: arrastar o meio para andar na timeline, clicar fora para saltar
- **Separar áudio** de um clip de vídeo (botão direito no clip, ou no painel da direita): o som passa para uma pista de áudio, alinhado ao frame, e pode ser movido, cortado e ter volume e fades próprios. "Voltar a juntar o áudio" desfaz a separação
- Fade in / fade out por clip: no vídeo afeta imagem e som, no áudio afeta o volume. Ajusta-se no painel ou a arrastar as bolinhas no canto superior de cada clip (esquerda: fade in, direita: fade out)
- **Transições** entre clips encostados na mesma pista de vídeo: passa o rato na junção e carrega no **+**. Tipos: Dissolver, Fundido a preto, Deslizar, Empurrar, Cortina, Zoom, Desfocar, Flash, Glitch, Círculo, Losango, Persianas e Chicote (whip pan); Deslizar, Empurrar, Cortina, Persianas e Chicote têm direção (← → ↑ ↓). O Glitch é determinístico (pré-visualização = export). Duração com presets IBM (Rápida 240 ms, Média 400 ms, Lenta 700 ms, 1 s) e curva IBM expressiva. A transição fica centrada no corte; se um clip não tiver imagem extra para lá do corte, o primeiro/último frame fica parado durante a transição. Seleciona o bloco da transição para mudar ou apagar (`Delete`)
- Volume por clip (0–200 %, até 400 % ao normalizar), silenciar e esconder pistas
- **Enquadramento** de vídeos e imagens: posição, escala, rotação (com ±90°), espelhar, ajuste (caber inteiro / preencher), opacidade e recorte. Na pré-visualização, o clip selecionado mostra uma caixa: arrastar para mover (encaixa no centro e nos terços), cantos para redimensionar, pega de cima para rodar (`Shift`: de 15 em 15°). Disposições rápidas: inteiro, preencher, metades (esquerda/direita/cima/baixo, para ecrã dividido) e picture-in-picture nos 4 cantos
- **Velocidade** de vídeos e áudio (0,25× a 4×, slider ou 0,5× / 1× / 1,5× / 2× / 3×): mantém o mesmo excerto, o clip encolhe/estica e os clips seguintes da pista acompanham. Na timeline aparece "2×"
- **Cor e efeitos** (vídeo e imagem): brilho, contraste, saturação, temperatura (frio ↔ quente), desfocar, vinheta e sépia, com filtros prontos (Vívido, Quente, Frio, P&B, Sépia, Desbotado, Cinema, Vintage)
- Painel dos clips de vídeo/imagem organizado em separadores: Básico, Enquadrar, Cor, Animação
- **Keyframes** (vídeo, imagem e texto): animar posição, escala, rotação e opacidade ao longo do tempo. No separador Enquadrar (ou na posição do texto): "Adicionar keyframe" guarda os valores no frame atual; depois, ao mudar a posição/escala/rotação/opacidade noutro frame (no painel ou a arrastar na pré-visualização), o keyframe é criado sozinho. Curva por keyframe: Produtiva, Expressiva (IBM), Linear ou Parar. Setas para saltar entre keyframes; na timeline os keyframes aparecem como losangos (clicar salta, arrastar move). Os keyframes acompanham o conteúdo ao aparar, dividir e mudar a velocidade
- **Modelos programáticos (Remotion)**: aba **Modelos** no painel da esquerda, com pré-visualização ao passar o rato. Arrastar para a timeline ou duplo clique (entra numa pista de vídeo livre, ou numa nova no topo). Ao selecionar, o separador **Modelo** mostra os campos do modelo (gerados automaticamente); os modelos também aceitam enquadramento, cor, animação e keyframes. Incluídos (39): Título cinema, Título em duas linhas, Tipografia cinética, Letreiro néon, Citação, Capítulo, Oráculo (nome), Oráculo moderno, Localização, Lembrete subscrever, Segue-me, Sondagem, Conversa, Notificação, Telemóvel, Portátil, Janela de browser, Revelação de logótipo, Contagem decrescente, Contador de número, Gráfico de barras, Gráfico circular, Linha do tempo, Antes e depois, Lista de pontos, Passo-a-passo, Slide com tópicos, Pergunta e resposta, Foco (spotlight), Contagem até uma data, Convite, Programa, Fundo gradiente, Formas a flutuar, Grelha em movimento, Confetes e brilhos, Cartão final, Cartão final com QR, Créditos finais. Os modelos novos adaptam-se a projetos verticais (9:16). **Temas** (Escuro, Claro, Vivo, Elegante, Néon, Suave) na galeria e no separador Modelo: trocam cores e letra de uma vez. Vários são adaptados dos templates MIT de [reactvideoeditor/remotion-templates](https://github.com/reactvideoeditor/remotion-templates), reescritos com parâmetros, tamanhos relativos ao quadro e curvas IBM
- **Criar modelos próprios**: junta um ficheiro `.tsx` à pasta `modelos/` (guia e exemplo em `modelos/_LEIA-ME.md`). Em `npm run dev` aparece logo na app; o índice `modelos/index.ts` é gerado sozinho. Na app instalada é preciso voltar a gerar o instalador
- **Texto**: botão "Texto" na barra da timeline (ou tecla `T`) cria um texto de 3 s na cabeça de leitura, numa pista de texto por cima de tudo. Edita-se no painel da direita: texto (várias linhas), fonte IBM Plex (Sans, Serif, Mono, embutidas), peso, tamanho, cor, alinhamento, posição (grelha de 9 posições, sliders ou **arrastar na pré-visualização** com encaixe no centro e nos terços), largura máxima, caixa de fundo (cor e opacidade) e sombra
- **Animações de entrada e saída** (texto, imagens e vídeos): Aparecer, Subir, Descer, Da direita, Da esquerda, Escala, Revelar e, só no texto, Máquina de escrever, Palavra a palavra e Linha a linha (com desfasamento entre partes). Curva IBM Produtiva ou Expressiva e duração com presets IBM. Por defeito o texto entra a subir (Expressiva, 400 ms) e sai a desaparecer (Produtiva, 240 ms)
- Desfazer / refazer (arrastar um clip ou um slider conta como um só passo)
- Projeto: resolução (16:9, 4K, 9:16, 1:1, 4:5, 720p), fps (24, 25, 30, 50, 60 — nunca abaixo de 24, regra IBM), cor de fundo
- Guardar e abrir projetos `.vidcut` (JSON), gravação automática contínua
- Exportar (`Ctrl+E`) com diálogo de opções, barra de progresso e cancelar:
  - Formato: MP4 (H.264), HEVC (H.265, ~40% mais leve, abre no QuickTime), WebM (VP9), ProRes 422 HQ (.mov, para outro editor), GIF, MP3, WAV
  - Resolução: projeto, 4K, 2K, 1080p, 720p, 480p (lado menor; serve para vertical e horizontal)
  - Qualidade Alta/Média/Leve (CRF e bitrate de áudio; no GIF escolhe os fps)
  - Fotogramas: os do projeto ou 24/25/30/50/60
  - O que exportar: tudo, os clips selecionados, ou um intervalo de/até
  - Incluir áudio sim/não; resumo com dimensões, duração e tamanho estimado
  - As últimas opções ficam lembradas

- **Animações Lottie** (separador Animações): pack de 18 animações originais com curvas IBM (ícones, celebração, social, desenhado à mão, interface), miniaturas que tocam ao passar o rato, duplo clique ou arrastar para a timeline. "As minhas": importar `.json` e `.lottie` (botão ou arrastar), fica guardado na pasta de dados da app; atalhos para LottieFiles, Lordicon, IconScout e useAnimations. Na timeline comportam-se como imagens (enquadrar, cor, keyframes, transições), com loop e velocidade. Arrastar para o ecrã de pré-visualização (ou duplo clique) põe-nas na agulha, numa pista de vídeo livre por cima do que já se vê (ou numa nova); entram a 45% do tamanho e editam-se com o rato no ecrã: arrastar, cantos ou roda do rato para o tamanho, pega para rodar. Os dados ficam **dentro do ficheiro do projeto** (abre noutro computador sem a biblioteca); ao guardar, as que já não se usam são removidas. Pack gerado por `scripts/gen-lotties.py`

- **Edição automática com o Claude (MCP):** o VidCut tem um servidor local (127.0.0.1, porta aleatória, token em `mcp.json` na pasta de dados, só legível pelo utilizador) e grava na pasta de dados a ponte `vidcut-mcp.cjs` (MCP por stdio, sem dependências). O Claude Desktop/Claude Code corre a ponte com o próprio executável do VidCut em modo Node (`ELECTRON_RUN_AS_NODE=1`); se o VidCut estiver fechado, a ponte abre-o. Botão **Claude** → "Ligar ao Claude Desktop" junta a entrada `vidcut` ao `claude_desktop_config.json` (guarda cópia `.antes-do-vidcut`); para o Claude Code mostra o comando `claude mcp add`. 22 ferramentas (`electron/mcp-defs.cjs`): estado do projeto, estilos, importar, transcrever (com tempos por palavra; tarefas longas respondem "ainda a decorrer" e o Claude volta a chamar), analisar (silêncios, cenas, batidas, volume), ver imagens (JPEG), montar sequência (excertos da fonte → pista principal), cortar silêncios, legendas, textos, música da biblioteca com ducking, zoom (corte ou suave, com keyframes), formato, normalizar, transições, efeitos, apagar, desfazer, catálogo. As chamadas correm na interface (`src/mcp-tools.ts`) com `commit`, por isso tudo aparece na timeline e se desfaz com Cmd+Z. Barra "O Claude está a editar…" com o passo atual, **Repor como estava antes** (cópia do projeto antes da primeira alteração da sessão) e **Pausar**
- **IA no computador (remover fundo e seguir a pessoa):** modelo Robust Video Matting (MobileNetV3, ~15 MB, licença GPL-3.0 do modelo — não vem com a app: é descarregado na 1.ª utilização do GitHub do autor para `<dados>/modelos/`) a correr com `onnxruntime-node` no processo principal (CPU, vários núcleos; só os binários da plataforma vão no instalador). **Remover fundo** (`electron/ai-matting.cjs`): lê o excerto do clip em rgb24 (até 1920 px no lado maior, `downsample_ratio` 480/lado maior), recorta fotograma a fotograma (o RVM é recorrente) e escreve PNG RGBA para o ffmpeg → WebM VP9 com alfa (`yuva420p`) + som Opus, em `<dados>/sem-fundo/` (cache por ficheiro e excerto). O clip passa a usar essa media (`alpha: true`) e guarda `bgRemoved {mediaId, offset}`: repor = media original com `trimStart + offset` (funciona depois de aparar/dividir). Na composição, media com alfa usa `<OffthreadVideo transparent>` (export com transparência); sem proxies para estes ficheiros. **Seguir a pessoa** (`shared/reframe.ts`): amostras a 6 fps em 512 px → centro de massa da pessoa (mais peso na cabeça e ombros) → mediana → "câmara virtual" com zona morta (12% da largura visível), movimentos de 0,5 s que antecipam onde a pessoa vai estar → keyframes de posição (x) com o vídeo em "preencher"
- **Estilos a partir de exemplos:** ferramenta MCP `analisar_exemplo` (ficheiro qualquer, sem importar): duração, formato, cortes (`detectScenes`: nº, duração média/mediana dos planos, % abaixo de 1 s), voz e pausas (envelope de energia), BPM e % de cortes na batida, LUFS, e 2–12 imagens (espalhadas e logo a seguir a cortes). Na janela de estilos, "A partir de vídeos de exemplo" escolhe os vídeos e prepara o pedido para o Claude, que escreve o estilo com `guardar_estilo` (um estilo com o mesmo nome de um incluído substitui-o)
- **Estilos de edição:** Markdown com cabeçalho (`nome`, `descricao`) e secções (Formato, Ritmo, Zoom, Legendas, Texto, Música, Instruções). Incluídos em `estilos/`; os do utilizador na pasta de dados (`estilos/`), com o mesmo nome substituem o incluído. Ajuda → Estilos de edição (duplicar, criar, editar, apagar)
- **Legendas automáticas (locais):** seleciona um clip com fala → **Gerar legendas** (painel ou botão direito) e escolhe "Só este clip" ou "Vídeo todo"; sem nada selecionado, **Gerar legendas do vídeo** no painel do projeto; com vários clips selecionados, legenda esses. Vídeos com muitos cortes: cada ficheiro é transcrito uma vez e as palavras são distribuídas pelos pedaços (respeita velocidade e cortes). Transcrição no próprio computador com o Whisper (whisper.cpp 1.5.5 via `@remotion/install-whisper-cpp`): na 1.ª vez prepara o motor (1–3 min; no Mac precisa das ferramentas da Apple — `xcode-select --install`) e descarrega o modelo escolhido (Rápido ~140 MB / Equilibrado ~470 MB / Preciso ~1,5 GB), tudo na pasta de dados da app. Cria uma pista **Legendas** com frases curtas e tempo por palavra. Estilos: Clássico (frase com fundo), Karaoke (palavra dita colorida), Caixa (palavra atual com caixa de cor, estilo Reels) e Palavra (uma de cada vez, grande). Editar o texto mantém os tempos se o nº de palavras for igual; dividir/aparar reparte as palavras. "Aplicar este aspeto a todas"; **Ficheiro → Importar/Exportar legendas (.srt)**. No export vídeo ficam queimadas na imagem

- **Pré-visualização no ecrã principal:** numa transição, passar o rato mostra-a entre os teus dois clips (em loop, ±0,5 s à volta do corte) e clicar aplica e continua a mostrar; nos modelos e animações, um clique mostra-os por cima do vídeo na cabeça de leitura (duplo clique adiciona). Etiqueta "Pré-visualização" no ecrã; Esc, espaço, clique fora ou qualquer edição termina e a cabeça de leitura volta onde estava. Fica fora do histórico (não é uma edição)

- **Formato do projeto sem começar de novo:** botão de proporção por baixo do ecrã (16:9, 9:16, 1:1, 4:5, 4:3, 21:9, Personalizado — mantém o lado menor, ex.: 1080) e janela **Definições do projeto** (nome, formato em cartões, qualidade 720p–4K, fps, cor de fundo), aberta pelo nome do projeto no topo, por Ficheiro → Definições do projeto (Cmd+,) ou pelo botão "Modificar…" no painel Projeto. Tudo num só passo, desfazível

- **Zoom pela régua do tempo:** clicar move a agulha, arrastar ↔ faz scrub, arrastar ↕ aproxima (para cima) ou afasta (para baixo) centrado no ponto clicado, duplo clique ajusta ao projeto. Cursor de relógio com setas na régua e lupa durante o zoom

- **Congelar fotograma:** botão ❄ na barra da timeline (ou botão direito num clip de vídeo → Congelar fotograma). Extrai o fotograma da agulha (ffmpeg, PNG em `fotogramas/` na pasta de dados da app), divide o clip e mete a imagem 3 s a seguir, com o mesmo enquadramento, cor e fundo desfocado; o resto da pista anda para a frente
- **Gravar narração:** botão do microfone na barra da timeline. Mostra o nível do microfone, "Silenciar o projeto" (por defeito ligado, para não gravar o som do vídeo), conta 3 s e grava com o vídeo a tocar desde a agulha; Espaço ou Parar termina, Esc cancela. A gravação fica em `gravacoes/` na pasta de dados (WAV mono 48 kHz) e entra numa pista de áudio livre exatamente onde começou (ou numa nova). No Mac, a primeira vez pede acesso ao microfone
- **Fundo desfocado:** em Enquadrar, "Fundo desfocado" com intensidade — o próprio vídeo/imagem a encher o quadro, ampliado e desfocado, por baixo do clip (com "Caber inteiro"). Igual na pré-visualização e no export
- **Contorno e brilho no texto:** cor e espessura do contorno (por fora das letras) e cor e intensidade do brilho; somam-se à sombra e funcionam nas legendas
- **Fontes próprias:** no texto, Fonte → "Mais fontes…" (ou a lupa): lista as fontes do computador com pesquisa pelo nome, pré-visualização e todas as variantes (Bold, Italic…), ou "Importar ficheiro…" (.ttf .otf .woff .woff2). A fonte fica **embutida no projeto** (funciona no export e noutro computador; máx. 8 MB por fonte; ao guardar saem as que já não se usam). Variantes dentro de coleções `.ttc` do Mac são separadas automaticamente
- **Guias das redes (zonas seguras):** botão "Guias" por baixo do ecrã: TikTok, Instagram Reels, YouTube Shorts (zonas tapadas pela interface, botões e descrição) ou margens de título (90/80%). Só na pré-visualização

- **Biblioteca de efeitos:** separador **Efeitos** no painel da esquerda, 20 efeitos com miniaturas que animam ao passar o rato: Movimento (Tremor, Câmara na mão, Pulsar, Batida, Zoom lento, Balançar), Luz (Brilho suave, Fugas de luz, Reflexo a passar, Arco-íris, Estroboscópio), Retro (VHS, Película antiga, Glitch, Duotone), Partículas (Neve, Brilhos, Bokeh) e Distorção (Ondulação, Foco a pulsar). Clique mostra o efeito no clip selecionado (ou no de cima na agulha) no ecrã principal; duplo clique, arrastar para um clip na timeline ou largar no ecrã aplica. Vários efeitos por clip (vídeo, imagem, modelo, animação), cada um com intensidade, no separador **Cor · Fx**; na timeline os clips com efeitos têm a etiqueta "fx". Os efeitos são funções do tempo (sem aleatório ao vivo): a pré-visualização é igual ao export
- **Gravar ecrã e câmara:** botão Gravar no separador Media. Escolhe o ecrã inteiro ou uma janela (miniaturas), liga a câmara (pré-visualização ao vivo, escolha da câmara) e o microfone (medidor de nível); no Windows também o som do computador. Conta 3 s e grava; com "Esconder o VidCut a gravar" a janela minimiza e fica uma barrinha com o tempo e **Parar** por cima de tudo (não aparece na gravação) — ou o atalho ⌘⇧2 / Ctrl+Shift+2. Grava ficheiros separados (ecrã com o som do microfone; câmara sem som) em `gravacoes/` na pasta de dados e põe-nos na agulha: o ecrã numa pista por cima do que lá estiver e a câmara numa pista nova, no canto inferior direito. No Mac, a primeira vez é preciso autorizar a Gravação de ecrã (e a câmara) nas Definições do Sistema e voltar a abrir a app; como a app não tem certificado da Apple, depois de uma atualização o Mac pode voltar a pedir esta autorização

- **Normalizar volume:** botão "Normalizar" no volume do clip, botão direito → "Normalizar volume", ou vários clips selecionados → "Normalizar volume". Mede a sonoridade do excerto usado (EBU R128, filtro loudnorm do ffmpeg) e acerta o volume para −14 LUFS — o nível do YouTube, Instagram e TikTok — sem deixar o pico passar de −1 dB. Com vários clips ficam todos com volume parecido
- **Keyframes de volume:** com um clip com som selecionado aparece uma linha amarela por cima (100% a meio): arrastá-la para cima/baixo muda o volume; duplo clique cria um ponto; os pontos arrastam-se (tempo e volume) e duplo clique apaga. No painel: "Keyframe de volume" / "Ponto na agulha", e com pontos o slider mexe no volume do ponto da agulha (como no CapCut). Interpolação linear; os pontos acompanham ao dividir, aparar, mudar velocidade e separar o áudio. Na timeline aparece "◆ vol"
- **Música e efeitos sonoros:** separador **Áudio**: 10 músicas (lo-fi, pop, empresa, ambiente, hip-hop, eletrónica, épico, acústica, suspense, funk; 54–75 s) e 23 efeitos (whoosh, riser, impacto, glitch, pop, bolhas, clique, ding, notificação, sucesso, erro, moeda, caixa registadora, zap, teclado, fotografia, tique-taque, coração, ta-dá, aplausos, ba-dum-tss). Ouvir com ▶, duplo clique ou arrastar para a timeline, pesquisa por nome/estilo. Tudo sintetizado de raiz para o VidCut (`scripts/gerar-sons.py`), livre de direitos, também para uso comercial. Ao usar, o som é copiado para `sons/` na pasta de dados; as músicas já trazem o andamento e as batidas exatas
- **Cortes ao ritmo da música:** botão direito num clip com som → "Detetar batidas" (ou no painel, secção Ritmo). Encontra o andamento e as batidas (força dos ataques por bandas → autocorrelação → programação dinâmica), em cache. As batidas aparecem como tracejado no clip e o íman encaixa nelas. "Encaixar clips no ritmo" (cada batida, 2 batidas ou compasso) põe os clips de vídeo/imagem seguidos, cada um a começar numa batida — os selecionados ou, sem seleção, os da pista com mais vídeos; vídeos curtos acabam na batida mais distante que alcançam. "Cortar nas batidas" divide os clips de vídeo selecionados em cada batida
- **Deteção de cenas:** num clip de vídeo, "Dividir nas mudanças de cena" (painel ou botão direito): procura os cortes dentro do vídeo (diferença de imagem e de histograma, fotograma a fotograma) e divide o clip em cada um. Ideal para vídeos já montados ou gravações longas
- **Stickers e emojis:** separador **Stickers**: 23 stickers desenhados para o VidCut (balões de fala e pensamento, explosão "NOVO!", etiqueta, carimbo, faixa, setas e círculos desenhados à mão, sublinhado, visto, cruz, raio, brilhos, Subscrever, Gosto, Em direto, Segue-me, cursor, corações, estrelas, exclamação, "Uau!") com texto e cor editáveis, e ~1500 emojis Fluent (Microsoft, licença MIT) com pesquisa em português. Duplo clique, arrastar para a timeline ou largar no ecrã (fica onde o largaste). Animações em loop: Pop, Saltar, Flutuar, Pulsar, Coração, Abanar, Baloiçar, Tremer, Rodar e Desenhar (o traço desenha-se). Comportam-se como imagens: enquadrar com o rato, cor, efeitos, keyframes, animações de entrada/saída
- **Pré-visualização em ecrã inteiro:** botão no canto da barra por baixo do ecrã, tecla `F` ou duplo clique no ecrã; os controlos escondem-se quando o rato fica parado a reproduzir. `Esc` ou `F` para sair

- **Cortar silêncios:** num clip com fala, "Cortar silêncios…" (painel Som ou botão direito). Mostra a forma do som com as pausas a vermelho e o limiar; afinas sensibilidade, pausa mínima e margem antes/depois da fala e vês logo quantas pausas e quantos segundos saem. Os pedaços encostam-se na mesma pista (se o som estiver separado, é cortado igual); as outras pistas não se mexem
- **Curvas de velocidade:** em Velocidade → **Curva**: presets Montagem, Herói, Bala, Salto, Entrada rápida, Saída rápida e Abrandar no fim, e editor da curva (0,1× a 10×, escala logarítmica): arrastar pontos, duplo clique cria/apaga. Mantém o mesmo excerto; o clip estica/encolhe e os seguintes acompanham. Dividir e aparar continuam a curva. Nas partes abaixo de 0,25× ou acima de 4× o som fica mudo. Na timeline aparece "⤳ curva". Desenho por troços de velocidade constante (pré-carregados), igual na pré-visualização e no export
- **Reduzir ruído:** painel Som → Reduzir ruído (Suave, Normal, Forte) ou botão direito. Mede o ruído nas partes mais calmas e tira-o de todo o som ("spectral gating", com chão para não ficar "aquático"); grava um WAV limpo em `sem-ruido/` na pasta de dados e troca o som do clip (num vídeo, o som limpo passa para uma pista de áudio ligada ao vídeo). Todos os pedaços desse som ficam limpos; "Repor original" volta atrás
- **Ducking automático:** no clip da música, painel Som → "Baixar quando há voz" (−6, −12 ou −18 dB) ou botão direito. Ouve os outros clips com som que tocam ao mesmo tempo, encontra as partes com voz e cria keyframes de volume na música: desce 0,25 s antes, volta a subir 0,5 s depois; pausas curtas ficam em baixo. Os pontos afinam-se na linha de volume
- **Modelos de projeto:** botão **Modelos** no topo (ou Ficheiro → Novo a partir de modelo…, Cmd+Shift+N): Lançamento de app, Promoção / oferta, Tutorial passo a passo, Reel ao ritmo e Vlog de viagem, com pré-visualização ao passar o rato. Vêm com texto, modelos, stickers, transições e música da biblioteca, com os cortes nas batidas. Os **espaços** (às riscas) recebem os teus vídeos e fotos: arrastar da biblioteca para o espaço na timeline ou para o ecrã, ou botão direito → "Escolher vídeo ou foto…"; ficam com a mesma duração, enquadramento, efeitos e transições. Ao exportar, avisa se ainda há espaços por preencher
- **Substituir media:** botão direito num clip → "Substituir media…" troca o ficheiro mantendo posição, duração, enquadramento, cor, efeitos e transições (um vídeo mais curto encurta o clip)
- Duplo clique num som da biblioteca de media põe-no na agulha numa pista de áudio livre (antes ia para o fim da pista)

- **Inverter clip:** botão "Inverter (andar para trás)" no painel (vídeo ou áudio) ou botão direito. Gera uma cópia invertida só do excerto usado (vídeo lido em blocos de 1 s e recodificado em H.264 de alta qualidade; som invertido), em `invertidos/` na pasta de dados, e põe-na no clip — fades e pontos de volume ficam espelhados, e o som separado do mesmo vídeo também é invertido. "Pôr a direito" volta ao original (enquanto o clip não for aparado ou dividido). Na timeline aparece ↺
- **Máscaras:** em Enquadrar → Máscara: Retângulo (cantos redondos), Círculo, Linear, Faixa, Coração e Estrela, com posição, tamanho, rotação, suavidade da borda e "Inverter". A máscara acompanha o clip (posição, escala, rotação, keyframes) e funciona em vídeos, imagens, modelos, animações e stickers. Na timeline aparece ◐
- **Projetos portáteis:** ao guardar, o projeto guarda também o caminho de cada ficheiro relativo ao `.vidcut` e o tamanho. Ao abrir, o que não estiver no sítio antigo procura-se pelo caminho relativo, ao lado do projeto e em `media/` — por isso uma pasta com o projeto e os vídeos pode ser movida, posta numa pen, no iCloud/Drive ou aberta noutro sistema. O que mesmo assim faltar aparece na janela **"Faltam ficheiros"**: "Procurar numa pasta…" procura nas subpastas pelo nome e tamanho, ou "Procurar…" um a um
- **Empacotar projeto:** Ficheiro → Empacotar projeto (para outro computador)…: cria a pasta "<nome> (pacote)" com o `.vidcut` e uma pasta `media/` só com os ficheiros usados (também as imagens dentro de modelos); Lotties e fontes já vão dentro do projeto. Copia a pasta e abre o `.vidcut` noutro computador
- **Proxies:** botão **Proxy** por baixo do ecrã (ou Ver → Usar proxies): cria em segundo plano cópias leves (540p, H.264 com GOP curto) dos vídeos em `proxies/` na pasta de dados e a pré-visualização passa a usá-las — fluida com 4K, HEVC ou em computadores lentos. O export usa sempre os originais. Progresso no botão e em cada vídeo da biblioteca ("P" quando pronto); vídeos novos ganham proxy sozinhos enquanto estiver ligado. Ver → Apagar os proxies… liberta o espaço

- **Atualizações automáticas:** na app instalada, procura versões novas nas Releases do GitHub uns segundos depois de abrir (no máximo uma vez por dia) e em **Ajuda → Procurar atualizações** (no Mac também em VidCut → Procurar atualizações). Aviso no canto com as novidades: **Atualizar** descarrega (com progresso e verificação de tamanho/SHA-256), **Reiniciar e instalar** fecha, substitui e volta a abrir; o projeto aberto fica na gravação automática. "Saltar esta versão" deixa de avisar dessa versão
  - macOS: descarrega o `.zip` e substitui a VidCut.app (funciona sem certificado Apple; a app tem de estar numa pasta onde possas escrever, ex.: Aplicações)
  - Windows: corre o instalador em modo silencioso e reabre (a versão portátil abre a página para descarregar)
  - Linux: o AppImage substitui-se a si próprio; o .deb abre a página para descarregar
  - Em `npm run dev` só avisa (atualiza-se com `git pull`)

## Requisitos

- Node.js 20 ou superior
- Ligação à internet **só no primeiro export**: o Remotion descarrega um Chrome headless (~100 MB) que usa para renderizar

## Arrancar em desenvolvimento

```
npm install
npm run dev
```

`npm run dev` gera o bundle do Remotion, arranca o Vite e abre a janela do Electron com as ferramentas de programador.

## Criar o instalador

Cada sistema tem de ser empacotado **no próprio sistema** (o Remotion usa binários nativos diferentes por SO):

| Sistema | Comando | Resultado em `release/` |
|---|---|---|
| Windows | `npm run dist:win` | instalador `.exe` (NSIS) |
| macOS | `npm run dist:mac` | `.dmg` |
| Linux | `npm run dist:linux` | `.AppImage` e `.deb` |

### macOS (.dmg)

```
cd ~/Downloads/vidcut
npm run dist:mac
```

- Demora 2–4 minutos; a primeira vez descarrega o Electron para empacotar (~100 MB)
- Resultado: `release/VidCut-<versão>-arm64.dmg` (ou `-x64` num Mac Intel)
- Abrir o .dmg → arrastar o VidCut para Aplicações
- Assinatura ad-hoc (sem certificado Apple): num .dmg feito no próprio Mac abre logo. Se for copiado para outro Mac, a primeira vez abre-se com botão direito → Abrir (ou `xattr -cr /Applications/VidCut.app`)

### Windows (.exe)

```
npm run dist:win
```

- Resultado: `release/VidCut-<versão>-Setup.exe` (instalador em português, escolhe a pasta, cria atalhos no ambiente de trabalho e no menu Iniciar)
- Pode ser gerado num PC Windows ou a partir de Linux com Wine (`wine` + `wine32`); o script instala o compositor do Remotion para Windows
- O ícone e a versão do .exe são aplicados por `scripts/after-pack.cjs` (resedit, sem Wine)
- Sem certificado de assinatura: na primeira vez o Windows mostra "O Windows protegeu o computador" → **Mais informações** → **Executar mesmo assim**
- Dados da app (autosave, Chrome do Remotion, formas de onda): `%APPDATA%\VidCut`

### Linux (.AppImage e .deb)

```
npm run dist:linux
```

- `VidCut-<versão>-x86_64.AppImage`: não instala, corre em qualquer distribuição. `chmod +x VidCut-*.AppImage` e abrir. Se não arrancar (Ubuntu 24+), correr com `--no-sandbox`; se faltar FUSE: `sudo apt install libfuse2t64`
- `VidCut-<versão>-amd64.deb`: Ubuntu/Debian/Mint. `sudo apt install ./VidCut-*-amd64.deb`; fica no menu de aplicações, em `/opt/VidCut`
- Dados da app: `~/.config/VidCut`
- Testado: .deb instalado (importar, exportar GIF e MP3) e AppImage a arrancar

Notas:
- Na app instalada, o Chrome do Remotion fica em `~/Library/Application Support/VidCut/node_modules/.remotion` (descarregado no primeiro export); o autosave e as formas de onda ficam na mesma pasta
- Empacotamento testado em Linux (pasta desempacotada): importar, exportar GIF e MP3 a partir da app instalada

## Publicar uma versão

1. Sobe a versão no `package.json` (ex.: `0.19.0` → `0.20.0`) e escreve a secção `## 0.20.0` em `NOVIDADES.md`
2. `git commit -am "0.20.0" && git push` (para o `main`)
3. Ao ver a versão nova no `package.json`, o GitHub Actions (`.github/workflows/release.yml`) compila em Mac (Apple Silicon), Windows e Linux e cria a Release com `.dmg`, `.zip`, `-Setup.exe`, `-Portatil.exe`, `.AppImage` e `.deb` (10–20 min; acompanha no separador **Actions** do repositório)
4. As apps instaladas veem a versão nova no próximo arranque

## Atalhos

| Tecla | Ação |
|---|---|
| `Espaço` | Reproduzir / pausa |
| `S` | Dividir na cabeça de leitura (clips selecionados, ou todos os que estão por baixo) |
| `T` | Adicionar texto na cabeça de leitura |
| `Q` | Dividir e eliminar à esquerda da cabeça de leitura |
| `W` | Dividir e eliminar à direita da cabeça de leitura |
| `Delete` / `Backspace` | Apagar seleção |
| `Shift+Delete` | Apagar e fechar o espaço |
| `Cmd+C` / `Cmd+X` / `Cmd+V` | Copiar / cortar / colar clips |
| `Cmd+D` | Duplicar |
| `Cmd+A` | Selecionar tudo |
| `←` / `→` | Frame anterior / seguinte (`Shift`: 1 segundo) |
| `Home` / `End` | Início / fim |
| `+` / `-` / `0` | Zoom da timeline / ajustar ao projeto |
| `Ctrl+Z` / `Ctrl+Shift+Z` (ou `Ctrl+Y`) | Desfazer / refazer |
| `Ctrl+S` / `Ctrl+Shift+S` | Guardar / guardar como |
| `Ctrl+O` / `Ctrl+N` | Abrir / novo projeto |
| `Ctrl+I` / `Ctrl+E` | Importar media / exportar (vídeo, GIF ou áudio) |
| `Shift` ou `Ctrl` + clique | Seleção múltipla |
| Duplo clique na media | Adiciona na cabeça de leitura |
| Botão direito num clip | Dividir (3 tipos), separar/juntar áudio, apagar |
| Pinça no trackpad | Zoom da timeline |

## Estrutura

```
electron/
  main.cjs           janela, menus, diálogos, IPC, gravação automática
  preload.cjs        ponte segura window.vidcut
  media-server.cjs   servidor HTTP local (127.0.0.1) que serve só os ficheiros importados
  render.cjs         export com @remotion/renderer (corre também fora do Electron)
  media-tools.cjs    clip invertido e proxies
  portable.cjs       caminhos relativos, reencontrar ficheiros, empacotar projeto
  audio-analysis.cjs sonoridade, batidas, cenas, energia da fala e redução de ruído
  mcp-server.cjs     servidor local para o Claude (token), ponte gravada na pasta de dados, ligação ao Claude Desktop
  mcp-bridge.cjs     modelo da ponte MCP stdio (vidcut-mcp.cjs)
  mcp-defs.cjs       ferramentas MCP (nomes, descrições, esquemas) e instruções para o Claude
  styles.cjs         estilos de edição (incluídos + do utilizador)
  ai-matting.cjs     IA no computador (RVM + onnxruntime): remover fundo (WebM com alfa) e seguir a pessoa
shared/
  types.ts           modelo de dados do projeto
  motion.ts          tokens de animação IBM/Carbon (curvas, durações) + fades
  VidCutComposition.tsx  composição Remotion: a MESMA para pré-visualização e export
  remotion-root.tsx  entrada do bundle de export
  volume.ts          volume ao longo do clip (keyframes de volume)
  speedramp.ts       curvas de velocidade (tabela tempo↔fonte, troços, presets)
  mask.ts            máscaras (SVG usado como máscara CSS)
  speech.ts          fala e silêncio a partir da energia (cortar silêncios, ducking)
  stickers.tsx       stickers desenhados, emojis e as suas animações
  reframe.ts         reenquadramento: câmara virtual que segue a pessoa → keyframes de posição
src/                 interface React
  App.tsx            estado global, atalhos, ficheiros, export
  state.ts           reducer com histórico (desfazer/refazer)
  ops.ts             operações de edição puras (adicionar, mover, aparar, dividir…)
  playhead.ts        cabeça de leitura (fora do React para não re-renderizar tudo)
  media.ts           leitura de duração/dimensões e miniaturas
  mcp-tools.ts       implementação das ferramentas do Claude (sobre ops.ts, com commit)
  claude-session.ts  passo atual, pausa e cópia "antes do Claude"
  transcribe.ts      transcrição com cache (legendas e Claude)
  components/        MediaBin, Preview, Inspector, Timeline, ExportOptions, ExportModal, Icon
scripts/
  bundle-remotion.mjs   gera remotion-bundle/ (pré-compilado, usado no export)
  make-test-media.sh    cria ficheiros de teste em test-media/ (precisa de ffmpeg)
  test-render.cjs       export de teste sem Electron
  gerar-sons.py         sintetiza as músicas e os efeitos sonoros em sons/ (numpy, scipy, ffmpeg)
  gerar-emojis.mjs      gera src/stickers/emoji-data.json (emojis Fluent + nomes em português)
sons/                 músicas e efeitos incluídos na app (+ sons.json com andamento e batidas)
estilos/              estilos de edição automática incluídos (Markdown)
```

## Modelo de dados

O projeto é um único JSON. Todos os tempos estão em **frames** à taxa do projeto (mudar o fps converte tudo).

- `media[]`: ficheiros importados (caminho absoluto, tipo, duração em segundos). Os ficheiros **não são copiados**: se mudares um ficheiro de sítio, o clip aparece como "Ficheiro em falta"
- `tracks[]`: a pista 0 é a de cima. Cada clip tem `start`, `duration`, `trimStart` (corte no início da fonte), `volume`, `fadeIn`, `fadeOut`
- Regra: clips na mesma pista nunca se sobrepõem

## Testes feitos

- `tsc` sem erros e build completo (Vite + bundle Remotion)
- Operações de edição: adicionar, sobreposição, aparar com limites, dividir, mover, apagar, mudar fps, separar e voltar a juntar áudio
- Export com áudio separado: o vídeo fica mudo e o som separado toca na nova posição
- Export real (Node): corte inicial exato ao frame, fades de imagem e áudio, imagem sobreposta, volume a 50 %
- App Electron real (Linux, ecrã virtual): importar 4 ficheiros, adicionar à timeline, exportar MP4 1080p, separar áudio pelo menu de contexto, zoom pela barra de navegação

Para repetir o teste de export: `sh scripts/make-test-media.sh && node scripts/test-render.cjs` (opcional: `'{"codec":"gif","scale":0.5,"everyNthFrame":2}' saida.gif`)
- Export dos 7 formatos verificado com ffprobe (codec, dimensões, fps, duração, etiqueta hvc1 no HEVC)

## Limitações conhecidas

- A pré-visualização usa o leitor de vídeo do Chromium: H.264, VP8/VP9 e AV1 funcionam; HEVC/H.265 e alguns MKV podem não pré-visualizar (o export usa ffmpeg e lida com mais formatos)
- Depois de separar, vídeo e áudio ficam independentes (mover um não move o outro). Se dividires o vídeo depois de separar, só a metade da esquerda volta a juntar o áudio automaticamente
- A app só funciona dentro do Electron (no browser mostra um aviso)

## Licença do Remotion

Grátis para uso individual e empresas até 3 pessoas. Uso pessoal está coberto. Se um dia for usado por uma equipa de 4 ou mais pessoas, é preciso a Company License (remotion.pro).

## Plano

5. ~~Modelos Remotion (aba Modelos, painel automático, pasta modelos/)~~ (feito)
6. ~~Edição rápida: seleção múltipla, copiar/colar/duplicar, ripple, forma de onda~~ (feito)
7. ~~Opções de export: formatos, resolução, qualidade, fps, intervalo~~ (feito)
8. ~~Instaladores: .dmg (macOS), .exe instalador e portátil (Windows), AppImage e .deb (Linux)~~ (feito)

### Backlog

- **Aprender com as correções** (IA): depois de uma edição automática, comparar o que o utilizador mudou à mão e propor ajustes ao estilo ("repões sempre pausas curtas → pausas até 0,3 s?")
- **Botão "Edição automática" dentro da app** (IA, API do Claude): sem abrir o Claude; opcional, com chave da API
- **VidCut Companheiro (telemóvel/tablet, mais tarde):** PWA que grava/envia vídeos para o projeto no computador, pede a edição automática num estilo e revê/aprova o rascunho; o computador faz o render

- Formas: retângulos, círculos, linhas e setas, animáveis com keyframes
- Vídeos em lote: um modelo + uma lista → um vídeo por linha
- **Ecrã verde (chroma key):** remover fundo verde/azul de um clip — conta-gotas para a cor, tolerância, suavidade das arestas e remoção do reflexo verde (spill); funciona na pré-visualização e no export
- **Aceleração por hardware no export (Mac):** VideoToolbox para H.264, HEVC e ProRes (opção "Rápido (hardware)" no diálogo de export; usa bitrate em vez de CRF); noutros sistemas fica desligada
- **Marcadores na timeline:** tecla M adiciona um marcador com nome e cor na régua; saltar entre marcadores; o íman encosta clips aos marcadores
- **Sincronizar pelo som (sound sync):** para quem grava imagem e som em separado (câmara + microfone externo/gravador, ou várias câmaras). Seleciona o vídeo e o áudio → botão direito → "Sincronizar pelo som": o VidCut compara o som da câmara com o do gravador e encosta o áudio no sítio certo, ao fotograma
  - Como: extrair os dois sons com o ffmpeg (mono, 8 kHz — já o fazemos para as formas de onda), calcular a curva de energia/ataques de cada um e procurar o desfasamento com correlação cruzada (FFT, método GCC-PHAT, robusto a volumes e microfones diferentes), numa janela de ±2 min; refinar à amostra no fim
  - Confiança: mostrar o resultado ("desfasamento 3,42 s · confiança alta"); se for baixa (som da câmara muito fraco ou sem partes em comum), avisar e sugerir bater palmas no início da próxima gravação
  - Depois de sincronizar: silenciar o som da câmara (ou deixá-lo baixo) e ligar os dois clips, para se moverem e cortarem juntos
  - Gravações longas: os relógios da câmara e do gravador derivam (alguns fotogramas por hora) — medir o desfasamento no início e no fim e corrigir com um pequeno ajuste de velocidade no áudio
  - Várias câmaras: sincronizar todas com o mesmo áudio de referência (base para um futuro modo multicâmara)

### Backlog — mais tarde (não fazer em conjunto com o anterior)

- **Legendas pela nuvem:** opção alternativa à transcrição local (API OpenAI Whisper ou ElevenLabs) — mais rápida/precisa, paga ao minuto, o áudio sai do computador; chave de API nas definições
- **Tradução de legendas:** gerar a versão noutra língua (ex. API do Claude)


1. ~~Base: importar, timeline multi-pista, mover/aparar/dividir, íman, zoom, desfazer, exportar~~ (feito, com fades e volume adiantados)
2. ~~Transições entre clips e pegas de fade arrastáveis~~ (feito)
3. ~~Texto, animações de entrada/saída e keyframes~~ (feito). Falta: formas
4. ~~Efeitos: enquadramento, velocidade, cor, desfocar, vinheta~~ (feito)
