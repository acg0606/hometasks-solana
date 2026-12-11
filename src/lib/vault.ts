// Cofre da Casa — governança multisig em-app (demo) sobre o pote da casa.
//
// Regras (decisão do Andre, 11 Dec 2026):
//   - Qualquer membro da família pode propor um investimento ou um saque.
//   - O proponente já conta como aprovado; TODOS os outros membros precisam
//     aprovar, uma vez cada, dentro de uma janela de 12 horas.
//   - Com unanimidade, a proposta executa na hora. Sem unanimidade até o
//     fim da janela, ela expira sem executar. Não há botão de rejeitar:
//     a expiração resolve.
//   - Investimentos são SIMULADOS (posições registradas no navegador, com
//     valor ao vivo do CoinGecko onde houver preço); saques são REAIS:
//     transferência SPL de HTUSD na devnet a partir da carteira da casa.
//
// HONESTIDADE: isto é governança em-app — as aprovações são registradas
// por membro e a execução só acontece após unanimidade — mas a carteira
// do cofre continua sendo a carteira demo existente (membro 'casa' ou
// carteira dedicada), NÃO um programa multisig on-chain (ex.: Squads).
// Multisig on-chain via Squads é o próximo passo, não está aqui.

import { PublicKey } from '@solana/web3.js';
import { useStore } from '../store';
import type {
  Member,
  PriceCache,
  VaultInvestmentKind,
  VaultPosition,
  VaultProposal,
  VaultProposalKind,
  VaultProposalStatus,
} from '../types';
import { VAULT_WINDOW_MS } from '../types';
import { getDemoTokenBalance, transferFromHouse } from './demoToken';
import { getConnection } from './solana';
import { getHouseRecipient } from './house';

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Membros com direito a voto: todos, menos o membro 'casa' (que é um pote, não uma pessoa). */
export function vaultVoters(members: Member[]): Member[] {
  return members.filter((m) => m.role !== 'casa');
}

/** Categoria da opção — decide como a posição é avaliada ao vivo. */
export type VaultInvestmentCategory =
  | 'stake' // denominado em SOL, com rendimento (liquid staking ou nativo)
  | 'lend' // denominado em HTUSD, com rendimento (empréstimo)
  | 'buy-sol' // SOL comprado, valor acompanha o preço ao vivo
  | 'lp' // pool concentrado: rendimento em taxas, variável, com IL
  | 'jlp' // JLP: rendimento em taxas (USD), valor acompanha SOL/ETH/BTC
  | 'nft'; // NFT: sem mercado ao vivo, valor de referência = preço de compra

/**
 * Opções de investimento do cofre — catálogo PESQUISADO em 11 dez 2026
 * (fontes: DefiLlama, Solana Compass, jup.ag, CoinGecko). Os APYs são
 * os da pesquisa, com a data na interface; APYs mudam o tempo todo e
 * isto não é recomendação financeira. NÃO inventar outras taxas: uma
 * opção nova precisa de fonte e data.
 */
export interface VaultInvestmentOption {
  id: VaultInvestmentKind;
  category: VaultInvestmentCategory;
  name: string;
  protocol: string;
  /** APY anual da pesquisa (11 dez 2026). null = sem rendimento próprio. */
  apy: number | null;
  /** TVL da pesquisa, como texto ("$599M") — omitido quando não informado. */
  tvl?: string;
  risk: 'Baixo' | 'Baixo–médio' | 'Alto';
  /** Nota curta sobre o APY (ex.: "só taxas"). */
  apyNote?: string;
  description: string;
  riskNote: string;
}

