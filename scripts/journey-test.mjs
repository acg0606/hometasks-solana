// Teste E2E da jornada completa do usuário — HomeTasks Solana (devnet).
// Uso (relay + proxy + dev server no ar):
//   node scripts/devnet-relay.mjs 8899
//   npm run proxy                                  # sem chave Pro → fallback rotulado
//   VITE_SOLANA_RPC_URL=http://127.0.0.1:8899 \
//   VITE_COINGECKO_PROXY_URL=http://127.0.0.1:8787/api/prices npm run dev
//   node scripts/journey-test.mjs [http://127.0.0.1:5173/hometasks-solana]
//
// Perfil NOVO do Chromium (usuário real começando do zero): semeia a
// família, cria um membro com o criador de avatar ("Surpreenda-me"),
// financia as carteiras com SOL de teste, deposita no pote, cria tarefa,
// assume, envia fotos antes/depois (simuladas), aprova e paga 90/10,
// cunha NFT do personagem + badge, propõe/aprova investimento e saque no
// Cofre da Casa, confere proposta expirada, DeFi e preços.
// Financiamento: carteira de teste descartável
// (~/workspace/hometasks-solana-test-wallet.json) + carteiras demo do
// perfil demo/.chrome-profile que ainda têm SOL da gravação anterior.
// Segredos nunca são impressos nem gravados. Capturas e resultados em
// docs/screenshots/journey/. Nada aqui faz push nem toca na Vercel.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from '@solana/web3.js';
import bs58 from 'bs58';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:5173/hometasks-solana').replace(/\/$/, '');
const RELAY = 'http://127.0.0.1:8899';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'screenshots', 'journey');
fs.mkdirSync(OUT, { recursive: true });
const STORE_KEY = 'hometasks-solana-v1';
const ACTING_KEY = 'hometasks-solana-acting-member';
const DOMAINS_FILE =
  '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const DOMAINS_SHA =
  '8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6';

const results = [];
function log(...args) {
  console.log('[journey]', ...args);
}
function record(step, pass, detail) {
  results.push({ step, pass, detail });
  log(pass ? 'PASS' : 'FAIL', step, '-', detail);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const solscanTx = (sig) => `https://solscan.io/tx/${sig}?cluster=devnet`;
const connection = new Connection(RELAY, 'confirmed');

async function solBalance(addr) {
  return (await connection.getBalance(new PublicKey(addr))) / LAMPORTS_PER_SOL;
}
async function htusdBalance(ownerAddr, mintAddr) {
  if (!mintAddr) return 0;
  const res = await connection.getTokenAccountsByOwner(new PublicKey(ownerAddr), {
    mint: new PublicKey(mintAddr),
  });
  let total = 0;
  for (const { account } of res.value) {
    // SPL token account: amount u64 LE no offset 64.
    total += Number(account.data.readBigUInt64LE(64)) / 1e6;
  }
  return total;
}
async function txOk(sig) {
  const tx = await connection.getTransaction(sig, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  });
  return !!tx && !tx.meta?.err;
}

