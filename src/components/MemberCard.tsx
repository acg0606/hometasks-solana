// Cartão de um membro da família: foto, papel, XP/nível, carteira
// temporária (devnet) com saldo em SOL, ganhos e ações da carteira.
// Devnet apenas — nenhuma ação aqui toca mainnet nem dinheiro real.

import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Check,
  Copy,
  Dices,
  Download,
  Droplets,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { Member } from '../types';
import { ROLE_LABELS } from '../types';
import { useStore } from '../store';
import { MemberImage } from './Avatar';
import { XpBar } from './XpBar';
import { randomTraits } from '../lib/avatar';
import {
  FAUCET_URL,
  faucetFundingMessage,
  generateDemoWallet,
  getSolBalance,
  requestDevnetAirdrop,
  solscanAccountUrl,
  solscanTxUrl,
} from '../lib/solana';

function shortAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback para navegadores sem acesso à área de transferência.
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  }
}

interface MemberCardProps {
  member: Member;
  /** USDC já ganho em tarefas concluídas (90% da recompensa). */
  earnedUSDC: number;
  /** true quando o membro financiou alguma tarefa (é aprovador dela). */
  isApprover: boolean;
}

export default function MemberCard({
  member,
  earnedUSDC,
  isApprover,
}: MemberCardProps) {
  const updateMember = useStore((s) => s.updateMember);
  const removeMember = useStore((s) => s.removeMember);

  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [airdropState, setAirdropState] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'ok'; tx: string }
    | { status: 'error'; message: string }
  >({ status: 'idle' });
  const [showSecret, setShowSecret] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const refreshBalance = useCallback(async () => {
    setBalanceLoading(true);
    try {
      setSolBalance(await getSolBalance(member.walletPublicKey));
    } catch {
      setSolBalance(null);
    } finally {
      setBalanceLoading(false);
    }
  }, [member.walletPublicKey]);

  // Saldo on-chain na montagem e quando a carteira muda (efeito de
  // sincronização com a devnet; o botão "Atualizar saldo" usa
  // refreshBalance para a atualização manual).
  useEffect(() => {
    let cancelled = false;
    getSolBalance(member.walletPublicKey)
      .then((balance) => {
        if (!cancelled) setSolBalance(balance);
      })
      .catch(() => {
        if (!cancelled) setSolBalance(null);
      })
      .finally(() => {
        if (!cancelled) setBalanceLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [member.walletPublicKey]);

  const handleCopy = async (what: 'address' | 'secret', text: string) => {
    if (await copyText(text)) {
      setCopied(what);
      window.setTimeout(() => setCopied((c) => (c === what ? null : c)), 2000);
    }
  };

  // Tentativa best-effort do airdrop automático do RPC — na prática o
  // faucet do RPC da devnet está fechado (HTTP 410) e esta chamada
  // falha; o caminho principal é o faucet web (botão ao lado). Em caso
  // de falha, a mensagem orienta para o faucet com o endereço.
  const handleAirdrop = async () => {
    setAirdropState({ status: 'loading' });
    try {
      const tx = await requestDevnetAirdrop(member.walletPublicKey, 1);
      setAirdropState({ status: 'ok', tx });
      await refreshBalance();
    } catch {
      setAirdropState({
        status: 'error',
        message: faucetFundingMessage(member.walletPublicKey),
      });
    }
  };

  const handleRegenerate = () => {
    if (
      !window.confirm(
        `Gerar uma nova carteira para ${member.name}?\n\nA carteira atual (${shortAddress(member.walletPublicKey)}) será descartada para sempre, junto com o saldo de SOL dela. Essa ação não pode ser desfeita.`,
      )
    ) {
      return;
    }
    setRegenerating(true);
    const wallet = generateDemoWallet();
    updateMember(member.id, {
      walletPublicKey: wallet.publicKey,
      walletSecretKeyBase58: wallet.secretKeyBase58,
    });
    setSolBalance(null);
    setShowSecret(false);
    setAirdropState({ status: 'idle' });
    setRegenerating(false);
  };

  const handleRemove = () => {
    if (
      window.confirm(
        `Remover ${member.name} da família?\n\nA carteira temporária dele(a) será descartada. As tarefas financiadas por ele(a) continuam existindo.`,
      )
    ) {
      removeMember(member.id);
    }
  };

  const downloadSecret = () => {
    if (!member.walletSecretKeyBase58) return;
    const blob = new Blob(
      [
        `HomeTasks Solana — carteira temporária (DEVNET APENAS)\n`,
        `Membro: ${member.name}\n`,
        `Chave pública: ${member.walletPublicKey}\n`,
        `Chave privada (base58): ${member.walletSecretKeyBase58}\n`,
        `\nNunca compartilhe esta chave. Ela só vale na devnet e não tem valor real.\n`,
      ],
      { type: 'text/plain' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carteira-devnet-${member.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRerollAvatar = () => {
    updateMember(member.id, {
      avatarTraits: randomTraits(
        Math.floor(Math.random() * 1_000_000_000),
      ),
    });
  };

  return (
    <article className="animate-pop overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="h-2 bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400" />
      <div className="p-4">
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <MemberImage member={member} size={72} className="ring-2 ring-violet-100" />
          <span className="absolute -right-1 -bottom-1 flex h-7 min-w-7 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-1 text-xs font-bold text-white shadow">
            {member.level}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-bold">{member.name}</h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              {ROLE_LABELS[member.role]}
            </span>
            {isApprover && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700"
                title="Financiou pelo menos uma tarefa — é quem aprova a conclusão dela."
              >
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                Aprovador
              </span>
            )}
            {member.streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                <Flame className="h-3.5 w-3.5" aria-hidden />
                {member.streak} {member.streak === 1 ? 'dia' : 'dias'}
              </span>
            )}
          </div>
          <XpBar xp={member.xp} level={member.level} className="mt-2" />
          <p className="mt-2 text-sm text-slate-600">
            Já ganhou:{' '}
            <span className="font-semibold text-slate-900">
              {earnedUSDC.toFixed(2)} USDC
            </span>
          </p>
          {!member.photoDataUrl && (
            <button
              type="button"
              onClick={handleRerollAvatar}
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-800"
            >
              <Dices className="h-3.5 w-3.5" aria-hidden />
              Gerar outro avatar
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleRemove}
          className="rounded-full p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
          title={`Remover ${member.name}`}
          aria-label={`Remover ${member.name}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Carteira */}
      <div className="mt-4 rounded-lg bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Wallet className="h-3.5 w-3.5" aria-hidden />
            Carteira devnet
          </p>
          <button
            type="button"
            onClick={() => void refreshBalance()}
            disabled={balanceLoading}
            className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${balanceLoading ? 'animate-spin' : ''}`}
              aria-hidden
            />
            Atualizar saldo
          </button>
        </div>
        <p className="mt-1 font-mono text-sm break-all">
          {member.walletPublicKey}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Saldo:{' '}
          <span className="font-semibold text-slate-900">
            {solBalance === null
              ? '—'
              : `${solBalance.toFixed(4)} SOL (teste)`}
          </span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleCopy('address', member.walletPublicKey)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {copied === 'address' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden />
            )}
            {copied === 'address' ? 'Copiado!' : 'Copiar endereço'}
          </button>
          <a
            href={solscanAccountUrl(member.walletPublicKey)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            Ver no Solscan
          </a>
          <a
            href={FAUCET_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <Droplets className="h-3.5 w-3.5" aria-hidden />
            Pedir SOL no faucet (devnet)
          </a>
          <button
            type="button"
            onClick={() => void handleAirdrop()}
            disabled={airdropState.status === 'loading'}
            title="Tentativa automática pelo RPC — o faucet do RPC da devnet está fechado (HTTP 410), então na prática falha; use o faucet web acima."
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {airdropState.status === 'loading'
              ? 'Tentando airdrop…'
              : 'Tentar airdrop automático'}
          </button>
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={regenerating}
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden />
            Gerar nova carteira
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Sem SOL de teste? Clique em{' '}
          <strong className="text-slate-700">Pedir SOL no faucet</strong>,
          copie o endereço acima, cole no faucet, peça 1 SOL de teste e
          volte aqui para atualizar o saldo. O airdrop automático do RPC
          da devnet está fechado — o faucet web é o caminho.
        </p>

        {airdropState.status === 'ok' && (
          <p className="mt-2 text-xs text-emerald-700">
            1 SOL de teste recebido!{' '}
            <a
              href={solscanTxUrl(airdropState.tx)}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline"
            >
              Ver transação no Solscan
            </a>
          </p>
        )}
        {airdropState.status === 'error' && (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            {airdropState.message}
          </p>
        )}

        {/* Chave privada — só por revelação explícita, com aviso. */}
        <div className="mt-3 border-t border-slate-200 pt-2">
          <button
            type="button"
            onClick={() => setShowSecret((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {showSecret ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden />
            )}
            {showSecret ? 'Esconder chave privada' : 'Mostrar chave privada'}
          </button>
          {showSecret && member.walletSecretKeyBase58 && (
            <div className="mt-2 rounded-md bg-amber-50 p-2">
              <p className="text-xs font-semibold text-amber-800">
                Chave privada — nunca compartilhe. Ela vive só neste navegador
                (demo, devnet).
              </p>
              <p className="mt-1 font-mono text-xs break-all text-amber-900">
                {member.walletSecretKeyBase58}
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy('secret', member.walletSecretKeyBase58 ?? '')
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  {copied === 'secret' ? (
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                  )}
                  {copied === 'secret' ? 'Copiada!' : 'Copiar chave'}
                </button>
                <button
                  type="button"
                  onClick={downloadSecret}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  Baixar .txt
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </article>
  );
}
