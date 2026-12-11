// Cunhagem de NFTs (personagem e selo de tarefa) — DEVNET APENAS.
// Sem valor real, sem mainnet.
//
// Abordagem escolhida: Metaplex Token Metadata via Umi
// (@metaplex-foundation/mpl-token-metadata `createNft` + `umi-bundle-defaults`).
// Cada mint cria, numa só transação: o mint SPL (0 casas decimais, oferta 1),
// a conta de metadados Metaplex, a master edition e 1 token na carteira do
// dono. É o NFT "de verdade" que o Solscan devnet reconhece como NFT.
//
// Por que não um mint SPL puro? Um mint SPL com oferta 1 e 0 decimais é um
// token, mas sem a conta de metadados Metaplex ele não aparece como NFT
// (sem nome, símbolo ou imagem) no Solscan nem em carteiras.
//
// Metadados: o JSON vive num arquivo estático servido pelo próprio app
// (`public/nft/character.json` / `badge.json`) e o `uri` do NFT aponta
// para ele. NÃO usar `data:` URI embutida: o programa Metaplex Token
// Metadata rejeita URIs com mais de 200 caracteres (`UriTooLong`, erro
// 0xd) — um JSON base64 passa fácil disso (o teste ao vivo falhou assim
// em 9 Dec 2026 com 461 caracteres). O limite da transação (1232 bytes)
// não é o limite que importa aqui; o do campo `uri` on-chain é 200.
// A foto do personagem NÃO vai para a blockchain: ela é grande demais
// para uma transação e vive só no app (localStorage). O campo `image` do
// metadado aponta para uma imagem genérica do personagem servida pelo
// próprio app (`/nft/character.svg` ou `/nft/badge.svg`). A interface deixa
// isso claro — nada aqui finge que a foto está on-chain.
// O nome/símbolo do NFT continuam por membro/tarefa (campos on-chain do
// `createNft`); o JSON é genérico por tipo. Os atributos por membro
// (nível, XP, sequência) vivem no app, não no metadado.
//
// Custo: ~0,02–0,05 SOL por mint na devnet (aluguel das contas criadas).
// A carteira precisa de SOL de teste antes de cunhar; o airdrop do RPC
// público da devnet está fechado (410 Gone), então o app tenta o airdrop e,
// se falhar, orienta a buscar SOL em https://faucet.solana.com.
//
// Assinaturas públicas (o fluxo de pagamento chama `mintTaskBadge`):
//   mintCharacterNft(member: Member) => Promise<MintResult>
//   mintTaskBadge(connection: Connection, doerKeypair: Keypair, task: Task)
//     => Promise<MintResult>
//   MintResult = { mint: string; signature: string }
// Nenhuma das duas funções inventa endereço ou assinatura: em caso de erro
// elas lançam (mensagem em PT-BR) e nada é gravado na store.

import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import {
  createNft,
  mplTokenMetadata,
} from '@metaplex-foundation/mpl-token-metadata';
import {
  base58,
  createSignerFromKeypair,
  generateSigner,
  keypairIdentity,
  percentAmount,
  publicKey as umiPublicKey,
  type Umi,
} from '@metaplex-foundation/umi';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
} from '@solana/web3.js';
import type { Member, Task } from '../types';
import {
  keypairFromSecretBase58,
  SOLANA_RPC_URL,
  solscanAccountUrl,
} from './solana';

/** Resultado de uma cunhagem real na devnet. */
export interface MintResult {
  /** Endereço do mint (token) criado. */
  mint: string;
  /** Assinatura da transação de cunhagem. */
  signature: string;
}

/** SOL de teste mínimo para cunhar (aluguel das contas + taxa). */
export const MIN_SOL_TO_MINT = 0.05;

/** URL do Solscan (devnet) para um token/mint. */
export function solscanTokenUrl(mint: string): string {
  return solscanAccountUrl(mint);
}

/** Encurta um endereço Solana para exibição (ex.: `7xK...9fQ2`). */
export function truncateAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

/**
 * Imagem genérica do NFT, servida pelo próprio app (pasta `public/nft/`).
 * Resolve a partir da URL atual, então funciona tanto em localhost quanto
 * no GitHub Pages (subpasta do projeto).
 */
