// Utilitários Solana — DEVNET APENAS.
// Nenhuma chamada aqui toca mainnet. RPC padrão: api.devnet.solana.com,
// sobrescrevível por VITE_SOLANA_RPC_URL (apenas para outro endpoint devnet).

import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from '@solana/web3.js';

export const SOLANA_NETWORK = 'devnet' as const;

export const SOLANA_RPC_URL =
  import.meta.env.VITE_SOLANA_RPC_URL ?? clusterApiUrl('devnet');

/** Faucet web da Solana (devnet) — o caminho principal para SOL de teste. */
export const FAUCET_URL = 'https://faucet.solana.com' as const;

/**
 * Mensagem de orientação para financiar uma carteira de teste: o
 * airdrop automático do RPC está fechado (HTTP 410), então o SOL de
 * teste vem do faucet web.
 */
export function faucetFundingMessage(publicKey: string): string {
  return (
    'O airdrop automático da devnet está fechado. Para financiar esta ' +
    `carteira, copie o endereço ${publicKey}, cole em ${FAUCET_URL}, ` +
    'peça 1 SOL de teste e volte aqui para atualizar o saldo.'
  );
}

export function getConnection(): Connection {
  return new Connection(SOLANA_RPC_URL, 'confirmed');
}

/** Gera uma carteira temporária de demonstração (devnet). */
export function generateDemoWallet(): {
  publicKey: string;
  secretKeyBase58: string;
} {
  const kp = Keypair.generate();
  return {
    publicKey: kp.publicKey.toBase58(),
    secretKeyBase58: encodeBase58(kp.secretKey),
  };
}

/** Recria um Keypair a partir da chave secreta em base58 (demo apenas). */
export function keypairFromSecretBase58(secretBase58: string): Keypair {
  return Keypair.fromSecretKey(decodeBase58(secretBase58));
}

/**
 * Pede SOL de teste (airdrop) na devnet para uma carteira.
 *
 * BEST-EFFORT APENAS: o faucet do RPC público da devnet está FECHADO
 * (HTTP 410 "The RPC faucet is closed on this cluster. Request test SOL
 * at https://faucet.solana.com"), então esta chamada falha na prática.
 * O caminho principal para SOL de teste é o faucet web
 * (FAUCET_URL) — ver `faucetFundingMessage()`. Mantida só como
 * tentativa de último recurso, caso o RPC volte a aceitar airdrops.
 */
export async function requestDevnetAirdrop(
  publicKey: string,
  sol = 1,
): Promise<string> {
  const connection = getConnection();
  const pubkey = new PublicKey(publicKey);
  const signature = await connection.requestAirdrop(
    pubkey,
    sol * LAMPORTS_PER_SOL,
  );
  await connection.confirmTransaction(signature, 'confirmed');
  return signature;
}

/** Saldo em SOL (devnet) de uma carteira. */
export async function getSolBalance(publicKey: string): Promise<number> {
  const connection = getConnection();
  const lamports = await connection.getBalance(new PublicKey(publicKey));
  return lamports / LAMPORTS_PER_SOL;
}

/** URL do Solscan (devnet) para uma transação. */
export function solscanTxUrl(signature: string): string {
  return `https://solscan.io/tx/${signature}?cluster=devnet`;
}

/** URL do Solscan (devnet) para uma conta/carteira. */
export function solscanAccountUrl(publicKey: string): string {
  return `https://solscan.io/account/${publicKey}?cluster=devnet`;
}

/** URL do Solana Explorer (devnet) para uma transação. */
export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

// --- Base58 (alfabeto Bitcoin), implementação local para não depender de lib extra ---

const BASE58_ALPHABET =
  '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function encodeBase58(bytes: Uint8Array): string {
  let num = 0n;
  for (const byte of bytes) num = (num << 8n) | BigInt(byte);
  let out = '';
  while (num > 0n) {
    out = BASE58_ALPHABET[Number(num % 58n)] + out;
    num /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = '1' + out;
  }
  return out;
}

export function decodeBase58(value: string): Uint8Array {
  let num = 0n;
  for (const ch of value) {
    const idx = BASE58_ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Caractere base58 inválido');
    num = num * 58n + BigInt(idx);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.unshift(Number(num & 0xffn));
    num >>= 8n;
  }
  let leadingOnes = 0;
  for (const ch of value) {
    if (ch !== '1') break;
    leadingOnes++;
  }
  return new Uint8Array([...Array(leadingOnes).fill(0), ...bytes]);
}
