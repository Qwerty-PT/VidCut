// Ferramentas que o VidCut expõe ao Claude (MCP). As definições vão embutidas na ponte (vidcut-mcp.cjs),
// por isso o Claude vê-as mesmo com o VidCut fechado; ao chamar uma, a ponte abre o VidCut se for preciso.
// Tempos sempre em segundos. "timeline" = posição no vídeo final; "fonte" = posição dentro do ficheiro original.

const INSTRUCTIONS = `O VidCut é um editor de vídeo aberto no computador do utilizador. Estas ferramentas editam o projeto que está aberto, ao vivo: o utilizador vê cada alteração na timeline e pode desfazer qualquer passo (Cmd+Z) ou repor tudo como estava antes de começares. Os ficheiros originais nunca são apagados.

Fluxo para uma edição automática:
1. estado_projeto — ver o que está no projeto (media, pistas, clips). Se estiver vazio e o utilizador indicar ficheiros, usa importar_media.
2. Se o utilizador pedir um estilo: listar_estilos e ler_estilo. Segue as regras do estilo; as "Instruções" do estilo são o gosto do utilizador.
3. transcrever cada vídeo com fala (pode demorar: se a resposta disser que ainda está a decorrer, chama outra vez com os mesmos argumentos). Usa analisar_media para silêncios, cenas, batidas e volume, e ver_imagens para ver o que aparece no vídeo.
4. Decide a montagem e aplica-a com montar_sequencia (lista de excertos da fonte, por ordem). É a forma principal de cortar: tira pausas, enganos e repetições escolhendo só os bocados bons, a partir dos tempos das palavras.
5. Acabamentos: definir_formato, zoom, adicionar_texto, gerar_legendas (sempre depois da montagem final), adicionar_musica, normalizar_volume, transicao, efeito.
6. No fim, resume ao utilizador o que fizeste em poucas linhas e sugere o que pode afinar. Não exportes: o utilizador revê e exporta.

Criar um estilo a partir de vídeos de exemplo (o utilizador dá caminhos de ficheiros): chama analisar_exemplo para cada vídeo (mede ritmo dos cortes, pausas, música, formato e mostra imagens), compara o que têm em comum, escreve o estilo no formato dos incluídos (lê um com ler_estilo para ver o formato) e grava-o com guardar_estilo. Diz ao utilizador o que copiaste e o que não dá para copiar (fontes, música e efeitos exatos).

IA no computador: remover_fundo recorta a pessoa (sem ecrã verde) e reenquadrar segue a pessoa ao passar de 16:9 para 9:16 (também em definir_formato com preenchimento "seguir"). São lentas: se a resposta disser que ainda está a decorrer, chama outra vez com os mesmos argumentos.

Regras: fala com o utilizador em português de Portugal. Não inventes tempos — usa os da transcrição e das análises. Os tempos de montar_sequencia são da fonte; os de zoom, adicionar_texto e adicionar_musica são da timeline (montar_sequencia devolve onde ficou cada excerto). Se uma ferramenta der erro, lê a mensagem e ajusta, em vez de repetir igual.`;

const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const bool = (description) => ({ type: 'boolean', description });
const ids = (description) => ({ type: 'array', items: { type: 'string' }, description });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const PRECISAO = str('Precisão da transcrição: rapido, equilibrado (por defeito) ou preciso (mais lento).', { enum: ['rapido', 'equilibrado', 'preciso'] });
const LINGUA = str('Língua falada (pt, en, es, fr, de, it… ou auto). Por defeito, a que o utilizador escolheu na app (normalmente pt).');

