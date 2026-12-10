// Demo video recorder: drives the real app in headless Chromium while
// capturing a CDP screencast, then saves frames + a run log with the exact
// timestamp of every scene (used by assemble.mjs to place narration and
// subtitles). One continuous take, no cuts.
// Usage: node scripts/record/record.mjs [--dry] [--base URL]
//   --dry: keep going when a devnet step fails (no SOL yet); the log
//          records the honest outcome of each on-chain step.
// Spawns the egress forward proxy (fresh creds) and the snapshot server
// if they are not already running. Uses the persistent Chrome profile
// demo/.chrome-profile (seeded demo family + funded wallets).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEMO = path.join(ROOT, 'demo');
const FRAMES = path.join(DEMO, 'frames');
const PROFILE = path.join(DEMO, '.chrome-profile');
const BASE = (process.argv.find((a) => a.startsWith('--base='))?.split('=')[1]
  ?? 'http://127.0.0.1:5199/hometasks-solana').replace(/\/$/, '');
const DRY = process.argv.includes('--dry');
const BEFORE_PHOTO = path.join(DEMO, 'assets', 'foto-antes.jpg');
const AFTER_PHOTO = path.join(DEMO, 'assets', 'foto-depois.jpg');
const REDIRECT_FILE = '/tmp/hometasks-demo-redirect.html';
const RUN_LOG = path.join(DEMO, 'run-log.json');
const GLOBAL_CAP_MS = 175000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();

async function portOpen(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch { return false; }
}

const children = [];
function spawnChild(cmd, args, logFile) {
  const log = fs.openSync(logFile, 'a');
  const p = spawn(cmd, args, { cwd: ROOT, stdio: ['ignore', log, log] });
  children.push(p);
  return p;
}

// --- infra: forward proxy (ALWAYS fresh: egress password rotates) ---
import { execSync } from 'node:child_process';
try { execSync('pkill -f "fwd-proxy\\.mjs$"'); await sleep(1000); } catch {}
spawnChild('node', ['scripts/record/fwd-proxy.mjs'], '/tmp/fwd-proxy.log');
for (let i = 0; i < 10 && !(await portOpen(8899)); i++) await sleep(1000);
console.log('infra: proxy', await portOpen(8899), '| base', BASE);

// --- browser ---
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
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 200)));
page.on('console', (m) => {
  if (m.type() === 'error') pageErrors.push(m.text().slice(0, 200));
});

const t0 = now();
const log = { base: BASE, dry: DRY, t0: new Date(t0).toISOString(), scenes: [], steps: [] };
function stamp(scene, note) {
  const entry = { at: ((now() - t0) / 1000).toFixed(1), scene, note };
  log.steps.push(entry);
  console.log(`[${entry.at}s] ${scene}: ${note}`);
  return entry;
}
function sceneStart(id, title) {
  const s = { id, title, start: +((now() - t0) / 1000).toFixed(2) };
  log.scenes.push(s);
  stamp(id, `scene start — ${title}`);
  return s;
}
function sceneEnd(id, note) {
  const s = log.scenes.find((x) => x.id === id);
  if (s) { s.end = +((now() - t0) / 1000).toFixed(2); s.note = note; }
  stamp(id, `scene end — ${note}`);
}

