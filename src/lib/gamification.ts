// Gamificação do HomeTasks: XP, nível e sequência (streak).
// Regras simples e documentadas (ver README):
//   - Ao concluir uma tarefa (pagamento aprovado), o executor ganha
//     10 XP fixos + 1 XP a cada R$ 5,00 de recompensa (arredondado p/ baixo).
//     Ex.: tarefa de R$ 10,00 = 10 + 2 = 12 XP; R$ 15,00 = 10 + 3 = 13 XP.
//   - Nível = floor(XP / 100) + 1. Ex.: 0–99 XP = nível 1, 100–199 = nível 2.
//   - Sequência (streak) = dias consecutivos com pelo menos uma tarefa
//     concluída, contando para trás a partir de hoje (com tolerância de
//     1 dia: se hoje ainda não tem tarefa concluída, a contagem começa
//     em ontem). A sequência é recalculada a cada pagamento, a partir
//     das tarefas concluídas registradas na store — nunca é inventada.
// O membro "casa" não ganha XP: ele só acumula os 10% dos pagamentos.

import type { Member, Task } from '../types';

/** XP base por tarefa concluída. */
export const XP_BASE_PER_TASK = 10;
/** 1 XP extra a cada R$ 5,00 de recompensa. */
export const XP_PER_BRL_STEP = 5;
/** XP necessário para subir de nível. */
export const XP_PER_LEVEL = 100;

/** XP ganho por concluir uma tarefa com a recompensa dada. */
export function xpForTask(rewardBRL: number): number {
  const bonus = Math.max(0, Math.floor(rewardBRL / XP_PER_BRL_STEP));
  return XP_BASE_PER_TASK + bonus;
}

/** Nível a partir do XP total acumulado. */
export function levelForXp(xp: number): number {
  return Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1;
}

/** XP que falta para o próximo nível. */
export function xpToNextLevel(xp: number): number {
  const level = levelForXp(xp);
  return level * XP_PER_LEVEL - xp;
}

/** Data local em YYYY-MM-DD. */
function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Sequência de dias consecutivos com tarefa concluída para um membro.
 * Conta para trás a partir de hoje; se hoje ainda não tem conclusão,
 * começa em ontem (tolerância de 1 dia para não zerar a sequência
 * no meio do dia).
 */
export function computeStreak(memberId: string, tasks: Task[]): number {
  const days = new Set<string>();
  for (const t of tasks) {
    if (t.status !== 'completed') continue;
    if (t.assigneeId !== memberId) continue;
    if (!t.completedAt) continue;
    days.add(dayKey(new Date(t.completedAt)));
  }
  if (days.size === 0) return 0;
  const today = new Date();
  let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Quantas tarefas um membro já concluiu (para o ranking). */
export function completedCount(memberId: string, tasks: Task[]): number {
  return tasks.filter(
    (t) => t.status === 'completed' && t.assigneeId === memberId,
  ).length;
}

/** Aplica o ganho de XP de uma tarefa concluída a um membro. */
export function applyTaskXp(member: Member, rewardBRL: number): {
  xp: number;
  level: number;
} {
  const xp = member.xp + xpForTask(rewardBRL);
  return { xp, level: levelForXp(xp) };
}