const TOOLS = [
  {
    name: 'estado_projeto',
    description: 'Resumo do projeto aberto no VidCut: formato, duração, media importada (ids, nomes, durações), pistas e clips (ids, tempos na timeline e na fonte, velocidade, textos, legendas). Chama primeiro.',
    inputSchema: obj({}),
    mutates: false,
  },
  {
    name: 'listar_estilos',
    description: 'Lista os estilos de edição disponíveis (incluídos na app e criados pelo utilizador), com nome e descrição.',
    inputSchema: obj({}),
    mutates: false,
  },
  {
    name: 'ler_estilo',
    description: 'Lê as regras completas de um estilo de edição (formato, ritmo, zoom, legendas, música e instruções do utilizador).',
    inputSchema: obj({ nome: str('Nome ou id do estilo, como listar_estilos o mostra.') }, ['nome']),
    mutates: false,
  },
  {
    name: 'guardar_estilo',
    description: 'Cria ou altera um estilo do utilizador (os incluídos na app não mudam: gravar com o mesmo nome cria uma versão do utilizador que os substitui). Usa só quando o utilizador pedir. Formato: Markdown com cabeçalho "---\\nnome: …\\ndescricao: …\\n---" e secções (Formato, Ritmo, Zoom, Legendas, Texto, Música, Instruções).',
    inputSchema: obj({ nome: str('Nome do estilo.'), conteudo: str('Texto completo do estilo (Markdown).') }, ['nome', 'conteudo']),
    mutates: false,
  },
  {
    name: 'importar_media',
    description: 'Importa ficheiros (vídeo, áudio, imagem) do computador para o projeto. Não os põe na timeline: usa montar_sequencia ou adicionar_musica a seguir.',
    inputSchema: obj({ caminhos: ids('Caminhos completos dos ficheiros.') }, ['caminhos']),
    mutates: true,
  },
  {
    name: 'transcrever',
    description: 'Transcreve a fala de um vídeo ou áudio (no computador do utilizador, com o Whisper). Devolve frases com tempos da fonte e, se pedires, cada palavra com início e fim. A primeira vez pode demorar minutos: se a resposta disser que ainda está a decorrer, chama outra vez com os mesmos argumentos. Fica em memória: chamar de novo é imediato.',
    inputSchema: obj({
      media_id: str('Id da media (de estado_projeto).'),
      inicio: num('Início do excerto na fonte (s). Por defeito, o início.'),
      fim: num('Fim do excerto na fonte (s). Por defeito, o fim.'),
      palavras: bool('Incluir cada palavra com tempos (útil para cortes precisos). Por defeito, só frases.'),
      lingua: LINGUA,
      precisao: PRECISAO,
    }, ['media_id']),
    mutates: false,
  },
  {
    name: 'analisar_media',
    description: 'Analisa um ficheiro: silencios (pausas entre falas), cenas (mudanças de plano), batidas (ritmo da música, BPM) e volume (LUFS). Tempos da fonte.',
    inputSchema: obj({
      media_id: str('Id da media.'),
      analises: { type: 'array', items: { type: 'string', enum: ['silencios', 'cenas', 'batidas', 'volume'] }, description: 'O que analisar.' },
      inicio: num('Início na fonte (s).'),
      fim: num('Fim na fonte (s).'),
      pausa_minima: num('Silêncios: duração mínima de uma pausa (s, por defeito 0,3).'),
    }, ['media_id', 'analises']),
    mutates: false,
  },
  {
    name: 'ver_imagens',
    description: 'Mostra imagens (fotogramas) de um vídeo, para veres o que aparece: pessoas, enquadramento, texto no ecrã, cenas. Até 12 de cada vez. Indica media_id + tempos da fonte, ou só tempos_timeline para ver o vídeo final como está montado.',
    inputSchema: obj({
      media_id: str('Id da media (com tempos).'),
      tempos: { type: 'array', items: { type: 'number' }, description: 'Tempos na fonte (s).' },
      tempos_timeline: { type: 'array', items: { type: 'number' }, description: 'Tempos na timeline (s): mostra o vídeo da pista principal nesses momentos.' },
      largura: num('Largura das imagens em px (por defeito 480, máximo 960).'),
    }),
    mutates: false,
  },
  {
    name: 'montar_sequencia',
    description: 'Monta a pista principal de vídeo a partir de excertos das fontes, por ordem e encostados (substitui o que lá estava). É a forma principal de cortar: escolhe só os bocados a manter, com tempos da fonte tirados das palavras da transcrição. As outras pistas (textos, música) não mudam. Devolve onde ficou cada excerto na timeline.',
    inputSchema: obj({
      segmentos: {
        type: 'array',
        description: 'Excertos, pela ordem em que aparecem no vídeo final.',
        items: obj({
          media_id: str('Id da media.'),
          inicio: num('Início na fonte (s).'),
          fim: num('Fim na fonte (s).'),
          velocidade: num('Velocidade (0,25 a 4; por defeito 1).'),
        }, ['media_id', 'inicio', 'fim']),
      },
    }, ['segmentos']),
    mutates: true,
  },
  {
    name: 'cortar_silencios',
    description: 'Corta automaticamente as pausas dos clips com fala (os pedaços que ficam encostam-se). Alternativa rápida a montar_sequencia quando só é preciso tirar silêncios.',
    inputSchema: obj({
      clip_ids: ids('Clips a cortar. Por defeito, todos os clips de vídeo com som.'),
      pausa_minima: num('Só corta pausas a partir desta duração (s, por defeito 0,4).'),
      margem: num('Margem que fica antes e depois da fala (s, por defeito 0,1).'),
      sensibilidade: num('0 = só silêncio absoluto, 1 = também partes baixas (por defeito 0,5).'),
    }),
    mutates: true,
  },
  {
    name: 'gerar_legendas',
    description: 'Cria legendas automáticas para o vídeo todo (todos os clips de vídeo com som), sincronizadas palavra a palavra, numa pista "Legendas". Usa depois da montagem final. Substitui legendas criadas antes.',
    inputSchema: obj({
      estilo: str('classico (frase com fundo), karaoke (palavra dita colorida), caixa (palavra atual com caixa de cor) ou palavra (uma de cada vez, grande).', { enum: ['classico', 'karaoke', 'caixa', 'palavra'] }),
      cor_destaque: str('Cor de destaque em hex (ex.: #F2B33D).'),
      clip_ids: ids('Só estes clips (por defeito, o vídeo todo).'),
      lingua: LINGUA,
      precisao: PRECISAO,
    }),
    mutates: true,
  },
  {
    name: 'adicionar_texto',
    description: 'Põe um texto (título, destaque, chamada) por cima do vídeo, numa pista de texto.',
    inputSchema: obj({
      texto: str('O texto.'),
      inicio: num('Início na timeline (s).'),
      duracao: num('Duração (s).'),
      posicao: str('topo, centro ou baixo (por defeito topo).', { enum: ['topo', 'centro', 'baixo'] }),
      tamanho: num('Tamanho em px numa referência de 1080 px de altura (por defeito 72).'),
      cor: str('Cor do texto em hex (por defeito branco).'),
      fundo: str('Cor da caixa de fundo em hex (por defeito sem caixa).'),
      animacao: str('Animação de entrada.', { enum: ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'scale', 'reveal', 'typewriter', 'words', 'lines'] }),
    }, ['texto', 'inicio', 'duracao']),
    mutates: true,
  },
  {
    name: 'listar_sons',
    description: 'Lista as músicas e efeitos sonoros incluídos no VidCut (livres de direitos), com id, nome, duração, BPM e etiquetas (energética, calma, alegre…).',
    inputSchema: obj({}),
    mutates: false,
  },
  {
    name: 'adicionar_musica',
    description: 'Põe uma música por baixo do vídeo (da biblioteca do VidCut, da media do projeto ou um ficheiro). Repete-a se for mais curta que o vídeo, corta no fim do vídeo e faz fade out. Pode baixar a música quando há voz (ducking).',
    inputSchema: obj({
      som: str('Id ou nome de uma música da biblioteca (listar_sons).'),
      media_id: str('Ou: id de um áudio já no projeto.'),
      ficheiro: str('Ou: caminho de um ficheiro de áudio no computador.'),
      volume: num('Volume de 0 a 1 (por defeito 0,3).'),
      inicio: num('Início na timeline (s, por defeito 0).'),
      fim: num('Fim na timeline (s, por defeito o fim do vídeo).'),
      ducking: bool('Baixar a música quando há voz (por defeito sim).'),
      fade_out: num('Fade out no fim (s, por defeito 1,5).'),
    }),
    mutates: true,
  },
  {
    name: 'zoom',
    description: 'Aproxima a imagem do vídeo da pista principal entre dois momentos da timeline: "corte" (punch-in seco, estilo Reels) ou "suave" (aproxima devagar). Volta ao normal no fim.',
    inputSchema: obj({
      inicio: num('Início na timeline (s).'),
      fim: num('Fim na timeline (s).'),
      escala: num('Ampliação (1,15 = 115%; por defeito 1,15).'),
      tipo: str('corte ou suave (por defeito corte).', { enum: ['corte', 'suave'] }),
      x: num('Centro do zoom na horizontal, em % (50 = meio). Por defeito 50.'),
      y: num('Centro do zoom na vertical, em % (por defeito 45, ligeiramente acima do meio, onde costuma estar a cara).'),
    }, ['inicio', 'fim']),
    mutates: true,
  },
  {
    name: 'definir_formato',
    description: 'Muda o formato do projeto (16:9, 9:16, 1:1, 4:5, 4:3, 21:9) mantendo a qualidade, e decide como os vídeos enchem o novo formato.',
    inputSchema: obj({
      proporcao: str('Formato.', { enum: ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9'] }),
      preenchimento: str('cortar (o vídeo enche o ecrã, corta as laterais, ao centro), seguir (enche o ecrã e a "câmara" segue a pessoa — IA, mais lento), desfocado (vídeo inteiro com fundo desfocado) ou barras. Por defeito cortar.', { enum: ['cortar', 'seguir', 'desfocado', 'barras'] }),
    }, ['proporcao']),
    mutates: true,
  },
  {
    name: 'reenquadrar',
    description: 'IA no computador: o vídeo enche o quadro e a "câmara" segue a pessoa com movimentos suaves (para vídeos mais largos que o formato, ex.: 16:9 num projeto 9:16). Substitui os keyframes de posição desses clips. Lento: se ainda estiver a decorrer, chama outra vez.',
    inputSchema: obj({ clip_ids: ids('Clips de vídeo (por defeito, todos os da pista principal).') }),
    mutates: true,
  },
  {
    name: 'remover_fundo',
    description: 'IA no computador: recorta a pessoa e tira o fundo de clips de vídeo (sem ecrã verde); a pessoa fica por cima do que estiver nas pistas de baixo (põe uma imagem, cor ou vídeo numa pista de vídeo por baixo). Gera uma cópia com transparência do excerto (demora mais do que a duração do clip). Chamar de novo num clip já sem fundo não faz nada; usa repor: true para voltar ao original.',
    inputSchema: obj({ clip_ids: ids('Clips de vídeo.'), repor: bool('Voltar a pôr o fundo original.') }, ['clip_ids']),
    mutates: true,
  },
  {
    name: 'analisar_exemplo',
    description: 'Analisa um vídeo de exemplo (um ficheiro no computador, não precisa de estar no projeto) para criar um estilo: duração, formato, ritmo dos cortes (duração dos planos), fala e pausas, música (BPM, cortes no ritmo), volume, e imagens espalhadas pelo vídeo e logo a seguir a cortes (para veres legendas, textos, zooms, cor).',
    inputSchema: obj({
      caminho: str('Caminho completo do vídeo.'),
      imagens: num('Quantas imagens (por defeito 8, máximo 12).'),
    }, ['caminho']),
    mutates: false,
  },
  {
    name: 'normalizar_volume',
    description: 'Iguala o volume dos clips com som ao nível das redes sociais (−14 LUFS).',
    inputSchema: obj({ clip_ids: ids('Clips (por defeito, todos os clips de vídeo com som).') }),
    mutates: true,
  },
  {
    name: 'transicao',
    description: 'Põe uma transição na entrada de clips da pista principal (entre o clip anterior e este).',
    inputSchema: obj({
      clip_ids: ids('Clips que recebem a transição na entrada.'),
      todos_os_cortes: bool('Em vez de clip_ids: em todos os cortes da pista principal.'),
      tipo: str('Tipo de transição (ver catalogo).'),
      duracao: num('Duração (s, por defeito 0,4).'),
    }, ['tipo']),
    mutates: true,
  },
  {
    name: 'efeito',
    description: 'Aplica um efeito visual (tremor, VHS, glitch, fugas de luz…) a clips de vídeo. Ver ids em catalogo.',
    inputSchema: obj({
      clip_ids: ids('Clips.'),
      efeito: str('Id do efeito (catalogo).'),
      intensidade: num('0 a 100 (por defeito 50).'),
    }, ['clip_ids', 'efeito']),
    mutates: true,
  },
  {
    name: 'apagar_clips',
    description: 'Apaga clips da timeline (os ficheiros ficam na media do projeto).',
    inputSchema: obj({ clip_ids: ids('Clips a apagar.') }, ['clip_ids']),
    mutates: true,
  },
  {
    name: 'desfazer',
    description: 'Desfaz os últimos passos (como Cmd+Z).',
    inputSchema: obj({ passos: num('Quantos passos (por defeito 1).') }),
    mutates: true,
  },
  {
    name: 'catalogo',
    description: 'Lista o que há disponível: transições, efeitos, animações de texto, estilos de legenda e formatos.',
    inputSchema: obj({}),
    mutates: false,
  },
];

module.exports = { TOOLS, INSTRUCTIONS };
