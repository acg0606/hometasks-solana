// Resumo semanal da família: tarefas concluídas na semana, quanto cada
// membro ganhou (90% da recompensa), quanto foi para a casa (10%),
// quanto resta no pote e quem mais ganhou. Valores em HTUSD (USDC de
// demonstração) + BRL, com preços do CoinGecko. Usado na página do Pote
// e na Início.

import { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { useStore } from '../store';
import { brlToUsdc, timeAgo, useNow, usdcToBrl } from '../lib/prices';
import { DEMO_TOKEN_LABEL } from '../lib/demoToken';

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatHTUSD(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} HTUSD`;
}

/** Segunda-feira 00:00 (horário local) da semana atual. */
function startOfWeek(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = d.getDay(); // 0 = domingo
  d.setDate(d.getDate() - ((day + 6) % 7));
  return d;
}

export default function WeeklyDigest() {
  const tasks = useStore((s) => s.tasks);
  const members = useStore((s) => s.members);
  const pot = useStore((s) => s.pot);
  const prices = useStore((s) => s.prices);
  const now = useNow(30_000);

  const digest = useMemo(() => {
    const weekStart = startOfWeek(new Date());
    const completed = tasks.filter((t) => t.status === 'completed');
    const inWeek = completed.filter((t) => {
      if (!t.completedAt) return false;
      return new Date(t.completedAt).getTime() >= weekStart.getTime();
    });
    const undated = completed.filter((t) => !t.completedAt);

    const earnedByMember = new Map<string, number>();
    let houseHTUSD = 0;
    for (const t of inWeek) {
      const reward = t.rewardUSDC || brlToUsdc(t.rewardBRL, prices);
      if (t.assigneeId) {
        earnedByMember.set(
          t.assigneeId,
          (earnedByMember.get(t.assigneeId) ?? 0) + reward * 0.9,
        );
      }
      houseHTUSD += reward * 0.1;
    }
    const perMember = members
      .map((m) => ({
        member: m,
        earnedHTUSD: earnedByMember.get(m.id) ?? 0,
      }))
      .filter((e) => e.earnedHTUSD > 0)
      .sort((a, b) => b.earnedHTUSD - a.earnedHTUSD);
    const topEarner = perMember[0] ?? null;
    const totalEarnedHTUSD = perMember.reduce((s, e) => s + e.earnedHTUSD, 0);

    return {
      weekStart,
      completedCount: inWeek.length,
      undatedCount: undated.length,
      perMember,
      topEarner,
      totalEarnedHTUSD,
      houseHTUSD,
    };
  }, [tasks, members, prices]);

  const weekLabel = digest.weekStart.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Resumo da semana</h2>
        <span className="text-xs text-slate-400">
          semana de {weekLabel} · Preços: CoinGecko{' '}
          {prices.stale
            ? '· preço em cache (fallback)'
            : `· atualizado ${timeAgo(prices.updatedAt, now)}`}
        </span>
      </div>

      <p className="mt-1 text-xs text-slate-500">{DEMO_TOKEN_LABEL}</p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Tarefas concluídas</p>
          <p className="text-xl font-bold">{digest.completedCount}</p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Total ganho (90%)</p>
          <p className="text-xl font-bold">{formatHTUSD(digest.totalEarnedHTUSD)}</p>
          <p className="text-xs text-slate-500">
            {formatBRL(usdcToBrl(digest.totalEarnedHTUSD, prices))}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Para a casa (10%)</p>
          <p className="text-xl font-bold">{formatHTUSD(digest.houseHTUSD)}</p>
          <p className="text-xs text-slate-500">
            {formatBRL(usdcToBrl(digest.houseHTUSD, prices))}
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Restante no pote</p>
          <p className="text-xl font-bold">{formatHTUSD(pot.balanceUSDC)}</p>
          <p className="text-xs text-slate-500">
            {formatBRL(usdcToBrl(pot.balanceUSDC, prices))}
          </p>
        </div>
      </div>

      {digest.undatedCount > 0 && (
        <p className="mt-3 text-xs text-amber-700">
          {digest.undatedCount} tarefa(s) concluída(s) sem data registrada não
          entram no total da semana.
        </p>
      )}

      {digest.topEarner && (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-medium">
          <Trophy className="h-4 w-4 text-amber-500" aria-hidden />
          Quem mais ganhou na semana: {digest.topEarner.member.name} (
          {formatHTUSD(digest.topEarner.earnedHTUSD)} ·{' '}
          {formatBRL(usdcToBrl(digest.topEarner.earnedHTUSD, prices))})
        </p>
      )}

      {digest.perMember.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {digest.perMember.map(({ member, earnedHTUSD }) => (
            <li
              key={member.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span>{member.name}</span>
              <span className="font-medium">
                {formatHTUSD(earnedHTUSD)} ·{' '}
                {formatBRL(usdcToBrl(earnedHTUSD, prices))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          Nenhuma tarefa concluída nesta semana ainda. Quando uma tarefa for
          aprovada como concluída, os ganhos aparecem aqui.
        </p>
      )}
    </section>
  );
}
