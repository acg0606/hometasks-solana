// Relay WebSocket da devnet para teste local — complemento do
// scripts/devnet-relay.mjs (HTTP JSON-RPC na 8899). O @solana/web3.js
// deriva o endpoint ws como porta+1 do RPC HTTP (8899 → 8900) e usa
// signatureSubscribe para confirmar transações; sem este relay, o
// Chrome sandboxed não confirma nada e tudo expira por block height.
// Escuta em 127.0.0.1:8900 e repassa para wss://api.devnet.solana.com
// via proxy de egresso do ambiente (https_proxy). Só para teste local,
// devnet apenas — nunca usar em produção nem apontar para mainnet.
// Uso: node scripts/devnet-ws-relay.mjs [porta]   # padrão 8900
import { WebSocketServer, WebSocket } from 'ws';
import httpsProxyAgentPkg from 'https-proxy-agent';

const { HttpsProxyAgent } = httpsProxyAgentPkg;

const PORT = Number(process.argv[2] ?? 8900);
const UPSTREAM = 'wss://api.devnet.solana.com';
const proxyUrl = process.env.https_proxy ?? process.env.HTTPS_PROXY;
const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

const wss = new WebSocketServer({ host: '127.0.0.1', port: PORT });
wss.on('listening', () => {
  console.log(`devnet ws relay: ws://127.0.0.1:${PORT} -> ${UPSTREAM}`);
});
wss.on('connection', (client) => {
  const upstream = new WebSocket(UPSTREAM, { agent });
  const pending = [];
  upstream.on('open', () => {
    for (const msg of pending) upstream.send(msg);
    pending.length = 0;
  });
  // Repassa como TEXTO: o servidor da Solana fala frames de texto e o
  // rpc-websockets do navegador não interpreta frames binários (Blob).
  client.on('message', (data) => {
    const text = data.toString();
    if (upstream.readyState === WebSocket.OPEN) upstream.send(text);
    else pending.push(text);
  });
  upstream.on('message', (data) => {
    if (client.readyState === WebSocket.OPEN) client.send(data.toString());
  });
  const closeBoth = () => {
    try { client.close(); } catch { /* já fechado */ }
    try { upstream.close(); } catch { /* já fechado */ }
  };
  client.on('close', closeBoth);
  client.on('error', closeBoth);
  upstream.on('close', closeBoth);
  upstream.on('error', (err) => {
    console.error('upstream ws error:', err.message);
    closeBoth();
  });
});
