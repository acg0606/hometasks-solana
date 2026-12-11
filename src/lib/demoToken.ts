// Token de demonstração HTUSD ("HomeTasks Demo USD", 6 casas decimais).
// 1 HTUSD ≈ 1 USDC. DEVNET APENAS — não é USDC de verdade, não tem
// valor real e nunca deve ser usado em mainnet.
//
// Versão mínima criada pelo fluxo de Tarefas (o agente do token ainda não
// tinha entregue o arquivo): cria o mint na primeira utilização, com a
// carteira do pote como autoridade de mint, e guarda mint + carteiras do
// pote e da casa no localStorage do navegador.
//
// API principal (não mudar a assinatura — outros módulos dependem dela):
//   getDemoMint()      -> PublicKey do mint HTUSD (cria se não existir)
//   getPotBalance()    -> saldo HTUSD do pote (0 se o mint ainda não existe)
//   transferFromPot()  -> transfere HTUSD do pote para uma carteira
//
// Extras: getHouseWalletPublicKey(), mintDemoToPot() (para abastecer o
// pote de demonstração) e ensurePotSol() (airdrop de SOL de teste p/ taxas).

import {
  Connection,
  Keypair,
  PublicKey,
  sendAndConfirmTransaction,
  Transaction,
} from '@solana/web3.js';
import {
  createMint,
  createTransferInstruction,
  getAccount,
  getAssociatedTokenAddress,
  getMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  transfer,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token';
import type { PriceCache } from '../types';
import { useStore } from '../store';
import {
  encodeBase58,
  faucetFundingMessage,
  getConnection,
  getSolBalance,
  keypairFromSecretBase58,
  requestDevnetAirdrop,
} from './solana';

export const HTUSD_DECIMALS = 6;
export const HTUSD_NAME = 'HomeTasks Demo USD';
export const HTUSD_SYMBOL = 'HTUSD';
/** 1 HTUSD = 10^6 unidades base. */
export const HTUSD_BASE = 1_000_000;

/** Aliases usados pela página do Pote. */
export const DEMO_TOKEN_DECIMALS = HTUSD_DECIMALS;
export const DEMO_TOKEN_NAME = HTUSD_NAME;
export const DEMO_TOKEN_SYMBOL = HTUSD_SYMBOL;

/** Rótulo obrigatório: aparece em toda a interface onde o token é citado. */
export const DEMO_TOKEN_LABEL =
  'USDC de demonstração (HTUSD) — token de teste SPL na devnet, 1 HTUSD ≈ 1 USDC, NÃO é USDC real nem dinheiro real';

/** SOL mínimo aproximado que o financiador precisa para as taxas. */
const MIN_FUNDER_SOL = 0.02;

const POT_WALLET_KEY = 'hometasks-solana-pot-wallet';
const HOUSE_WALLET_KEY = 'hometasks-solana-house-wallet';
const DEMO_MINT_KEY = 'hometasks-solana-demo-mint';

/** Quantos SOL de teste o pote tenta manter para pagar taxas. */
const POT_MIN_SOL = 0.05;

function loadOrCreateWallet(storageKey: string): Keypair {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored) return keypairFromSecretBase58(stored);
  } catch {
    // Chave corrompida: gera uma nova abaixo.
  }
  const kp = Keypair.generate();
  try {
    window.localStorage.setItem(storageKey, encodeBase58(kp.secretKey));
  } catch {
    // Sem localStorage: a carteira vive só nesta sessão.
  }
  return kp;
}

/** Carteira do pote (paga os prêmios; também é a autoridade do mint). */
export function getPotWallet(): Keypair {
  return loadOrCreateWallet(POT_WALLET_KEY);
}

export function getPotWalletPublicKey(): PublicKey {
  return getPotWallet().publicKey;
}

/** Carteira da casa (recebe os 10% de cada pagamento). */
export function getHouseWallet(): Keypair {
  return loadOrCreateWallet(HOUSE_WALLET_KEY);
}

export function getHouseWalletPublicKey(): PublicKey {
  return getHouseWallet().publicKey;
}

function getStoredMint(): PublicKey | null {
  try {
    const stored = window.localStorage.getItem(DEMO_MINT_KEY);
    return stored ? new PublicKey(stored) : null;
  } catch {
    return null;
  }
}

/** true quando já existe um mint HTUSD guardado (sem criar nada). */
export function hasDemoMint(): boolean {
  return getStoredMint() !== null;
}

