// Cofre da Casa — o pote da casa (10% de cada pagamento) como cofre
// compartilhado com governança multisig em-app (demo).
//
// Regras (decisão do Andre, 11 Dec 2026):
//   - Qualquer membro propõe investir ou sacar; o proponente já conta
//     como aprovado; TODOS os outros membros precisam aprovar, uma vez
//     cada, dentro de 12 horas. Com unanimidade, executa na hora. Sem
//     unanimidade até o fim da janela, a proposta expira sem executar.
//   - Investimentos são SIMULADOS (posições no navegador, valor ao vivo
//     do CoinGecko onde houver preço); saques são REAIS: transferência
//     SPL de HTUSD na devnet a partir da carteira da casa, com Solscan.
//   - Isto é governança em-app, NÃO multisig on-chain (ex.: Squads):
//     a carteira do cofre continua sendo a carteira demo existente.
//     Multisig on-chain via Squads é o próximo passo (ver README).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Clock,
  ExternalLink,
  Landmark,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Vault,
  Wallet,
} from 'lucide-react';
import { useStore } from '../store';
import {
  fetchPrices,
  timeAgo,
  useNow,
  usdcToBrl,
  usdcToSol,
} from '../lib/prices';
import { DEMO_TOKEN_LABEL } from '../lib/demoToken';
import { getHouseRecipient } from '../lib/house';
import { solscanAccountUrl, solscanTxUrl } from '../lib/solana';
import { MemberImage } from '../components/Avatar';
import {
  VAULT_INVESTMENTS,
  VAULT_NFT_COLLECTIONS,
  VAULT_PROFILES,
  VAULT_RESEARCH_NOTE,
  VAULT_STATUS_LABELS,
  approveVaultProposal,
  createVaultProposal,
  getVaultOnChainBalance,
  isVaultProposalExpired,
  retryVaultExecution,
  sweepExpiredVaultProposals,
  vaultDisplayStatus,
  vaultInvestedTotal,
  vaultInvestmentById,
  vaultMissingApprovers,
  vaultPositionValue,
  vaultPositionsValue,
  vaultVoters,
} from '../lib/vault';
import type { VaultInvestmentKind, VaultProposal } from '../types';
import { VAULT_WINDOW_MS } from '../types';

const ACTING_MEMBER_KEY = 'hometasks-solana-acting-member';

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

function shortAddr(addr: string): string {
  return addr.length > 12 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}

