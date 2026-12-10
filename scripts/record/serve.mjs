// Static server for the recorded demo: serves a SNAPSHOT of the production
// build (demo/.dist-snapshot) at /hometasks-solana/ with SPA fallback, so
// sibling agents rebuilding / restarting the dev server cannot disturb a
// recording. Usage: node scripts/record/serve.mjs [port]
// Serves ONLY the snapshot directory, localhost only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'demo', '.dist-snapshot');
const PORT = Number(process.argv[2] ?? 5199);
const BASE = '/hometasks-solana/';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  let pathname = decodeURIComponent(url.pathname);
  // '/api/prices' is forwarded to the local prices proxy
  // (server/proxy.mjs on 8787, `npm run proxy`), so the recorded demo
  // shows the CoinGecko Pro prices. If the proxy is not running, answer
  // 502 and the app falls back to the public API (still live prices).
  if (pathname === '/api/prices') {
    fetch('http://127.0.0.1:8787/api/prices', { signal: AbortSignal.timeout(10_000) })
      .then(async (up) => {
        const body = await up.text();
        res.writeHead(up.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(body);
      })
      .catch(() => {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'prices_unavailable' }));
      });
    return;
  }
  if (!pathname.startsWith(BASE)) {
    res.writeHead(302, { Location: BASE });
    res.end();
    return;
  }
  let rel = pathname.slice(BASE.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  let file = path.join(ROOT, rel);
  // SPA fallback: unknown paths under the base serve index.html.
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(ROOT, 'index.html');
  }
  const ext = path.extname(file);
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    res.end(data);
  });
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`snapshot server: http://127.0.0.1:${PORT}${BASE}`);
});