/** Endereço do mint HTUSD guardado, ou null se ainda não foi criado. */
export function getStoredDemoMintAddress(): string | null {
  return getStoredMint()?.toBase58() ?? null;
}

/**
 * Garante SOL de teste na carteira do pote para taxas. Tenta o airdrop
 * do RPC como best-effort (na prática o faucet do RPC da devnet está
 * fechado, HTTP 410); se o saldo continuar baixo, lança erro em PT-BR
 * orientando a financiar a carteira do pote no faucet web
 * (https://faucet.solana.com) — nunca falha em silêncio.
 */
export async function ensurePotSol(): Promise<void> {
  const pot = getPotWallet();
  let balance = 0;
  try {
    balance = await getSolBalance(pot.publicKey.toBase58());
  } catch {
    balance = 0;
  }
  if (balance >= POT_MIN_SOL) return;
  try {
    await requestDevnetAirdrop(pot.publicKey.toBase58(), 1);
  } catch {
    // Airdrop do RPC fechado (410) — o erro abaixo é a orientação.
  }
  try {
    balance = await getSolBalance(pot.publicKey.toBase58());
  } catch {
    balance = 0;
  }
  if (balance >= POT_MIN_SOL) return;
  throw new Error(
    'A carteira do pote não tem SOL de teste suficiente para as taxas. ' +
      faucetFundingMessage(pot.publicKey.toBase58()),
  );
}

/**
 * PublicKey do mint HTUSD. Cria o mint na devnet na primeira chamada
 * (paga as taxas com a carteira do pote) e guarda o endereço.
 */
export async function getDemoMint(): Promise<PublicKey> {
  const stored = getStoredMint();
  if (stored) return stored;
  await ensurePotSol();
  const connection = getConnection();
  const pot = getPotWallet();
  const mint = await createMint(
    connection,
    pot, // pagador
    pot.publicKey, // autoridade de mint
    pot.publicKey, // autoridade de congelamento
    HTUSD_DECIMALS,
  );
  try {
    window.localStorage.setItem(DEMO_MINT_KEY, mint.toBase58());
  } catch {
    // Sem localStorage: o mint precisará ser recriado na próxima sessão.
  }
  return mint;
}

/** Saldo HTUSD do pote na cadeia. Retorna 0 se o mint ainda não existe. */
export async function getPotBalance(): Promise<number> {
  const mint = getStoredMint();
  if (!mint) return 0;
  const connection = getConnection();
  const potAta = await getAssociatedTokenAddress(mint, getPotWalletPublicKey());
  try {
    const account = await getAccount(connection, potAta);
    return Number(account.amount) / HTUSD_BASE;
  } catch {
    return 0;
  }
}

/** Saldo HTUSD da carteira da casa na cadeia (0 se ainda não recebeu nada). */
export async function getHouseBalance(): Promise<number> {
  const mint = getStoredMint();
  if (!mint) return 0;
  const connection = getConnection();
  const houseAta = await getAssociatedTokenAddress(
    mint,
    getHouseWalletPublicKey(),
  );
  try {
    const account = await getAccount(connection, houseAta);
    return Number(account.amount) / HTUSD_BASE;
  } catch {
    return 0;
  }
}

/**
 * Cunnha HTUSD de demonstração direto no pote (a carteira do pote é a
 * autoridade do mint). Usado para abastecer o pote em testes — é assim
 * que o pote ganha saldo antes do primeiro pagamento.
 */
export async function mintDemoToPot(
  amountHTUSD: number,
): Promise<string> {
  if (!Number.isFinite(amountHTUSD) || amountHTUSD <= 0) {
    throw new Error('O valor para abastecer o pote precisa ser maior que zero.');
  }
  await ensurePotSol();
  const connection = getConnection();
  const pot = getPotWallet();
  const mint = await getDemoMint();
  const potAta = await getOrCreateAssociatedTokenAccount(
    connection,
    pot,
    mint,
    pot.publicKey,
  );
  const signature = await mintTo(
    connection,
    pot,
    mint,
    potAta.address,
    pot.publicKey,
    Math.round(amountHTUSD * HTUSD_BASE),
  );
  return signature;
}

export interface TransferFromPotResult {
  signature: string;
  amountHTUSD: number;
}

/**
 * Transfere HTUSD do pote para uma carteira (destinatário), criando a
 * conta de token do destinatário se necessário (custo pago pelo pote).
 * Retorna a assinatura da transação na devnet.
 */
