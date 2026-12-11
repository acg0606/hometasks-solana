// Página do Pote: saldo em HTUSD (USDC de demonstração) na devnet, com
// equivalentes em BRL e SOL (CoinGecko), pote da casa (10%) separado,
// depósito em BRL que cunha HTUSD e transfere para a Carteira do Pote,
// e histórico de entradas. Tudo em PT-BR, mobile-friendly.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins, ExternalLink, Landmark, RefreshCw, Wallet } from 'lucide-react';
import { useStore } from '../store';
import {
  brlToUsdc,
  fetchPrices,
  timeAgo,
  useNow,
  usdcToBrl,
  usdcToSol,
} from '../lib/prices';
import {
  DEMO_TOKEN_LABEL,
  fundPot,
  getDemoMintAuthority,
  getPotBalance,
  getPotWalletPublicKey,
  getStoredDemoMintAddress,
  hasDemoMint,
  type FundPotResult,
} from '../lib/demoToken';
import { getHouseRecipient, getHouseRecipientBalance } from '../lib/house';
import { getConnection, keypairFromSecretBase58, solscanAccountUrl, solscanTxUrl } from '../lib/solana';
import WeeklyDigest from '../components/WeeklyDigest';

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

interface SuccessInfo extends FundPotResult {
  funderName: string;
}

