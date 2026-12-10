import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const PROFILE = '/home/hatch/workspace/hometasks-solana/demo/.chrome-profile';
const BASE = 'http://127.0.0.1:5199/hometasks-solana';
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
async function nav(p) {
  fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}${p}"><p>redirecting</p>`);
  await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 30 && !page.url().startsWith('http'); i++) await new Promise((r) => setTimeout(r, 500));
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
  await page.waitForFunction(() => document.body.innerText.length > 100, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1500));
}
await nav('/tarefas');
// Open the form
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Criar tarefa' && !x.disabled);
  b?.click();
});
await new Promise((r) => setTimeout(r, 800));
// Inspect title input value BEFORE typing (autofill?)
const before = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder ?? '').includes('Lavar a louça'));
  return { value: inp?.value, placeholder: inp?.placeholder, autocomplete: inp?.getAttribute('autocomplete') };
});
console.log('title input before typing:', JSON.stringify(before));
// Type exactly like the recorder
const titleEl = await page.evaluateHandle(() => [...document.querySelectorAll('input')].find((i) => (i.placeholder ?? '').includes('Lavar a louça')));
const titleHandle = titleEl.asElement();
await titleHandle.click();
await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
await page.keyboard.press('Backspace');
await titleHandle.type('Lavar a louça do almoço', { delay: 25 });
await new Promise((r) => setTimeout(r, 400));
const afterTitle = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder ?? '').includes('Lavar a louça'));
  return inp?.value;
});
console.log('title input after typing:', JSON.stringify(afterTitle));
// Reward
const rewEl = await page.evaluateHandle(() => [...document.querySelectorAll('input')].find((i) => i.type === 'number' && (i.placeholder ?? '').includes('10')));
const rewHandle = rewEl.asElement();
await rewHandle.click();
await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
await page.keyboard.press('Backspace');
await rewHandle.type('10', { delay: 25 });
await new Promise((r) => setTimeout(r, 500));
const afterReward = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => i.type === 'number' && (i.placeholder ?? '').includes('10'));
  return inp?.value;
});
console.log('reward input after typing:', JSON.stringify(afterReward));
// Submit
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Criar tarefa' && !x.disabled);
  if (!b) return 'no-button';
  b.click();
  return 'clicked';
});
console.log('submit:', clicked);
await new Promise((r) => setTimeout(r, 1500));
const result = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hometasks-solana-v1') ?? '{}').state ?? {};
  const err = document.querySelector('.text-rose-700')?.textContent ?? '';
  return { taskCount: (s.tasks ?? []).length, lastTitles: (s.tasks ?? []).slice(-3).map((t) => t.title), formError: err, formOpen: [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Fechar formulário') };
});
console.log('after submit:', JSON.stringify(result));
await browser.close();
