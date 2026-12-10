// Local dev proxy for CoinGecko Pro prices — same logic as api/prices.ts.
//   COINGECKO_PRO_API_KEY=<key> npm run proxy   # http://127.0.0.1:8787/api/prices
// The key comes ONLY from the process environment (never from a file, never
// from the repo). Without it the endpoint answers 503 and the app falls
// back to the public CoinGecko API / cache / reference values.
// Node built-ins only, no dependencies. Listens on localhost only.
import http from 'node:http';

const PORT = Number(process.env.PROXY_PORT ?? 8787);
const UPSTREAM =
  'https://pro-api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=brl,usd';
const CACHE_TTL_MS = 60_000;

let cached = null; // { at: number, body: object }

async function fetchProPrices() {
  const apiKey = process.env.COINGECKO_PRO_API_KEY;
  if (!apiKey) {
    const err = new Error('COINGECKO_PRO_API_KEY not set');
    err.status = 503;
    throw err;
  }
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.body;
  const upstream = await fetch(UPSTREAM, {
    headers: { 'x-cg-pro-api-key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok) {
    const err = new Error(`CoinGecko Pro HTTP ${upstream.status}`);
    err.status = 502;
    throw err;
  }
  const data = await upstream.json();
  const sol = data?.solana;
  const usdc = data?.['usd-coin'];
  if (!sol?.brl || !sol?.usd || !usdc?.brl || !usdc?.usd) {
    const err = new Error('CoinGecko Pro response incomplete');
    err.status = 502;
    throw err;
  }
  const body = {
    solana: { brl: sol.brl, usd: sol.usd },
    'usd-coin': { brl: usdc.brl, usd: usdc.usd },
    source: 'live-pro',
    updatedAt: new Date().toISOString(),
  };
  cached = { at: Date.now(), body };
  return body;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.writeHead(204);
    res.end();
    return;
  }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (url.pathname !== '/api/prices' || req.method !== 'GET') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
    return;
  }
  try {
    const body = await fetchProPrices();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  } catch (err) {
    // Server log only — the error never contains the key.
    console.error('[prices-proxy]', err.message);
    const status = err.status ?? 502;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'prices_unavailable' }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`prices proxy: http://127.0.0.1:${PORT}/api/prices`);
});
