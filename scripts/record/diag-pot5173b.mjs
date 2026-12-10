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
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0, 300)));
async function nav(p) {
  fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}${p}"><p>redirecting</p>`);
  await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 30; i++) {
    if (page.url().startsWith('http')) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log('navigated to:', page.url());
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 3000));
}
await nav('/pote');
const info = await page.evaluate(() => ({
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type })),
  hasDeposit: document.body.innerText.includes('Depositar no pote'),
  h1: document.querySelector('h1')?.textContent,
  textLen: document.body.innerText.length,
}));
console.log('POTE:', JSON.stringify(info));
await page.screenshot({ path: '/home/hatch/workspace/hometasks-solana/demo/assets/diag-pot5173.png' });
await browser.close();
