// Modelo de dados do VidCut — o projeto é um único JSON.
// Todos os tempos estão em FRAMES (inteiros), à taxa `project.fps`.

export type MediaKind = 'video' | 'audio' | 'image';
export type TrackKind = 'video' | 'audio' | 'text';

export interface MediaItem {
  id: string;
  /** Caminho absoluto no disco */
  path: string;
  name: string;
  kind: MediaKind;
  /** Duração da fonte em segundos (imagens: 0 = sem limite) */
  durationSec: number;
  hasAudio?: boolean;
  width?: number;
  height?: number;
  /** Batidas detetadas (segundos da fonte) e andamento — para cortar ao ritmo */
  beats?: number[];
  bpm?: number;
  /** Som limpo pela redução de ruído: caminho do ficheiro original (para repor) */
  denoisedFrom?: string;
  /** Caminho relativo à pasta do projeto (para abrir noutro computador) e tamanho do ficheiro (para o reencontrar) */
  rel?: string;
  size?: number;
  /** Vídeo com transparência (gerado pela remoção de fundo) */
  alpha?: boolean;
}

export interface Clip {
  id: string;
  mediaId: string;
  /** Posição na timeline (frame) */
  start: number;
  /** Duração na timeline (frames) */
  duration: number;
  /** Frames cortados ao início da fonte */
  trimStart: number;
  /** 0..2 (1 = 100%) */
  volume: number;
  /** Fade in / fade out em frames (vídeo: opacidade; áudio: volume) */
  fadeIn: number;
  fadeOut: number;
  /** Clips de vídeo: o som foi separado para uma pista de áudio (o clip de vídeo fica sem som) */
  audioDetached?: boolean;
  /** Id do clip de áudio criado ao separar (para voltar a juntar) */
  detachedAudioId?: string;
  /** Transição de entrada: do clip anterior (encostado, na mesma pista de vídeo) para este */
  transition?: Transition;
  /** Animação de entrada / saída (clips visuais e texto) */
  animIn?: ClipAnim;
  animOut?: ClipAnim;
  /** Clips de texto (mediaId vazio) */
  text?: TextContent;
  /** Posição, escala, rotação, recorte… (clips de vídeo e imagem) */
  transform?: ClipTransform;
  /** Velocidade (1 = normal). A duração na timeline = frames da fonte / velocidade */
  speed?: number;
  /** Ajustes de cor e efeitos (vídeo e imagem) */
  color?: ClipColor;
  /** Keyframes de posição/escala/rotação/opacidade (frames relativos ao início do clip) */
  keyframes?: Keyframe[];
  /** Clips de modelo programático (mediaId vazio) */
  template?: { id: string; props: Record<string, unknown> };
  /** Legenda: palavras com tempos (frames relativos ao início do clip) e estilo */
  caption?: CaptionData;
  /** Animação Lottie (os dados ficam embutidos em project.lotties) */
  lottie?: { assetId: string; loop: boolean };
  /** Fundo desfocado: enche as barras com o próprio vídeo/imagem ampliado e desfocado (1..100; ausente = desligado) */
  bgBlur?: number;
  /** Efeitos da biblioteca (por ordem), com intensidade 0..100 */
  effects?: { id: string; intensity: number }[];
  /** Keyframes de volume (frames relativos ao clip; v como `volume`, 0..4). Com keyframes, substituem `volume` */
  volKeys?: VolKey[];
  /** Sticker ou emoji (mediaId vazio) */
  sticker?: StickerContent;
  /** Curva de velocidade (substitui `speed`) */
  speedRamp?: SpeedRamp;
  /** Espaço de um modelo de projeto: mostra um quadro "põe aqui um vídeo/foto" até receber media */
  placeholder?: { label: string; accept: 'video' | 'image' | 'any'; field?: string };
  /** Clip invertido: media e corte originais (para voltar a pôr a direito) */
  reversed?: { mediaId: string; trimStart: number; duration: number };
  /** Máscara: mostra só uma parte do clip */
  mask?: ClipMask;
  /** Fundo removido com IA: media original e onde começava o excerto (frames) — trimStart + offset = corte no original */
  bgRemoved?: { mediaId: string; offset: number };
}

export type MaskShape = 'rect' | 'circle' | 'linear' | 'band' | 'heart' | 'star';
export interface ClipMask {
  shape: MaskShape;
  /** Centro em % da caixa do clip */
  x: number;
  y: number;
  /** Tamanho em % da caixa (faixa: só a altura conta) */
  w: number;
  h: number;
  /** Graus */
  rotation: number;
  /** Suavidade da borda, 0..100 */
  feather: number;
  /** Cantos arredondados (retângulo), 0..100 */
  round: number;
  invert: boolean;
}

export interface RampPoint { u: number; s: number }
export interface SpeedRamp {
  preset: string;
  /** Frames da fonte usados pelo clip */
  src: number;
  points: RampPoint[];
}

export interface VolKey { f: number; v: number }

export type StickerAnim = 'none' | 'pop' | 'bounce' | 'float' | 'pulse' | 'wobble' | 'swing' | 'spin' | 'shake' | 'heartbeat' | 'draw';

export interface StickerContent {
  /** id de um sticker incluído (shared/stickers.tsx) ou 'emoji' */
  id: string;
  name: string;
  /** Emojis: o SVG vai guardado no projeto */
  svg?: string;
  /** Stickers com texto ou cor editáveis */
  text?: string;
  color?: string;
  anim: StickerAnim;
}

export type KfProp = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';
export type KfEasing = 'linear' | 'productive' | 'expressive' | 'hold';