export const VAULT_INVESTMENTS: VaultInvestmentOption[] = [
  // --- Liquid staking ---
  {
    id: 'lst-inf',
    category: 'stake',
    name: 'INF — liquid staking (Sanctum)',
    protocol: 'Sanctum',
    apy: 0.0576,
    tvl: '$109M',
    risk: 'Baixo–médio',
    description:
      'Staking líquido: o SOL fica travado validando a rede e você recebe o token INF, que rende e pode ser usado. ~5,76% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o valor acompanha o SOL e o rendimento varia.',
  },
  {
    id: 'lst-jitosol',
    category: 'stake',
    name: 'JitoSOL — liquid staking (Jito)',
    protocol: 'Jito',
    apy: 0.0538,
    tvl: '$599M',
    risk: 'Baixo–médio',
    description:
      'Staking líquido da Jito: recebe JitoSOL, que rende com staking + MEV. ~5,38% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o valor acompanha o SOL e o rendimento varia.',
  },
  {
    id: 'lst-jupsol',
    category: 'stake',
    name: 'JupSOL — liquid staking (Jupiter)',
    protocol: 'Jupiter',
    apy: 0.0525,
    tvl: '$288M',
    risk: 'Baixo–médio',
    description:
      'Staking líquido da Jupiter: recebe JupSOL, que rende com staking. ~5,25% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o valor acompanha o SOL e o rendimento varia.',
  },
  {
    id: 'lst-psol',
    category: 'stake',
    name: 'PSOL — liquid staking (Parcl)',
    protocol: 'Parcl',
    apy: 0.0543,
    risk: 'Baixo–médio',
    description:
      'Staking líquido: recebe PSOL, que rende com staking. ~5,43% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o valor acompanha o SOL e o rendimento varia.',
  },
  {
    id: 'lst-msol',
    category: 'stake',
    name: 'mSOL — liquid staking (Marinade)',
    protocol: 'Marinade',
    apy: 0.0476,
    risk: 'Baixo–médio',
    description:
      'Staking líquido da Marinade: recebe mSOL, que rende com staking. ~4,76% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o valor acompanha o SOL e o rendimento varia.',
  },
  // --- Native staking ---
  {
    id: 'native-staking',
    category: 'stake',
    name: 'Staking nativo de SOL',
    protocol: 'validadores Solana',
    apy: 0.0496,
    risk: 'Baixo',
    apyNote: '5,29% no validador Solana Compass',
    description:
      'SOL travado direto num validador, sem token líquido. ~4,96% ao ano (5,29% no validador Solana Compass, 11 dez 2026). Para sacar, ~2 dias (uma epoch).',
    riskNote: 'Risco baixo — o SOL continua seu, mas fica travado até o fim da epoch (~2 dias).',
  },
  // --- Lending ---
  {
    id: 'lend-jup-sol',
    category: 'lend',
    name: 'Emprestar SOL (Jupiter Lend)',
    protocol: 'Jupiter Lend',
    apy: 0.04,
    tvl: '$46,5M',
    risk: 'Baixo–médio',
    description:
      'Empresta SOL no Jupiter Lend e recebe juros. ~4,00% ao ano (11 dez 2026). Saque geralmente imediato.',
    riskNote: 'Risco baixo–médio — o rendimento varia com a demanda por empréstimos.',
  },
  {
    id: 'lend-kamino-sol',
    category: 'lend',
    name: 'Emprestar SOL (Kamino, mercado principal)',
    protocol: 'Kamino',
    apy: 0.0298,
    risk: 'Baixo–médio',
    description:
      'Empresta SOL no mercado principal da Kamino e recebe juros. ~2,98% ao ano (11 dez 2026).',
    riskNote: 'Risco baixo–médio — o rendimento varia com a demanda por empréstimos.',
  },
  {
    id: 'lend-jup-usdc',
    category: 'lend',
    name: 'Emprestar USDC (Jupiter Lend)',
    protocol: 'Jupiter Lend',
    apy: 0.0331,
    tvl: '$450M',
    risk: 'Baixo–médio',
    description:
      'Empresta os USDC de demonstração (HTUSD) no Jupiter Lend e recebe juros. ~3,31% ao ano (11 dez 2026). Saque geralmente imediato.',
    riskNote: 'Risco baixo–médio — o rendimento varia com a demanda por empréstimos.',
  },
  // --- Pools concentrados (ALTO RISCO) ---
  {
    id: 'lp-meteora',
    category: 'lp',
    name: 'Pool SOL-USDC (Meteora DLMM)',
    protocol: 'Meteora DLMM',
    apy: 1.36,
    tvl: '~$2,5M',
    risk: 'Alto',
    apyNote: 'em taxas, até ~136%',
    description:
      'Liquidez concentrada SOL-USDC na Meteora: o rendimento vem das taxas de quem troca. Até ~136% ao ano em taxas (11 dez 2026) — TVL pequeno (~$2,5M).',
    riskNote:
      'ALTO RISCO — perda impermanente (IL): se o SOL se mover muito, você pode sair com menos do que entrou. APYs de TVL pequeno podem despencar rápido.',
  },
  {
    id: 'lp-orca',
    category: 'lp',
    name: 'Pool SOL-USDC (Orca Whirlpools)',
    protocol: 'Orca Whirlpools',
    apy: 0.8856,
    risk: 'Alto',
    apyNote: 'em taxas',
    description:
      'Liquidez concentrada SOL-USDC na Orca: o rendimento vem das taxas de quem troca. ~88,56% ao ano em taxas (11 dez 2026).',
    riskNote:
      'ALTO RISCO — perda impermanente (IL): se o SOL se mover muito, você pode sair com menos do que entrou. APYs em taxas podem cair rápido.',
  },
  {
    id: 'lp-raydium',
    category: 'lp',
    name: 'Pool SOL-USDC (Raydium concentrado)',
    protocol: 'Raydium',
    apy: 0.3945,
    risk: 'Alto',
    apyNote: 'em taxas',
    description:
      'Liquidez concentrada SOL-USDC na Raydium: o rendimento vem das taxas de quem troca. ~39,45% ao ano em taxas (11 dez 2026).',
    riskNote:
      'ALTO RISCO — perda impermanente (IL): se o SOL se mover muito, você pode sair com menos do que entrou. APYs em taxas podem cair rápido.',
  },
  // --- JLP ---
  {
    id: 'jlp',
    category: 'jlp',
    name: 'JLP — Jupiter Perps (cesta)',
    protocol: 'Jupiter Perps',
    apy: 0.3783,
    tvl: '$571M',
    risk: 'Alto',
    apyNote: 'só taxas, em USD',
    description:
      'Token da cesta do Jupiter Perps (SOL, ETH, BTC e estáveis): o rendimento vem das taxas dos traders. ~37,83% ao ano só em taxas (11 dez 2026).',
    riskNote:
      'ALTO RISCO — o valor se move com SOL/ETH/BTC e com o resultado dos traders; pode cair mesmo com taxas altas.',
  },
  // --- Comprar SOL / NFT ---
  {
    id: 'buy-sol',
    category: 'buy-sol',
    name: 'Comprar SOL',
    protocol: 'cotação ao vivo CoinGecko',
    apy: null,
    risk: 'Baixo–médio',
    description:
      'Compra SOL com os fundos da casa no preço ao vivo do CoinGecko. A posição passa a acompanhar o preço do SOL em tempo real.',
    riskNote: 'O valor em reais passa a variar com o preço do SOL.',
  },
  {
    id: 'buy-nft',
    category: 'nft',
    name: 'Comprar NFT',
    protocol: 'estilo Magic Eden',
    apy: null,
    risk: 'Alto',
    description:
      'Escolhe uma coleção e um preço para o NFT da casa. A compra é registrada como posição do cofre.',
    riskNote:
      'SIMULADO — nenhum NFT é comprado de verdade no Magic Eden. E atenção: NÃO existe programa de rendimento automático para NFTs no Magic Eden — o Rewards paga por atividade (stake de ME para Staking Power), não por segurar NFT.',
  },
];

