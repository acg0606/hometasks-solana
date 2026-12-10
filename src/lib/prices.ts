// Preços via CoinGecko — proxy Pro (server-side) primeiro, API pública
// depois. A chave Pro (Analyst, hackathon, até 31 Dec 2026) NUNCA chega ao
// navegador: ela vive só no servidor, em COINGECKO_PRO_API_KEY, e o proxy
// (`api/prices.ts` na Vercel, `server/proxy.mjs` em dev) devolve apenas os
// preços. Nenhuma chave VITE_* existe mais neste ficheiro — valores VITE_*
// são embutidos no bundle JS publicado e vazariam uma chave.
// Ordem de tentativa:
//   1. proxy: VITE_COINGECKO_PROXY_URL (padrão '/api/prices') — Pro, source 'live-pro'
//   2. API pública: GET https://api.coingecko.com/api/v3/simple/price?... — sem chave, source 'live'
//   3. cache no navegador (stale: true, source: 'cache') ou valores de
//      referência embutidos (source: 'fallback').
// A interface nunca fica sem número, mas sempre deixa claro quando o
// preço não é ao vivo.

import { useEffect, useState } from 'react';
import type { PriceCache } from '../types';

export const FALLBACK_PRICES: PriceCache = {
  solBRL: 900,
  solUSD: 165,
  usdcBRL: 5.45,
  usdcUSD: 1,
  stale: true,
  source: 'fallback',
  updatedAt: null,
};

/** Última cotação válida, guardada no navegador para o fallback. */
const CACHE_KEY = 'hometasks-solana-prices-cache';

const COINGECKO_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=brl,usd';

/** URL do proxy de preços (server-side, chave Pro fora do navegador). */
const PROXY_URL =
  (import.meta.env.VITE_COINGECKO_PROXY_URL as string | undefined) ??
  '/api/prices';

interface CoinGeckoResponse {
  solana?: { brl?: number; usd?: number };
  'usd-coin'?: { brl?: number; usd?: number };
}

function loadCachedPrices(): PriceCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PriceCache;
    if (!parsed.solBRL || !parsed.solUSD || !parsed.usdcBRL || !parsed.usdcUSD) {
      return null;
    }
    // Cotação em cache é, por definição, desatualizada.
    return { ...parsed, stale: true, source: 'cache' };
  } catch {
    return null;
  }
}

function saveCachedPrices(prices: PriceCache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(prices));
  } catch {
    // Armazenamento indisponível (modo privado etc.): segue sem cache.
  }
}

interface ProxyResponse {
  solana?: { brl?: number; usd?: number };
  'usd-coin'?: { brl?: number; usd?: number };
  source?: string;
  updatedAt?: string;
}

function parsePrices(data: CoinGeckoResponse | ProxyResponse, source: PriceCache['source']): PriceCache {
  const sol = data.solana;
  const usdc = data['usd-coin'];
  if (!sol?.brl || !sol?.usd || !usdc?.brl || !usdc?.usd) {
    throw new Error('Resposta de preços incompleta');
  }
  const fresh: PriceCache = {
    solBRL: sol.brl,
    solUSD: sol.usd,
    usdcBRL: usdc.brl,
    usdcUSD: usdc.usd,
    stale: false,
    source,
    updatedAt: new Date().toISOString(),
  };
  saveCachedPrices(fresh);
  return fresh;
}

export async function fetchPrices(): Promise<PriceCache> {
  // 1. Proxy Pro (server-side). Falha (502, sem proxy no host, rede) cai
  //    para a API pública — nunca bloqueia o app.
  try {
    const res = await fetch(PROXY_URL, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Proxy de preços HTTP ${res.status}`);
    const data = (await res.json()) as ProxyResponse;
    return parsePrices(data, data.source === 'live-pro' ? 'live-pro' : 'live');
  } catch (err) {
    console.warn('[preços] proxy indisponível, tentando API pública:', err);
  }

  // 2. API pública do CoinGecko, sem chave.
  try {
    const res = await fetch(COINGECKO_URL, {
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429) {
      throw new Error('CoinGecko: limite de requisições atingido (429)');
    }
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const data = (await res.json()) as CoinGeckoResponse;
    return parsePrices(data, 'live');
  } catch (err) {
    console.warn('[preços] CoinGecko indisponível, usando cache/fallback:', err);
    return loadCachedPrices() ?? { ...FALLBACK_PRICES };
  }
}

/** Converte um valor em BRL para USDC usando o preço em cache. */
export function brlToUsdc(brl: number, prices: PriceCache): number {
  if (!prices.usdcBRL || prices.usdcBRL <= 0) return 0;
  return brl / prices.usdcBRL;
}

/** Converte um valor em USDC para BRL usando o preço em cache. */
export function usdcToBrl(usdc: number, prices: PriceCache): number {
  return usdc * prices.usdcBRL;
}

/** Converte um valor em USDC para SOL usando os preços em cache. */
export function usdcToSol(usdc: number, prices: PriceCache): number {
  if (!prices.solUSD || prices.solUSD <= 0) return 0;
  return (usdc * prices.usdcUSD) / prices.solUSD;
}

/** Texto relativo em PT-BR: "agora mesmo", "há 12 s", "há 3 min", "há 2 h". */
export function timeAgo(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'sem registro';
  const diffMs = nowMs - new Date(iso).getTime();
  if (diffMs < 0) return 'agora mesmo';
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 10) return 'agora mesmo';
  if (seconds < 60) return `há ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return `há ${days} dia${days > 1 ? 's' : ''}`;
}

/** Relógio que dispara uma nova renderização a cada `intervalMs` ms. */
export function useNow(intervalMs = 10_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
