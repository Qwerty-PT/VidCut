// Reenquadramento automático: transforma a posição da pessoa ao longo do clip (amostras do modelo de recorte)
// em keyframes de posição suaves, como um operador de câmara: fica parado enquanto a pessoa está perto do centro
// e só se move (com uma curva suave) quando ela sai da zona central.
import type { Clip, Keyframe, KfEasing } from './types';
import { relForSource } from './speedramp';
import { valuesAt } from './keyframes';

export interface SubjectSample { t: number; cx: number | null; cy: number | null; top?: number | null; cover?: number }

export interface ReframeOpts {
  /** largura/altura do vídeo e do quadro do projeto */
  videoAspect: number;
  frameAspect: number;
  /** escala do clip (1 = tamanho base "preencher") */
  scale?: number;
  fps: number;
  /** zona morta: quanto (fração da largura visível) a pessoa se pode afastar do centro antes de a câmara mexer */
  deadZone?: number;
  /** duração de cada movimento de câmara (s) */
  moveSec?: number;
}

/** Preenche as amostras sem pessoa com a última (ou a seguinte) posição conhecida e suaviza com mediana */
export function cleanSamples(samples: SubjectSample[], key: 'cx' | 'cy' = 'cx'): number[] {
  const v = samples.map((s) => s[key]);
  const firstKnown = v.find((x) => x !== null) ?? 0.5;
  let last = firstKnown as number;
  const filled = v.map((x) => { if (x !== null) last = x; return last; });
  // mediana de 5: tira saltos de um fotograma (braço, outra pessoa a passar)
  return filled.map((_, i) => {
    const w = filled.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b);
    return w[Math.floor(w.length / 2)];
  });
}

/** Centro do clip (% do quadro) para que o ponto `c` (0..1 da largura do vídeo) fique ao centro, sem mostrar barras */
export function centerFor(c: number, videoAspect: number, frameAspect: number, scale = 1): number {
  // em "preencher", se o vídeo for mais largo que o quadro, a altura enche e a largura mostrada é k × a do quadro
  const k = Math.max(1, videoAspect / frameAspect) * scale;
  const x = 50 - (c - 0.5) * k * 100;
  const lim = (k - 1) * 50;
  return Math.min(50 + lim, Math.max(50 - lim, x));
}

/**
 * Pontos da câmara virtual: [{ t (s da fonte, desde o início do excerto), c (0..1) }].
 * Como temos o clip todo, a câmara antecipa: decide olhando para onde a pessoa vai estar no fim do movimento.
 */
export function cameraPath(samples: SubjectSample[], o: ReframeOpts): { t: number; c: number; move: boolean }[] {
  if (!samples.length) return [];
  const xs = cleanSamples(samples);
  const k = Math.max(1, o.videoAspect / o.frameAspect) * (o.scale ?? 1);
  const visible = 1 / k; // largura visível em fração do vídeo
  const dz = (o.deadZone ?? 0.12) * visible;
  const move = o.moveSec ?? 0.5;
  const clampC = (c: number) => Math.min(1 - visible / 2, Math.max(visible / 2, c));
  const at = (t: number) => {
    // posição (interpolada) no instante t
    let i = samples.findIndex((s) => s.t >= t);
    if (i < 0) return xs[xs.length - 1];
    if (i === 0) return xs[0];
    const a = samples[i - 1], b = samples[i];
    const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
    return xs[i - 1] + (xs[i] - xs[i - 1]) * u;
  };
  const end = samples[samples.length - 1].t;
  let cam = clampC(at(Math.min(end, move / 2)));
  const pts: { t: number; c: number; move: boolean }[] = [{ t: 0, c: cam, move: false }];
  let busyUntil = -1;
  for (let i = 1; i < xs.length; i++) {
    const t = samples[i].t;
    if (t < busyUntil) continue;
    // olha um pouco à frente: onde a pessoa estará quando o movimento acabar
    const ahead = clampC(at(Math.min(end, t + move)));
    if (Math.abs(clampC(xs[i]) - cam) > dz || Math.abs(ahead - cam) > dz * 2) {
      pts.push({ t, c: cam, move: true });
      cam = ahead;
      pts.push({ t: t + move, c: cam, move: false });
      busyUntil = t + move;
    }
  }
  return pts;
}

/**
 * Keyframes de posição para o clip (frames relativos ao clip). Mantém escala, rotação e opacidade do clip
 * e só mexe no x (vídeo mais largo que o quadro). As amostras têm o tempo em segundos desde o início do excerto (trimStart).
 */
export function reframeKeyframes(clip: Clip, samples: SubjectSample[], o: ReframeOpts, mkId: () => string): Keyframe[] {
  const pts = cameraPath(samples, o);
  const base = valuesAt({ ...clip, keyframes: undefined }, 0);
  const out: Keyframe[] = [];
  for (const p of pts) {
    const rel = relForSource(clip, clip.trimStart + p.t * o.fps);
    if (rel === null) continue;
    const frame = Math.min(clip.duration - 1, Math.max(0, Math.round(rel)));
    const easing: KfEasing = p.move ? 'productive' : 'hold';
    const kf: Keyframe = { id: mkId(), frame, values: { ...base, x: Math.round(centerFor(p.c, o.videoAspect, o.frameAspect, base.scale ?? o.scale ?? 1) * 100) / 100 }, easing };
    const prev = out[out.length - 1];
    if (prev && prev.frame === frame) out[out.length - 1] = { ...kf, id: prev.id };
    else out.push(kf);
  }
  // o último fica parado
  if (out.length) out[out.length - 1].easing = 'hold';
  return out;
}
