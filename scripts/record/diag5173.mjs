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
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR', m.text().slice(0, 200)); });
async function nav(p) {
  fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}${p}"><p>redirecting</p>`);
  await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2500));
}
await nav('/');
const home = await page.evaluate(() => ({
  url: location.href,
  hasSeedBtn: [...document.querySelectorAll('button')].some((b) => /Carregar família de exemplo/.test(b.textContent ?? '')),
  members: (JSON.parse(localStorage.getItem('hometasks-solana-v1') ?? '{}').state?.members ?? []).map((m) => m.name),
  bodyStart: document.body.innerText.slice(0, 200),
}));
console.log('HOME:', JSON.stringify(home, null, 1));
await page.evaluate(() => {
  const a = [...document.querySelectorAll('a')].find((el) => el.textContent?.trim() === 'Pote');
  a?.click();
});
await new Promise((r) => setTimeout(r, 2500));
const pot = await page.evaluate(() => ({
  url: location.href,
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type })),
  hasDepositH2: document.body.innerText.includes('Depositar no pote'),
  snippet: document.body.innerText.slice(0, 400),
}));
console.log('POTE:', JSON.stringify(pot, null, 1));
await browser.close();
