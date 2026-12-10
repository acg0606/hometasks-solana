// Pagamento de tarefas na devnet — 90% para quem fez, 10% para a casa.
//
// Regras aplicadas aqui (não só na interface):
//   - Só o financiador da tarefa pode aprovar o pagamento. Qualquer outro
//     membro recebe erro — mesmo que a interface esconda o botão.
//   - A tarefa precisa estar em `awaiting_approval` e ter um executor.
//   - O pagamento é feito em HTUSD (USDC de demonstração, devnet) com
//     transferências SPL reais via `transferFromPot` (lib/demoToken.ts).
//   - Falha no pagamento NÃO conclui a tarefa: ela continua em
//     `awaiting_approval` e pode ser tentada de novo. Se a primeira
//     transferência (executor) já tiver ido e a segunda (casa) falhar,
//     a repetição reutiliza a assinatura existente — nunca paga duas vezes.
//
// Devnet apenas, sem dinheiro real.

import { PublicKey } from '@solana/web3.js';
import { useStore } from '../store';
import type { Member, Task } from '../types';
import {
  getPotBalance,
  HTUSD_BASE,
  transferFromPot,
} from './demoToken';
import { getHouseRecipient } from './house';
import { applyTaskXp, computeStreak } from './gamification';
import { solscanTxUrl } from './solana';

/** Re-exportado por compatibilidade: quem recebe os 10% (ver lib/house.ts). */
export { getHouseRecipient } from './house';

export interface PayoutResult {
  txDoer: string;
  txHouse: string;
  totalHTUSD: number;
  doerAmountHTUSD: number;
  houseAmountHTUSD: number;
  doerTxUrl: string;
  houseTxUrl: string;
}

/** Divide a recompensa em unidades base (6 decimais): 90% executor, 10% casa. */
export function splitReward(rewardUSDC: number): {
  totalBase: number;
  doerBase: number;
  houseBase: number;
} {
  const totalBase = Math.round(rewardUSDC * HTUSD_BASE);
  const doerBase = Math.floor(totalBase * 0.9);
  return { totalBase, doerBase, houseBase: totalBase - doerBase };
}

/** Traduz erros de RPC/rede para mensagens em PT-BR, sem vazar detalhe técnico. */
export function friendlyPayoutError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/Saldo insuficiente no pote/i.test(raw)) return raw;
  if (/airdrop/i.test(raw)) return raw;
  if (/insufficient funds|InsufficientFunds/i.test(raw)) {
    return 'Saldo insuficiente em SOL na carteira do pote para pagar as taxas da devnet. Tente novamente em instantes.';
  }
  if (/fetch failed|Failed to fetch|NetworkError|network|timeout|timed out|504|502|503/i.test(raw)) {
    return 'Falha de rede ao falar com a devnet. Verifique a conexão e tente novamente — a tarefa continua aguardando aprovação.';
  }
  if (/Blockhash not found|blockhash/i.test(raw)) {
    return 'A devnet não respondeu a tempo. Tente aprovar novamente — nenhum pagamento foi concluído.';
  }
  return `Não foi possível concluir o pagamento na devnet: ${raw}`;
}

export interface PayoutInput {
  taskId: string;
  /** Membro que está agindo agora (quem clicou em aprovar). */
  actingMemberId: string;
}

/**
 * Aprova a tarefa e paga na devnet. Lança Error com mensagem em PT-BR em
 * qualquer falha — nesse caso a tarefa continua em `awaiting_approval`.
 */