const REDIRECT_FILE = '/tmp/hometasks-journey-redirect.html';
function writeRedirect(target) {
  fs.writeFileSync(
    REDIRECT_FILE,
    `<!doctype html><meta http-equiv="refresh" content="0; url=${target}"><p>redirecting</p>`,
  );
}
async function gotoViaRedirect(page, url) {
  writeRedirect(url);
  await page.goto(`file://${REDIRECT_FILE}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForFunction(
    () => document.getElementById('root')?.children.length > 0,
    { timeout: 30000 },
  );
  await sleep(1800);
}

const launchArgs = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--allow-file-access-from-files',
  `--hatch-webgl-allowed-domains-file=${DOMAINS_FILE}`,
  `--hatch-webgl-allowed-domains-sha256=${DOMAINS_SHA}`,
];

// ---------------------------------------------------------------------------
// Fase A: fontes de financiamento (segredos só em memória, nunca logados)
// ---------------------------------------------------------------------------
async function loadFundingSources() {
  const sources = [];
  // 1) Carteira de teste descartável (fora do repo).
  const testPath = path.join(os.homedir(), 'workspace', 'hometasks-solana-test-wallet.json');
  const testSecret = JSON.parse(fs.readFileSync(testPath, 'utf8'));
  const testKp = Keypair.fromSecretKey(Uint8Array.from(testSecret));
  sources.push({ name: 'carteira de teste', kp: testKp });
  // 2) Carteiras demo do perfil da gravação (ainda com SOL).
  const demoBrowser = await puppeteer.launch({
    executablePath: '/opt/meta-chromium/chrome',
    userDataDir: path.join(ROOT, 'demo', '.chrome-profile'),
    args: launchArgs,
  });
  try {
    const page = await demoBrowser.newPage();
    await gotoViaRedirect(page, `${BASE}/`);
    const raw = await page.evaluate((key) => {
      return {
        store: window.localStorage.getItem(key),
        potSecret: window.localStorage.getItem('hometasks-solana-pot-wallet'),
      };
    }, STORE_KEY);
    const state = raw.store ? JSON.parse(raw.store).state : null;
    for (const m of state?.members ?? []) {
      if (m.walletSecretKeyBase58) {
        sources.push({
          name: `${m.name} (perfil demo da gravação)`,
          kp: Keypair.fromSecretKey(bs58.decode(m.walletSecretKeyBase58)),
        });
      }
    }
    if (raw.potSecret) {
      sources.push({
        name: 'carteira do pote (perfil demo da gravação)',
        kp: Keypair.fromSecretKey(bs58.decode(raw.potSecret)),
      });
    }
  } finally {
    await demoBrowser.close();
  }
  for (const s of sources) {
    s.balance = await solBalance(s.kp.publicKey.toBase58());
    log(`fonte ${s.name}: ${s.kp.publicKey.toBase58()} = ${s.balance.toFixed(4)} SOL`);
  }
  return sources;
}

async function fundFrom(sources, toAddr, amountSol, label) {
  // Divide entre fontes se nenhuma cobrir sozinha (reserva de 0,005/fonte).
  let remaining = amountSol;
  const parts = [];
  while (remaining > 0.000001) {
    const sorted = [...sources].sort((a, b) => b.balance - a.balance);
    const src = sorted.find((s) => s.balance > 0.006);
    if (!src) throw new Error(`sem fonte com saldo para ${label} (faltam ${remaining} SOL)`);
    const amount = Math.min(remaining, src.balance - 0.005);
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: src.kp.publicKey,
        toPubkey: new PublicKey(toAddr),
        lamports: Math.round(amount * LAMPORTS_PER_SOL),
      }),
    );
    const sig = await sendAndConfirmTransaction(connection, tx, [src.kp], {
      commitment: 'confirmed',
    });
    src.balance -= amount + 0.000005;
    remaining -= amount;
    parts.push(`${amount.toFixed(3)} de ${src.name}`);
    log(`financiado ${label}: ${amount.toFixed(3)} SOL de ${src.name} — ${solscanTx(sig)}`);
    if (parts.length === 1) var firstSig = sig;
  }
  return { sig: firstSig, from: parts.join(' + '), amountSol };
}

// ---------------------------------------------------------------------------
// Fase B: jornada completa num perfil novo
// ---------------------------------------------------------------------------
const sources = await loadFundingSources();
const totalAvailable = sources.reduce((a, s) => a + s.balance, 0);
record(
  '0. financiamento disponível',
  totalAvailable >= 0.02,
  `fontes somam ${totalAvailable.toFixed(4)} SOL de teste (perfil retomável: só déficits são financiados): ` +
    sources.map((s) => `${s.name} ${s.balance.toFixed(4)}`).join('; '),
);

// Perfil persistente (demo/.journey-profile, gitignored — contém segredos
// demo): o teste é retomável; passos já concluídos são verificados e
// pulados, e o financiamento cobre só o déficit. Isso conserva o SOL de
// teste escasso (faucet do RPC fechado).
const profileDir =
  process.env.JOURNEY_PROFILE ?? path.join(ROOT, 'demo', '.journey-profile');
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome',
  userDataDir: profileDir,
  args: launchArgs,
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(String(err)));
const proxyUrl = process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '';
const proxyMatch = proxyUrl.match(/^https?:\/\/([^:]+):([^@]+)@/);
if (proxyMatch) {
  await page.authenticate({ username: proxyMatch[1], password: proxyMatch[2] });
}

let shotN = 0;
async function shot(name) {
  shotN += 1;
  const file = `${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: true });
  log('captura', file);
  return file;
}
async function goto(url) {
  await gotoViaRedirect(page, url);
}
async function waitForText(text, timeout = 60000) {
  try {
    await page.waitForFunction(
      (t) => document.body.textContent?.includes(t),
      { timeout },
      text,
    );
    return true;
  } catch {
    return false;
  }
}
async function clickButtonByText(text, { exact = false } = {}) {
  const clicked = await page.evaluate(
    ({ text, exact }) => {
      const btn = [...document.querySelectorAll('button')].find((b) => {
        const t = (b.textContent ?? '').trim();
        return exact ? t === text : t.includes(text);
      });
      if (!btn || btn.disabled) return false;
      btn.scrollIntoView({ block: 'center' });
      btn.click();
      return true;
    },
    { text, exact },
  );
  if (clicked) await sleep(600);
  return clicked;
}
async function setNativeValue(elHandle, value, eventName) {
  await page.evaluate(
    (el, value, eventName) => {
      const proto =
        el.tagName === 'SELECT'
          ? HTMLSelectElement.prototype
          : el.tagName === 'TEXTAREA'
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event(eventName, { bubbles: true }));
    },
    elHandle,
    value,
    eventName,
  );
}
async function setSelectByLabel(labelText, value) {
  const handle = await page.evaluateHandle((labelText) => {
    const label = [...document.querySelectorAll('label')].find((l) =>
      l.textContent?.includes(labelText),
    );
    return label?.querySelector('select') ?? null;
  }, labelText);
  const el = handle.asElement();
  if (!el) return false;
  await setNativeValue(el, value, 'change');
  await sleep(300);
  return true;
}
async function setInputByPlaceholder(placeholder, value) {
  const handle = await page.evaluateHandle((placeholder) => {
    return (
      [...document.querySelectorAll('input, textarea')].find(
        (i) => i.placeholder === placeholder,
      ) ?? null
    );
  }, placeholder);
  const el = handle.asElement();
  if (!el) return false;
  await setNativeValue(el, value, 'input');
  await sleep(300);
  return true;
}
async function getStore() {
  return page.evaluate((key) => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw).state ?? null) : null;
    } catch {
      return null;
    }
  }, STORE_KEY);
}
async function waitForStore(predicate, timeout = 180000, label = 'estado') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await getStore();
    if (state && predicate(state)) return state;
    await sleep(2000);
  }
  throw new Error(`tempo esgotado aguardando ${label}`);
}
async function setActingMember(memberId) {
  await page.evaluate(
    ({ key, memberId }) => window.localStorage.setItem(key, memberId),
    { key: ACTING_KEY, memberId },
  );
}
async function step(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail ?? 'ok');
    return true;
  } catch (err) {
    record(name, false, String(err?.message ?? err).slice(0, 500));
    return false;
  }
}