export function vaultInvestmentById(
  id: VaultInvestmentKind,
): VaultInvestmentOption | undefined {
  return VAULT_INVESTMENTS.find((o) => o.id === id);
}

/** Coleções de referência para a compra simulada de NFT (o preço é informado por quem propõe). */
export const VAULT_NFT_COLLECTIONS = [
  'Mad Lads',
  'Tensorians',
  'Solana Monkey Business',
  'DeGods',
  'Okay Bears',
  'Outra coleção',
];

/** APY anual da pesquisa para a opção (null = sem rendimento próprio). */
export function vaultApy(kind: VaultInvestmentKind): number | null {
  return vaultInvestmentById(kind)?.apy ?? null;
}

/**
 * Perfis de exemplo da pesquisa (11 dez 2026) — EXEMPLOS, não
 * recomendações. Mostrados na página do cofre como referência.
 */
export const VAULT_PROFILES = [
  {
    name: 'Conservador',
    text: '80% em liquid staking + 20% em empréstimo (lending).',
  },
  {
    name: 'Moderado',
    text: 'Base conservadora + 20% em pool SOL–JitoSOL.',
  },
  {
    name: 'Agressivo',
    text: 'Base moderada + pool concentrado e 10% em JLP.',
  },
];

/** Nota de fonte exibida junto ao catálogo (data da pesquisa). */
export const VAULT_RESEARCH_NOTE =
  'Dados de 11 dez 2026 (DefiLlama, Solana Compass, jup.ag, CoinGecko). APYs mudam o tempo todo — isto não é recomendação financeira.';