export default function PotPage() {
  const members = useStore((s) => s.members);
  const pot = useStore((s) => s.pot);
  const potEvents = useStore((s) => s.potEvents);
  const prices = useStore((s) => s.prices);
  const setPrices = useStore((s) => s.setPrices);
  const setPot = useStore((s) => s.setPot);
  const addPotEvent = useStore((s) => s.addPotEvent);
  const now = useNow(10_000);

  const [funderId, setFunderId] = useState('');
  const [amountBRL, setAmountBRL] = useState('100');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);
  const [onChainPot, setOnChainPot] = useState<number | null>(null);
  const [onChainHouse, setOnChainHouse] = useState<number | null>(null);
  const [mintAddress, setMintAddress] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const funder = members.find((m) => m.id === funderId) ?? members[0] ?? null;
  // Quem recebe os 10%: o membro 'casa' da família, se existir, senão
  // a carteira dedicada da casa (lib/house.ts — mesma regra do pagamento).
  const houseRecipient = getHouseRecipient();
  useEffect(() => {
    if (!funderId && members[0]) setFunderId(members[0].id);
  }, [funderId, members]);

  const refreshBalances = useCallback(async () => {
    setRefreshing(true);
    try {
      const [potBal, houseBal] = await Promise.all([
        getPotBalance(),
        // Saldo na cadeia de QUEM recebe os 10%: o membro 'casa' da
        // família, se existir, senão a carteira dedicada da casa
        // (lib/house.ts — mesma regra do pagamento).
        getHouseRecipientBalance(),
      ]);
      setOnChainPot(potBal);
      setOnChainHouse(houseBal);
      setMintAddress(getStoredDemoMintAddress());
      if (hasDemoMint()) {
        const currentPot = useStore.getState().pot;
        setPot({ balanceUSDC: potBal, houseBalanceUSDC: currentPot.houseBalanceUSDC });
      }
    } catch {
      // Sem conexão com a devnet: mantém os valores registrados no app.
    } finally {
      setRefreshing(false);
    }
  }, [setPot]);

  useEffect(() => {
    refreshBalances();
    fetchPrices().then(setPrices);
  }, [refreshBalances, setPrices]);

  const parsedBRL = useMemo(() => {
    const n = Number(amountBRL.replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  }, [amountBRL]);
  const previewHTUSD = brlToUsdc(parsedBRL, prices);
  const previewSOL = usdcToSol(previewHTUSD, prices);

  // Saldo exibido: o saldo real na cadeia quando o token já existe;
  // antes do primeiro depósito, o valor registrado no app.
  const displayedPot = onChainPot ?? pot.balanceUSDC;
  const displayedHouse = pot.houseBalanceUSDC;

  async function handleFund() {
    setError(null);
    setSuccess(null);
    if (!funder) {
      setError('Cadastre um membro da família antes de depositar.');
      return;
    }
    if (!funder.walletSecretKeyBase58) {
      setError(`O membro ${funder.name} não tem carteira de demonstração.`);
      return;
    }
    if (parsedBRL < 1) {
      setError('Informe um valor de pelo menos R$ 1,00 para depositar.');
      return;
    }
    setBusy(true);
    try {
      const funderKeypair = keypairFromSecretBase58(funder.walletSecretKeyBase58);
      const connection = getConnection();
      const result = await fundPot(connection, funderKeypair, parsedBRL, prices);
      const freshPot = await getPotBalance();
      setOnChainPot(freshPot);
      setMintAddress(result.mint);
      const currentPot = useStore.getState().pot;
      setPot({ balanceUSDC: freshPot, houseBalanceUSDC: currentPot.houseBalanceUSDC });
      addPotEvent({
        type: 'fund',
        amountHTUSD: result.amountHTUSD,
        amountBRL: result.amountBRL,
        memberId: funder.id,
        memberName: funder.name,
        txSignature: result.transferSignature,
        note: `Depósito em HTUSD (mint ${shortAddr(result.mint)})`,
      });
      setSuccess({ ...result, funderName: funder.name });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível depositar. Verifique a conexão e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Pote</h1>
        <p className="mt-1 text-slate-600">
          O pote da família em USDC de demonstração (HTUSD) na Solana Devnet:
          quanto foi depositado, quanto foi pago em tarefas e quanto a casa
          acumulou com os 10% de cada pagamento. O pagamento é dividido na
          hora: 90% para quem fez a tarefa e 10% para o pote da casa.
        </p>
      </div>

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">{DEMO_TOKEN_LABEL}</p>
        <p className="mt-1">
          Não existe faucet confiável de USDC de verdade na devnet, então o
          pote usa um token SPL próprio (HTUSD). O depósito cunha HTUSD na
          hora e transfere para a Carteira do Pote — são transações reais na
          devnet, com assinatura no Solscan. O valor em reais é só referência,
          pela cotação USDC/BRL do CoinGecko.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-emerald-400 to-teal-500" />
          <div className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <Wallet className="h-4 w-4" aria-hidden /> Pote da família
          </p>
          <p className="mt-1 text-3xl font-bold">{formatHTUSD(displayedPot)}</p>
          <p className="mt-1 text-sm text-slate-600">
            {formatBRL(usdcToBrl(displayedPot, prices))} ·{' '}
            {formatSOL(usdcToSol(displayedPot, prices))}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            {mintAddress
              ? `Saldo real na devnet (Carteira do Pote)${refreshing ? ' · atualizando…' : ''}`
              : 'Ainda sem depósito: o primeiro depósito cria o token HTUSD na devnet.'}
          </p>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="h-2 bg-gradient-to-r from-amber-400 to-orange-500" />
          <div className="p-4 sm:p-5">
          <p className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
            <Landmark className="h-4 w-4" aria-hidden /> Pote da casa (10%)
          </p>
          <p className="mt-1 text-3xl font-bold">{formatHTUSD(displayedHouse)}</p>
          <p className="mt-1 text-sm text-slate-600">
            {formatBRL(usdcToBrl(displayedHouse, prices))} ·{' '}
            {formatSOL(usdcToSol(displayedHouse, prices))}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Acumulado com os 10% de cada pagamento
            {onChainHouse !== null && onChainHouse > 0
              ? ` · na cadeia: ${formatHTUSD(onChainHouse)}`
              : ''}
            {' · '}recebe: {houseRecipient.displayName}
          </p>
          <p className="mt-2 text-xs">
            <Link to="/cofre" className="font-medium text-violet-700 underline">
              Abrir o Cofre da Casa →
            </Link>
          </p>
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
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
        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            Promise.all([refreshBalances(), fetchPrices().then(setPrices)]).finally(
              () => setRefreshing(false),
            );
          }}
          className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-100"
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          Atualizar saldos e preços
        </button>
      </p>

      <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
        <h2 className="flex items-center gap-1.5 text-lg font-bold">
          <Coins className="h-5 w-5 text-violet-600" aria-hidden />
          Depositar no pote
        </h2>
        {members.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            Cadastre um membro da família primeiro — o depósito usa a carteira
            de demonstração do financiador.{' '}
            <Link to="/familia" className="font-medium text-violet-700 underline">
              Ir para Família
            </Link>
          </p>
        ) : (
          <>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">
                  Quem está depositando
                </span>
                <select
                  value={funder?.id ?? ''}
                  onChange={(e) => setFunderId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-slate-700">
                  Valor em reais (R$)
                </span>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  inputMode="decimal"
                  value={amountBRL}
                  onChange={(e) => setAmountBRL(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  placeholder="100"
                />
              </label>
            </div>

            {parsedBRL >= 1 && (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                Você deposita <strong>{formatBRL(parsedBRL)}</strong> →{' '}
                <strong>{formatHTUSD(previewHTUSD)}</strong> (≈{' '}
                {formatSOL(previewSOL)}) na cotação USDC/BRL de{' '}
                {formatBRL(prices.usdcBRL)}.
                {prices.stale &&
                  ' Cotação em cache — o valor final usa a cotação do momento do depósito.'}
              </p>
            )}

            <button
              type="button"
              onClick={handleFund}
              disabled={busy || parsedBRL < 1}
              className="mt-3 rounded-full bg-violet-600 px-5 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
            >
              {busy ? 'Depositando na devnet…' : 'Depositar no pote'}
            </button>
            <p className="mt-2 text-xs text-slate-500">
              O financiador paga as taxas em SOL de teste. Sem SOL? Peça 1
              SOL no faucet da Solana — o link está no cartão do membro na
              página{' '}
              <Link to="/familia" className="font-medium text-violet-700 underline">
                Família
              </Link>
              .
            </p>

            {error && (
              <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                {error}
              </p>
            )}

            {success && (
              <div className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-900">
                <p className="font-semibold">
                  Depósito feito! {success.funderName} depositou{' '}
                  {formatHTUSD(success.amountHTUSD)} (
                  {formatBRL(success.amountBRL)}) no pote.
                </p>
                <p className="mt-2">
                  Cunhagem (mint):{' '}
                  <a
                    href={solscanTxUrl(success.mintSignature)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium underline"
                  >
                    ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                </p>
                <p>
                  Transferência para o pote:{' '}
                  <a
                    href={solscanTxUrl(success.transferSignature)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium underline"
                  >
                    ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {mintAddress && (
        <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-lg font-bold">Token e carteiras (devnet)</h2>
          <dl className="mt-2 space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Token HTUSD (mint)</dt>
              <dd>
                <a
                  href={solscanAccountUrl(mintAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
                >
                  {shortAddr(mintAddress)} <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Carteira do Pote</dt>
              <dd>
                <a
                  href={solscanAccountUrl(getPotWalletPublicKey().toBase58())}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
                >
                  {shortAddr(getPotWalletPublicKey().toBase58())}{' '}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">
                Quem recebe os 10% (casa) — {houseRecipient.displayName}
              </dt>
              <dd>
                <a
                  href={solscanAccountUrl(houseRecipient.publicKey.toBase58())}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 font-medium text-violet-700 underline"
                >
                  {shortAddr(houseRecipient.publicKey.toBase58())}{' '}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-slate-500">Autoridade de cunhagem</dt>
              <dd className="font-medium">{shortAddr(getDemoMintAuthority().toBase58())}</dd>
            </div>
          </dl>
        </section>
      )}

      <section className="rounded-xl bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-lg font-bold">Histórico do pote</h2>
        {potEvents.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            Nenhum depósito ou pagamento registrado ainda.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {potEvents.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-sm last:border-0"
              >
                <span>
                  <span className="font-medium">
                    {ev.type === 'fund'
                      ? 'Depósito'
                      : ev.type === 'house'
                        ? 'Repasse à casa'
                        : ev.type === 'vault'
                          ? 'Cofre da casa'
                          : 'Pagamento'}
                  </span>
                  {ev.memberName ? ` · ${ev.memberName}` : ''}
                  {ev.note ? ` · ${ev.note}` : ''}
                  <span className="block text-xs text-slate-400">
                    {new Date(ev.createdAt).toLocaleString('pt-BR')}
                  </span>
                </span>
                <span className="text-right">
                  <span className="font-medium">{formatHTUSD(ev.amountHTUSD)}</span>
                  <span className="block text-xs text-slate-500">
                    {formatBRL(ev.amountBRL)}
                  </span>
                  {ev.txSignature && (
                    <a
                      href={solscanTxUrl(ev.txSignature)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-violet-700 underline"
                    >
                      Solscan <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <WeeklyDigest />
    </div>
  );
}