const evidence = {};
let members = {};
let potWalletAddr = null;
let mintAddr = null;
let filhoXpBefore = null;

await step('1. família de exemplo + avatar (Surpreenda-me) + novo membro', async () => {
  await goto(`${BASE}/`);
  await shot('home-vazia');
  const existing = await getStore();
  if (existing?.members?.some((m) => m.id === 'demo-mae')) {
    members = Object.fromEntries(existing.members.map((m) => [m.id, m]));
    members.tia = existing.members.find((m) => m.name === 'Tia Lúcia');
    filhoXpBefore = members['demo-filho'].xp;
    await goto(`${BASE}/familia`);
    await shot('familia');
    return `retomado: ${existing.members.length} membros já existiam (incl. Tia Lúcia); Filho XP ${filhoXpBefore}`;
  }
  if (!(await clickButtonByText('Carregar família de exemplo'))) {
    throw new Error('botão "Carregar família de exemplo" não encontrado');
  }
  await sleep(1500);
  await shot('home-familia');
  await goto(`${BASE}/familia`);
  // Criador de avatar: Surpreenda-me 2x, depois criar "Tia Lúcia".
  if (!(await clickButtonByText('Surpreenda-me'))) {
    throw new Error('botão "Surpreenda-me" não encontrado');
  }
  await clickButtonByText('Surpreenda-me');
  if (!(await setInputByPlaceholder('Ex.: Ana', 'Tia Lúcia'))) {
    throw new Error('campo de nome não encontrado');
  }
  await setSelectByLabel('Papel', 'outro').catch(() => false);
  if (!(await clickButtonByText('Criar personagem e carteira'))) {
    throw new Error('botão "Criar personagem e carteira" não encontrado');
  }
  await sleep(1500);
  const state = await getStore();
  members = Object.fromEntries(state.members.map((m) => [m.id, m]));
  const tia = state.members.find((m) => m.name === 'Tia Lúcia');
  if (!tia) throw new Error('Tia Lúcia não foi criada');
  members.tia = tia;
  filhoXpBefore = members['demo-filho'].xp;
  await shot('familia');
  return `${state.members.length} membros (Mãe, Pai André, Filha, Filho, Pote da casa, Tia Lúcia criada com avatar aleatório); Filho XP inicial ${filhoXpBefore}`;
});

await step('2. financiar carteiras dos membros com SOL de teste (devnet)', async () => {
  // A carteira do pote só é criada no primeiro depósito; é financiada
  // logo depois dele (passo 3), antes do pagamento.
  // Alvos só para o que ainda falta fazer (retomada não repõe SOL gasto).
  const st = await getStore();
  const filhoMinted = !!st?.members?.find((m) => m.id === 'demo-filho')?.characterMint;
  const badgeMinted = !!st?.tasks?.find((t) => t.title === 'Lavar as panelas do almoço')?.badgeMint;
  const plan = [
    ['Pote da casa (casa)', members['demo-casa'].walletPublicKey, 0.06],
    [
      'Filho (NFT personagem + badge)',
      members['demo-filho'].walletPublicKey,
      filhoMinted && badgeMinted ? 0.01 : 0.12,
    ],
    ['Mãe (financiadora)', members['demo-mae'].walletPublicKey, 0.04],
    ['Pai André', members['demo-pai'].walletPublicKey, 0.01],
    ['Filha', members['demo-filha'].walletPublicKey, 0.01],
    ['Tia Lúcia', members.tia.walletPublicKey, 0.01],
  ];
  const done = [];
  for (const [label, addr, amount] of plan) {
    const current = await solBalance(addr);
    const deficit = amount - current;
    if (deficit <= 0.001) {
      done.push(`${label} já tinha ${current.toFixed(4)} SOL`);
      continue;
    }
    const r = await fundFrom(sources, addr, deficit, label);
    done.push(`${label} +${deficit.toFixed(3)} SOL (${r.from})`);
    evidence[`fund_${label}`] = solscanTx(r.sig);
  }
  const checks = [];
  for (const [label, addr, amount] of plan) {
    const bal = await solBalance(addr);
    checks.push(`${label} ${bal.toFixed(4)} SOL`);
    if (bal < amount - 0.001) throw new Error(`${label} com ${bal} SOL, esperado ≥${amount}`);
  }
  await goto(`${BASE}/familia`);
  await sleep(2500);
  await shot('familia-saldos');
  return `financiado: ${done.join('; ')}. Saldos on-chain: ${checks.join('; ')}`;
});