/** true quando a proposta está pendente e a janela de 12 h já passou. */
export function isVaultProposalExpired(
  proposal: VaultProposal,
  nowMs = Date.now(),
): boolean {
  return proposal.status === 'pending' && nowMs > new Date(proposal.deadlineAt).getTime();
}

/** Status exibido: propostas pendentes fora da janela aparecem como expiradas. */
export function vaultDisplayStatus(
  proposal: VaultProposal,
  nowMs = Date.now(),
): VaultProposalStatus {
  if (isVaultProposalExpired(proposal, nowMs)) return 'expired';
  return proposal.status;
}

/** Membros que ainda não aprovaram (na snapshot de eleitores da proposta). */
export function vaultMissingApprovers(
  proposal: VaultProposal,
  members: Member[],
): Member[] {
  const approved = new Set(proposal.approvals.map((a) => a.memberId));
  return proposal.voterIds
    .map((id) => members.find((m) => m.id === id))
    .filter((m): m is Member => !!m && !approved.has(m.id));
}

/** true quando todos os eleitores da proposta já aprovaram. */
export function isVaultUnanimous(proposal: VaultProposal): boolean {
  if (proposal.voterIds.length === 0) return false;
  const approved = new Set(proposal.approvals.map((a) => a.memberId));
  return proposal.voterIds.every((id) => approved.has(id));
}

export const VAULT_STATUS_LABELS: Record<VaultProposalStatus, string> = {
  pending: 'Aguardando aprovações',
  approved: 'Aprovada — aguardando execução',
  executed: 'Executada',
  expired: 'Expirada',
};

/** Marca como expiradas as propostas pendentes fora da janela (idempotente). */
export function sweepExpiredVaultProposals(): void {
  const { vaultProposals, updateVaultProposal } = useStore.getState();
  for (const p of vaultProposals) {
    if (isVaultProposalExpired(p)) {
      updateVaultProposal(p.id, { status: 'expired' });
    }
  }
}

