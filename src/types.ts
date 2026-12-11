// Tipos centrais do HomeTasks Solana (MVP).
// Devnet apenas — sem dinheiro real. Carteiras criadas aqui são
// temporárias, de demonstração, e vivem só no localStorage do navegador.

export type MemberRole = 'pai' | 'mae' | 'filho' | 'filha' | 'casa' | 'outro';

/** Rótulos em PT-BR para cada papel de membro. */
export const ROLE_LABELS: Record<MemberRole, string> = {
  pai: 'Pai',
  mae: 'Mãe',
  filho: 'Filho',
  filha: 'Filha',
  casa: 'Casa (pote da casa)',
  outro: 'Outro',
};

import type { AvatarTraits } from './lib/avatar';

export interface Member {
  id: string;
  name: string;
  role: MemberRole;
  /** Foto do personagem em data URL (opcional — quando existe, ela
   *  aparece no lugar do avatar gerado). */
  photoDataUrl?: string;
  /** Traços do avatar gerado do personagem (offline, só na interface).
   *  Quando ausente, o avatar é gerado da carteira do membro. */
  avatarTraits?: AvatarTraits;
  /** Chave pública da carteira temporária (devnet) do membro. */
  walletPublicKey: string;
  /** Chave secreta em base58 — SOMENTE para carteiras temporárias de demo.
   *  Nunca commitar, nunca usar em mainnet. */
  walletSecretKeyBase58?: string;
  xp: number;
  level: number;
  streak: number;
  /** Endereço do mint do NFT do personagem (devnet), após a cunhagem. */
  characterMint?: string;
  /** Assinatura (tx) da cunhagem do NFT do personagem. */
  characterMintTx?: string;
}

export type TaskCategory =
  | 'limpeza'
  | 'cozinha'
  | 'pets'
  | 'jardim'
  | 'estudos'
  | 'compras'
  | 'outros';

export type TaskStatus =
  | 'pending'
  | 'claimed'
  | 'awaiting_approval'
  | 'completed'
  | 'rejected';

export interface Task {
  id: string;
  title: string;
  description: string;
  category: TaskCategory;
  /** Data limite em ISO (YYYY-MM-DD). */
  dueDate: string;
  /** Recompensa combinada em reais (valor de referência, exibido à família). */
  rewardBRL: number;
  /** Recompensa em USDC (devnet) paga ao executor. */
  rewardUSDC: number;
  /** Quem financiou a tarefa (e aprova a conclusão). */
  funderId: string;
  /** Quem assumiu a tarefa (opcional até alguém assumir). */
  assigneeId?: string;
  status: TaskStatus;
  photoBefore?: string;
  photoAfter?: string;
  /** Assinatura (tx) do pagamento ao executor — 90% da recompensa. */
  payoutTxDoer?: string;
  /** Assinatura (tx) do repasse ao pote da casa — 10% da recompensa. */
  payoutTxHouse?: string;
  /** Data/hora ISO em que a tarefa foi concluída (para o resumo semanal). */
  completedAt?: string;
  /** Endereço do mint do NFT de selo da tarefa (devnet), após a cunhagem. */
  badgeMint?: string;
  /** Assinatura (tx) da cunhagem do selo da tarefa. */
  badgeMintTx?: string;
  /** Quando a tarefa foi criada (ISO). */
  createdAt?: string;
  /** Motivo da última rejeição, quando o financiador recusou a entrega. */
  rejectionNote?: string;
}

export type HistoryKind =
  | 'created'
  | 'claimed'
  | 'awaiting_approval'
  | 'completed'
  | 'rejected';

/** Um evento do histórico da família (linha do tempo de cada tarefa). */
export interface HistoryEntry {
  id: string;
  taskId: string;
  taskTitle: string;
  kind: HistoryKind;
  /** Quem fez (ou estava fazendo) a tarefa. */
  doerId?: string;
  /** Quem financiou (e aprovou) a tarefa. */
  funderId: string;
  rewardBRL: number;
  rewardUSDC: number;
  /** 90% da recompensa, pagos ao executor (só em 'completed'). */
  doerAmountHTUSD?: number;
  /** 10% da recompensa, repassados à casa (só em 'completed'). */
  houseAmountHTUSD?: number;
  /** Assinatura (tx) do pagamento ao executor — 90% da recompensa. */
  payoutTxDoer?: string;
  /** Assinatura (tx) do repasse ao pote da casa — 10% da recompensa. */
  payoutTxHouse?: string;
  /** Observação (ex.: motivo da rejeição). */
  note?: string;
  createdAt: string;
}

export interface Pot {
  /** Saldo do pote da família em HTUSD (USDC de demonstração, devnet). */
  balanceUSDC: number;
  /** Saldo acumulado da casa (os 10% de cada pagamento). */
  houseBalanceUSDC: number;
}

// ---------------------------------------------------------------------------
// Cofre da Casa — governança multisig em-app (demo) sobre o pote da casa.
// ---------------------------------------------------------------------------