export async function executeTaskPayout(
  input: PayoutInput,
): Promise<PayoutResult> {
  const state = useStore.getState();
  const task = state.tasks.find((t) => t.id === input.taskId);
  if (!task) throw new Error('Tarefa não encontrada.');
  if (task.status !== 'awaiting_approval') {
    throw new Error('A tarefa precisa estar aguardando aprovação para ser paga.');
  }
  // --- Aplicação da regra "financiador = aprovador" (lado da lógica) ---
  if (input.actingMemberId !== task.funderId) {
    throw new Error(
      'Somente quem financiou a tarefa pode aprovar o pagamento.',
    );
  }
  const funder = state.members.find((m) => m.id === task.funderId);
  const doer: Member | undefined = task.assigneeId
    ? state.members.find((m) => m.id === task.assigneeId)
    : undefined;
  if (!doer) throw new Error('A tarefa não tem executor para receber o pagamento.');
  if (!doer.walletPublicKey) {
    throw new Error('O executor não tem carteira de demonstração.');
  }

  const { totalBase, doerBase, houseBase } = splitReward(task.rewardUSDC);
  if (totalBase <= 0) {
    throw new Error('A recompensa da tarefa precisa ser maior que zero.');
  }
  const totalHTUSD = totalBase / HTUSD_BASE;
  const doerAmountHTUSD = doerBase / HTUSD_BASE;
  const houseAmountHTUSD = houseBase / HTUSD_BASE;

  // Saldo real na cadeia (fonte da verdade) antes de transferir.
  let potOnChain: number;
  try {
    potOnChain = await getPotBalance();
  } catch (err) {
    throw new Error(friendlyPayoutError(err));
  }
  if (potOnChain + 1e-9 < totalHTUSD) {
    throw new Error(
      `Saldo insuficiente no pote: há ${potOnChain.toFixed(2)} HTUSD na devnet ` +
        `e a recompensa é de ${totalHTUSD.toFixed(2)} HTUSD. Deposite no pote antes de aprovar.`,
    );
  }

  // 1) 90% ao executor (reutiliza a assinatura se uma tentativa anterior
  // já tiver pago esta parte — nunca paga duas vezes).
  let txDoer = task.payoutTxDoer;
  try {
    if (!txDoer) {
      txDoer = await transferFromPot(
        new PublicKey(doer.walletPublicKey),
        doerAmountHTUSD,
      );
      // Registra já a primeira parte, para a repetição não duplicar.
      useStore.getState().updateTask(task.id, { payoutTxDoer: txDoer });
    }
  } catch (err) {
    throw new Error(friendlyPayoutError(err));
  }

  // 2) 10% à casa.
  const house = getHouseRecipient();
  let txHouse = task.payoutTxHouse;
  try {
    if (!txHouse) {
      txHouse = await transferFromPot(house.publicKey, houseAmountHTUSD);
    }
  } catch (err) {
    throw new Error(
      `${friendlyPayoutError(err)} O pagamento ao executor já foi feito ` +
        `(tx ${txDoer}) e está registrado na tarefa — aprove novamente para completar o repasse à casa.`,
    );
  }

  // 3) Tudo pago: conclui a tarefa, atualiza saldos e registra o histórico.
  const completedAt = new Date().toISOString();
  const fresh = useStore.getState();
  let newPotBalance = Math.max(
    0,
    fresh.pot.balanceUSDC - totalHTUSD,
  );
  try {
    newPotBalance = await getPotBalance();
  } catch {
    // Mantém o cálculo local se a leitura falhar.
  }
  useStore.getState().updateTask(task.id, {
    status: 'completed',
    payoutTxDoer: txDoer,
    payoutTxHouse: txHouse,
    completedAt,
  });
  // Gamificação: o executor ganha XP pela tarefa concluída
  // (10 XP + 1 XP a cada R$ 5,00 — ver lib/gamification.ts) e a
  // sequência é recalculada a partir das tarefas concluídas.
  // O membro "casa" não ganha XP.
  if (doer.role !== 'casa') {
    const xpGain = applyTaskXp(doer, task.rewardBRL);
    const tasksAfter = useStore.getState().tasks;
    useStore.getState().updateMember(doer.id, {
      xp: xpGain.xp,
      level: xpGain.level,
      streak: computeStreak(doer.id, tasksAfter),
    });
  }
  useStore.getState().setPot({
    balanceUSDC: newPotBalance,
    houseBalanceUSDC: fresh.pot.houseBalanceUSDC + houseAmountHTUSD,
  });
  useStore.getState().addPotEvent({
    type: 'payout',
    amountHTUSD: doerAmountHTUSD,
    amountBRL: task.rewardBRL * 0.9,
    memberId: doer.id,
    memberName: doer.name,
    txSignature: txDoer,
    note: `Pagamento da tarefa "${task.title}" (90%)`,
  });
  useStore.getState().addPotEvent({
    type: 'house',
    amountHTUSD: houseAmountHTUSD,
    amountBRL: task.rewardBRL * 0.1,
    memberId: house.memberId,
    memberName: 'Pote da casa',
    txSignature: txHouse,
    note: `Repasse da tarefa "${task.title}" (10%)`,
  });
  useStore.getState().addHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    kind: 'completed',
    doerId: doer.id,
    funderId: task.funderId,
    rewardBRL: task.rewardBRL,
    rewardUSDC: task.rewardUSDC,
    doerAmountHTUSD,
    houseAmountHTUSD,
    payoutTxDoer: txDoer,
    payoutTxHouse: txHouse,
    note: funder ? `Aprovado por ${funder.name}.` : undefined,
  });

  return {
    txDoer,
    txHouse,
    totalHTUSD,
    doerAmountHTUSD,
    houseAmountHTUSD,
    doerTxUrl: solscanTxUrl(txDoer),
    houseTxUrl: solscanTxUrl(txHouse),
  };
}

export interface RejectInput {
  taskId: string;
  /** Membro que está agindo agora (quem clicou em rejeitar). */
  actingMemberId: string;
  note: string;
}

/**
 * Rejeita a entrega: só o financiador pode rejeitar. A tarefa volta para
 * `claimed` (ou `pending`, se não houver mais executor) com o motivo
 * registrado, para o executor refazer.
 */
export function rejectTaskApproval(input: RejectInput): Task {
  const state = useStore.getState();
  const task = state.tasks.find((t) => t.id === input.taskId);
  if (!task) throw new Error('Tarefa não encontrada.');
  if (task.status !== 'awaiting_approval') {
    throw new Error('Só é possível rejeitar uma tarefa aguardando aprovação.');
  }
  if (input.actingMemberId !== task.funderId) {
    throw new Error('Somente quem financiou a tarefa pode rejeitar a entrega.');
  }
  const note = input.note.trim();
  if (!note) throw new Error('Escreva o motivo da rejeição para o executor saber o que refazer.');
  const nextStatus: Task['status'] = task.assigneeId ? 'claimed' : 'pending';
  useStore.getState().updateTask(task.id, {
    status: nextStatus,
    rejectionNote: note,
  });
  useStore.getState().addHistoryEntry({
    taskId: task.id,
    taskTitle: task.title,
    kind: 'rejected',
    doerId: task.assigneeId,
    funderId: task.funderId,
    rewardBRL: task.rewardBRL,
    rewardUSDC: task.rewardUSDC,
    note,
  });
  const updated = useStore.getState().tasks.find((t) => t.id === task.id);
  if (!updated) throw new Error('Tarefa não encontrada após a rejeição.');
  return updated;
}
