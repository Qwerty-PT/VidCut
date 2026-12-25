# Novidades do VidCut

Cada versão tem uma secção `## X.Y.Z`. Ao publicar, o texto da secção vai para a página da versão no GitHub e aparece no aviso de atualização da app.

## 0.26.0

- **Remover fundo com IA:** num clip de vídeo → **Remover fundo**. Recorta a pessoa sem ecrã verde (cabelo e bordas incluídos) e ela fica por cima do que estiver nas pistas de baixo — outra imagem, vídeo ou a cor de fundo. **Repor fundo** volta ao original, mesmo depois de aparar ou dividir
- **Seguir a pessoa (reenquadrar):** ao passar um vídeo 16:9 para 9:16, a "câmara" segue a pessoa com movimentos suaves, em vez de cortar sempre ao centro. Funciona mesmo de perfil ou de costas
- As duas correm no teu computador: na primeira vez descarregam o modelo de recorte (15 MB). Remover o fundo demora mais do que a duração do clip, com barra de progresso e Cancelar
- **Estilos a partir de vídeos de exemplo:** em Estilos de edição → "A partir de vídeos de exemplo", escolhes 1 a 5 vídeos de que gostas e copias o pedido para o Claude. Ele mede o ritmo dos cortes, as pausas, a música e o formato, vê imagens das legendas, textos e zooms, e escreve um estilo parecido
- O Claude também consegue fazer tudo isto quando edita: novas ferramentas para remover o fundo, reenquadrar (ou formato 9:16 "a seguir a pessoa") e analisar vídeos de exemplo

## 0.25.1

- Edição automática com o Claude e estilos de edição (ver 0.25.0), agora também para Mac: a versão 0.25.0 não chegou a ser publicada porque o GitHub deixou de ter a máquina Mac usada na compilação

## 0.25.0

- **Edição automática com o Claude:** pedes ao Claude ("edita o vídeo no estilo Reel dinâmico", "corta as pausas e os enganos e põe legendas") e ele edita o projeto aberto no VidCut — transcreve, escolhe os melhores bocados, monta, muda o formato, faz zooms, põe títulos, legendas e música. Usa a tua conta do Claude (Claude Desktop ou Claude Code), sem chave da API
- Vês tudo a acontecer: barra "O Claude está a editar…" com o passo atual, e cada alteração aparece logo na timeline
- Seguro: cada passo desfaz-se com Cmd+Z, há **Repor como estava antes** e **Pausar**, e os ficheiros originais nunca são apagados
- **Estilos de edição:** 5 incluídos (Reel dinâmico, Podcast / entrevista, Tutorial, Melhores momentos, Vlog). Podes duplicá-los e afinar ao teu gosto, ou criar os teus, em Ajuda → Estilos de edição
- Para ligar: botão **Claude** na barra de cima → "Ligar ao Claude Desktop" (um clique) ou copiar o comando para o Claude Code
- Legendas: deixam de aparecer anotações do Whisper como "[MÚSICA DE FUNDO]"; gerar de novo as legendas do mesmo vídeo é imediato (a transcrição fica em memória)

## 0.24.3

- Legendas para o vídeo todo, mesmo com muitos cortes: no painel do projeto (sem nada selecionado) há **Gerar legendas do vídeo**; a partir de um clip escolhes "Só este clip" ou "Vídeo todo"; com vários clips selecionados, legenda só esses
- Cada ficheiro é transcrito uma só vez (não corte a corte) e as palavras vão para o sítio certo de cada pedaço, incluindo velocidade e curvas de velocidade; o que foi cortado não aparece
- Tudo numa só pista "Legendas"

## 0.24.2

- Cortar silêncios em vídeos longos (mais de ~40 min): o ecrã ficava preto — corrigido; a janela mostra agora o progresso enquanto ouve o clip
- Se a interface encontrar um erro, aparece uma mensagem com "Recarregar" em vez de um ecrã preto (o projeto fica na gravação automática)

## 0.24.1

- Mac: corrigido o erro "ENOTEMPTY: directory not empty" ao atualizar, quando tinha ficado uma atualização antiga a meio

## 0.24.0

- Inverter clip: o vídeo (e o som) passa a andar para trás; "Pôr a direito" volta ao original
- Máscaras: retângulo, círculo, linear, faixa, coração e estrela, com borda suave e inverter
- Projetos portáteis: o projeto guarda caminhos relativos e reencontra sozinho os ficheiros quando a pasta muda de sítio; se faltar algum, procura numa pasta pelo nome e tamanho
- Empacotar projeto: copia o projeto e só os ficheiros que usa para uma pasta, pronta a levar para outro computador
- Proxies: cópias leves dos vídeos para a pré-visualização ficar fluida (4K, HEVC, computadores lentos); o export usa sempre os originais

## 0.23.0