export async function transferFromPot(
  to: PublicKey,
  amountHTUSD: number,
): Promise<string> {
  if (!Number.isFinite(amountHTUSD) || amountHTUSD <= 0) {
    throw new Error('O valor da transferência precisa ser maior que zero.');
  }
  const amountBase = Math.round(amountHTUSD * HTUSD_BASE);
  if (amountBase <= 0) {
    throw new Error('O valor é muito pequeno para transferir (mínimo 0,000001 HTUSD).');
  }
  await ensurePotSol();
  const connection: Connection = getConnection();
  const pot = getPotWallet();
  const mint = await getDemoMint();

  const sourceAta = await getAssociatedTokenAddress(mint, pot.publicKey);
  let sourceBalance = 0n;
  try {
    const source = await getAccount(connection, sourceAta);
    sourceBalance = source.amount;
  } catch {
    sourceBalance = 0n;
  }
  if (sourceBalance < BigInt(amountBase)) {
    throw new Error(
      `Saldo insuficiente no pote: há ${(Number(sourceBalance) / HTUSD_BASE).toFixed(2)} HTUSD ` +
        `e a transferência precisa de ${amountHTUSD.toFixed(2)} HTUSD.`,
    );
  }

  const destAta = await getOrCreateAssociatedTokenAccount(
    connection,
    pot,
    mint,
    to,
  );

  const tx = new Transaction().add(
    createTransferInstruction(
      sourceAta,
      destAta.address,
      pot.publicKey,
      BigInt(amountBase),
      [],
      TOKEN_PROGRAM_ID,
    ),
  );
  const signature = await sendAndConfirmTransaction(
    connection,
    tx,
    [pot],
    { commitment: 'confirmed' },
  );
  return signature;
}

// ---------------------------------------------------------------------------
// Cofre da Casa — transferência a partir da carteira da casa.
// ---------------------------------------------------------------------------

/**
 * Keypair que assina os saques do cofre: a carteira do membro 'casa', se
 * existir (é nela que os 10% de cada pagamento caem), senão a carteira
 * dedicada da casa guardada no localStorage (mesma regra de lib/house.ts).
 */
export function getHouseSourceKeypair(): Keypair {
  const houseMember = useStore
    .getState()
    .members.find((m) => m.role === 'casa');
  if (houseMember?.walletSecretKeyBase58) {
    return keypairFromSecretBase58(houseMember.walletSecretKeyBase58);
  }
  return getHouseWallet();
}

/** Quantos SOL de teste a carteira da casa tenta manter para taxas. */
const HOUSE_MIN_SOL = 0.05;

/**
 * Garante SOL de teste na carteira da casa para as taxas do saque.
 * Tenta o airdrop do RPC como best-effort (na prática o faucet do RPC
 * da devnet está fechado, HTTP 410); se o saldo continuar baixo, lança
 * erro em PT-BR orientando a financiar a carteira da casa no faucet web
 * (https://faucet.solana.com) — nunca falha em silêncio.
 */
export async function ensureHouseSol(): Promise<void> {
  const house = getHouseSourceKeypair();
  let balance = 0;
  try {
    balance = await getSolBalance(house.publicKey.toBase58());
  } catch {
    balance = 0;
  }
  if (balance >= HOUSE_MIN_SOL) return;
  try {
    await requestDevnetAirdrop(house.publicKey.toBase58(), 1);
  } catch {
    // Airdrop do RPC fechado (410) — o erro abaixo é a orientação.
  }
  try {
    balance = await getSolBalance(house.publicKey.toBase58());
  } catch {
    balance = 0;
  }
  if (balance >= HOUSE_MIN_SOL) return;
  throw new Error(
    'A carteira da casa não tem SOL de teste suficiente para as taxas. ' +
      faucetFundingMessage(house.publicKey.toBase58()),
  );
}

/**
 * Transfere HTUSD da carteira da casa para um membro — o saque do Cofre
 * da Casa, após aprovação unânime de todos os membros. Transação SPL
 * real na devnet, com assinatura verificável no Solscan. O pagador das
 * taxas é a própria carteira da casa.
 */
