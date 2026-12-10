// Página DeFi: opções de investimento em Solana para os saldos ganhos
// nas tarefas — staking de SOL (estilo Marinade/Jito), empréstimo de
// USDC (estilo Kamino), troca HTUSD → SOL (estilo Jupiter) e manter
// parado. TUDO SIMULADO: nenhuma alocação envia transação a protocolo
// DeFi nenhum; os valores vivem só no localStorage e o valor em BRL/SOL
// usa os preços do CoinGecko. Devnet apenas, sem dinheiro real.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Coins, TrendingUp, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import {
  addAllocation,
  availableToInvest,
  DEFI_OPTIONS,
  earnedByMember,
  loadAllocations,
  optionById,
  projectedYield30d,
  removeAllocation,
  type DefiAllocation,
} from '../lib/defi';
import { timeAgo, useNow, usdcToBrl, usdcToSol } from '../lib/prices';

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatHTUSD(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} HTUSD`;
}

function formatSOL(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })} SOL`;
}

function formatApy(apy: number | null): string {
  if (apy === null) return 'sem rendimento';
  return `~${(apy * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% ao ano`;
}

export default function DeFiPage() {
  const members = useStore((s) => s.members);
  const history = useStore((s) => s.history);
  const prices = useStore((s) => s.prices);
  const now = useNow(30_000);

  const [allocations, setAllocations] = useState<DefiAllocation[]>(() =>
    loadAllocations(),
  );
  const [memberId, setMemberId] = useState('');
  const [optionId, setOptionId] = useState(DEFI_OPTIONS[0].id);
  const [amount, setAmount] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const member = members.find((m) => m.id === memberId) ?? members[0] ?? null;
  const selectedOption = optionById(optionId) ?? DEFI_OPTIONS[0];

  const earned = member ? earnedByMember(member.id, history) : 0;
  const available = member
    ? availableToInvest(member.id, history, allocations)
    : 0;
  const myAllocations = useMemo(
    () =>
      member
        ? allocations.filter((a) => a.memberId === member.id)
        : [],
    [allocations, member],
  );
  const totalAllocated = myAllocations.reduce((s, a) => s + a.amountHTUSD, 0);
  const totalYield30d = myAllocations.reduce(
    (s, a) => s + projectedYield30d(a, optionById(a.optionId) ?? DEFI_OPTIONS[0]),
    0,
  );
  const amountNum = Number(amount.replace(',', '.'));

  function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!member) {
      setFormError('Cadastre um membro da família primeiro.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setFormError('Informe um valor maior que zero para investir.');
      return;
    }
    if (amountNum > available) {
      setFormError(
        `Você só tem ${formatHTUSD(available)} disponível para investir. ` +
          `O valor precisa vir dos ganhos em tarefas concluídas.`,
      );
      return;
    }
    addAllocation(member.id, selectedOption.id, amountNum);
    setAllocations(loadAllocations());
    setAmount('');
  }

  function handleRemove(id: string) {
    removeAllocation(id);
    setAllocations(loadAllocations());
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">DeFi</h1>
        <p className="mt-1 text-slate-600">
          Opções de investimento em Solana para os saldos ganhos nas tarefas
          — deixar os USDC rendendo, fazer staking de SOL ou trocar por SOL.
          Os valores em reais e em SOL usam a cotação do CoinGecko.
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="flex items-start gap-1.5 font-semibold">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          SIMULADO — devnet apenas, sem transação real em protocolo DeFi
        </p>
        <p className="mt-1">
          Nenhuma alocação aqui envia transação para Marinade, Jito, Kamino,
          Jupiter ou qualquer protocolo. É uma simulação educativa guardada
          só no navegador: o saldo investido é o que o membro ganhou em
          tarefas concluídas (HTUSD de demonstração), e os APYs são valores
          de referência aproximados — não são consultados ao vivo.
        </p>
      </div>

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-medium">Nenhuma família cadastrada ainda.</p>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre os membros em Família ou carregue uma família de exemplo
            na página inicial para testar o fluxo.
          </p>
          <Link
            to="/"
            className="mt-3 inline-block rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            Ir para o Início
          </Link>
        </div>
      ) : (
        <>
          {/* Saldo disponível */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Ganho em tarefas (90%)</p>
              <p className="text-2xl font-bold">{formatHTUSD(earned)}</p>
              <p className="text-sm text-slate-600">
                {formatBRL(usdcToBrl(earned, prices))} ·{' '}
                {formatSOL(usdcToSol(earned, prices))}
              </p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Investido (simulado)</p>
              <p className="text-2xl font-bold">{formatHTUSD(totalAllocated)}</p>
              <p className="text-sm text-slate-600">
                {formatBRL(usdcToBrl(totalAllocated, prices))} ·{' '}
                {formatSOL(usdcToSol(totalAllocated, prices))}
              </p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Disponível para investir</p>
              <p className="text-2xl font-bold">{formatHTUSD(available)}</p>
              <p className="text-sm text-slate-600">
                {formatBRL(usdcToBrl(available, prices))} ·{' '}
                {formatSOL(usdcToSol(available, prices))}
              </p>
            </div>
          </div>

          <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
            <span>Preços: CoinGecko</span>
            {prices.stale ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                {prices.source === 'cache'
                  ? 'preço em cache (fallback)'
                  : 'cotação de referência (offline)'}
              </span>
            ) : (
              <span>atualizado {timeAgo(prices.updatedAt, now)}</span>
            )}
            <span>· APYs de referência, não consultados ao vivo.</span>
          </p>

          {/* Investir */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <h2 className="flex items-center gap-1.5 text-lg font-bold">
              <TrendingUp className="h-5 w-5 text-violet-600" aria-hidden />
              Investir saldo ganho
            </h2>
            <form onSubmit={handleAllocate} className="mt-3 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-sm font-medium">
                  Membro
                  <select
                    value={member?.id ?? ''}
                    onChange={(e) => setMemberId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  >
                    {members
                      .filter((m) => m.role !== 'casa')
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block text-sm font-medium">
                  Opção
                  <select
                    value={optionId}
                    onChange={(e) => setOptionId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  >
                    {DEFI_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({formatApy(o.apy)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium">
                  Valor (HTUSD)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Ex.: 2"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="font-medium">{selectedOption.name}</p>
                <p className="mt-0.5">{selectedOption.description}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Protocolo de referência: {selectedOption.protocol} ·{' '}
                  {formatApy(selectedOption.apy)} (referência) ·{' '}
                  {selectedOption.risk}
                </p>
                {amountNum > 0 && selectedOption.apy !== null && (
                  <p className="mt-1 text-xs font-medium text-violet-800">
                    Rendimento simulado em 30 dias: ≈{' '}
                    {formatHTUSD(amountNum * selectedOption.apy * (30 / 365))}{' '}
                    ({formatBRL(
                      usdcToBrl(
                        amountNum * selectedOption.apy * (30 / 365),
                        prices,
                      ),
                    )}
                    )
                  </p>
                )}
              </div>

              {formError && (
                <p className="text-sm text-rose-700">{formError}</p>
              )}

              <button
                type="submit"
                className="rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                disabled={!member || available <= 0}
              >
                Investir (simulado)
              </button>
              {available <= 0 && member && (
                <p className="text-sm text-slate-500">
                  {member.name} ainda não tem saldo disponível: conclua e
                  aprove uma tarefa para ganhar HTUSD e poder investir.
                </p>
              )}
            </form>
          </section>

          {/* Opções disponíveis */}
          <section>
            <h2 className="text-lg font-bold">Opções disponíveis</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {DEFI_OPTIONS.map((o) => (
                <article
                  key={o.id}
                  className="rounded-xl bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold">{o.name}</h3>
                    <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
                      {formatApy(o.apy)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{o.description}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {o.protocol} · {o.risk}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* Minhas alocações */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <h2 className="flex items-center gap-1.5 text-lg font-bold">
              <Coins className="h-5 w-5 text-violet-600" aria-hidden />
              Minhas alocações (simuladas)
            </h2>
            {myAllocations.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Nenhuma alocação ainda. Escolha uma opção acima e invista
                parte do saldo ganho.
              </p>
            ) : (
              <>
                <ul className="mt-3 space-y-2">
                  {myAllocations.map((a) => {
                    const opt = optionById(a.optionId);
                    const yield30 = opt
                      ? projectedYield30d(a, opt)
                      : 0;
                    return (
                      <li
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                      >
                        <span>
                          <span className="font-medium">
                            {opt?.name ?? a.optionId}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {new Date(a.createdAt).toLocaleString('pt-BR')} ·{' '}
                            {opt ? formatApy(opt.apy) : ''} (referência)
                          </span>
                        </span>
                        <span className="text-right">
                          <span className="font-medium">
                            {formatHTUSD(a.amountHTUSD)}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {formatBRL(usdcToBrl(a.amountHTUSD, prices))} ·{' '}
                            {formatSOL(usdcToSol(a.amountHTUSD, prices))}
                            {yield30 > 0 &&
                              ` · +${formatHTUSD(yield30)} em 30 dias (simulado)`}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemove(a.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white"
                          title="Remover alocação simulada"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          Retirar
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-sm text-slate-600">
                  Total investido: <strong>{formatHTUSD(totalAllocated)}</strong>{' '}
                  ({formatBRL(usdcToBrl(totalAllocated, prices))} ·{' '}
                  {formatSOL(usdcToSol(totalAllocated, prices))}) · rendimento
                  simulado em 30 dias: ≈{' '}
                  <strong>{formatHTUSD(totalYield30d)}</strong> (
                  {formatBRL(usdcToBrl(totalYield30d, prices))}).
                </p>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
