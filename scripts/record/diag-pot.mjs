import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const PROFILE = '/home/hatch/workspace/hometasks-solana/demo/.chrome-profile';
const BASE = 'http://127.0.0.1:5173/hometasks-solana';
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome', userDataDir: PROFILE, headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--allow-file-access-from-files',
    '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
    '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
    '--proxy-server=http://127.0.0.1:8899','--ignore-certificate-errors','--disable-web-security'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0,200)));
fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}/pote"><p>redirecting</p>`);
await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));
const before = await page.evaluate(() => Object.keys(localStorage));
console.log('LS keys before:', before.join(', '));
// Type the amount like a user (focus + type) so React state updates.
const input = await page.$('input[placeholder="100"]');
if (input) { await input.click({ clickCount: 3 }); await input.type('100', { delay: 30 }); }
await new Promise((r) => setTimeout(r, 500));
const state = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => /Depositar no pote/.test(b.textContent ?? ''));
  return { disabled: btn?.disabled, text: btn?.textContent };
});
console.log('button state:', JSON.stringify(state));
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => /Depositar no pote/.test(b.textContent ?? ''));
  btn?.click();
});
await new Promise((r) => setTimeout(r, 20000));
const after = await page.evaluate(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = (localStorage.getItem(k) ?? '').slice(0, 40); }
  const err = document.querySelector('.bg-red-50')?.textContent ?? '';
  return { keys: Object.keys(out), potKey: out['hometasks-solana-pot-wallet'] ?? null, error: err.slice(0, 300) };
});
console.log('LS keys after:', after.keys.join(', '));
console.log('pot wallet stored:', after.potKey);
console.log('error shown:', after.error);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.screenshot({ path: '/home/hatch/workspace/hometasks-solana/demo/assets/diag-pot.png' });
await browser.close();
