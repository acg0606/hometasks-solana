// Relay JSON-RPC da devnet para o navegador — APENAS PARA TESTE LOCAL.
// Por que existe: o Chrome sandboxed desta VM não consegue abrir túneis
// HTTPS para a internet (o proxy de egresso funciona no curl/node, mas o
// Chrome falha com ERR_TUNNEL_CONNECTION_FAILED em qualquer host externo).
// O relay escuta em 127.0.0.1 (o Chrome alcança localhost direto, sem
// proxy) e repassa os POSTs para https://api.devnet.solana.com usando o
// fetch do Node, que usa o proxy de egresso. Nada muda no app: o endpoint
// continua sendo devnet, só o caminho muda, via VITE_SOLANA_RPC_URL.
// Uso:
//   node scripts/devnet-relay.mjs [porta]     # padrão 8899
//   VITE_SOLANA_RPC_URL=http://127.0.0.1:8899 npm run dev
// Nunca usar em produção nem apontar para mainnet.
import http from 'node:http';

const DEVNET_RPC = 'https://api.devnet.solana.com';
const PORT = Number(process.argv[2] ?? 8899);

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  // O @solana/web3.js envia o header `solana-client` (e outros) — o
  // preflight precisa autorizá-los, senão o navegador bloqueia o POST.
  res.setHeader(
    'Access-Control-Allow-Headers',
    req.headers['access-control-request-headers'] ?? 'content-type',
  );
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'use POST com um corpo JSON-RPC' }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try {
    const upstream = await fetch(DEVNET_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: Buffer.concat(chunks),
    });
    const text = await upstream.text();
    res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
    res.end(text);
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `relay: ${String(err)}` }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[devnet-relay] ouvindo em http://127.0.0.1:${PORT} -> ${DEVNET_RPC}`);
});
