// Opções DeFi SIMULADAS para os saldos ganhos nas tarefas.
// SIMULADO — devnet apenas, sem transação real em protocolo DeFi.
// Nenhuma alocação aqui toca Marinade, Jito, Kamino, Jupiter ou
// qualquer protocolo de verdade: os valores vivem só no localStorage
// do navegador e servem para mostrar, com os preços do CoinGecko,
// o que o saldo ganho valeria em cada opção.
//
// Os APYs são valores de REFERÊNCIA (aproximados, de mercado, no
// momento da escrita) — não são consultados ao vivo: a API pública
// do CoinGecko usada pelo app (simple/price) não fornece APY.
// A interface deixa isso claro em cada cartão.

import type { HistoryEntry } from '../types';

export type DefiOptionKind = 'staking' | 'lending' | 'swap' | 'hold';

export interface DefiOption {
  id: string;
  name: string;
  /** Protocolo de referência (estilo "Marinade/Jito") — nunca uma integração real. */
  protocol: string;
  kind: DefiOptionKind;
  /** APY anual de referência (ex.: 0,07 = 7%). null = sem rendimento (troca). */
  apy: number | null;
  /** Em qual moeda a alocação é medida. */
  currency: 'HTUSD' | 'SOL';
  description: string;
  risk: string;
}

export const DEFI_OPTIONS: DefiOption[] = [
  {
    id: 'sol-staking',
    name: 'Staking de SOL',
    protocol: 'estilo Marinade / Jito',
    kind: 'staking',
    apy: 0.07,
    currency: 'SOL',
    description:
      'Trava SOL para ajudar a validar a rede e recebe recompensas de staking. O rendimento de referência é ~7% ao ano.',
    risk: 'Baixo — o SOL continua seu, mas fica travado enquanto está em staking.',
  },
  {
    id: 'usdc-lending',
    name: 'Emprestar USDC e render',
    protocol: 'estilo Kamino',
    kind: 'lending',
    apy: 0.052,
    currency: 'HTUSD',
    description:
      'Empresta os USDC de demonstração (HTUSD) num mercado de empréstimos e recebe juros. O rendimento de referência é ~5,2% ao ano.',
    risk: 'Médio — o rendimento varia com a demanda por empréstimos.',
  },
  {
    id: 'jupiter-swap',
    name: 'Trocar HTUSD por SOL',
    protocol: 'estilo Jupiter',
    kind: 'swap',
    apy: null,
    currency: 'HTUSD',
    description:
      'Troca os USDC de demonstração por SOL na cotação do momento (CoinGecko). Não rende por si só — o valor passa a acompanhar o preço do SOL.',
    risk: 'O valor em reais passa a variar com o preço do SOL.',
  },
  {
    id: 'htusd-hold',
    name: 'Manter HTUSD parado',
    protocol: 'sem protocolo',
    kind: 'hold',
    apy: 0,
    currency: 'HTUSD',
    description:
      'Deixa os USDC de demonstração parados, sem rendimento e sem risco de protocolo. É o ponto de comparação das outras opções.',
    risk: 'Nenhum rendimento — o valor só acompanha o dólar.',
  },
];

export interface DefiAllocation {
  id: string;
  memberId: string;
  optionId: string;
  /** Valor alocado, em HTUSD (USDC de demonstração). */
  amountHTUSD: number;
  createdAt: string;
}

const STORAGE_KEY = 'hometasks-solana-defi-v1';

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadAllocations(): DefiAllocation[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DefiAllocation[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a) =>
        a && typeof a.amountHTUSD === 'number' && a.amountHTUSD > 0 && a.memberId && a.optionId,
    );
  } catch {
    return [];
  }
}

export function saveAllocations(list: DefiAllocation[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Sem localStorage: as alocações vivem só nesta sessão.
  }
}

export function addAllocation(
  memberId: string,
  optionId: string,
  amountHTUSD: number,
): DefiAllocation {
  const allocation: DefiAllocation = {
    id: uid(),
    memberId,
    optionId,
    amountHTUSD: Math.round(amountHTUSD * 1_000_000) / 1_000_000,
    createdAt: new Date().toISOString(),
  };
  saveAllocations([allocation, ...loadAllocations()]);
  return allocation;
}

export function removeAllocation(id: string): void {
  saveAllocations(loadAllocations().filter((a) => a.id !== id));
}

/** Quanto um membro já ganhou em tarefas concluídas (90%, em HTUSD). */
export function earnedByMember(memberId: string, history: HistoryEntry[]): number {
  let total = 0;
  for (const e of history) {
    if (e.kind === 'completed' && e.doerId === memberId) {
      total += e.doerAmountHTUSD ?? 0;
    }
  }
  return total;
}

/** Quanto um membro já alocou em DeFi (simulado), em HTUSD. */
export function allocatedByMember(
  memberId: string,
  allocations: DefiAllocation[],
): number {
  return allocations
    .filter((a) => a.memberId === memberId)
    .reduce((sum, a) => sum + a.amountHTUSD, 0);
}

/** Saldo disponível para investir (ganho − já alocado), em HTUSD. */
export function availableToInvest(
  memberId: string,
  history: HistoryEntry[],
  allocations: DefiAllocation[],
): number {
  return Math.max(
    0,
    earnedByMember(memberId, history) - allocatedByMember(memberId, allocations),
  );
}

/** Rendimento simulado em 30 dias para uma alocação (HTUSD). */
export function projectedYield30d(
  allocation: DefiAllocation,
  option: DefiOption,
): number {
  if (!option.apy) return 0;
  return allocation.amountHTUSD * option.apy * (30 / 365);
}

export function optionById(id: string): DefiOption | undefined {
  return DEFI_OPTIONS.find((o) => o.id === id);
}
