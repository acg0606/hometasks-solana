// Utilitários Solana — DEVNET APENAS.
// Nenhuma chamada aqui toca mainnet. RPC padrão: api.devnet.solana.com,
// sobrescrevível por VITE_SOLANA_RPC_URL (apenas para outro endpoint devnet).

import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from '@solana/web3.js';

export const SOLANA_NETWORK = 'devnet' as const;

export const SOLANA_RPC_URL =
  import.meta.env.VITE_SOLANA_RPC_URL ?? clusterApiUrl('devnet');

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

/** Pede SOL de teste (airdrop) na devnet para uma carteira. */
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