/** Janela de votação de uma proposta do cofre: 12 horas (decisão do Andre). */
export const VAULT_WINDOW_MS = 12 * 60 * 60 * 1000;

export type VaultProposalKind = 'invest' | 'withdraw';
/**
 * Opções de investimento do cofre — catálogo pesquisado em 11 dez 2026
 * (DefiLlama, Solana Compass, jup.ag, CoinGecko). Ver src/lib/vault.ts
 * (VAULT_INVESTMENTS) para APY, TVL e risco de cada uma. Não inventar
 * outras taxas: qualquer opção nova precisa de fonte e data.
 */
export type VaultInvestmentKind =
  | 'lst-inf'
  | 'lst-jitosol'
  | 'lst-jupsol'
  | 'lst-psol'
  | 'lst-msol'
  | 'native-staking'
  | 'lend-jup-sol'
  | 'lend-kamino-sol'
  | 'lend-jup-usdc'
  | 'lp-meteora'
  | 'lp-orca'
  | 'lp-raydium'
  | 'jlp'
  | 'buy-sol'
  | 'buy-nft';
export type VaultProposalStatus = 'pending' | 'approved' | 'executed' | 'expired';

export interface VaultApproval {
  memberId: string;
  approvedAt: string;
}

/** Uma proposta do cofre: investir ou sacar fundos da casa. */
export interface VaultProposal {
  id: string;
  kind: VaultProposalKind;
  /** Título gerado na criação (ex.: "Investir 2,00 HTUSD em staking de SOL"). */
  title: string;
  proposerId: string;
  proposerName: string;
  createdAt: string;
  /** Fim da janela de 12 h para aprovar. */
  deadlineAt: string;
  /** Snapshot dos membros com direito a voto na criação (sem o membro 'casa'). */
  voterIds: string[];
  /** O proponente já conta como aprovado; cada outro membro aprova uma vez. */
  approvals: VaultApproval[];
  status: VaultProposalStatus;
  // Investimento
  investmentKind?: VaultInvestmentKind;
  /** Valor investido/sacado, em HTUSD. */
  amountHTUSD?: number;
  /** Coleção do NFT (só em buy-nft). */
  nftCollection?: string;
  // Saque
  destinationMemberId?: string;
  destinationMemberName?: string;
  /** Motivo do saque (ex.: "pagar conta de luz"). */
  reason?: string;
  // Execução
  executedAt?: string;
  /** Assinatura da transferência na devnet (só em saques executados). */
  executedTx?: string;
  positionId?: string;
  /** Erro da última tentativa de execução (saque aprovado sem executar). */
  executionError?: string;
}

/** Uma posição do cofre criada por uma proposta de investimento executada. */
export interface VaultPosition {
  id: string;
  proposalId: string;
  kind: VaultInvestmentKind;
  label: string;
  /** Valor investido em HTUSD. */
  investedHTUSD: number;
  /** SOL comprado/travado (stake-sol e buy-sol). */
  solAmount?: number;
  /** Preço do SOL em USD na execução (cotação ao vivo do CoinGecko). */
  entrySolUSD?: number;
  /** APY anual de referência (stake-sol e lend-usdc). */
  apy?: number | null;
  /** Coleção do NFT (só em buy-nft). */
  nftCollection?: string;
  createdAt: string;
  /** Todas as posições do cofre são simuladas nesta demo (ver README). */
  simulated: true;
}

/** Registro de uma entrada/saída do pote (depósito, pagamento, repasse). */
export interface PotEvent {
  id: string;
  type: 'fund' | 'payout' | 'house' | 'vault';
  /** Valor em HTUSD (USDC de demonstração). */
  amountHTUSD: number;
  /** Valor de referência em BRL na cotação do momento. */
  amountBRL: number;
  memberId?: string;
  memberName?: string;
  /** Assinatura da transação na devnet (quando houver). */
  txSignature?: string;
  createdAt: string;
  note?: string;
}

export interface PriceCache {
  solBRL: number;
  solUSD: number;
  usdcBRL: number;
  usdcUSD: number;
  /** true quando os valores são o fallback embutido (sem cotação ao vivo). */
  stale: boolean;
  /** Origem dos valores: ao vivo (proxy Pro ou API pública), última cotação em cache ou referência embutida. */
  source: 'live' | 'live-pro' | 'cache' | 'fallback';
  updatedAt: string | null;
}

export interface AppState {
  members: Member[];
  tasks: Task[];
  pot: Pot;
  potEvents: PotEvent[];
  prices: PriceCache;
  /** Linha do tempo de eventos das tarefas (criação, conclusão, rejeição...). */
  history: HistoryEntry[];
  /** Propostas do Cofre da Casa (governança multisig em-app). */
  vaultProposals: VaultProposal[];
  /** Posições de investimento do cofre (todas simuladas). */
  vaultPositions: VaultPosition[];
}