async function nav(pathname) {
  fs.writeFileSync(REDIRECT_FILE, `<!doctype html><meta http-equiv="refresh" content="0; url=${BASE}${pathname}"><p>redirecting</p>`);
  await page.goto(`file://${REDIRECT_FILE}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  for (let i = 0; i < 30; i++) {
    if (page.url().startsWith('http')) break;
    await sleep(500);
  }
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, { timeout: 30000 });
  // The app hydrates async: wait until real text is painted, not just #root.
  await page.waitForFunction(() => document.body.innerText.length > 100, { timeout: 30000 });
  await sleep(1500);
}
async function clickNav(label) {
  await page.evaluate((lbl) => {
    const a = [...document.querySelectorAll('a, button')].find((el) => el.textContent?.trim() === lbl);
    a?.click();
  }, label);
  await sleep(1800);
}
async function clickButton(reSource, flags = 'i') {
  return page.evaluate((src, fl) => {
    const rx = new RegExp(src, fl);
    const b = [...document.querySelectorAll('button')].find((x) => rx.test(x.textContent ?? '') && !x.disabled);
    if (!b) return false;
    b.click();
    return true;
  }, reSource, flags);
}
async function clickExactButton(text) {
  return page.evaluate((t) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === t && !x.disabled);
    if (!b) return false;
    b.click();
    return true;
  }, text);
}
const TASK_TITLE = 'Lavar as panelas do almoço'; // Título novo a cada take:
// o perfil persistente já tem "Lavar as panelas" (v1, concluída), outra
// pendente (take falhado) e "Lavar as panelas do jantar" (take 2,
// concluída) — um título único evita que os cliques comecem na carta
// antiga e o "PAYOUT OK" seja um falso positivo.
async function cardClick(title, btnText) {
  return page.evaluate((t, bt) => {
    const art = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes(t));
    const b = [...(art?.querySelectorAll('button') ?? [])].find((x) => x.textContent?.trim() === bt && !x.disabled);
    if (!b) return false;
    b.click();
    return true;
  }, title, btnText);
}
async function cardFileInputs(title) {
  const h = await page.evaluateHandle((t) => {
    const art = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes(t));
    return art ?? null;
  }, title);
  const card = h.asElement();
  if (!card) return [];
  return card.$$('input[type=file]');
}
async function scrollToCard(title) {
  await page.evaluate((t) => {
    const art = [...document.querySelectorAll('article')].find((a) => a.textContent?.includes(t));
    art?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, title);
  await sleep(900);
}
async function typeInto(elHandle, text) {
  await elHandle.click();
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await elHandle.type(text, { delay: 25 });
}
async function setInputNative(inputPredicateSource, text) {
  await page.evaluate((src, val) => {
    const pred = new Function('el', `return (${src})(el)`);
    const inp = [...document.querySelectorAll('input, textarea')].find(pred);
    if (!inp) return;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(inp, val);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }, inputPredicateSource, text);
}
async function inputValue(inputPredicateSource) {
  return page.evaluate((src) => {
    const pred = new Function('el', `return (${src})(el)`);
    const inp = [...document.querySelectorAll('input, textarea')].find(pred);
    return inp ? inp.value : null;
  }, inputPredicateSource);
}
async function typeIntoVerified(elHandle, predicateSource, text, label) {
  await typeInto(elHandle, text);
  await sleep(400);
  const v = await inputValue(predicateSource);
  if (v !== text) {
    stamp('verify', `input mismatch for ${label}: got ${JSON.stringify(v)}, fixing via native setter`);
    await setInputNative(predicateSource, text);
    await sleep(400);
    const v2 = await inputValue(predicateSource);
    stamp('verify', `after fix ${label}: ${JSON.stringify(v2)}`);
  } else {
    stamp('verify', `${label} OK: ${JSON.stringify(v)}`);
  }
}
// Hold the current screen until the video reaches `sec` seconds, so each
// scene is long enough for its narration and for the viewer to read the UI.
async function holdUntil(sec) {
  const remaining = sec * 1000 - (now() - t0);
  if (remaining > 0) await sleep(remaining);
}
async function findInput(predicateSource) {
  const h = await page.evaluateHandle((src) => {
    const pred = new Function('el', `return (${src})(el)`);
    return [...document.querySelectorAll('input, textarea, select')].find(pred) ?? null;
  }, predicateSource);
  const el = h.asElement();
  if (!el) throw new Error(`input not found: ${predicateSource}`);
  return el;
}
async function selectOptionByText(selectPredicate, optionText) {
  return page.evaluate((selSrc, optText) => {
    const selPred = new Function('el', `return (${selSrc})(el)`);
    const sel = [...document.querySelectorAll('select')].find(selPred);
    if (!sel) return 'no-select';
    const opt = [...sel.options].find((o) => o.textContent?.trim().startsWith(optText));
    if (!opt) return 'no-option';
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(sel, opt.value);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return 'ok';
  }, selectPredicate, optionText);
}
async function waitFor(predicateSource, timeoutMs, label) {
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const hit = await page.evaluate((src) => {
      const pred = new Function('d', `return (${src})(d)`);
      return pred(document);
    }, predicateSource).catch(() => false);
    if (hit) return true;
    await sleep(1000);
  }
  stamp('wait', `TIMEOUT waiting for: ${label}`);
  return false;
}
async function scrollTo(text) {
  await page.evaluate((t) => {
    const els = [...document.querySelectorAll('h1, h2, h3, p, span, button')];
    const el = els.find((e) => e.textContent?.includes(t));
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, text);
  await sleep(900);
}
const elapsed = () => now() - t0;

// --- screencast ---
fs.mkdirSync(FRAMES, { recursive: true });
for (const f of fs.readdirSync(FRAMES)) fs.unlinkSync(path.join(FRAMES, f));
const cdp = await page.createCDPSession();
let frameNo = 0;
const frameTimes = [];
cdp.on('Page.screencastFrame', async (ev) => {
  const idx = frameNo++;
  frameTimes.push({ idx, at: +((now() - t0) / 1000).toFixed(3) });
  fs.writeFileSync(path.join(FRAMES, `f${String(idx).padStart(5, '0')}.jpg`), Buffer.from(ev.data, 'base64'));
  try { await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }); } catch {}
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

// ============================ SCENE 1 — Home ============================
sceneStart('s1', 'Home — demo family loaded');
await nav('/');
await scrollTo('Ranking');
await sleep(2500);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
await sleep(1200);
await holdUntil(18);
sceneEnd('s1', 'family + ranking shown');

// ============================ SCENE 2 — Pot / deposit ============================
sceneStart('s2', 'Pot — deposit R$ 100');
await clickNav('Pote');
await scrollTo('Depositar no pote');
const amountInput = await findInput(`(el) => el.tagName === 'INPUT' && el.placeholder === '100'`);
await typeInto(amountInput, '100');
await sleep(800);
stamp('s2', 'amount typed, preview visible');
await clickExactButton('Depositar no pote');
stamp('s2', 'deposit clicked, waiting for devnet…');
const deposited = await waitFor(
  `(d) => d.body.innerText.includes('Depósito feito!')`,
  45000, 'deposit success',
);
if (deposited) {
  stamp('s2', 'DEPOSIT OK — mint + transfer on devnet');
  await scrollTo('Depósito feito!');
  await sleep(2500);
} else {
  const err = await page.evaluate(() => document.querySelector('.bg-red-50')?.textContent ?? '');
  stamp('s2', `DEPOSIT FAILED (dry=${DRY}): ${err.slice(0, 180)}`);
  await sleep(1500);
}
await holdUntil(46);
sceneEnd('s2', deposited ? 'deposit confirmed with Solscan links' : 'deposit failed — no SOL (dry run)');

// ============================ SCENE 3 — Tasks ============================
sceneStart('s3', 'Tasks — create, claim, photo proof, approve');
await clickNav('Tarefas');
await selectOptionByText(`(el) => el.closest('label')?.textContent?.includes('agindo como')`, 'Mãe');
await sleep(600);
await clickExactButton('Criar tarefa');
await sleep(800);
const TITLE_PRED = `(el) => el.tagName === 'INPUT' && (el.placeholder ?? '').includes('Lavar a louça')`;
const REWARD_PRED = `(el) => el.tagName === 'INPUT' && el.type === 'number' && (el.placeholder ?? '').includes('10')`;
const titleInput = await findInput(TITLE_PRED);
await typeIntoVerified(titleInput, TITLE_PRED, TASK_TITLE, 'title');
const rewardInput = await findInput(REWARD_PRED);
await typeIntoVerified(rewardInput, REWARD_PRED, '10', 'reward');
await sleep(700);
stamp('s3', 'task form filled (R$ 10, conversion shown)');
async function submitTaskForm() {
  await clickExactButton('Criar tarefa');
  return waitFor(
    `(d) => { try { const st = JSON.parse(localStorage.getItem('hometasks-solana-v1') ?? '{}').state ?? {}; return (st.tasks ?? []).some((t) => t.title === '${TASK_TITLE}'); } catch { return false; } }`,
    8000, 'task in store',
  );
}
let created = await submitTaskForm();
if (!created) {
  const formErr = await page.evaluate(() => document.querySelector('.text-rose-700')?.textContent ?? '');
  stamp('s3', `CREATE RETRY (formError: ${formErr.slice(0, 120)})`);
  await clickExactButton('Criar tarefa'); // resubmit if open, reopen if closed
  await sleep(1000);
  created = await waitFor(
    `(d) => { try { const st = JSON.parse(localStorage.getItem('hometasks-solana-v1') ?? '{}').state ?? {}; return (st.tasks ?? []).some((t) => t.title === '${TASK_TITLE}'); } catch { return false; } }`,
    3000, 'task after retry-click',
  );
  if (!created) {
    const t2 = await findInput(TITLE_PRED);
    await typeIntoVerified(t2, TITLE_PRED, TASK_TITLE, 'title-retry');
    const r2 = await findInput(REWARD_PRED);
    await typeIntoVerified(r2, REWARD_PRED, '10', 'reward-retry');
    created = await submitTaskForm();
  }
}
stamp('s3', created ? 'task created + verified in store' : 'TASK CREATION FAILED');
await selectOptionByText(`(el) => el.closest('label')?.textContent?.includes('agindo como')`, 'Filha');
await sleep(600);
const claimed = await cardClick(TASK_TITLE, 'Assumir esta tarefa');
await sleep(1200);
stamp('s3', `task claimed by Filha (scoped click: ${claimed})`);
// Upload before/after photos.
const fileInputs = await cardFileInputs(TASK_TITLE);
if (fileInputs.length >= 2) {
  await fileInputs[0].uploadFile(BEFORE_PHOTO);
  await sleep(800);
  await fileInputs[1].uploadFile(AFTER_PHOTO);
  await sleep(1200);
  stamp('s3', 'before/after photos uploaded');
} else {
  stamp('s3', `PHOTO INPUTS NOT FOUND (${fileInputs.length})`);
}
await cardClick(TASK_TITLE, 'Enviar para aprovação');
await sleep(1500);
stamp('s3', 'sent for approval');
await selectOptionByText(`(el) => el.closest('label')?.textContent?.includes('agindo como')`, 'Mãe');
await sleep(600);
await scrollToCard(TASK_TITLE);
const approved = await cardClick(TASK_TITLE, 'Aprovar e pagar');
stamp('s3', `approve click (scoped): ${approved}`);
stamp('s3', 'approve clicked, waiting for payout…');
const paid = await waitFor(
  `(d) => { const art = [...d.querySelectorAll('article')].find((a) => a.textContent?.includes('${TASK_TITLE}')); return !!art && art.textContent.includes('Pagamento concluído na devnet'); }`,
  45000, 'payout confirmed on new task card',
);
if (paid) {
  stamp('s3', 'PAYOUT OK — 90/10 on devnet');
  await sleep(2500);
} else {
  const err = await page.evaluate(() => document.querySelector('.bg-red-50, .bg-rose-50')?.textContent ?? document.body.innerText.match(/Saldo insuficiente[^\n]*/)?.[0] ?? '');
  stamp('s3', `PAYOUT FAILED (dry=${DRY}): ${String(err).slice(0, 180)}`);
  await sleep(1200);
}
await holdUntil(108);
sceneEnd('s3', paid ? 'task paid 90/10 with Solscan links' : 'payout failed — no SOL/pot empty (dry run)');

// ============================ SCENE 4 — Home ranking ============================
sceneStart('s4', 'Payout + XP — Home ranking');
await clickNav('Início');
await scrollTo('Ranking');
await sleep(3000);
await holdUntil(122);
sceneEnd('s4', 'ranking shown');

// ============================ SCENE 5 — Characters / NFT ============================
sceneStart('s5', 'Characters — character NFT + badge');
await clickNav('Personagens');
await scrollTo('Filho');
await sleep(1000);
// Click the mint button inside Filho's card. Filho is the member whose
// character NFT is not minted yet (Mãe, Pai André e Filha já têm o seu;
// usar um deles aqui só re-mostaria o NFT da v1, sem mint novo).
const minted = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('article')];
  const card = cards.find((c) => c.querySelector('h3')?.textContent?.trim() === 'Filho');
  const btn = [...(card?.querySelectorAll('button') ?? [])].find((b) => /Criar NFT do personagem/.test(b.textContent ?? ''));
  if (!btn || btn.disabled) return 'no-button';
  btn.click();
  return 'clicked';
});
stamp('s5', `mint click: ${minted}`);
if (minted === 'clicked') {
  const done = await waitFor(
    `(d) => { const art = [...d.querySelectorAll('article')].find((a) => a.querySelector('h3')?.textContent?.trim() === 'Filho'); return !!art && art.textContent.includes('NFT do personagem criado'); }`,
    30000, 'Filho character NFT minted',
  );
  stamp('s5', done ? 'CHARACTER NFT MINTED' : 'NFT mint failed/timeout (dry run — needs SOL)');
  await sleep(2000);
}
await scrollTo('Selos de tarefas');
await sleep(2000);
await holdUntil(146);
sceneEnd('s5', 'character NFT + badge gallery shown');

// ============================ SCENE 6 — DeFi + History ============================
sceneStart('s6', 'DeFi (simulated) + History');
await clickNav('DeFi');
await selectOptionByText(`(el) => (el.closest('label')?.textContent ?? '').trim().startsWith('Membro')`, 'Filha');
await sleep(500);
await selectOptionByText(`(el) => (el.closest('label')?.textContent ?? '').trim().startsWith('Opção')`, 'Emprestar USDC');
await sleep(500);
const defiAmount = await findInput(`(el) => el.tagName === 'INPUT' && el.type === 'number' && (el.placeholder ?? '').includes('Ex.: 2')`);
await typeInto(defiAmount, '1');
await sleep(600);
const invested = await clickExactButton('Investir (simulado)');
stamp('s6', `invest clicked: ${invested}`);
await sleep(2000);
await scrollTo('Minhas alocações');
await sleep(1500);
await clickNav('Histórico');
await sleep(2500);
await holdUntil(166);
sceneEnd('s6', 'DeFi allocation + history shown');

// --- stop ---
await cdp.send('Page.stopScreencast');
await sleep(500);
log.frames = frameNo;
log.frameTimes = frameTimes;
log.pageErrors = [...new Set(pageErrors)].slice(0, 20);
log.totalSeconds = +((now() - t0) / 1000).toFixed(1);
fs.writeFileSync(RUN_LOG, JSON.stringify(log, null, 2));
console.log(`DONE total=${log.totalSeconds}s frames=${frameNo} errors=${log.pageErrors.length}`);
await browser.close();
for (const p of children) { try { p.kill(); } catch {} }
process.exit(0);
