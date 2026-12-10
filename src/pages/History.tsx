// Histórico: linha do tempo das tarefas concluídas e rejeitadas, com
// quem fez, quem financiou, recompensa, fotos de prova, links das duas
// transações na devnet (Solscan) e totais por membro e da casa.

import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useStore } from '../store';
import type { HistoryEntry, HistoryKind } from '../types';
import { solscanAccountUrl, solscanTxUrl } from '../lib/solana';

const KIND_LABELS: Record<HistoryKind, { label: string; classes: string }> = {
  created: { label: 'Criada', classes: 'bg-slate-100 text-slate-700' },
  claimed: { label: 'Assumida', classes: 'bg-sky-100 text-sky-800' },
  awaiting_approval: {
    label: 'Enviada para aprovação',
    classes: 'bg-amber-100 text-amber-800',
  },
  completed: { label: 'Concluída e paga', classes: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rejeitada', classes: 'bg-rose-100 text-rose-800' },
};

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TxLink({ signature, label }: { signature: string; label: string }) {
  return (
    <a
      href={solscanTxUrl(signature)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
    >
      {label} <ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}

export default function HistoryPage() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);
  const pot = useStore((s) => s.pot);
  const history = useStore((s) => s.history);
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [showAll, setShowAll] = useState(false);

  const memberName = (id?: string) =>
    members.find((m) => m.id === id)?.name ?? '—';

  // Só eventos de conclusão/rejeição entram na linha do tempo principal;
  // os demais ficam disponíveis no filtro "tudo".
  const timeline = useMemo(() => {
    const entries = showAll
      ? history
      : history.filter((e) => e.kind === 'completed' || e.kind === 'rejected');
    const filtered =
      memberFilter === 'all'
        ? entries
        : entries.filter(
            (e) => e.doerId === memberFilter || e.funderId === memberFilter,
          );
    return filtered
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [history, memberFilter, showAll]);

  const totals = useMemo(() => {
    const completed = history.filter((e) => e.kind === 'completed');
    const earnedByMember = new Map<string, number>();
    let houseTotal = 0;
    let paidTotal = 0;
    for (const e of completed) {
      paidTotal += e.doerAmountHTUSD ?? 0;
      houseTotal += e.houseAmountHTUSD ?? 0;
      if (e.doerId) {
        earnedByMember.set(
          e.doerId,
          (earnedByMember.get(e.doerId) ?? 0) + (e.doerAmountHTUSD ?? 0),
        );
      }
    }
    return {
      completedCount: completed.length,
      rejectedCount: history.filter((e) => e.kind === 'rejected').length,
      paidTotal,
      houseTotal,
      earnedByMember,
    };
  }, [history]);

  const taskById = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks],
  );

  function renderEntry(entry: HistoryEntry) {
    const kind = KIND_LABELS[entry.kind];
    const task = taskById.get(entry.taskId);
    return (
      <li
        key={entry.id}
        className="rounded-xl bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-bold">{entry.taskTitle}</h3>
            <p className="text-xs text-slate-400">
              {formatDateTime(entry.createdAt)}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${kind.classes}`}
          >
            {kind.label}
          </span>
        </div>

        <div className="mt-2 space-y-1 text-sm text-slate-700">
          <p>
            Executor: <strong>{memberName(entry.doerId)}</strong> · Financiador:{' '}
            <strong>{memberName(entry.funderId)}</strong>
          </p>
          <p>
            Recompensa: {formatBRL(entry.rewardBRL)} ·{' '}
            {entry.rewardUSDC.toFixed(2)} HTUSD (USDC de demonstração)
          </p>
          {entry.kind === 'completed' && (
            <>
              <p>
                Pago ao executor (90%):{' '}
                <strong>
                  {(entry.doerAmountHTUSD ?? 0).toFixed(2)} HTUSD
                </strong>
                {entry.payoutTxDoer && (
                  <>
                    {' · '}
                    <TxLink signature={entry.payoutTxDoer} label="Solscan" />
                  </>
                )}
              </p>
              <p>
                Repasse à casa (10%):{' '}
                <strong>
                  {(entry.houseAmountHTUSD ?? 0).toFixed(2)} HTUSD
                </strong>
                {entry.payoutTxHouse && (
                  <>
                    {' · '}
                    <TxLink signature={entry.payoutTxHouse} label="Solscan" />
                  </>
                )}
              </p>
              {task?.badgeMint && (
                <p>
                  Selo NFT da tarefa:{' '}
                  <a
                    href={solscanAccountUrl(task.badgeMint)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
                  >
                    ver o NFT no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                  {task.badgeMintTx && (
                    <>
                      {' · '}
                      <TxLink signature={task.badgeMintTx} label="Transação" />
                    </>
                  )}
                </p>
              )}
            </>
          )}
          {entry.note && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
              {entry.kind === 'rejected' ? 'Motivo: ' : ''}
              {entry.note}
            </p>
          )}
        </div>

        {task && (task.photoBefore || task.photoAfter) && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            {task.photoBefore && (
              <a href={task.photoBefore} target="_blank" rel="noreferrer">
                <img
                  src={task.photoBefore}
                  alt="Foto do antes"
                  className="h-24 w-full rounded-lg border border-slate-200 object-cover"
                />
                <span className="mt-1 block text-center text-xs text-slate-500">
                  Antes
                </span>
              </a>
            )}
            {task.photoAfter && (
              <a href={task.photoAfter} target="_blank" rel="noreferrer">
                <img
                  src={task.photoAfter}
                  alt="Foto do depois"
                  className="h-24 w-full rounded-lg border border-slate-200 object-cover"
                />
                <span className="mt-1 block text-center text-xs text-slate-500">
                  Depois
                </span>
              </a>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Histórico</h1>
        <p className="mt-1 text-slate-600">
          Todas as tarefas concluídas e rejeitadas, com quem fez, quem
          aprovou, quanto foi pago e os links das transações na devnet
          (Solscan).
        </p>
      </div>

      {/* Totais */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Concluídas</p>
          <p className="text-2xl font-bold">{totals.completedCount}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Rejeitadas</p>
          <p className="text-2xl font-bold">{totals.rejectedCount}</p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Total pago (90%)</p>
          <p className="text-2xl font-bold">
            {totals.paidTotal.toFixed(2)} HTUSD
          </p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Casa acumulada (10%)</p>
          <p className="text-2xl font-bold">
            {pot.houseBalanceUSDC.toFixed(2)} HTUSD
          </p>
          <p className="text-xs text-slate-400">
            neste histórico: {totals.houseTotal.toFixed(2)} HTUSD
          </p>
        </div>
      </div>

      {/* Ganho por membro */}
      {totals.earnedByMember.size > 0 && (
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">Ganho por membro</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {[...totals.earnedByMember.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([memberId, amount]) => (
                <li
                  key={memberId}
                  className="flex justify-between border-b border-slate-100 pb-1 last:border-0"
                >
                  <span>{memberName(memberId)}</span>
                  <strong>{amount.toFixed(2)} HTUSD</strong>
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          Membro
          <select
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
          >
            <option value="all">Todos</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
            className="h-4 w-4 accent-violet-600"
          />
          Mostrar também criações e aprovações pendentes
        </label>
      </div>

      {timeline.length === 0 ? (
        <p className="rounded-xl bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
          Nada por aqui ainda. Conclua e aprove uma tarefa para ver o
          pagamento registrado com os links da devnet.
        </p>
      ) : (
        <ul className="space-y-4">
          {timeline.map(renderEntry)}
        </ul>
      )}
    </div>
  );
}
