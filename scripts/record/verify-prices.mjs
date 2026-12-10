// One-off verification: open the app in real Chromium (dev server + local
// prices proxy) and check the price line shows live prices, no stale label.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = 'http://127.0.0.1:5173/hometasks-solana';
const REDIRECT_FILE = '/tmp/hometasks-verify-redirect.html';
const PROFILE = '/tmp/verify-profile';
const OUT = '/home/hatch/workspace/hometasks-solana/docs/screenshots/06-prices-live-pro.png';

const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome',
  userDataDir: PROFILE,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--allow-file-access-from-files',
    '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
    '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
    '--proxy-server=http://127.0.0.1:8899',
    '--ignore-certificate-errors',
    '--disable-web-security',
    '--window-size=1280,720',
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function nav(url) {
  fs.writeFileSync(REDIRECT_FILE, `<!doctype html><meta http-equiv="refresh" content="0; url=${url}"><p>redirecting</p>`);
  await page.goto(`file://${REDIRECT_FILE}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 3000));
}

await nav(`${BASE}/pote`);
const body = await page.evaluate(() => document.body.innerText);
const priceLine = body.match(/SOL:[^\n]*/)?.[0] ?? 'n/a';
const priceLine2 = body.match(/Preços: CoinGecko[^\n]*/)?.[0] ?? 'n/a';
const staleBadge = /preço em cache|cotação de referência/.test(body);
const updated = body.match(/atualizado[^\n]*/)?.[0] ?? 'n/a';
const ls = await page.evaluate(() => {
  const raw = localStorage.getItem('hometasks-solana-prices-cache');
  return raw ? JSON.parse(raw) : null;
});
console.log(JSON.stringify({ priceLine, priceLine2, staleBadge, updated, cachedPrices: ls, errors: errors.slice(0, 5) }, null, 2));
await page.screenshot({ path: OUT });
console.log('screenshot:', OUT);
await browser.close();
