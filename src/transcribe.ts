// Transcrição com cache: cada excerto de um ficheiro é transcrito uma vez por sessão.
// Usada pela janela de legendas e pela edição com o Claude.
import { api } from './api';
import type { MediaItem } from '../shared/types';
import type { TimedWord } from '../shared/captions';

/** Palavras com tempos absolutos na fonte (ms desde o início do ficheiro) */
export interface Transcript { startSec: number; endSec: number; words: TimedWord[]; language?: string; model: string; lang: string }

const KEY = 'vidcut.captions.v1';
export function captionPrefs(): { language: string; model: string } {
  try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'); return { language: p.language || 'pt', model: p.model || 'small' }; }
  catch { return { language: 'pt', model: 'small' }; }
}

/** Tira as anotações do Whisper que não são fala: "[MÚSICA DE FUNDO]", "(risos)", "♪" — podem vir partidas em várias palavras */
export function dropAnnotations<T extends { text: string }>(words: T[]): T[] {
  const out: T[] = [];
  let close: string | null = null;
  for (const w of words) {
    const t = w.text.trim();
    if (!t) continue;
    if (close) { if (t.includes(close)) close = null; continue; }
    if (/^[[(]/.test(t)) { const c = t[0] === '[' ? ']' : ')'; if (!t.includes(c)) close = c; continue; }
    if (/^[♪♫*]+$/.test(t)) continue;
    out.push(w);
  }
  return out;
}

const cache = new Map<string, Transcript[]>();
let queue: Promise<unknown> = Promise.resolve();

/** Procura em cache um excerto (do mesmo modelo e língua) que cubra [a, b] e devolve só as palavras desse intervalo */
export function cachedTranscript(media: MediaItem, a: number, b: number, model: string, lang: string): Transcript | null {
  const hit = (cache.get(media.path) || []).find((t) => t.model === model && t.lang === lang && t.startSec <= a + 0.05 && t.endSec >= b - 0.05);
  if (!hit) return null;
  const words = hit.words.filter((w) => (w.startMs + w.endMs) / 2000 >= a && (w.startMs + w.endMs) / 2000 <= b);
  return { ...hit, startSec: a, endSec: b, words };
}

/**
 * Transcreve [startSec, startSec+durSec] do ficheiro (ou devolve da cache). Só corre uma transcrição de cada vez
 * (o motor do Whisper não aceita duas ao mesmo tempo): os pedidos ficam em fila.
 */
export function transcribe(media: MediaItem, startSec: number, durSec: number, o: { model?: string; language?: string } = {}): Promise<Transcript> {
  const prefs = captionPrefs();
  const model = o.model || prefs.model;
  const lang = o.language || prefs.language;
  const end = Math.min(media.durationSec || startSec + durSec, startSec + durSec);
  const hit = cachedTranscript(media, startSec, end, model, lang);
  if (hit) return Promise.resolve(hit);
  const job = queue.then(async () => {
    const again = cachedTranscript(media, startSec, end, model, lang);
    if (again) return again;
    const r = await api().captionsStart({ file: media.path, startSec, durSec: end - startSec, model, language: lang });
    if (r.canceled) throw new Error('Transcrição cancelada.');
    if (!r.ok || !r.captions) throw new Error(r.error || 'Erro na transcrição.');
    const words = dropAnnotations(r.captions).map((w) => ({ text: w.text.trim(), startMs: w.startMs + startSec * 1000, endMs: w.endMs + startSec * 1000 }));
    const t: Transcript = { startSec, endSec: end, words, language: r.language, model, lang };
    cache.set(media.path, [...(cache.get(media.path) || []), t]);
    return t;
  });
  queue = job.catch(() => {});
  return job;
}