export function nftImageUrl(kind: 'character' | 'badge'): string {
  const base = import.meta.env.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}nft/${kind}.svg`;
}

/** Limites do programa Metaplex Token Metadata (on-chain, validados aqui
 *  antes de enviar para falhar cedo com mensagem clara). */
export const MAX_NFT_NAME_LENGTH = 32;
export const MAX_NFT_SYMBOL_LENGTH = 10;
export const MAX_NFT_URI_LENGTH = 200;

/**
 * Trunca um nome para o limite on-chain de 32 BYTES (não caracteres).
 * O programa Metaplex mede o nome em bytes UTF-8: acentos (2 bytes) e o
 * travessão (3 bytes) contam mais que um caractere — truncar por
 * `name.length` deixava passar nomes com mais de 32 bytes e a cunhagem
 * falhava on-chain com `Name too long` (erro 0xb). Foi o que quebrou o
 * selo automático da tarefa em 9 Dec 2026.
 */
export function truncateNftName(name: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(name).length <= MAX_NFT_NAME_LENGTH) return name;
  let truncated = '';
  for (const ch of Array.from(name)) {
    if (encoder.encode(`${truncated}${ch}…`).length > MAX_NFT_NAME_LENGTH) break;
    truncated += ch;
  }
  return `${truncated}…`;
}

/**
 * URL do JSON de metadados do NFT, servido pelo próprio app
 * (`public/nft/character.json` / `badge.json`). Em localhost aponta para
 * o dev server; no deploy, para o GitHub Pages. A URL é curta (< 200
 * caracteres) de propósito — ver o comentário no topo do arquivo.
 */
export function nftMetadataUrl(kind: 'character' | 'badge'): string {
  const base = import.meta.env.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}nft/${kind}.json`;
}

function umiForRpc(rpcEndpoint: string): Umi {
  return createUmi(rpcEndpoint).use(mplTokenMetadata());
}

function umiSignerForWeb3Keypair(umi: Umi, keypair: Keypair) {
  const umiKeypair = umi.eddsa.createKeypairFromSecretKey(
    new Uint8Array(keypair.secretKey),
  );
  return createSignerFromKeypair(umi, umiKeypair);
}

/**
 * Garante SOL de teste suficiente na carteira. Tenta o airdrop do RPC
 * como best-effort (na prática o faucet do RPC da devnet está fechado,
 * HTTP 410) e, se o saldo continuar baixo, lança um erro em PT-BR
 * orientando a buscar SOL no faucet web (https://faucet.solana.com).
 */
export async function ensureDevnetSol(
  connection: Connection,
  publicKey: PublicKey,
  minimumSol: number = MIN_SOL_TO_MINT,
): Promise<void> {
  const balance = await connection.getBalance(publicKey);
  if (balance >= minimumSol * LAMPORTS_PER_SOL) return;
  try {
    const signature = await connection.requestAirdrop(
      publicKey,
      1 * LAMPORTS_PER_SOL,
    );
    await connection.confirmTransaction(signature, 'confirmed');
  } catch {
    throw new Error(
      `A carteira ${publicKey.toBase58()} não tem SOL de teste suficiente ` +
        `(saldo ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL, precisa de ` +
        `~${minimumSol} SOL). O airdrop automático da devnet está fechado — ` +
        `peça 1 SOL de teste em https://faucet.solana.com para este ` +
        `endereço e tente novamente.`,
    );
  }
  const after = await connection.getBalance(publicKey);
  if (after < minimumSol * LAMPORTS_PER_SOL) {
    throw new Error(
      `Mesmo após o airdrop, a carteira tem só ${(after / LAMPORTS_PER_SOL).toFixed(4)} SOL — ` +
        `não dá para cunhar (precisa de ~${minimumSol} SOL).`,
    );
  }
}

