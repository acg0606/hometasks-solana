// Migrate the demo localStorage state (family + wallets + prices cache)
// from the dev-server origin (127.0.0.1:5173) to the snapshot-server origin
// (127.0.0.1:5199) inside the SAME persistent Chrome profile, so the
// recording uses the exact wallets that will be funded via the faucet.
// Usage: node scripts/record/migrate-state.mjs
// Prints the migrated keys and the member addresses for verification.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const PROFILE = '/home/hatch/workspace/hometasks-solana/demo/.chrome-profile';
const OLD_BASE = 'http://127.0.0.1:5173/hometasks-solana';
const NEW_BASE = 'http://127.0.0.1:5199/hometasks-solana';
const REDIRECT_FILE = '/tmp/hometasks-demo-redirect.html';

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
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });

async function nav(url) {
  fs.writeFileSync(REDIRECT_FILE, `<!doctype html><meta http-equiv="refresh" content="0; url=${url}"><p>redirecting</p>`);
  await page.goto(`file://${REDIRECT_FILE}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(
    () => document.getElementById('root')?.children.length > 0,
    { timeout: 30000 },
  );
  await new Promise((r) => setTimeout(r, 1500));
}

await nav(`${OLD_BASE}/`);
const dump = await page.evaluate(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    out[k] = localStorage.getItem(k);
  }
  return out;
});
console.log('keys on :5173:', Object.keys(dump).join(', '));
const state = JSON.parse(dump['hometasks-solana-v1'] ?? '{}');
const members = state?.state?.members ?? [];
console.log('members:', members.map((m) => `${m.name}:${m.walletPublicKey}`).join(' | '));

await nav(`${NEW_BASE}/`);
await page.evaluate((dumped) => {
  for (const [k, v] of Object.entries(dumped)) localStorage.setItem(k, v);
}, dump);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(
  () => document.getElementById('root')?.children.length > 0,
  { timeout: 30000 },
);
await new Promise((r) => setTimeout(r, 1500));
const check = await page.evaluate(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    out[k] = (localStorage.getItem(k) ?? '').length;
  }
  return out;
});
console.log('keys on :5199 after migrate:', JSON.stringify(check));
await browser.close();
console.log('migration done');
