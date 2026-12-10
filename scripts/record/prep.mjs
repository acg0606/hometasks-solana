// Prep for the demo video: seed the demo family in a PERSISTENT Chrome
// profile (same profile the recording run will use, so wallets survive),
// dump every wallet address that needs test SOL, and check CoinGecko.
// Usage: node scripts/record/prep.mjs [base-url]
// Writes: demo/fund-these-addresses.txt, demo/assets/prep-home.png,
//         demo/assets/prep-pot.png
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import bs58 from 'bs58';

const require = createRequire('/home/hatch/workspace/hometasks-solana/package.json');
const { Keypair } = require('@solana/web3.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEMO = path.join(ROOT, 'demo');
const PROFILE = path.join(DEMO, '.chrome-profile');
const BASE = (process.argv[2] ?? 'http://127.0.0.1:5173/hometasks-solana').replace(/\/$/, '');
const DOMAINS_FILE =
  '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const DOMAINS_SHA =
  '8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6';
const REDIRECT_FILE = '/tmp/hometasks-demo-redirect.html';

fs.mkdirSync(DEMO, { recursive: true });
fs.mkdirSync(path.join(DEMO, 'assets'), { recursive: true });

function pubkeyFromStoredSecret(stored) {
  if (!stored) return null;
  try {
    const secret = bs58.decode(stored);
    return Keypair.fromSecretKey(secret).publicKey.toBase58();
  } catch {
    return null;
  }
}

const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome',
  userDataDir: PROFILE,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--allow-file-access-from-files',
    `--hatch-webgl-allowed-domains-file=${DOMAINS_FILE}`,
    `--hatch-webgl-allowed-domains-sha256=${DOMAINS_SHA}`,
    '--window-size=1280,720',
    // Egress: the VM proxy password rotates; page.authenticate with a
    // stale password fails the CONNECT. Route through the local forward
    // proxy (scripts/record/fwd-proxy.mjs, started fresh) instead.
    '--proxy-server=http://127.0.0.1:8899',
    '--ignore-certificate-errors',
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const proxyUrl = process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '';
const proxyMatch = proxyUrl.match(/^https?:\/\/([^:]+):([^@]+)@/);
if (proxyMatch) {
  await page.authenticate({ username: proxyMatch[1], password: proxyMatch[2] });
}

async function nav(url) {
  fs.writeFileSync(
    REDIRECT_FILE,
    `<!doctype html><meta http-equiv="refresh" content="0; url=${url}"><p>redirecting</p>`,
  );
  await page.goto(`file://${REDIRECT_FILE}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(
    () => document.getElementById('root')?.children.length > 0,
    { timeout: 30000 },
  );
  await new Promise((r) => setTimeout(r, 2500));
}

function clickButton(re) {
  return page.evaluate((src) => {
    const rx = new RegExp(src, 'i');
    const b = [...document.querySelectorAll('button')].find((x) => rx.test(x.textContent ?? ''));
    if (!b) return false;
    b.click();
    return true;
  }, re.source);
}

await nav(`${BASE}/`);
const seeded = await clickButton(/Carregar família de exemplo/);
console.log('seed clicked:', seeded);
await new Promise((r) => setTimeout(r, 2000));
await page.screenshot({ path: path.join(DEMO, 'assets', 'prep-home.png') });

// Visit Pot page and attempt a deposit: the attempt creates the pot
// wallet key in localStorage (it will fail for lack of test SOL —
// expected here; the error also confirms the honest no-SOL message).
await nav(`${BASE}/pote`);
await new Promise((r) => setTimeout(r, 1500));
await page.evaluate(() => {
  const input = [...document.querySelectorAll('input')].find((i) => i.placeholder === '100');
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, '100');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
});
await new Promise((r) => setTimeout(r, 500));
const depositClicked = await clickButton(/^Depositar no pote$/);
console.log('deposit attempt clicked:', depositClicked);
await new Promise((r) => setTimeout(r, 25000));
await page.screenshot({ path: path.join(DEMO, 'assets', 'prep-pot.png') });

const ls = await page.evaluate(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    out[k] = localStorage.getItem(k);
  }
  return out;
});

let members = [];
try {
  const state = JSON.parse(ls['hometasks-solana-v1'] ?? '{}');
  members = state?.state?.members ?? [];
} catch { /* ignore */ }

const potPub = pubkeyFromStoredSecret(ls['hometasks-solana-pot-wallet']);
const housePub = pubkeyFromStoredSecret(ls['hometasks-solana-house-wallet']);
const mint = ls['hometasks-solana-demo-mint'] ?? null;

const potText = await page.evaluate(() => document.body.innerText);
const priceLine = (potText.match(/Preços: CoinGecko[^\n]*/)?.[0] ?? 'n/a');

const lines = [];
lines.push('HomeTasks Solana — devnet wallets that need test SOL (faucet.solana.com)');
lines.push('Generated by the demo prep run (persistent Chrome profile demo/.chrome-profile).');
lines.push('Each address needs ~1 SOL of test SOL (devnet only, no real value).');
lines.push('How: open https://faucet.solana.com, solve the captcha, request 1 SOL per address.');
lines.push('');
for (const m of members) {
  lines.push(`${m.name} (${m.role}): ${m.walletPublicKey}`);
}
lines.push(`Pote wallet (pays the 90/10 payouts — MUST have >= 0.05 SOL): ${potPub}`);
lines.push(`Casa wallet (receives 10%): ${housePub}`);
lines.push(`HTUSD mint (created on first deposit, none yet): ${mint ?? 'not created yet'}`);
lines.push('');
lines.push(`CoinGecko price line on Pot page: ${priceLine}`);
lines.push(`Page errors during prep: ${errors.length ? errors.join(' | ').slice(0, 500) : 'none'}`);
fs.writeFileSync(path.join(DEMO, 'fund-these-addresses.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
await browser.close();
