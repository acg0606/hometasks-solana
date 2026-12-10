// CoinGecko Pro prices — Vercel serverless function.
// The Pro API key (Analyst plan, hackathon access until 31 Dec 2026) lives
// ONLY in the Vercel dashboard as COINGECKO_PRO_API_KEY (server side).
// It is never in the repo, never in .env.example, and never returned by
// this endpoint — the frontend only ever sees the prices.
//   GET /api/prices -> { solana: { brl, usd }, "usd-coin": { brl, usd },
//                        source: "live-pro", updatedAt }
// Upstream: https://pro-api.coingecko.com/api/v3/simple/price
// On upstream failure returns 502 so the app can fall back to the public
// API / cache / reference values (see src/lib/prices.ts).
// Cache: in-memory, ~60 s (one warm function instance).

const UPSTREAM =
  'https://pro-api.coingecko.com/api/v3/simple/price?ids=solana,usd-coin&vs_currencies=brl,usd';
const CACHE_TTL_MS = 60_000;

// Origins allowed to call this endpoint from a browser.
const ALLOWED_ORIGINS = new Set([
  'https://acg0606.github.io',
  'https://hometasks-solana.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5199',
  'http://127.0.0.1:5199',
]);

let cached = null; // { at: number, body: object }

function corsHeaders(req) {
  const origin = req.headers?.origin;
  const headers = { 'Cache-Control': 'no-store' };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

export default async function handler(req, res) {
  const headers = corsHeaders(req);
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const apiKey = process.env.COINGECKO_PRO_API_KEY;
  if (!apiKey) {
    // Misconfiguration on the server — never expose any key material.
    return res.status(502).json({ error: 'prices_unavailable' });
  }

  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return res.status(200).json(cached.body);
  }

  try {
    const upstream = await fetch(UPSTREAM, {
      headers: { 'x-cg-pro-api-key': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: 'prices_unavailable' });
    }
    const data = await upstream.json();
    const sol = data?.solana;
    const usdc = data?.['usd-coin'];
    if (!sol?.brl || !sol?.usd || !usdc?.brl || !usdc?.usd) {
      return res.status(502).json({ error: 'prices_unavailable' });
    }
    const body = {
      solana: { brl: sol.brl, usd: sol.usd },
      'usd-coin': { brl: usdc.brl, usd: usdc.usd },
      source: 'live-pro',
      updatedAt: new Date().toISOString(),
    };
    cached = { at: Date.now(), body };
    return res.status(200).json(body);
  } catch {
    return res.status(502).json({ error: 'prices_unavailable' });
  }
}
