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
fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}/"><p>redirecting</p>`);
await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));
const links = await page.evaluate(() => [...document.querySelectorAll('a')].map((a) => ({ text: JSON.stringify(a.textContent), href: a.getAttribute('href') })));
console.log('LINKS:', JSON.stringify(links, null, 1));
// Real mouse click on the Pote link
const box = await page.evaluate(() => {
  const a = [...document.querySelectorAll('a')].find((el) => el.textContent?.trim() === 'Pote');
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
console.log('pote link box:', JSON.stringify(box));
if (box) {
  await page.mouse.move(box.x, box.y, { steps: 8 });
  await page.mouse.click(box.x, box.y);
  await new Promise((r) => setTimeout(r, 2500));
  console.log('url after mouse click:', page.url());
  const hasInput = await page.evaluate(() => !!document.querySelector('input[placeholder="100"]'));
  console.log('amount input present:', hasInput);
}
await browser.close();