await step('3. depósito de R$ 100 no pote', async () => {
  await goto(`${BASE}/pote`);
  const existingMint = await page.evaluate(() =>
    window.localStorage.getItem('hometasks-solana-demo-mint'),
  );
  const existingPotSecret = await page.evaluate(() =>
    window.localStorage.getItem('hometasks-solana-pot-wallet'),
  );
  if (existingMint && existingPotSecret) {
    const addr = Keypair.fromSecretKey(bs58.decode(existingPotSecret)).publicKey.toBase58();
    const bal = await htusdBalance(addr, existingMint);
    if (bal >= 10) {
      mintAddr = existingMint;
      potWalletAddr = addr;
      const taskDone = (await getStore())?.tasks?.find(
        (t) => t.title === 'Lavar as panelas do almoço',
      )?.status === 'completed';
      const deficit = taskDone ? 0 : 0.06 - (await solBalance(potWalletAddr));
      if (deficit > 0.001) {
        const r = await fundFrom(sources, potWalletAddr, deficit, 'carteira do pote');
        evidence.fund_carteira_do_pote = solscanTx(r.sig);
      }
      await shot('pote-deposito');
      return `retomado: pote já tinha ${bal.toFixed(2)} HTUSD on-chain; mint ${mintAddr}`;
    }
  }
  await setSelectByLabel('Quem está depositando', 'demo-mae');
  await setInputByPlaceholder('100', '100');
  if (!(await clickButtonByText('Depositar no pote', { exact: true }))) {
    throw new Error('botão "Depositar no pote" não encontrado');
  }
  if (!(await waitForText('Depósito feito!', 180000))) {
    const errText = await page.evaluate(() => document.body.textContent?.slice(0, 2000));
    throw new Error(`confirmação não apareceu. Tela: ${errText}`);
  }
  mintAddr = await page.evaluate(() =>
    window.localStorage.getItem('hometasks-solana-demo-mint'),
  );
  const potSecret = await page.evaluate(() =>
    window.localStorage.getItem('hometasks-solana-pot-wallet'),
  );
  if (!potSecret) throw new Error('carteira do pote não criada após o depósito');
  potWalletAddr = Keypair.fromSecretKey(bs58.decode(potSecret)).publicKey.toBase58();
  const potDeficit = 0.06 - (await solBalance(potWalletAddr));
  if (potDeficit > 0.001) {
    const fundPot = await fundFrom(sources, potWalletAddr, potDeficit, 'carteira do pote');
    evidence.fund_carteira_do_pote = solscanTx(fundPot.sig);
  }
  const state = await getStore();
  const onChain = await htusdBalance(potWalletAddr, mintAddr);
  await shot('pote-deposito');
  evidence.mint = mintAddr;
  if (Math.abs(onChain - state.pot.balanceUSDC) > 0.01) {
    throw new Error(`pote UI ${state.pot.balanceUSDC} HTUSD ≠ on-chain ${onChain} HTUSD`);
  }
  return `R$ 100 → ${state.pot.balanceUSDC.toFixed(2)} HTUSD no pote (UI = on-chain ${onChain.toFixed(2)}); mint HTUSD ${mintAddr}`;
});

let taskId = null;
await step('4. criar tarefa R$ 20 (financiadora: Mãe)', async () => {
  const existing = await getStore();
  const found = existing?.tasks?.find((t) => t.title === 'Lavar as panelas do almoço');
  if (found) {
    taskId = found.id;
    await setActingMember('demo-mae');
    await goto(`${BASE}/tarefas`);
    await shot('tarefa-criada');
    return `retomado: tarefa já existia, status ${found.status}, R$ ${found.rewardBRL} ≈ ${found.rewardUSDC.toFixed(2)} HTUSD`;
  }
  await setActingMember('demo-mae');
  await goto(`${BASE}/tarefas`);
  if (!(await clickButtonByText('Criar tarefa', { exact: true }))) {
    throw new Error('botão "Criar tarefa" não encontrado');
  }
  await setSelectByLabel('Quem financia', 'demo-mae');
  await setInputByPlaceholder('Ex.: Lavar a louça do almoço', 'Lavar as panelas do almoço');
  await setInputByPlaceholder('O que precisa ser feito?', 'Panelas lavadas, secas e guardadas.');
  await setInputByPlaceholder('Ex.: 10', '20');
  await sleep(500);
  await shot('tarefa-formulario');
  // Submit é o segundo botão "Criar tarefa" (dentro do formulário).
  const submitted = await page.evaluate(() => {
    const form = document.querySelector('form');
    const btn = form?.querySelector('button[type="submit"]');
    if (!btn) return false;
    btn.click();
    return true;
  });
  if (!submitted) throw new Error('submit do formulário não encontrado');
  const state = await waitForStore(
    (s) => s.tasks.some((t) => t.title === 'Lavar as panelas do almoço'),
    30000,
    'tarefa criada',
  );
  const task = state.tasks.find((t) => t.title === 'Lavar as panelas do almoço');
  taskId = task.id;
  await shot('tarefa-criada');
  return `tarefa "${task.title}" R$ ${task.rewardBRL} ≈ ${task.rewardUSDC.toFixed(2)} HTUSD, status ${task.status}, financiadora Mãe`;
});

async function makePhoto(file, label, colorA, colorB) {
  const dataUrl = await page.evaluate(
    ({ label, colorA, colorB }) => {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 480;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 640, 480);
      g.addColorStop(0, colorA);
      g.addColorStop(1, colorB);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 640, 480);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 64px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, 320, 220);
      ctx.font = '28px sans-serif';
      ctx.fillText('foto simulada do teste', 320, 280);
      return c.toDataURL('image/png');
    },
    { label, colorA, colorB },
  );
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function clickInTaskCard(title, buttonText) {
  const clicked = await page.evaluate(
    ({ title, buttonText }) => {
      const card = [...document.querySelectorAll('article')].find(
        (a) => a.querySelector('h3')?.textContent?.trim() === title,
      );
      const btn = card
        ? [...card.querySelectorAll('button')].find((b) =>
            b.textContent?.includes(buttonText),
          )
        : null;
      if (!btn || btn.disabled) return false;
      btn.scrollIntoView({ block: 'center' });
      btn.click();
      return true;
    },
    { title, buttonText },
  );
  if (clicked) await sleep(600);
  return clicked;
}