export async function transferFromHouse(
  to: PublicKey,
  amountHTUSD: number,
): Promise<string> {
  if (!Number.isFinite(amountHTUSD) || amountHTUSD <= 0) {
    throw new Error('O valor do saque precisa ser maior que zero.');
  }
  const amountBase = Math.round(amountHTUSD * HTUSD_BASE);
  if (amountBase <= 0) {
    throw new Error('O valor é muito pequeno para sacar (mínimo 0,000001 HTUSD).');
  }
  await ensureHouseSol();
  const connection: Connection = getConnection();
  const house = getHouseSourceKeypair();
  const mint = await getDemoMint();

  const sourceAta = await getAssociatedTokenAddress(mint, house.publicKey);
  let sourceBalance = 0n;
  try {
    const source = await getAccount(connection, sourceAta);
    sourceBalance = source.amount;
  } catch {
    sourceBalance = 0n;
  }
  if (sourceBalance < BigInt(amountBase)) {
    throw new Error(
      `Saldo insuficiente na carteira da casa: há ${(Number(sourceBalance) / HTUSD_BASE).toFixed(2)} HTUSD ` +
        `na devnet e o saque precisa de ${amountHTUSD.toFixed(2)} HTUSD.`,
    );
  }

  const destAta = await getOrCreateAssociatedTokenAccount(
    connection,
    house,
    mint,
    to,
  );

  const tx = new Transaction().add(
    createTransferInstruction(
      sourceAta,
      destAta.address,
      house.publicKey,
      BigInt(amountBase),
      [],
      TOKEN_PROGRAM_ID,
    ),
  );
  const signature = await sendAndConfirmTransaction(
    connection,
    tx,
    [house],
    { commitment: 'confirmed' },
  );
  return signature;
}

// ---------------------------------------------------------------------------
// API da página do Pote (depósito BRL → HTUSD)
// ---------------------------------------------------------------------------

/** Carteira demo com autoridade de cunhagem do HTUSD: a Carteira do Pote. */
export function getDemoMintAuthority(): PublicKey {
  return getPotWalletPublicKey();
}

/**
 * Garante que o mint HTUSD existe na devnet. Reutiliza o mint guardado no
 * localStorage quando ele ainda existe na cadeia; caso contrário cria um
 * novo mint SPL (6 decimais) e guarda o endereço.
 *
 * A autoridade de cunhagem é a Carteira do Pote (carteira demo dedicada,
 * guardada no localStorage) — e não o financiador. Isso permite que
 * qualquer membro da família financie o pote: o `fundPot()` cunha para o
 * financiador usando a carteira do pote como autoridade, e o financiador
 * só assina (e paga) a transferência para o pote. O parâmetro `payer`
 * existe por compatibilidade de assinatura e é usado como pagador de
 * reserva caso a carteira do pote esteja sem SOL.
 */
export async function ensureDemoToken(
  connection: Connection,
  payer: Keypair,
): Promise<PublicKey> {
  const stored = getStoredMint();
  if (stored) {
    try {
      const info = await getMint(connection, stored);
      if (info.decimals === HTUSD_DECIMALS) return stored;
    } catch {
      // Mint guardado não existe mais na devnet: cria um novo abaixo.
    }
  }
  try {
    await ensurePotSol();
  } catch {
    // Sem SOL no pote para criar o mint: o pagador informado arca com a
    // criação, mas a autoridade de cunhagem continua sendo a Carteira do
    // Pote, para o `mintDemoToPot()` e o `fundPot()` seguirem funcionando.
    const pot = getPotWallet();
    const mint = await createMint(
      connection,
      payer,
      pot.publicKey,
      pot.publicKey,
      HTUSD_DECIMALS,
    );
    try {
      window.localStorage.setItem(DEMO_MINT_KEY, mint.toBase58());
    } catch {
      // Sem localStorage: o mint precisará ser recriado na próxima sessão.
    }
    return mint;
  }
  const pot = getPotWallet();
  const mint = await createMint(
    connection,
    pot,
    pot.publicKey,
    pot.publicKey,
    HTUSD_DECIMALS,
  );
  try {
    window.localStorage.setItem(DEMO_MINT_KEY, mint.toBase58());
  } catch {
    // Sem localStorage: o mint precisará ser recriado na próxima sessão.
  }
  return mint;
}

export interface FundPotResult {
  mint: string;
  amountHTUSD: number;
  amountBRL: number;
  /** Assinatura da cunhagem (mint) para o financiador. */
  mintSignature: string;
  /** Assinatura da transferência financiador → pote. */
  transferSignature: string;
  potAddress: string;
}

/**
 * Deposita no pote: converte BRL → HTUSD pela cotação USDC/BRL do
 * CoinGecko (1 HTUSD ≈ 1 USDC), cunha o valor para o financiador e
 * transfere tudo para a Carteira do Pote. São duas transações SPL reais
 * na devnet, ambas com assinatura verificável no Solscan.
 * O financiador paga as taxas em SOL (devnet); sem SOL suficiente, o
 * erro orienta a pedir SOL de teste no faucet da Solana (página Família).
 */
