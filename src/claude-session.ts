// Estado da edição com o Claude: o passo atual (para a barra), pausa e a cópia do projeto antes de o Claude mexer.
import { useSyncExternalStore } from 'react';
import type { Project } from '../shared/types';

export interface ClaudeSession {
  /** Há atividade recente do Claude */
  active: boolean;
  /** Passo atual ("A transcrever…") */
  step: string;
  /** A ferramenta ainda está a correr */
  working: boolean;
  lastAt: number;
  /** Nº de alterações feitas nesta sessão */
  edits: number;
  paused: boolean;
  /** Tarefas longas a correr em segundo plano (transcrições) */
  jobs: number;
  /** Projeto como estava antes da primeira alteração do Claude nesta sessão */
  before: Project | null;
}

/** Sem chamadas durante este tempo, a sessão acaba (a barra fecha e a próxima alteração tira nova cópia) */
const SESSION_IDLE_MS = 10 * 60 * 1000;
/** A barra esconde-se depois deste tempo sem chamadas */
const BAR_IDLE_MS = 90 * 1000;

let st: ClaudeSession = { active: false, step: '', working: false, lastAt: 0, edits: 0, paused: false, jobs: 0, before: null };
const subs = new Set<() => void>();
const set = (patch: Partial<ClaudeSession>) => { st = { ...st, ...patch }; subs.forEach((f) => f()); };
export const useClaudeSession = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => st);
export const claudeSession = () => st;

let hideTimer: ReturnType<typeof setTimeout> | null = null;
function touch() {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { if (!st.working && !st.jobs) set({ active: false }); else touch(); }, BAR_IDLE_MS);
}

/** Início de uma chamada do Claude. Devolve false se o utilizador pausou. */
export function beginStep(step: string, mutates: boolean, project: Project): boolean {
  if (st.paused) return false;
  const now = Date.now();
  const fresh = now - st.lastAt > SESSION_IDLE_MS;
  const patch: Partial<ClaudeSession> = { active: true, step, working: true, lastAt: now };
  if (fresh) { patch.edits = 0; patch.before = null; }
  if (mutates && !(fresh ? null : st.before)) patch.before = project;
  set(patch);
  touch();
  return true;
}

export function endStep(changed: boolean, doneText?: string) {
  set({ working: false, lastAt: Date.now(), edits: st.edits + (changed ? 1 : 0), ...(doneText ? { step: doneText } : {}) });
  touch();
}

export function setStep(step: string) { if (st.working || st.jobs) set({ step }); }
export function jobStarted() { set({ jobs: st.jobs + 1 }); }
export function jobEnded() { set({ jobs: Math.max(0, st.jobs - 1), lastAt: Date.now() }); touch(); }
/** O Claude está a trabalhar: numa ferramenta, numa tarefa em segundo plano ou chamou há pouco (entre passos) */
export const isBusy = (s: ClaudeSession, now = Date.now()) => s.working || s.jobs > 0 || now - s.lastAt < 25000;
export function setPaused(paused: boolean) { set({ paused, ...(paused ? { step: 'Em pausa — o Claude não pode mexer no projeto' } : {}) }); }
export function closeBar() { set({ active: false }); }
/** Esquece a cópia (depois de repor, ou quando o utilizador abre outro projeto) */
export function clearBefore() { set({ before: null, edits: 0 }); }