/** Contagem regressiva da janela: "11h 23m 10s" ou "expirada". */
function countdownText(deadlineAt: string, nowMs: number): string {
  const diff = new Date(deadlineAt).getTime() - nowMs;
  if (diff <= 0) return 'janela encerrada';
  const totalSeconds = Math.floor(diff / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-sky-100 text-sky-800',
  executed: 'bg-emerald-100 text-emerald-800',
  expired: 'bg-slate-200 text-slate-600',
};

export default function VaultPage() {
  const members = useStore((s) => s.members);
  const pot = useStore((s) => s.pot);
  const prices = useStore((s) => s.prices);
  const setPrices = useStore((s) => s.setPrices);
  const proposals = useStore((s) => s.vaultProposals);
  const positions = useStore((s) => s.vaultPositions);
  const now = useNow(1000);

  // Quem está usando o app agora (mesma escolha da tela de Tarefas).
  const [actingMemberId, setActingMemberId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ACTING_MEMBER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const actingMember =
    members.find((m) => m.id === actingMemberId) ?? members[0] ?? null;
  useEffect(() => {
    if (actingMember) {
      try {
        window.localStorage.setItem(ACTING_MEMBER_KEY, actingMember.id);
      } catch {
        // Sem localStorage: a escolha vive só nesta sessão.
      }
    }
  }, [actingMember]);

  const [onChainHouse, setOnChainHouse] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Formulário de nova proposta
  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState<'invest' | 'withdraw'>('invest');
  const [investmentKind, setInvestmentKind] = useState<VaultInvestmentKind>('lst-jitosol');
  const [nftCollection, setNftCollection] = useState(VAULT_NFT_COLLECTIONS[0]);
  const [amount, setAmount] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Aprovação / retry por proposta
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Record<string, string>>({});

  const voters = useMemo(() => vaultVoters(members), [members]);
  const houseRecipient = getHouseRecipient();
  const invested = vaultInvestedTotal(positions);
  const positionsValue = vaultPositionsValue(positions, prices, now);
  const positionsPnl = positionsValue - invested;
  const amountNum = Number(amount.replace(',', '.'));

  const refreshBalances = useCallback(async () => {
    setRefreshing(true);
    try {
      const bal = await getVaultOnChainBalance();
      setOnChainHouse(bal);
    } catch {
      // Sem conexão com a devnet: mantém o último valor conhecido.
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    sweepExpiredVaultProposals();
    refreshBalances();
    fetchPrices().then(setPrices);
  }, [refreshBalances, setPrices]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!actingMember) {
      setFormError('Cadastre um membro da família antes de propor no cofre.');
      return;
    }
    setFormBusy(true);
    try {
      const proposal = await createVaultProposal({
        kind,
        proposerId: actingMember.id,
        amountHTUSD: amountNum,
        investmentKind: kind === 'invest' ? investmentKind : undefined,
        nftCollection:
          kind === 'invest' && investmentKind === 'buy-nft'
            ? nftCollection
            : undefined,
        destinationMemberId: kind === 'withdraw' ? destinationId : undefined,
        reason: kind === 'withdraw' ? reason : undefined,
      });
      setFormSuccess(
        proposal.status === 'executed'
          ? `Proposta executada na hora (unanimidade imediata): ${proposal.title}`
          : `Proposta criada! ${proposal.title} — todos os membros têm 12 horas para aprovar.`,
      );
      setAmount('');
      setReason('');
      setShowForm(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível criar a proposta.',
      );
    } finally {
      setFormBusy(false);
    }
  }

  async function handleApprove(proposal: VaultProposal) {
    if (!actingMember) return;
    setActionBusy(proposal.id);
    setActionError((prev) => ({ ...prev, [proposal.id]: '' }));
    try {
      await approveVaultProposal(proposal.id, actingMember.id);
    } catch (err) {
      setActionError((prev) => ({
        ...prev,
        [proposal.id]:
          err instanceof Error ? err.message : 'Não foi possível aprovar.',
      }));
    } finally {
      setActionBusy(null);
    }
  }

  async function handleRetry(proposal: VaultProposal) {
    setActionBusy(proposal.id);
    setActionError((prev) => ({ ...prev, [proposal.id]: '' }));
    try {
      await retryVaultExecution(proposal.id);
    } catch (err) {
      setActionError((prev) => ({
        ...prev,
        [proposal.id]:
          err instanceof Error ? err.message : 'Não foi possível tentar de novo.',
      }));
    } finally {
      setActionBusy(null);
    }
  }

  const pendingProposals = proposals.filter(
    (p) => vaultDisplayStatus(p, now) === 'pending',
  );
  const decidedProposals = proposals.filter(
    (p) => vaultDisplayStatus(p, now) !== 'pending',
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Vault className="h-6 w-6 text-violet-600" aria-hidden />
          Cofre da Casa
        </h1>
        <p className="mt-1 text-slate-600">
          O pote da casa — os 10% de cada pagamento — virou um cofre
          compartilhado: qualquer membro propõe investir ou sacar, e a ação
          só acontece com a aprovação de <strong>todos os membros em até 12 horas</strong>.
          Sem unanimidade, a proposta expira sem executar.
        </p>
      </div>

      <div className="rounded-xl border border-violet-300 bg-violet-50 p-4 text-sm text-violet-900">
        <p className="flex items-start gap-1.5 font-semibold">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Governança multisig em-app (demo) — não é multisig on-chain
        </p>
        <p className="mt-1">
          As aprovações são registradas por membro neste app e a execução só
          acontece após unanimidade — mas a carteira do cofre continua sendo
          a carteira de demonstração existente (membro “Pote da casa” ou
          carteira dedicada), não um programa multisig on-chain. Multisig
          on-chain via Squads é o próximo passo; nada aqui deve ser lido
          como se a carteira já fosse multisig de verdade.
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">{DEMO_TOKEN_LABEL}</p>
        <p className="mt-1">
          Investimentos do cofre são <strong>SIMULADOS</strong> — nenhuma
          transação vai para Marinade, Kamino, Jupiter ou Magic Eden de
          verdade. Saques são <strong>REAIS na devnet</strong>: transferência
          SPL de HTUSD da carteira da casa para a carteira do membro, com
          assinatura no Solscan.
        </p>
      </div>

      {/* Saldos */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-amber-400 to-orange-500" />
          <div className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
              <Landmark className="h-4 w-4" aria-hidden /> Saldo do cofre
            </p>
            <p className="mt-1 text-2xl font-bold">{formatHTUSD(pot.houseBalanceUSDC)}</p>
            <p className="mt-1 text-sm text-slate-600">
              {formatBRL(usdcToBrl(pot.houseBalanceUSDC, prices))} ·{' '}
              {formatSOL(usdcToSol(pot.houseBalanceUSDC, prices))}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Disponível para propor investir ou sacar
            </p>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-violet-500 to-fuchsia-500" />
          <div className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
              <Wallet className="h-4 w-4" aria-hidden /> Na cadeia (devnet)
            </p>
            <p className="mt-1 text-2xl font-bold">
              {onChainHouse === null ? '—' : formatHTUSD(onChainHouse)}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Carteira da casa: {shortAddr(houseRecipient.publicKey.toBase58())}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              <a
                href={solscanAccountUrl(houseRecipient.publicKey.toBase58())}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
              >
                Ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
              {refreshing ? ' · atualizando…' : ''}
            </p>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-emerald-400 to-teal-500" />
          <div className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
              <TrendingUp className="h-4 w-4" aria-hidden /> Investido (simulado)
            </p>
            <p className="mt-1 text-2xl font-bold">{formatHTUSD(invested)}</p>
            <p className="mt-1 text-sm text-slate-600">
              {positions.length === 0
                ? 'Nenhuma posição ainda'
                : `${positions.length} ${positions.length === 1 ? 'posição' : 'posições'} ativas`}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Valor ao vivo: {formatHTUSD(positionsValue)}
            </p>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-sky-400 to-indigo-500" />
          <div className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
              <TrendingUp className="h-4 w-4" aria-hidden /> Resultado das posições
            </p>
            <p
              className={`mt-1 text-2xl font-bold ${
                positionsPnl > 0
                  ? 'text-emerald-600'
                  : positionsPnl < 0
                    ? 'text-rose-600'
                    : ''
              }`}
            >
              {positionsPnl > 0 ? '+' : ''}
              {formatHTUSD(positionsPnl)}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {formatBRL(usdcToBrl(positionsPnl, prices))} · simulado
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Preços ao vivo: CoinGecko{' '}
              {prices.stale ? '(em cache)' : `· atualizado ${timeAgo(prices.updatedAt, now)}`}
            </p>
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
        <button
          type="button"
          onClick={() => {
            sweepExpiredVaultProposals();
            refreshBalances();
            fetchPrices().then(setPrices);
          }}
          className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100"
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          Atualizar saldos e preços
        </button>
        <span>
          Janela de votação: {VAULT_WINDOW_MS / 3600_000} horas, unanimidade de
          todos os membros.
        </span>
      </p>

      {members.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-medium">Nenhuma família cadastrada ainda.</p>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre os membros em Família ou carregue uma família de exemplo
            na página inicial para usar o cofre.
          </p>
          <Link
            to="/"
            className="mt-3 inline-block rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            Ir para o Início
          </Link>
        </div>
      ) : voters.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="font-medium">Só o pote da casa está cadastrado.</p>
          <p className="mt-1 text-sm text-slate-500">
            O cofre precisa de membros de verdade para votar. Cadastre pelo
            menos um membro da família.
          </p>
        </div>
      ) : (
        <>
          {/* Quem está agindo */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <label className="block max-w-sm">
              <span className="text-sm font-medium text-slate-700">
                Quem está agindo agora (você)
              </span>
              <select
                value={actingMember?.id ?? ''}
                onChange={(e) => setActingMemberId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {voters.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-2 text-xs text-slate-500">
              Na demo, você escolhe quem está agindo no seletor acima — cada
              membro aprova uma vez, com seu próprio nome registrado. O
              proponente já conta como aprovado.
            </p>
          </section>

          {/* Nova proposta */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Nova proposta</h2>
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
              >
                {showForm ? 'Fechar formulário' : 'Propor no cofre'}
              </button>
            </div>
            {showForm && (
              <form onSubmit={handleCreate} className="mt-4 space-y-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setKind('invest')}
                    className={`rounded-full px-4 py-2 text-sm font-semibold ${
                      kind === 'invest'
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Investir
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('withdraw')}
                    className={`rounded-full px-4 py-2 text-sm font-semibold ${
                      kind === 'withdraw'
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Sacar
                  </button>
                </div>

                {kind === 'invest' ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm font-medium">
                        Opção de investimento
                        <select
                          value={investmentKind}
                          onChange={(e) =>
                            setInvestmentKind(e.target.value as VaultInvestmentKind)
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                        >
                          {VAULT_INVESTMENTS.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} —{' '}
                              {o.apy === null
                                ? 'sem rendimento'
                                : `~${(o.apy * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% a.a.`}
                              {o.tvl ? ` · TVL ${o.tvl}` : ''} · risco{' '}
                              {o.risk.toLowerCase()}
                            </option>
                          ))}
                        </select>
                      </label>
                      {investmentKind === 'buy-nft' && (
                        <label className="block text-sm font-medium">
                          Coleção do NFT
                          <select
                            value={nftCollection}
                            onChange={(e) => setNftCollection(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                          >
                            {VAULT_NFT_COLLECTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                    {(() => {
                      const opt = vaultInvestmentById(investmentKind);
                      if (!opt) return null;
                      return (
                        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                          <p className="flex flex-wrap items-center gap-2 font-medium">
                            {opt.name}
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                opt.risk === 'Alto'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              risco {opt.risk.toLowerCase()}
                            </span>
                            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
                              {opt.apy === null
                                ? 'sem rendimento'
                                : `~${(opt.apy * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% ao ano`}
                              {opt.apyNote ? ` (${opt.apyNote})` : ''}
                            </span>
                          </p>
                          <p className="mt-0.5">{opt.description}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Protocolo: {opt.protocol}
                            {opt.tvl ? ` · TVL ${opt.tvl}` : ''} · dados de
                            11 dez 2026
                          </p>
                          <p
                            className={`mt-1 text-xs font-medium ${
                              opt.risk === 'Alto' ? 'text-rose-700' : 'text-slate-600'
                            }`}
                          >
                            {opt.riskNote}
                          </p>
                        </div>
                      );
                    })()}
                  </>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium">
                      Sacar para a carteira de
                      <select
                        value={destinationId}
                        onChange={(e) => setDestinationId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                      >
                        <option value="">Escolha um membro…</option>
                        {voters.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm font-medium">
                      Motivo do saque
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Ex.: pagar conta de luz"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                      />
                    </label>
                  </div>
                )}

                <label className="block max-w-sm text-sm font-medium">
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
                <p className="text-sm text-slate-600">
                  Disponível no cofre:{' '}
                  <strong>{formatHTUSD(pot.houseBalanceUSDC)}</strong>
                  {kind === 'invest' && amountNum > 0 && (
                    <>
                      {' · '}
                      {(() => {
                        const opt = vaultInvestmentById(investmentKind);
                        if (!opt) return 'preço informado por você na proposta';
                        if (opt.category === 'stake' || opt.category === 'buy-sol') {
                          return `≈ ${formatSOL(amountNum / (prices.solUSD || 1))} na cotação ao vivo (1 SOL = ${formatBRL(prices.solBRL)})`;
                        }
                        if (opt.category === 'lend' && opt.apy !== null) {
                          return `≈ ${(opt.apy * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% ao ano (11 dez 2026, simulado)`;
                        }
                        if (
                          (opt.category === 'lp' || opt.category === 'jlp') &&
                          opt.apy !== null
                        ) {
                          return `rendimento em taxas, variável — APY da pesquisa: ~${(opt.apy * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% ao ano (pode cair rápido)`;
                        }
                        return 'preço informado por você na proposta';
                      })()}
                    </>
                  )}
                </p>

                {formError && (
                  <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{formError}</p>
                )}

                <button
                  type="submit"
                  disabled={formBusy || !actingMember || amountNum <= 0}
                  className="rounded-full bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {formBusy
                    ? 'Criando proposta…'
                    : `Criar proposta — ${actingMember?.name ?? ''} já aprova`}
                </button>
                <p className="text-xs text-slate-500">
                  Ao criar, você já conta como aprovado. Todos os outros
                  membros têm 12 horas para aprovar — sem unanimidade, a
                  proposta expira sem executar.
                </p>
              </form>
            )}
            {/* Fora do formulário: ele fecha ao criar, e a confirmação
                precisa continuar visível para o usuário. */}
            {formSuccess && (
              <p className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-900">
                {formSuccess}
              </p>
            )}
          </section>

          {/* Posições */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <h2 className="flex items-center gap-1.5 text-lg font-bold">
              <TrendingUp className="h-5 w-5 text-violet-600" aria-hidden />
              Posições do cofre (simuladas)
            </h2>
            {positions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Nenhum investimento aprovado ainda. Proponha um acima e
                consiga a aprovação de todos os membros.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {positions.map((pos) => {
                  const { valueHTUSD, pnlHTUSD } = vaultPositionValue(pos, prices, now);
                  const posCategory = vaultInvestmentById(pos.kind)?.category;
                  return (
                    <li
                      key={pos.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                    >
                      <span>
                        <span className="font-medium">{pos.label}</span>
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          SIMULADO
                        </span>
                        <span className="block text-xs text-slate-500">
                          Investido {formatHTUSD(pos.investedHTUSD)} ·{' '}
                          {new Date(pos.createdAt).toLocaleString('pt-BR')}
                          {pos.solAmount
                            ? ` · ${formatSOL(pos.solAmount)} a ${pos.entrySolUSD ? `US$ ${pos.entrySolUSD.toFixed(2)}` : ''}`
                            : ''}
                          {pos.apy ? ` · ~${(pos.apy * 100).toFixed(1)}% ao ano${posCategory === 'lp' || posCategory === 'jlp' ? ' em taxas' : ''} (11 dez 2026)` : ''}
                          {pos.nftCollection ? ` · coleção ${pos.nftCollection}` : ''}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="font-medium">{formatHTUSD(valueHTUSD)}</span>
                        <span
                          className={`block text-xs font-medium ${
                            pnlHTUSD > 0
                              ? 'text-emerald-600'
                              : pnlHTUSD < 0
                                ? 'text-rose-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {pnlHTUSD > 0 ? '+' : ''}
                          {formatHTUSD(pnlHTUSD)} ({formatBRL(usdcToBrl(pnlHTUSD, prices))})
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Catálogo pesquisado */}
          <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-lg font-bold">
              Catálogo pesquisado — rendimentos na Solana (11 dez 2026)
            </h2>
            <p className="mt-1 text-sm text-slate-600">{VAULT_RESEARCH_NOTE}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {VAULT_PROFILES.map((profile) => (
                <article key={profile.name} className="rounded-lg bg-slate-50 p-3">
                  <h3 className="text-sm font-bold">{profile.name}</h3>
                  <p className="mt-0.5 text-sm text-slate-600">{profile.text}</p>
                </article>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Perfis de exemplo da pesquisa — exemplos, não recomendações. O
              conservador usa só staking líquido e empréstimo; o moderado
              soma um pool SOL–JitoSOL; o agressivo soma pool concentrado e
              10% em JLP.
            </p>
            <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Magic Eden — sem rendimento automático para NFTs:</strong>{' '}
              não foi encontrado nenhum programa confiável de rendimento por
              segurar NFT. O Magic Eden Rewards paga por atividade: você faz
              stake do token ME para ganhar Staking Power (temporada 3
              termina em 15 dez 2026, com 12M ME em recompensas) — o
              rendimento vem da atividade, não do staking sozinho. Preço do
              ME: US$ 0,0285 (CoinGecko, 11 dez 2026). Por isso a compra de
              NFT no cofre é só simulada, sem promessa de rendimento.
            </p>
          </section>

          {/* Propostas */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Propostas</h2>
            {proposals.length === 0 ? (
              <p className="rounded-xl bg-white p-4 text-sm text-slate-500 shadow-sm">
                Nenhuma proposta ainda. A primeira pode ser sua — crie acima.
              </p>
            ) : (
              <>
                {pendingProposals.length > 0 && (
                  <div className="space-y-3">
                    {pendingProposals.map((p) => (
                      <ProposalCard
                        key={p.id}
                        proposal={p}
                        now={now}
                        actingMemberId={actingMember?.id}
                        onApprove={() => handleApprove(p)}
                        onRetry={() => handleRetry(p)}
                        busy={actionBusy === p.id}
                        error={actionError[p.id]}
                      />
                    ))}
                  </div>
                )}
                {decidedProposals.length > 0 && (
                  <details className="rounded-xl bg-white p-4 shadow-sm">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                      Propostas decididas ({decidedProposals.length}) — executadas e expiradas
                    </summary>
                    <div className="mt-3 space-y-3">
                      {decidedProposals.map((p) => (
                        <ProposalCard
                          key={p.id}
                          proposal={p}
                          now={now}
                          actingMemberId={actingMember?.id}
                          onApprove={() => handleApprove(p)}
                          onRetry={() => handleRetry(p)}
                          busy={actionBusy === p.id}
                          error={actionError[p.id]}
                        />
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function ProposalCard({
  proposal: p,
  now,
  actingMemberId,
  onApprove,
  onRetry,
  busy,
  error,
}: {
  proposal: VaultProposal;
  now: number;
  actingMemberId?: string;
  onApprove: () => void;
  onRetry: () => void;
  busy: boolean;
  error?: string;
}) {
  const members = useStore((s) => s.members);
  const status = vaultDisplayStatus(p, now);
  const expired = status === 'expired';
  const missing = vaultMissingApprovers(p, members);
  const approvedIds = new Set(p.approvals.map((a) => a.memberId));
  const alreadyApproved = actingMemberId
    ? approvedIds.has(actingMemberId)
    : false;
  const canApprove =
    status === 'pending' &&
    !expired &&
    actingMemberId !== undefined &&
    p.voterIds.includes(actingMemberId) &&
    !alreadyApproved;

  return (
    <article className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold">{p.title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Proposta de {p.proposerName} ·{' '}
            {new Date(p.createdAt).toLocaleString('pt-BR')} ·{' '}
            {p.kind === 'invest' ? 'Investimento (SIMULADO)' : 'Saque (devnet real)'}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status] ?? ''}`}
        >
          {VAULT_STATUS_LABELS[status]}
        </span>
      </div>

      {status === 'pending' && (
        <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-amber-800">
          <Clock className="h-4 w-4" aria-hidden />
          Restam {countdownText(p.deadlineAt, now)} para aprovar
          {isVaultProposalExpired(p, now) ? '' : ` — faltam ${missing.length} ${missing.length === 1 ? 'aprovação' : 'aprovações'}`}
        </p>
      )}
      {status === 'approved' && (
        <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-sky-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Unanimidade alcançada, mas a execução falhou — a proposta aguarda
          uma nova tentativa, sem executar duas vezes.
        </p>
      )}
      {p.executionError && (
        <p className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          Erro da execução: {p.executionError}
        </p>
      )}
      {error && (
        <p className="mt-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>
      )}

      {/* Quem aprovou / quem falta */}
      <ul className="mt-3 flex flex-wrap gap-2">
        {p.voterIds.map((voterId) => {
          const member = members.find((m) => m.id === voterId);
          if (!member) return null;
          const ok = approvedIds.has(voterId);
          const approval = p.approvals.find((a) => a.memberId === voterId);
          return (
            <li
              key={voterId}
              title={
                ok
                  ? `Aprovado em ${approval ? new Date(approval.approvedAt).toLocaleString('pt-BR') : ''}`
                  : 'Ainda não aprovou'
              }
              className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium ${
                ok ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <MemberImage member={member} size={20} rounded="rounded-full" />
              {member.name}
              {ok ? (
                <Check className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Clock className="h-3.5 w-3.5" aria-hidden />
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canApprove && (
          <button
            type="button"
            onClick={onApprove}
            disabled={busy}
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? 'Aprovando…' : 'Aprovar'}
          </button>
        )}
        {alreadyApproved && status === 'pending' && (
          <span className="text-sm font-medium text-emerald-700">
            Você já aprovou — aguardando os outros membros.
          </span>
        )}
        {status === 'approved' && (
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            className="rounded-full bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {busy ? 'Tentando de novo…' : 'Tentar executar de novo'}
          </button>
        )}
        {p.executedTx && (
          <a
            href={solscanTxUrl(p.executedTx)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-sm font-medium text-violet-700 underline"
          >
            Ver saque no Solscan <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}
        {p.executedAt && (
          <span className="text-xs text-slate-400">
            Executada em {new Date(p.executedAt).toLocaleString('pt-BR')}
          </span>
        )}
        {expired && (
          <span className="text-xs text-slate-400">
            Expirou em {new Date(p.deadlineAt).toLocaleString('pt-BR')} sem unanimidade.
          </span>
        )}
      </div>
    </article>
  );
}