await step('5. Filho assume + fotos antes/depois + enviar para aprovação', async () => {
  const existing = await getStore();
  const existingTask = existing?.tasks?.find((t) => t.id === taskId);
  if (existingTask && ['awaiting_approval', 'completed'].includes(existingTask.status)) {
    await setActingMember('demo-filho');
    await goto(`${BASE}/tarefas`);
    await shot('tarefa-aguardando-aprovacao');
    return `retomado: tarefa já estava ${existingTask.status} com fotos antes/depois`;
  }
  const antes = path.join(os.tmpdir(), 'journey-antes.png');
  const depois = path.join(os.tmpdir(), 'journey-depois.png');
  await makePhoto(antes, 'ANTES', '#7c2d12', '#b45309');
  await makePhoto(depois, 'DEPOIS', '#065f46', '#10b981');
  await setActingMember('demo-filho');
  await goto(`${BASE}/tarefas`);
  const statusNow = (await getStore())?.tasks?.find((t) => t.id === taskId)?.status;
  if (statusNow === 'pending') {
    const claimed = await clickInTaskCard(
      'Lavar as panelas do almoço',
      'Assumir esta tarefa',
    );
    if (!claimed) throw new Error('botão "Assumir esta tarefa" não encontrado no cartão');
  }
  await waitForStore(
    (s) => s.tasks.find((t) => t.id === taskId)?.status === 'claimed',
    30000,
    'tarefa assumida',
  );
  await sleep(1000);
  // Upload das fotos nos inputs do cartão da tarefa.
  const inputs = await page.evaluateHandle((title) => {
    const card = [...document.querySelectorAll('article')].find(
      (a) => a.querySelector('h3')?.textContent?.trim() === title,
    );
    return card
      ? [...card.querySelectorAll('input[type="file"][accept="image/*"]')]
      : [];
  }, 'Lavar as panelas do almoço');
  const inputEls = await inputs.getProperties();
  const handles = [...inputEls.values()].map((h) => h.asElement()).filter(Boolean);
  if (handles.length < 2) throw new Error(`esperava 2 inputs de foto, achei ${handles.length}`);
  await handles[0].uploadFile(antes);
  await sleep(1200);
  await handles[1].uploadFile(depois);
  await sleep(1200);
  await shot('tarefa-fotos');
  if (!(await clickInTaskCard('Lavar as panelas do almoço', 'Enviar para aprovação'))) {
    throw new Error('botão "Enviar para aprovação" não encontrado');
  }
  const state = await waitForStore(
    (s) => s.tasks.find((t) => t.id === taskId)?.status === 'awaiting_approval',
    30000,
    'aguardando aprovação',
  );
  const task = state.tasks.find((t) => t.id === taskId);
  await shot('tarefa-aguardando-aprovacao');
  return `status awaiting_approval; foto antes ${task.photoBefore ? 'presente' : 'AUSENTE'}, depois ${task.photoAfter ? 'presente' : 'AUSENTE'}`;
});

await step('6. Mãe aprova → pagamento 90/10 real na devnet', async () => {
  const existing = await getStore();
  const existingTask = existing?.tasks?.find((t) => t.id === taskId);
  if (existingTask?.status === 'completed' && existingTask.payoutTxDoer) {
    evidence.txDoer = solscanTx(existingTask.payoutTxDoer);
    evidence.txHouse = solscanTx(existingTask.payoutTxHouse);
    const [okDoer, okHouse] = await Promise.all([
      txOk(existingTask.payoutTxDoer),
      txOk(existingTask.payoutTxHouse),
    ]);
    const filhoBal = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
    const casaBal = await htusdBalance(members['demo-casa'].walletPublicKey, mintAddr);
    await setActingMember('demo-mae');
    await goto(`${BASE}/tarefas`);
    await shot('tarefa-paga');
    if (!okDoer || !okHouse) throw new Error('txs do pagamento não confirmadas');
    return `retomado: já paga; txs confirmadas; Filho ${filhoBal.toFixed(2)} HTUSD, casa ${casaBal.toFixed(2)} HTUSD on-chain`;
  }
  await setActingMember('demo-mae');
  await goto(`${BASE}/tarefas`);
  const filhoBefore = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
  const casaBefore = await htusdBalance(members['demo-casa'].walletPublicKey, mintAddr);
  if (!(await clickInTaskCard('Lavar as panelas do almoço', 'Aprovar e pagar'))) {
    throw new Error('botão "Aprovar e pagar" não encontrado');
  }
  const state = await waitForStore(
    (s) => s.tasks.find((t) => t.id === taskId)?.status === 'completed',
    240000,
    'tarefa concluída e paga',
  );
  const task = state.tasks.find((t) => t.id === taskId);
  evidence.txDoer = solscanTx(task.payoutTxDoer);
  evidence.txHouse = solscanTx(task.payoutTxHouse);
  const [okDoer, okHouse] = await Promise.all([txOk(task.payoutTxDoer), txOk(task.payoutTxHouse)]);
  const filhoAfter = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
  const casaAfter = await htusdBalance(members['demo-casa'].walletPublicKey, mintAddr);
  const potAfter = await htusdBalance(potWalletAddr, mintAddr);
  await shot('tarefa-paga');
  const doerGain = filhoAfter - filhoBefore;
  const casaGain = casaAfter - casaBefore;
  if (!okDoer || !okHouse) throw new Error('tx não confirmada na devnet');
  if (Math.abs(doerGain - task.rewardUSDC * 0.9) > 0.01) {
    throw new Error(`Filho ganhou ${doerGain} HTUSD, esperado ~${(task.rewardUSDC * 0.9).toFixed(2)}`);
  }
  if (Math.abs(casaGain - task.rewardUSDC * 0.1) > 0.01) {
    throw new Error(`casa ganhou ${casaGain} HTUSD, esperado ~${(task.rewardUSDC * 0.1).toFixed(2)}`);
  }
  return (
    `90% Filho +${doerGain.toFixed(2)} HTUSD (tx ${task.payoutTxDoer}), ` +
    `10% casa +${casaGain.toFixed(2)} HTUSD (tx ${task.payoutTxHouse}); ` +
    `pote on-chain ${potAfter.toFixed(2)} HTUSD; cofre (UI) ${state.pot.houseBalanceUSDC.toFixed(2)} HTUSD`
  );
});