export async function fundPot(
  connection: Connection,
  funderKeypair: Keypair,
  amountBRL: number,
  prices: PriceCache,
): Promise<FundPotResult> {
  if (!Number.isFinite(amountBRL) || amountBRL < 1) {
    throw new Error('Informe um valor de pelo menos R$ 1,00 para depositar.');
  }
  if (!prices.usdcBRL || prices.usdcBRL <= 0) {
    throw new Error('Cotação USDC/BRL indisponível. Tente novamente em instantes.');
  }
  const amountHTUSD = amountBRL / prices.usdcBRL;
  const amountBaseUnits = Math.floor(amountHTUSD * HTUSD_BASE);
  if (amountBaseUnits < 1) {
    throw new Error('Valor muito baixo para virar HTUSD. Aumente o valor em reais.');
  }

  const mint = await ensureDemoToken(connection, funderKeypair);

  const funderLamports = await connection.getBalance(funderKeypair.publicKey);
  if (funderLamports < MIN_FUNDER_SOL * 1_000_000_000) {
    throw new Error(
      'O financiador não tem SOL suficiente na devnet para pagar as taxas. ' +
        'Peça 1 SOL de teste no faucet da Solana (o link está no cartão do ' +
        'financiador, na página Família) e tente novamente.',
    );
  }

  const pot = getPotWallet();

  const funderAta = await getOrCreateAssociatedTokenAccount(
    connection,
    funderKeypair,
    mint,
    funderKeypair.publicKey,
  );

  const mintSignature = await mintTo(
    connection,
    funderKeypair,
    mint,
    funderAta.address,
    pot,
    amountBaseUnits,
  );

  const potAta = await getOrCreateAssociatedTokenAccount(
    connection,
    funderKeypair,
    mint,
    pot.publicKey,
  );

  const transferSignature = await transfer(
    connection,
    funderKeypair,
    funderAta.address,
    potAta.address,
    funderKeypair,
    amountBaseUnits,
  );

  return {
    mint: mint.toBase58(),
    amountHTUSD: amountBaseUnits / HTUSD_BASE,
    amountBRL,
    mintSignature,
    transferSignature,
    potAddress: pot.publicKey.toBase58(),
  };
}

/** Saldo em HTUSD de qualquer carteira (0 se não tiver conta do token). */
export async function getDemoTokenBalance(
  connection: Connection,
  owner: PublicKey,
): Promise<number> {
  const mint = getStoredMint();
  if (!mint) return 0;
  try {
    const ata = await getAssociatedTokenAddress(mint, owner);
    const account = await getAccount(connection, ata);
    return Number(account.amount) / HTUSD_BASE;
  } catch {
    return 0;
  }
}

export interface TransferFromPotDetailedResult {
  signature: string;
  amountHTUSD: number;
  destination: string;
}

/**
 * Variante de `transferFromPot` com conexão e carteiras explícitas, para o
 * agente de pagamentos. O `feePayer` paga as taxas em SOL (por padrão, a
 * própria Carteira do Pote — que precisa de SOL de teste; senão passe a
 * carteira do financiador).
 */
export async function transferFromPotWithConnection(
  connection: Connection,
  potKeypair: Keypair,
  destination: PublicKey,
  amountHTUSD: number,
  feePayerKeypair: Keypair = potKeypair,
): Promise<TransferFromPotDetailedResult> {
  const mint = getStoredMint();
  if (!mint) {
    throw new Error('Token HTUSD ainda não foi criado. Faça um depósito primeiro.');
  }
  const amountBaseUnits = Math.round(amountHTUSD * HTUSD_BASE);
  if (amountBaseUnits < 1) {
    throw new Error('Valor de HTUSD inválido para transferência.');
  }
  const potAta = await getOrCreateAssociatedTokenAccount(
    connection,
    feePayerKeypair,
    mint,
    potKeypair.publicKey,
  );
  const destAta = await getOrCreateAssociatedTokenAccount(
    connection,
    feePayerKeypair,
    mint,
    destination,
  );
  const signature = await transfer(
    connection,
    potKeypair,
    potAta.address,
    destAta.address,
    potKeypair,
    amountBaseUnits,
  );
  return {
    signature,
    amountHTUSD: amountBaseUnits / HTUSD_BASE,
    destination: destination.toBase58(),
  };
}