function formatHTUSD(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} HTUSD`;
}

export interface CreateVaultProposalInput {
  kind: VaultProposalKind;
  proposerId: string;
  amountHTUSD: number;
  investmentKind?: VaultInvestmentKind;
  nftCollection?: string;
  destinationMemberId?: string;
  reason?: string;
}

/**
 * Cria uma proposta do cofre. O proponente já entra como aprovado; se for
 * o único eleitor, a proposta é unânime na criação e executa na hora.
 */
export async function createVaultProposal(
  input: CreateVaultProposalInput,
): Promise<VaultProposal> {
  const state = useStore.getState();
  const members = state.members;
  const voters = vaultVoters(members);
  const proposer = voters.find((m) => m.id === input.proposerId);
  if (!proposer) {
    throw new Error(
      'Só um membro da família (não o pote da casa) pode propor uma ação do cofre.',
    );
  }
  if (voters.length === 0) {
    throw new Error('Cadastre membros da família antes de propor no cofre.');
  }
  if (!Number.isFinite(input.amountHTUSD) || input.amountHTUSD <= 0) {
    throw new Error('Informe um valor maior que zero.');
  }
  if (input.amountHTUSD > state.pot.houseBalanceUSDC + 1e-9) {
    throw new Error(
      `O cofre só tem ${formatHTUSD(state.pot.houseBalanceUSDC)} disponível. ` +
        `O valor da proposta precisa caber no saldo da casa.`,
    );
  }

  const now = new Date();
  const createdAt = now.toISOString();
  const deadlineAt = new Date(now.getTime() + VAULT_WINDOW_MS).toISOString();
  let title = '';
  let investmentKind: VaultInvestmentKind | undefined;
  let nftCollection: string | undefined;
  let destinationMemberId: string | undefined;
  let destinationMemberName: string | undefined;
  let reason: string | undefined;

  if (input.kind === 'invest') {
    investmentKind = input.investmentKind;
    const option = investmentKind
      ? vaultInvestmentById(investmentKind)
      : undefined;
    if (!option) throw new Error('Escolha uma opção de investimento.');
    if (investmentKind === 'buy-nft') {
      nftCollection = (input.nftCollection ?? '').trim();
      if (!nftCollection) {
        throw new Error('Escolha a coleção do NFT para a proposta.');
      }
      title = `Comprar NFT (${nftCollection}) por ${formatHTUSD(input.amountHTUSD)}`;
    } else {
      title = `Investir ${formatHTUSD(input.amountHTUSD)} em ${option.name}`;
    }
  } else {
    const destination = members.find((m) => m.id === input.destinationMemberId);
    if (!destination) {
      throw new Error('Escolha para qual membro da família vai o saque.');
    }
    if (destination.role === 'casa') {
      throw new Error('O saque precisa ir para a carteira de um membro da família, não para o pote da casa.');
    }
    reason = (input.reason ?? '').trim();
    if (!reason) {
      throw new Error('Escreva o motivo do saque (ex.: pagar conta de luz).');
    }
    destinationMemberId = destination.id;
    destinationMemberName = destination.name;
    title = `Sacar ${formatHTUSD(input.amountHTUSD)} para ${destination.name} — ${reason}`;
  }

  const proposal: VaultProposal = {
    id: uid(),
    kind: input.kind,
    title,
    proposerId: proposer.id,
    proposerName: proposer.name,
    createdAt,
    deadlineAt,
    voterIds: voters.map((m) => m.id),
    approvals: [{ memberId: proposer.id, approvedAt: createdAt }],
    status: 'pending',
    investmentKind,
    amountHTUSD: Math.round(input.amountHTUSD * 1_000_000) / 1_000_000,
    nftCollection,
    destinationMemberId,
    destinationMemberName,
    reason,
  };
  useStore.getState().addVaultProposal(proposal);

  // Eleitor único (só o proponente): unanimidade imediata, executa na hora.
  if (isVaultUnanimous(proposal)) {
    return executeVaultProposal(proposal.id);
  }
  return proposal;
}

/** Executa uma proposta unânime: investimento (simulado) ou saque (devnet real). */
export async function executeVaultProposal(
  proposalId: string,
): Promise<VaultProposal> {
  const state = useStore.getState();
  const proposal = state.vaultProposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Proposta não encontrada.');
  if (proposal.status === 'executed') return proposal;
  if (!isVaultUnanimous(proposal)) {
    throw new Error('A proposta ainda não tem aprovação de todos os membros.');
  }
  if (isVaultProposalExpired(proposal)) {
    useStore.getState().updateVaultProposal(proposal.id, { status: 'expired' });
    throw new Error('A janela de 12 horas acabou — a proposta expirou sem executar.');
  }

  if (proposal.kind === 'invest') {
    return executeInvestment(proposal);
  }
  return executeWithdrawal(proposal);
}

function executeInvestment(proposal: VaultProposal): VaultProposal {
  const state = useStore.getState();
  const amount = proposal.amountHTUSD ?? 0;
  const kind = proposal.investmentKind;
  const option = kind ? vaultInvestmentById(kind) : undefined;
  if (!option || amount <= 0) {
    throw new Error('Proposta de investimento inválida.');
  }
  if (amount > state.pot.houseBalanceUSDC + 1e-9) {
    throw new Error(
      `O cofre só tem ${formatHTUSD(state.pot.houseBalanceUSDC)} disponível para investir.`,
    );
  }
  const prices = state.prices;
  const solUSD = prices.solUSD > 0 ? prices.solUSD : 0;
  const category = option.category;
  const position: VaultPosition = {
    id: uid(),
    proposalId: proposal.id,
    kind,
    label:
      kind === 'buy-nft'
        ? `NFT — ${proposal.nftCollection ?? 'coleção'}`
        : option.name,
    investedHTUSD: amount,
    solAmount:
      (category === 'stake' || category === 'buy-sol') && solUSD > 0
        ? amount / solUSD
        : undefined,
    entrySolUSD: category === 'stake' || category === 'buy-sol' ? solUSD : undefined,
    apy: vaultApy(kind),
    nftCollection: proposal.nftCollection,
    createdAt: new Date().toISOString(),
    simulated: true,
  };
  useStore.getState().addVaultPosition(position);
  useStore.getState().setPot({
    balanceUSDC: state.pot.balanceUSDC,
    houseBalanceUSDC: Math.max(0, state.pot.houseBalanceUSDC - amount),
  });
  useStore.getState().addPotEvent({
    type: 'vault',
    amountHTUSD: amount,
    amountBRL: 0,
    memberId: proposal.proposerId,
    memberName: proposal.proposerName,
    note: `Cofre: ${proposal.title} (SIMULADO)`,
  });
  const executed: VaultProposal = {
    ...proposal,
    status: 'executed',
    executedAt: new Date().toISOString(),
    positionId: position.id,
  };
  useStore.getState().updateVaultProposal(proposal.id, executed);
  return executed;
}

async function executeWithdrawal(proposal: VaultProposal): Promise<VaultProposal> {
  const state = useStore.getState();
  const amount = proposal.amountHTUSD ?? 0;
  const destination = state.members.find(
    (m) => m.id === proposal.destinationMemberId,
  );
  if (!destination) {
    throw new Error('Membro de destino do saque não encontrado.');
  }
  if (amount <= 0) {
    throw new Error('Proposta de saque inválida.');
  }
  if (amount > state.pot.houseBalanceUSDC + 1e-9) {
    throw new Error(
      `O cofre só tem ${formatHTUSD(state.pot.houseBalanceUSDC)} disponível para sacar.`,
    );
  }
  try {
    const tx = await transferFromHouse(
      new PublicKey(destination.walletPublicKey),
      amount,
    );
    const fresh = useStore.getState();
    useStore.getState().setPot({
      balanceUSDC: fresh.pot.balanceUSDC,
      houseBalanceUSDC: Math.max(0, fresh.pot.houseBalanceUSDC - amount),
    });
    useStore.getState().addPotEvent({
      type: 'vault',
      amountHTUSD: amount,
      amountBRL: 0,
      memberId: destination.id,
      memberName: destination.name,
      txSignature: tx,
      note: `Cofre: saque para ${destination.name} — ${proposal.reason ?? ''}`,
    });
    const executed: VaultProposal = {
      ...proposal,
      status: 'executed',
      executedAt: new Date().toISOString(),
      executedTx: tx,
      executionError: undefined,
    };
    useStore.getState().updateVaultProposal(proposal.id, executed);
    return executed;
  } catch (err) {
    // Aprovada por unanimidade, mas sem executar: fica aguardando
    // retry, com o erro visível — nunca some e nunca executa duas vezes.
    const message =
      err instanceof Error ? err.message : 'Falha na transferência na devnet.';
    const pending: VaultProposal = {
      ...proposal,
      status: 'approved',
      executionError: message,
    };
    useStore.getState().updateVaultProposal(proposal.id, pending);
    throw new Error(message);
  }
}

/**
 * Registra a aprovação de um membro. Se for a última que faltava, executa
 * a proposta na hora (investimento simulado ou saque real na devnet).
 */
export async function approveVaultProposal(
  proposalId: string,
  memberId: string,
): Promise<VaultProposal> {
  sweepExpiredVaultProposals();
  const state = useStore.getState();
  const proposal = state.vaultProposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Proposta não encontrada.');
  if (proposal.status === 'executed') return proposal;
  if (proposal.status === 'expired' || isVaultProposalExpired(proposal)) {
    useStore.getState().updateVaultProposal(proposal.id, { status: 'expired' });
    throw new Error('A janela de 12 horas acabou — a proposta expirou sem executar.');
  }
  if (proposal.status === 'approved') {
    // Já unânime, só a execução falhou: tentar executar de novo.
    return executeVaultProposal(proposal.id);
  }
  if (!proposal.voterIds.includes(memberId)) {
    throw new Error('Este membro não vota nesta proposta.');
  }
  if (proposal.approvals.some((a) => a.memberId === memberId)) {
    return proposal;
  }
  const updated: VaultProposal = {
    ...proposal,
    approvals: [
      ...proposal.approvals,
      { memberId, approvedAt: new Date().toISOString() },
    ],
  };
  useStore.getState().updateVaultProposal(proposal.id, updated);
  if (isVaultUnanimous(updated)) {
    return executeVaultProposal(proposal.id);
  }
  return updated;
}

/** Tenta executar de novo uma proposta aprovada cuja execução falhou (só saques). */
export async function retryVaultExecution(
  proposalId: string,
): Promise<VaultProposal> {
  const proposal = useStore.getState().vaultProposals.find((p) => p.id === proposalId);
  if (!proposal) throw new Error('Proposta não encontrada.');
  if (proposal.status !== 'approved') {
    throw new Error('Só propostas aprovadas sem execução podem ser tentadas de novo.');
  }
  return executeVaultProposal(proposal.id);
}

/** Saldo HTUSD na cadeia da carteira da casa (0 se ainda não recebeu nada). */
export async function getVaultOnChainBalance(): Promise<number> {
  const recipient = getHouseRecipient();
  return getDemoTokenBalance(getConnection(), recipient.publicKey);
}

// ---------------------------------------------------------------------------
// Valor das posições (ao vivo, a partir dos preços do CoinGecko)
// ---------------------------------------------------------------------------

/** Valor atual de uma posição em HTUSD, com o P&L (valor − investido). */
export function vaultPositionValue(
  position: VaultPosition,
  prices: PriceCache,
  nowMs = Date.now(),
): { valueHTUSD: number; pnlHTUSD: number } {
  const elapsedYears = Math.max(
    0,
    (nowMs - new Date(position.createdAt).getTime()) / (365 * 24 * 3600 * 1000),
  );
  const solUSD = prices.solUSD > 0 ? prices.solUSD : 0;
  const usdcUSD = prices.usdcUSD > 0 ? prices.usdcUSD : 1;
  const category = vaultInvestmentById(position.kind)?.category;
  let value = position.investedHTUSD;
  if (category === 'stake' && position.solAmount && solUSD > 0) {
    // Staking (líquido ou nativo): o SOL travado rende APY e vale o preço ao vivo.
    const apy = position.apy ?? 0;
    value = (position.solAmount * (1 + apy * elapsedYears) * solUSD) / usdcUSD;
  } else if (category === 'lend') {
    // Empréstimo: o HTUSD rende APY, sem exposição ao preço do SOL.
    const apy = position.apy ?? 0;
    value = position.investedHTUSD * (1 + apy * elapsedYears);
  } else if (category === 'buy-sol' && position.solAmount && solUSD > 0) {
    // SOL comprado: o valor acompanha o preço ao vivo, sem rendimento.
    value = (position.solAmount * solUSD) / usdcUSD;
  } else if (category === 'lp' || category === 'jlp') {
    // Pools e JLP: rendimento em taxas, projetado pelo APY da pesquisa.
    // Na demo o APY é fixo no da pesquisa — na vida real ele varia (e,
    // nos pools, a perda impermanente pode comer o rendimento).
    const apy = position.apy ?? 0;
    value = position.investedHTUSD * (1 + apy * elapsedYears);
  }
  // buy-nft: sem mercado ao vivo — o valor de referência é o preço de compra.
  return { valueHTUSD: value, pnlHTUSD: value - position.investedHTUSD };
}

/** Total investido (simulado) nas posições ativas do cofre. */
export function vaultInvestedTotal(positions: VaultPosition[]): number {
  return positions.reduce((s, p) => s + p.investedHTUSD, 0);
}

/** Valor total ao vivo das posições do cofre, em HTUSD. */
export function vaultPositionsValue(
  positions: VaultPosition[],
  prices: PriceCache,
  nowMs = Date.now(),
): number {
  return positions.reduce(
    (s, p) => s + vaultPositionValue(p, prices, nowMs).valueHTUSD,
    0,
  );
}
