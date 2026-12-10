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
fs.writeFileSync('/tmp/hometasks-demo-redirect.html', `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}/tarefas"><p>redirecting</p>`);
await page.goto('file:///tmp/hometasks-demo-redirect.html', { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 30 && !page.url().startsWith('http'); i++) await new Promise((r) => setTimeout(r, 500));
await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 3000));
const state = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hometasks-solana-v1') ?? '{}').state ?? {};
  return {
    tasks: (s.tasks ?? []).map((t) => ({ title: t.title, status: t.status, funder: t.funderId, assignee: t.assigneeId, txDoer: (t.txDoer ?? '').slice(0, 12), txHouse: (t.txHouse ?? '').slice(0, 12), badge: (t.badgeMint ?? '').slice(0, 12) })),
    members: (s.members ?? []).map((m) => ({ name: m.name, xp: m.xp, level: m.level, charMint: (m.characterMint ?? '').slice(0, 12), charTx: (m.characterMintTx ?? '').slice(0, 12) })),
    pot: s.pot,
  };
});
console.log(JSON.stringify(state, null, 1));
await browser.close();
