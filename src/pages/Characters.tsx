// Página de personagens: NFT do personagem de cada membro + galeria.
// A cunhagem é real, na Solana devnet, e idempotente: se o membro já tem
// `characterMint`, o botão some e aparece o NFT existente.
// Nada aqui inventa mint ou assinatura — só o que voltou da blockchain.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Sparkles,
  Users,
} from 'lucide-react';
import { useStore } from '../store';
import type { Member } from '../types';
import { mintCharacterNft, truncateAddress } from '../lib/nft';
import { solscanAccountUrl, solscanTxUrl } from '../lib/solana';
import NftGallery from '../components/NftGallery';
import { MemberImage } from '../components/Avatar';
import { XpBar } from '../components/XpBar';

const ROLE_LABEL: Record<Member['role'], string> = {
  pai: 'Pai',
  mae: 'Mãe',
  filho: 'Filho',
  filha: 'Filha',
  outro: 'Outro',
  casa: 'Casa',
};

type MintStatus = { status: 'idle' | 'minting' | 'done'; error?: string };

export default function CharactersPage() {
  const members = useStore((s) => s.members);
  const updateMember = useStore((s) => s.updateMember);
  const [mintState, setMintState] = useState<Record<string, MintStatus>>({});
  const [copiedWallet, setCopiedWallet] = useState<string | null>(null);

  async function handleMint(member: Member) {
    if (member.characterMint) return; // idempotente: já cunhado, não cunha de novo
    setMintState((s) => ({ ...s, [member.id]: { status: 'minting' } }));
    try {
      const result = await mintCharacterNft(member);
      updateMember(member.id, {
        characterMint: result.mint,
        characterMintTx: result.signature,
      });
      setMintState((s) => ({ ...s, [member.id]: { status: 'done' } }));
    } catch (err) {
      setMintState((s) => ({
        ...s,
        [member.id]: {
          status: 'idle',
          error:
            err instanceof Error
              ? err.message
              : 'Erro desconhecido ao cunhar o NFT.',
        },
      }));
    }
  }

  async function copyWallet(publicKey: string) {
    try {
      await navigator.clipboard.writeText(publicKey);
      setCopiedWallet(publicKey);
      window.setTimeout(() => setCopiedWallet(null), 1500);
    } catch {
      // Clipboard indisponível: ignora.
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Personagens</h1>
        <p className="text-slate-600">
          Cada membro cria um personagem com avatar próprio. O personagem
          vira um NFT na Solana devnet, e cada tarefa concluída rende um
          selo (NFT de conquista) para o personagem, com XP, nível e
          sequência de dias.
        </p>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">
          <Sparkles className="h-3.5 w-3.5" aria-hidden />
          NFTs na devnet — sem valor real
        </p>
        <p className="text-xs text-slate-500">
          A foto e o avatar gerado do personagem ficam guardados só no
          aplicativo (são grandes demais para caber numa transação). O NFT
          guarda nome, nível, XP e papel do membro, e aponta para a imagem
          genérica do personagem.
        </p>
      </header>

      {members.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <Users className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
          <h2 className="mt-2 text-lg font-semibold">
            Nenhum membro na família ainda
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Adicione os membros da família (com foto) na tela de Família para
            depois criar o NFT do personagem de cada um.
          </p>
          <Link
            to="/familia"
            className="mt-4 inline-block rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            Ir para Família
          </Link>
        </section>
      ) : (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Membros da família</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {members.map((member) => {
              const state = mintState[member.id] ?? { status: 'idle' };
              const minted = Boolean(member.characterMint);
              return (
                <article
                  key={member.id}
                  className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200"
                >
                  <div className="h-2 bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400" />
                  <div className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <div className="relative shrink-0">
                      <MemberImage member={member} size={88} className="shadow-md ring-2 ring-violet-100" />
                      <span className="absolute -right-1 -bottom-1 flex h-8 min-w-8 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-1 text-sm font-bold text-white shadow">
                        {member.level}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold">{member.name}</h3>
                      <p className="text-sm text-slate-500">
                        {ROLE_LABEL[member.role]}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
                        {member.streak} dia(s) de sequência
                      </p>
                      <button
                        type="button"
                        onClick={() => copyWallet(member.walletPublicKey)}
                        className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
                        title="Copiar endereço da carteira"
                      >
                        <Copy className="h-3 w-3" aria-hidden />
                        {copiedWallet === member.walletPublicKey
                          ? 'Copiado!'
                          : truncateAddress(member.walletPublicKey)}
                      </button>
                    </div>
                  </div>
                  <XpBar xp={member.xp} level={member.level} />

                  {minted && member.characterMint ? (
                    <div className="space-y-1 rounded-xl bg-violet-50 p-3 text-sm">
                      <p className="flex items-center gap-1.5 font-semibold text-violet-800">
                        <CheckCircle2 className="h-4 w-4" aria-hidden />
                        NFT do personagem criado
                      </p>
                      <p className="text-xs text-slate-600">
                        Mint:{' '}
                        <a
                          href={solscanAccountUrl(member.characterMint)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
                        >
                          {truncateAddress(member.characterMint)}{' '}
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                      </p>
                      {member.characterMintTx ? (
                        <p className="text-xs text-slate-600">
                          Transação:{' '}
                          <a
                            href={solscanTxUrl(member.characterMintTx)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline"
                          >
                            {truncateAddress(member.characterMintTx)}{' '}
                            <ExternalLink className="h-3 w-3" aria-hidden />
                          </a>
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => handleMint(member)}
                        disabled={state.status === 'minting'}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:from-violet-700 hover:to-fuchsia-700 disabled:opacity-60"
                      >
                        {state.status === 'minting' ? (
                          <>
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden
                            />
                            Cunhando NFT na devnet…
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4" aria-hidden />
                            Criar NFT do personagem
                          </>
                        )}
                      </button>
                      <p className="text-xs text-slate-500">
                        Custa ~0,05 SOL de teste (devnet). Se a carteira não
                        tiver saldo, peça 1 SOL no faucet da Solana — o
                        airdrop automático do RPC da devnet está fechado.
                      </p>
                      {state.error ? (
                        <div className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-800">
                          <p className="flex items-start gap-1.5">
                            <AlertTriangle
                              className="mt-0.5 h-4 w-4 shrink-0"
                              aria-hidden
                            />
                            <span>{state.error}</span>
                          </p>
                          <a
                            href="https://faucet.solana.com"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-red-700 hover:underline"
                          >
                            Abrir o faucet da Solana (SOL de teste){' '}
                            <ExternalLink className="h-3 w-3" aria-hidden />
                          </a>
                        </div>
                      ) : null}
                    </div>
                  )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <NftGallery />
    </div>
  );
}