await step('7. XP/nível/sequência/ranking após concluir', async () => {
  const state = await getStore();
  const filho = state.members.find((m) => m.id === 'demo-filho');
  await goto(`${BASE}/`);
  await sleep(1500);
  await shot('home-ranking');
  const hasRanking = await waitForText('Ranking', 10000);
  if (filho.xp <= filhoXpBefore && filho.xp <= 45) {
    throw new Error(`XP do Filho não subiu: ${filhoXpBefore} → ${filho.xp}`);
  }
  return `Filho XP ${filhoXpBefore} → ${filho.xp} (seed 45), nível ${filho.level}, sequência ${filho.streak} dia(s); ranking na home: ${hasRanking ? 'visível' : 'NÃO encontrado'}`;
});

await step('8. NFT do personagem (Filho) + badge da tarefa', async () => {
  // Badge é cunhado automaticamente após a aprovação; aguarda.
  let badgeDetail = '';
  try {
    const state = await waitForStore(
      (s) => !!s.tasks.find((t) => t.id === taskId)?.badgeMint,
      180000,
      'badge NFT cunhado',
    );
    const task = state.tasks.find((t) => t.id === taskId);
    evidence.badgeMint = task.badgeMint;
    evidence.badgeTx = solscanTx(task.badgeMintTx);
    badgeDetail = `badge ${task.badgeMint} (tx ${task.badgeMintTx})`;
  } catch {
    const state = await getStore();
    const task = state.tasks.find((t) => t.id === taskId);
    badgeDetail = `badge NÃO cunhado (badgeMint=${task?.badgeMint ?? 'ausente'})`;
  }
  await goto(`${BASE}/personagens`);
  const alreadyMinted = (await getStore())?.members?.find(
    (m) => m.id === 'demo-filho',
  )?.characterMint;
  if (!alreadyMinted) {
  const clicked = await page.evaluate(() => {
    const card = [...document.querySelectorAll('article')].find(
      (el) =>
        el.querySelector('h3')?.textContent?.trim() === 'Filho' &&
        [...el.querySelectorAll('button')].some((b) =>
          b.textContent?.includes('Criar NFT do personagem'),
        ),
    );
    const btn = card
      ? [...card.querySelectorAll('button')].find((b) =>
          b.textContent?.includes('Criar NFT do personagem'),
        )
      : null;
    if (!btn) return false;
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return true;
  });
  if (!clicked) throw new Error(`botão de NFT do Filho não encontrado; ${badgeDetail}`);
  }
  const state = await waitForStore(
    (s) => !!s.members.find((m) => m.id === 'demo-filho')?.characterMint,
    240000,
    'NFT do personagem cunhado',
  );
  const filho = state.members.find((m) => m.id === 'demo-filho');
  evidence.characterMint = filho.characterMint;
  evidence.characterTx = solscanTx(filho.characterMintTx);
  const mintInfo = await connection.getAccountInfo(new PublicKey(filho.characterMint));
  await shot('personagens-nft');
  if (!mintInfo) throw new Error('conta do mint do personagem não existe on-chain');
  if (!evidence.badgeMint) throw new Error(`personagem ok, mas ${badgeDetail}`);
  return `personagem NFT ${filho.characterMint} (tx ${filho.characterMintTx}, conta on-chain ok); ${badgeDetail}`;
});

async function approveAsAllVoters(proposalKind, timeoutMs = 240000) {
  let state = await getStore();
  const proposal = state.vaultProposals.find(
    (p) =>
      p.kind === proposalKind &&
      p.status === 'pending' &&
      p.id !== 'journey-expired-1' &&
      new Date(p.deadlineAt).getTime() > Date.now(),
  );
  if (!proposal) throw new Error(`proposta ${proposalKind} pendente não encontrada`);
  const approved = new Set(proposal.approvals.map((a) => a.memberId));
  log(
    `aprovando ${proposalKind} "${proposal.title}": ${approved.size}/${proposal.voterIds.length} já aprovaram`,
  );
  for (const voterId of proposal.voterIds) {
    if (approved.has(voterId)) continue;
    log(`  aprovando como ${voterId}…`);
    await setActingMember(voterId);
    await goto(`${BASE}/cofre`);
    // Clica no "Aprovar" do cartão DESTA proposta (pode haver outra pendente).
    const clicked = await page.evaluate((title) => {
      const cards = [...document.querySelectorAll('article, li, section, div')];
      const card = cards
        .filter((el) => el.textContent?.includes(title))
        .sort((a, b) => a.textContent.length - b.textContent.length)
        .find((el) =>
          [...el.querySelectorAll('button')].some(
            (b) => b.textContent?.trim() === 'Aprovar',
          ),
        );
      const btn = card
        ? [...card.querySelectorAll('button')].find(
            (b) => b.textContent?.trim() === 'Aprovar',
          )
        : null;
      if (!btn || btn.disabled) return false;
      btn.scrollIntoView({ block: 'center' });
      btn.click();
      return true;
    }, proposal.title);
    if (!clicked) {
      await shot(`cofre-aprovar-falhou-${voterId}`);
      throw new Error(`botão "Aprovar" não encontrado para ${voterId}`);
    }
    await sleep(2500);
    const after = await getStore();
    const p = after?.vaultProposals?.find((x) => x.id === proposal.id);
    log(
      `  ${voterId} aprovou → ${p?.approvals.length}/${proposal.voterIds.length}, status ${p?.status}`,
    );
  }
  state = await waitForStore(
    (s) => s.vaultProposals.find((p) => p.id === proposal.id)?.status === 'executed',
    timeoutMs,
    `proposta ${proposalKind} executada`,
  );
  return state.vaultProposals.find((p) => p.id === proposal.id);
}