async function mintNftOnDevnet(args: {
  umi: Umi;
  payerKeypair: Keypair;
  ownerPublicKey: string;
  name: string;
  symbol: string;
  uri: string;
}): Promise<MintResult> {
  const { umi, payerKeypair, ownerPublicKey, name, symbol, uri } = args;
  const payerSigner = umiSignerForWeb3Keypair(umi, payerKeypair);
  umi.use(keypairIdentity(payerSigner));

  // Limites on-chain do Metaplex Token Metadata — validar aqui para
  // falhar cedo com mensagem em PT-BR em vez de erro 0xd na simulação.
  if (name.length > MAX_NFT_NAME_LENGTH) {
    throw new Error(
      `O nome do NFT tem ${name.length} caracteres e o limite on-chain é ${MAX_NFT_NAME_LENGTH}.`,
    );
  }
  if (symbol.length > MAX_NFT_SYMBOL_LENGTH) {
    throw new Error(
      `O símbolo do NFT tem ${symbol.length} caracteres e o limite on-chain é ${MAX_NFT_SYMBOL_LENGTH}.`,
    );
  }
  if (uri.length > MAX_NFT_URI_LENGTH) {
    throw new Error(
      `A URI dos metadados do NFT tem ${uri.length} caracteres e o limite on-chain é ${MAX_NFT_URI_LENGTH}.`,
    );
  }

  const mint = generateSigner(umi);
  const { signature } = await createNft(umi, {
    mint,
    name,
    symbol,
    uri,
    sellerFeeBasisPoints: percentAmount(0),
    tokenOwner: umiPublicKey(ownerPublicKey),
  }).sendAndConfirm(umi);

  // A assinatura do Umi é um Uint8Array (64 bytes); `String(...)` dela
  // vira uma lista de bytes separada por vírgula, inútil como link do
  // Solscan. Codificar em base58 — foi assim que o `characterMintTx`
  // ficou gravado errado em 9 Dec 2026.
  return {
    mint: mint.publicKey.toString(),
    signature: base58.deserialize(signature)[0],
  };
}

/**
 * Cria o NFT do personagem de um membro na devnet.
 * Idempotência: quem chama deve verificar `member.characterMint` antes —
 * se já existir, não chame de novo (a página Personagens já faz isso).
 * O pagador e o dono do NFT é a carteira temporária do próprio membro.
 */
export async function mintCharacterNft(member: Member): Promise<MintResult> {
  if (member.characterMint) {
    throw new Error(
      `${member.name} já tem um NFT de personagem (${member.characterMint}).`,
    );
  }
  if (!member.walletSecretKeyBase58) {
    throw new Error(
      `O membro ${member.name} não tem carteira temporária salva — ` +
        `não é possível assinar a cunhagem.`,
    );
  }
  const keypair = keypairFromSecretBase58(member.walletSecretKeyBase58);
  const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
  await ensureDevnetSol(connection, keypair.publicKey);

  return mintNftOnDevnet({
    umi: umiForRpc(SOLANA_RPC_URL),
    payerKeypair: keypair,
    ownerPublicKey: keypair.publicKey.toBase58(),
    name: truncateNftName(`${member.name} — Personagem HomeTasks`),
    symbol: 'HTCHAR',
    uri: nftMetadataUrl('character'),
  });
}

/**
 * Cria o NFT de selo ("badge") de uma tarefa concluída na devnet.
 * Assinatura exata para o fluxo de pagamento (após a aprovação):
 *
 *   const { mint, signature } = await mintTaskBadge(connection, doerKeypair, task);
 *   updateTask(task.id, { badgeMint: mint, badgeMintTx: signature });
 *
 * `connection` é a conexão web3.js do app (o endpoint dela é reutilizado);
 * `doerKeypair` é a carteira temporária de quem fez a tarefa (paga e recebe
 * o selo); `task` é a tarefa concluída. Se a tarefa já tiver `badgeMint`,
 * lança erro — o selo é único por tarefa.
 */
export async function mintTaskBadge(
  connection: Connection,
  doerKeypair: Keypair,
  task: Task,
): Promise<MintResult> {
  if (task.badgeMint) {
    throw new Error(
      `A tarefa "${task.title}" já tem um selo (${task.badgeMint}).`,
    );
  }
  await ensureDevnetSol(connection, doerKeypair.publicKey);

  return mintNftOnDevnet({
    umi: umiForRpc(connection.rpcEndpoint),
    payerKeypair: doerKeypair,
    ownerPublicKey: doerKeypair.publicKey.toBase58(),
    name: truncateNftName(`Tarefa Concluída: ${task.title}`),
    symbol: 'HTBADGE',
    uri: nftMetadataUrl('badge'),
  });
}
