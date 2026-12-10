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
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn') console.log('CONSOLE', m.type(), m.text().slice(0, 200)); });
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0, 200)));
fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}/pote"><p>redirecting</p>`);
await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  console.log('buttons matching deposit:', btns.filter((b) => /Depositar/.test(b.textContent ?? '')).map((b) => b.textContent.trim()));
});
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Depositar no pote');
  if (!btn) return 'not-found';
  btn.click();
  return 'clicked disabled=' + btn.disabled;
});
console.log('click result:', clicked);
for (let i = 0; i < 15; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const s = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => /Depositar/.test(b.textContent ?? ''));
    const err = document.querySelector('.bg-red-50')?.textContent ?? '';
    const ok = document.querySelector('.bg-green-50')?.textContent ?? '';
    return { btn: btn?.textContent?.trim(), err: err.slice(0, 160), ok: ok.slice(0, 120) };
  });
  console.log(`t+${(i + 1) * 2}s`, JSON.stringify(s));
  if (s.err || s.ok) break;
}
await browser.close();