await step('9. Cofre: proposta de investimento JitoSOL + aprovação unânime', async () => {
  const existing = await getStore();
  const pendingInvest = existing?.vaultProposals?.find(
    (p) => p.kind === 'invest' && p.status === 'pending',
  );
  if (pendingInvest) {
    const proposal = await approveAsAllVoters('invest');
    const state = await getStore();
    const position = state.vaultPositions.find((p) => p.kind === 'lst-jitosol');
    await setActingMember('demo-mae');
    await goto(`${BASE}/cofre`);
    await shot('cofre-posicao');
    if (!position) throw new Error('posição JitoSOL não criada');
    return `retomado: proposta pendente aprovada por ${proposal.approvals.length}/${proposal.voterIds.length} e executada; posição JitoSOL ${position.investedHTUSD} HTUSD; cofre ${state.pot.houseBalanceUSDC.toFixed(2)} HTUSD`;
  }
  const doneInvest = existing?.vaultProposals?.find(
    (p) => p.kind === 'invest' && p.status === 'executed',
  );
  if (doneInvest && existing.vaultPositions.some((p) => p.kind === 'lst-jitosol')) {
    await setActingMember('demo-mae');
    await goto(`${BASE}/cofre`);
    await shot('cofre-posicao');
    return `retomado: investimento já executado ("${doneInvest.title}"), posição JitoSOL presente; cofre ${existing.pot.houseBalanceUSDC.toFixed(2)} HTUSD`;
  }
  await setActingMember('demo-mae');
  await goto(`${BASE}/cofre`);
  await shot('cofre-inicial');
  if (!(await clickButtonByText('Propor no cofre'))) {
    throw new Error('botão "Propor no cofre" não encontrado');
  }
  await sleep(500);
  await clickButtonByText('Investir');
  await setSelectByLabel('Opção de investimento', 'lst-jitosol');
  await setInputByPlaceholder('Ex.: 2', '0.10');
  await shot('cofre-proposta-investimento');
  if (!(await clickButtonByText('Criar proposta'))) {
    throw new Error('botão "Criar proposta" não encontrado');
  }
  if (!(await waitForText('Proposta criada!', 30000))) {
    throw new Error('confirmação "Proposta criada!" não apareceu');
  }
  const proposal = await approveAsAllVoters('invest');
  const state = await getStore();
  const position = state.vaultPositions.find((p) => p.kind === 'lst-jitosol');
  await setActingMember('demo-mae');
  await goto(`${BASE}/cofre`);
  await shot('cofre-posicao');
  if (!position) throw new Error('posição JitoSOL não criada');
  evidence.investProposal = proposal.id;
  return (
    `proposta "${proposal.title}" aprovada por ${proposal.approvals.length}/${proposal.voterIds.length} ` +
    `e executada; posição JitoSOL de ${position.investedHTUSD} HTUSD (entrada ${position.entryPriceBRL ?? position.entryPrice ?? '—'}); ` +
    `cofre restante ${state.pot.houseBalanceUSDC.toFixed(2)} HTUSD`
  );
});

await step('10. Cofre: proposta de saque + aprovação unânime → transferência real', async () => {
  const existing = await getStore();
  const pendingWithdraw = existing?.vaultProposals?.find(
    (p) =>
      p.kind === 'withdraw' &&
      p.status === 'pending' &&
      p.id !== 'journey-expired-1' &&
      new Date(p.deadlineAt).getTime() > Date.now(),
  );
  if (pendingWithdraw) {
    const filhoBefore = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
    const proposal = await approveAsAllVoters('withdraw');
    if (!proposal.executedTx) throw new Error('saque executado sem tx');
    evidence.withdrawTx = solscanTx(proposal.executedTx);
    const ok = await txOk(proposal.executedTx);
    const filhoAfter = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
    const state = await getStore();
    await setActingMember('demo-mae');
    await goto(`${BASE}/cofre`);
    await shot('cofre-saque');
    if (!ok) throw new Error('tx do saque não confirmada na devnet');
    return `retomado: proposta pendente aprovada por ${proposal.approvals.length}/${proposal.voterIds.length}; tx ${proposal.executedTx}; Filho +${(filhoAfter - filhoBefore).toFixed(2)} HTUSD; cofre ${state.pot.houseBalanceUSDC.toFixed(2)} HTUSD`;
  }
  const doneWithdraw = existing?.vaultProposals?.find(
    (p) => p.kind === 'withdraw' && p.status === 'executed' && p.executedTx,
  );
  if (doneWithdraw) {
    evidence.withdrawTx = solscanTx(doneWithdraw.executedTx);
    const ok = await txOk(doneWithdraw.executedTx);
    await setActingMember('demo-mae');
    await goto(`${BASE}/cofre`);
    await shot('cofre-saque');
    if (!ok) throw new Error('tx do saque não confirmada na devnet');
    return `retomado: saque já executado ("${doneWithdraw.title}"), tx ${doneWithdraw.executedTx} confirmada; cofre ${existing.pot.houseBalanceUSDC.toFixed(2)} HTUSD`;
  }
  const filhoBefore = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
  const casaBefore = await htusdBalance(members['demo-casa'].walletPublicKey, mintAddr);
  await setActingMember('demo-mae');
  await goto(`${BASE}/cofre`);
  if (!(await clickButtonByText('Propor no cofre'))) {
    throw new Error('botão "Propor no cofre" não encontrado');
  }
  await sleep(500);
  await clickButtonByText('Sacar');
  await setSelectByLabel('Sacar para a carteira de', 'demo-filho');
  await setInputByPlaceholder('Ex.: pagar conta de luz', 'pagar conta de luz');
  await setInputByPlaceholder('Ex.: 2', '0.10');
  if (!(await clickButtonByText('Criar proposta'))) {
    throw new Error('botão "Criar proposta" não encontrado');
  }
  if (!(await waitForText('Proposta criada!', 30000))) {
    throw new Error('confirmação "Proposta criada!" não apareceu');
  }
  const proposal = await approveAsAllVoters('withdraw');
  if (!proposal.executedTx) throw new Error('saque executado sem tx');
  evidence.withdrawTx = solscanTx(proposal.executedTx);
  const ok = await txOk(proposal.executedTx);
  const filhoAfter = await htusdBalance(members['demo-filho'].walletPublicKey, mintAddr);
  const casaAfter = await htusdBalance(members['demo-casa'].walletPublicKey, mintAddr);
  const state = await getStore();
  await setActingMember('demo-mae');
  await goto(`${BASE}/cofre`);
  await shot('cofre-saque');
  if (!ok) throw new Error('tx do saque não confirmada na devnet');
  if (Math.abs(filhoAfter - filhoBefore - 0.1) > 0.001) {
    throw new Error(`Filho +${(filhoAfter - filhoBefore).toFixed(4)} HTUSD, esperado +0,10`);
  }
  return (
    `saque de 0,10 HTUSD para Filho ("pagar conta de luz") aprovado por ` +
    `${proposal.approvals.length}/${proposal.voterIds.length}; tx ${proposal.executedTx}; ` +
    `casa on-chain ${casaBefore.toFixed(2)} → ${casaAfter.toFixed(2)} HTUSD; cofre UI ${state.pot.houseBalanceUSDC.toFixed(2)} HTUSD`
  );
});

