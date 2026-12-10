import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { useStore } from '../store';
import { fetchPrices, timeAgo, useNow } from '../lib/prices';

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Ticker de preços SOL/USDC em BRL, com atualização via CoinGecko a cada
 * 60 s. Mostra a fonte, quando foi atualizado ("atualizado há Xs") e
 * avisa quando o preço é cache/fallback (CoinGecko indisponível).
 */
export default function PriceTicker() {
  const prices = useStore((s) => s.prices);
  const setPrices = useStore((s) => s.setPrices);
  const now = useNow(10_000);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      fetchPrices().then((p) => {
        if (alive) setPrices(p);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [setPrices]);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
      <span className="inline-flex items-center gap-1">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        SOL: {formatBRL(prices.solBRL)}
      </span>
      <span>USDC: {formatBRL(prices.usdcBRL)}</span>
      <span className="text-xs text-slate-400">Preços: CoinGecko</span>
      {prices.stale ? (
        <span
          className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
          title="CoinGecko indisponível no momento; exibindo a última cotação salva ou valores de referência."
        >
          {prices.source === 'cache'
            ? 'preço em cache (fallback)'
            : 'cotação de referência (offline)'}
        </span>
      ) : (
        <span className="text-xs text-slate-400">
          atualizado {timeAgo(prices.updatedAt, now)}
        </span>
      )}
    </div>
  );
}