export interface Keyframe {
  id: string;
  /** Frame relativo ao início do clip */
  frame: number;
  values: Partial<Record<KfProp, number>>;
  /** Curva do segmento que começa neste keyframe */
  easing: KfEasing;
}

export interface ClipColor {
  /** -100..100 */
  brightness: number;
  contrast: number;
  saturation: number;
  /** -100 (frio) .. 100 (quente) */
  temperature: number;
  /** 0..100 */
  sepia: number;
  /** Desfocar, em px numa referência de 1080p (0..40) */
  blur: number;
  /** Vinheta 0..100 */
  vignette: number;
}

export interface ClipTransform {
  /** Centro do clip em % do quadro */
  x: number;
  y: number;
  /** 1 = tamanho base (ajustado ao quadro) */
  scale: number;
  /** Graus */
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  /** Recorte em % do próprio clip (0–100) */
  crop: { top: number; right: number; bottom: number; left: number };
  /** 0–1 */
  opacity: number;
  /** Tamanho base: caber inteiro (contain) ou preencher o quadro (cover) */
  fit: 'contain' | 'cover';
}

export type AnimPreset =
  | 'none' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'scale' | 'reveal'
  | 'typewriter' | 'words' | 'lines';

export interface ClipAnim {
  preset: AnimPreset;
  /** Duração em frames */
  duration: number;
  /** Curva IBM: productive (discreta) ou expressive (destaque) */
  style: 'productive' | 'expressive';
}

export type TextFont = 'sans' | 'serif' | 'mono';

export interface TextContent {
  text: string;
  /** Plex embutida ('sans' | 'serif' | 'mono') ou fonte do projeto ('font:<id>') */
  font: TextFont | `font:${string}`;
  /** Tamanho em px numa referência de 1080 px de altura */
  size: number;
  weight: 400 | 600 | 700;
  color: string;
  align: 'left' | 'center' | 'right';
  /** Posição do centro do texto, em % do quadro */
  x: number;
  y: number;
  /** Largura máxima em % do quadro */
  maxWidth: number;
  /** Caixa de fundo (null = sem caixa) */
  background: string | null;
  /** Opacidade da caixa de fundo, 0..1 (por defeito 0,85) */
  bgOpacity?: number;
  shadow: boolean;
  /** Contorno à volta das letras (espessura em px numa referência de 1080 px; 0 ou ausente = sem contorno) */
  stroke?: { color: string; width: number };
  /** Brilho à volta das letras (tamanho em px numa referência de 1080 px) */
  glow?: { color: string; size: number };
}

export type TransitionType = 'dissolve' | 'dip' | 'slide' | 'push' | 'wipe' | 'zoom'
  | 'blur' | 'flash' | 'glitch' | 'circle' | 'diamond' | 'blinds' | 'whip';

/** Sentido do movimento do clip que entra */
export type TransitionDir = 'left' | 'right' | 'up' | 'down';

export interface Transition {
  type: TransitionType;
  /** Duração total em frames, centrada no corte */
  duration: number;
  /** Só para transições com direção (deslizar, empurrar, cortina, chicote, persianas) */
  direction?: TransitionDir;
}

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  muted: boolean;
  hidden: boolean;
  clips: Clip[];
}

export type CaptionStyle = 'classic' | 'karaoke' | 'box' | 'pop';

export interface CaptionWord {
  t: string;
  /** início e fim em frames, relativos ao início do clip */
  s: number;
  e: number;
}

export interface CaptionData {
  words: CaptionWord[];
  style: CaptionStyle;
  /** Cor de destaque da palavra atual */
  highlight: string;
}

/** Animação Lottie embutida no projeto (vai com o ficheiro para outro computador) */
export interface LottieAsset {
  id: string;
  name: string;
  /** JSON Lottie (bodymovin) */
  data: Record<string, unknown>;
}

export interface Project {
  version: 1;
  name: string;
  fps: number;
  width: number;
  height: number;
  background: string;
  media: MediaItem[];
  /** Ordem: índice 0 = pista de cima (fica por cima no vídeo) */
  tracks: Track[];
  /** Animações Lottie usadas, por id */
  lotties?: Record<string, LottieAsset>;
  /** Fontes próprias usadas nos textos (embutidas), por id */
  fonts?: Record<string, import('./userfonts').FontAsset>;
}

export interface CompositionProps {
  project: Project;
  /** URL base do servidor de media local, ex.: http://127.0.0.1:51234 */
  mediaBase: string;
  [key: string]: unknown;
}

export const MIN_FPS = 24; // IBM: nunca abaixo de 24 fps

export function mediaUrl(mediaBase: string, path: string): string {
  return `${mediaBase}/m/${encodeURIComponent(path)}`;
}

/** Duração da fonte em frames à taxa do projeto (Infinity para imagens) */
export const clipSpeed = (c: Clip) => c.speed ?? 1;

export function sourceFrames(media: MediaItem, fps: number): number {
  if (media.kind === 'image' || !media.durationSec) return Infinity;
  return Math.floor(media.durationSec * fps);
}

export function projectDuration(project: Project): number {
  let end = 0;
  for (const t of project.tracks) for (const c of t.clips) end = Math.max(end, c.start + c.duration);
  return Math.max(1, end);
}

export function newProject(): Project {
  return {
    version: 1,
    name: 'Projeto sem título',
    fps: 30,
    width: 1920,
    height: 1080,
    background: '#000000',
    media: [],
    tracks: [
      { id: 'v1', kind: 'video', name: 'Vídeo 1', muted: false, hidden: false, clips: [] },
      { id: 'a1', kind: 'audio', name: 'Áudio 1', muted: false, hidden: false, clips: [] },
    ],
  };
}