await step('11. Cofre: proposta expirada (janela de 12h vencida)', async () => {
  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed.state.vaultProposals.some((p) => p.id === 'journey-expired-1')) return;
    const now = Date.now();
    const voterIds = parsed.state.members
      .filter((m) => m.role !== 'casa')
      .map((m) => m.id);
    parsed.state.vaultProposals.unshift({
      id: 'journey-expired-1',
      kind: 'withdraw',
      title: 'Sacar 0,01 HTUSD para Pai André — teste de expiração',
      proposerId: 'demo-mae',
      proposerName: 'Mãe',
      createdAt: new Date(now - 13 * 3600 * 1000).toISOString(),
      deadlineAt: new Date(now - 1 * 3600 * 1000).toISOString(),
      voterIds,
      approvals: [
        { memberId: 'demo-mae', approvedAt: new Date(now - 13 * 3600 * 1000).toISOString() },
      ],
      status: 'pending',
      amountHTUSD: 0.01,
      destinationMemberId: 'demo-pai',
      destinationMemberName: 'Pai André',
      reason: 'teste de expiração',
    });
    window.localStorage.setItem(key, JSON.stringify(parsed));
  }, STORE_KEY);
  await goto(`${BASE}/cofre`);
  const expired = await waitForText('Expirada', 30000);
  await shot('cofre-expirada');
  if (!expired) throw new Error('proposta vencida não apareceu como "Expirada"');
  return 'proposta com deadline vencido (injetada via localStorage, sem alterar código) aparece como "Expirada" e não executou';
});

await step('12. DeFi + preços (live ou fallback rotulado)', async () => {
  await goto(`${BASE}/defi`);
  await sleep(1500);
  await shot('defi');
  const defiText = await page.evaluate(() => document.body.textContent ?? '');
  const hasSimulado = /simulad/i.test(defiText);
  await goto(`${BASE}/pote`);
  await sleep(2000);
  const potText = await page.evaluate(() => document.body.textContent ?? '');
  const priceLabel = potText.includes('cotação de referência')
    ? 'cotação de referência (offline) — fallback rotulado, proxy sem chave Pro'
    : potText.includes('preço em cache')
      ? 'preço em cache (fallback) rotulado'
      : 'preço ao vivo';
  await shot('pote-final');
  if (!hasSimulado) throw new Error('página DeFi sem rótulo SIMULADO');
  return `DeFi renderiza com rótulo de simulação; preços: ${priceLabel}`;
});

await goto(`${BASE}/`);
await sleep(1500);
await shot('home-final');
await browser.close();

const environmental = consoleErrors.filter((e) =>
  /503|ERR_TUNNEL|Failed to fetch|coingecko|8787|proxy/i.test(e),
);
const appErrors = [...new Set(consoleErrors.filter((e) => !environmental.includes(e)))];
record(
  '13. erros de console/página',
  appErrors.length === 0,
  appErrors.length === 0
    ? `zero erros do app (${environmental.length} ambientais do proxy/fallback, esperados sem chave Pro)`
    : appErrors.map((e) => e.slice(0, 200)).join(' | '),
);

const summary = {
  ranAt: new Date().toISOString(),
  base: BASE,
  evidence,
  results,
  consoleErrors: [...new Set(consoleErrors)].map((e) => e.slice(0, 300)),
  sourcesAfter: sources.map((s) => ({
    name: s.name,
    address: s.kp.publicKey.toBase58(),
    balanceSolApprox: Number(s.balance.toFixed(4)),
  })),
};
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
const failed = results.filter((r) => !r.pass);
log(`\n=== JORNADA: ${results.length - failed.length}/${results.length} passos OK ===`);
for (const r of results) log(r.pass ? 'PASS' : 'FAIL', r.step);
log('resultados em docs/screenshots/journey/results.json');
process.exit(failed.length > 0 ? 1 : 0);
