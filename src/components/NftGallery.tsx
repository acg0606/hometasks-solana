// Galeria de NFTs (personagens + selos de tarefas) — devnet, sem valor real.
// Lê os mints gravados na store (characterMint / badgeMint) — nenhum endereço
// ou assinatura é inventado aqui: só aparece o que foi realmente cunhado.
import { useState } from 'react';
import { Award, Check, Copy, ExternalLink, ImageOff, Sparkles } from 'lucide-react';
import { useStore } from '../store';
import type { Member, Task } from '../types';
import { solscanAccountUrl, solscanTxUrl } from '../lib/solana';
import { nftImageUrl, truncateAddress } from '../lib/nft';
import { MemberImage } from './Avatar';
import { XpBar } from './XpBar';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard indisponível (ex.: contexto sem HTTPS): ignora.
        }
      }}
      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
      title={`Copiar ${label}`}
    >
      {copied ? (
        <Check className="h-3 w-3 text-green-600" aria-hidden />
      ) : (
        <Copy className="h-3 w-3" aria-hidden />
      )}
      {copied ? 'Copiado!' : truncateAddress(text)}
    </button>
  );
}

function MintLinks({ mint, tx }: { mint: string; tx?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-slate-500">Mint:</span>
      <CopyButton text={mint} label="endereço do mint" />
      <a
        href={solscanAccountUrl(mint)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
      >
        Ver no Solscan <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
      {tx ? (
        <a
          href={solscanTxUrl(tx)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
        >
          Transação <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}

function CharacterCard({ member }: { member: Member }) {
  return (
    <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="h-2 bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400" />
      <div className="flex gap-3 p-3">
      <div className="relative shrink-0">
        <MemberImage member={member} size={76} className="shadow-md ring-2 ring-violet-100" />
        <span className="absolute -right-1 -bottom-1 flex h-7 min-w-7 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-1 text-xs font-bold text-white shadow">
          {member.level}
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <Sparkles className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
          {member.name} — Personagem HomeTasks
        </h3>
        <XpBar xp={member.xp} level={member.level} />
        <p className="text-xs text-slate-500">
          Dono: <CopyButton text={member.walletPublicKey} label="carteira" />
        </p>
        {member.characterMint ? (
          <MintLinks mint={member.characterMint} tx={member.characterMintTx} />
        ) : null}
      </div>
      </div>
    </article>
  );
}

function BadgeCard({ task, ownerName }: { task: Task; ownerName: string }) {
  return (
    <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-amber-200">
      <div className="h-2 bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400" />
      <div className="flex gap-3 p-3">
      <div className="relative shrink-0">
        <img
          src={nftImageUrl('badge')}
          alt="Selo de tarefa concluída"
          className="h-16 w-16 rounded-2xl object-cover ring-2 ring-amber-100"
        />
        <span className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow">
          <Award className="h-3.5 w-3.5" aria-hidden />
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <Award className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />
          Tarefa Concluída: {task.title}
        </h3>
        <p className="text-xs text-slate-500">
          Selo de conquista de {ownerName} · R${' '}
          {task.rewardBRL.toFixed(2).replace('.', ',')}
        </p>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
          <Award className="h-3 w-3" aria-hidden />
          Conquista desbloqueada
        </span>
        {task.badgeMint ? (
          <MintLinks mint={task.badgeMint} tx={task.badgeMintTx} />
        ) : null}
      </div>
      </div>
    </article>
  );
}

/** Galeria com todos os NFTs cunhados da família. */
export default function NftGallery() {
  const members = useStore((s) => s.members);
  const tasks = useStore((s) => s.tasks);

  const characters = members.filter((m) => m.characterMint);
  const badges = tasks.filter((t) => t.badgeMint);
  const memberName = (id?: string) =>
    members.find((m) => m.id === id)?.name ?? 'Membro';

  if (characters.length === 0 && badges.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <ImageOff className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
        <h2 className="mt-2 text-lg font-semibold">Nenhum NFT por aqui ainda</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
          Quando alguém criar o NFT do personagem, ele aparece aqui. E cada
          tarefa concluída e aprovada rende um selo (NFT de conquista) para
          quem fez a tarefa. Tudo na Solana devnet — sem valor real.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {characters.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">NFTs de personagem</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {characters.map((m) => (
              <CharacterCard key={m.id} member={m} />
            ))}
          </div>
        </div>
      ) : null}
      {badges.length > 0 ? (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Selos de tarefas concluídas</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {badges.map((t) => (
              <BadgeCard key={t.id} task={t} ownerName={memberName(t.assigneeId)} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