- Cortar silêncios: encontra as pausas na fala e corta-as, com pré-visualização das pausas e afinação (sensibilidade, pausa mínima, margem)
- Curvas de velocidade: presets (Montagem, Herói, Bala, Salto…) e editor da curva — abranda no momento importante e acelera o resto
- Reduzir ruído: tira zumbido, vento e ruído de fundo da voz (Suave, Normal, Forte), com "Repor original"
- Ducking automático: a música baixa sozinha quando há voz e volta a subir nas pausas
- Modelos de projeto: Lançamento de app, Promoção, Tutorial, Reel ao ritmo e Vlog de viagem — com música, texto e transições; basta arrastar os teus vídeos e fotos para os espaços
- Substituir media: troca o ficheiro de um clip mantendo tudo o resto
- Arrastar a linha de volume já não impede de mover o clip; um som da biblioteca de media entra na agulha numa pista livre

## 0.22.0

- Música e efeitos sonoros (separador Áudio): 10 músicas e 23 efeitos criados para o VidCut, livres de direitos — ouvir, pesquisar e arrastar para a timeline
- Cortes ao ritmo da música: deteta as batidas (as músicas incluídas já as trazem), mostra-as no clip, o íman encaixa nelas e "Encaixar clips no ritmo" põe os teus vídeos e fotos a mudar na batida (cada batida, 2 ou compasso)
- Normalizar volume: um clique acerta o som para −14 LUFS (o nível das redes), um clip ou vários de uma vez
- Keyframes de volume: linha de volume no clip — arrastar, duplo clique para criar pontos e fazer subir ou descer o som
- Dividir nas mudanças de cena: encontra os cortes dentro de um vídeo e divide-o automaticamente
- Stickers e emojis (separador Stickers): 23 stickers com texto e cor editáveis e ~1500 emojis com pesquisa em português, com animações em loop (pop, saltar, flutuar, desenhar…)
- Pré-visualização em ecrã inteiro: botão, tecla F ou duplo clique no ecrã; Esc para sair
- Biblioteca com 6 separadores numa grelha (Media, Áudio, Modelos, Animações, Efeitos, Stickers)

## 0.21.1

- Separadores da biblioteca com ícone e nome (Media, Modelos, Animações, Efeitos) — já não ficam cortados; Importar e Gravar passam para uma barra no separador Media
- Nomes das pistas sempre visíveis: o botão de remover uma pista vazia só aparece ao passar o rato

## 0.21.0

- Biblioteca de efeitos (separador Efeitos): 20 efeitos em 5 grupos — Movimento (tremor, câmara na mão, pulsar, batida, zoom lento, balançar), Luz (brilho suave, fugas de luz, reflexo a passar, arco-íris, estroboscópio), Retro (VHS, película antiga, glitch, duotone), Partículas (neve, brilhos, bokeh) e Distorção (ondulação, foco a pulsar)
- Clique num efeito mostra-o no clip selecionado; duplo clique ou arrastar para um clip aplica; vários efeitos por clip, com intensidade no separador Cor · Fx
- Gravar ecrã e câmara (botão vermelho no separador Media): escolhe o ecrã ou uma janela, câmara e microfone; uma barrinha com Parar fica por cima de tudo (não aparece na gravação) e há um atalho para parar; no fim o ecrã vai para a agulha e a câmara fica num canto por cima

## 0.20.0

- Congelar fotograma: botão na timeline (ou botão direito num vídeo) — a imagem fica 3 s na agulha e o resto da pista anda para a frente
- Gravar narração: botão do microfone na timeline — conta 3 s, o vídeo toca enquanto falas e a gravação entra numa pista de áudio no sítio certo
- Fundo desfocado: em Enquadrar, enche as barras com o próprio vídeo ou imagem desfocado (ideal de 16:9 para 9:16)
- Texto com contorno e brilho, com cor e intensidade
- Fontes do computador e importadas (.ttf, .otf, .woff, .woff2), com pesquisa pelo nome; ficam guardadas dentro do projeto
- Guias das redes por cima do ecrã: TikTok, Reels, Shorts e margens de título (não vão para o export)

## 0.19.0

- Atualizações automáticas: a app procura versões novas no arranque (uma vez por dia) e em Ajuda → Procurar atualizações; descarrega e instala com um clique
- 12 modelos novos: Passo-a-passo, Slide com tópicos, Pergunta e resposta, Foco, Contagem até uma data, Convite, Programa, Formas a flutuar, Grelha em movimento, Cartão final com QR, Oráculo moderno e Localização
- Nova categoria de modelos: Eventos
- Os modelos novos adaptam-se a projetos verticais (9:16)

## 0.17.0

- Temas nos modelos: Escuro, Claro, Vivo, Elegante, Néon e Suave
- 12 modelos novos (dispositivos, redes sociais, dados e títulos)
