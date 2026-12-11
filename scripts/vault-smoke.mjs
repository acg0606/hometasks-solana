// Smoke test do Cofre da Casa — fluxo real de ponta a ponta na devnet.
// Uso: relay da devnet + dev server com o relay (o Chrome sandboxed desta
//   VM não alcança a internet direto — ver scripts/devnet-relay.mjs):
//   node scripts/devnet-relay.mjs 8899          # terminal 1
//   VITE_SOLANA_RPC_URL=http://127.0.0.1:8899 npm run dev   # terminal 2
//   node scripts/vault-smoke.mjs [http://localhost:5173/hometasks-solana]
// Usa o Chrome da imagem via puppeteer-core (mesmo padrão de
// scripts/shots.mjs). Passos:
//   0. Confere que o navegador alcança o relay da devnet (falha rápida
//      com mensagem clara se o relay não estiver no ar).
//   1. Carrega a família de exemplo e pede airdrop de SOL para a Mãe.
//   2. Deposita R$ 100 no pote (mint HTUSD real na devnet).
//   3. Aprova a tarefa demo-t3 (pagamento 90/10 real) → cofre fica com 0,22 HTUSD.
//   4. Cria proposta de saque de 0,10 HTUSD para o Filho ("pagar conta de luz"),
//      aprova como Pai, Filha e Filho → saque REAL na devnet, com Solscan.
//   5. Cria proposta de investimento (JitoSOL, 0,05 HTUSD), aprova
//      por todos → posição criada, saldo do cofre cai.
//   6. Injeta uma proposta com janela vencida via localStorage e confere
//      que aparece como "Expirada".
//   7. Salva docs/screenshots/07-cofre.png e lista erros de console/página.
// Sai com código 1 se qualquer passo falhar. Nada aqui é commitado.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:5173/hometasks-solana').replace(/\/$/, '');
const DOMAINS_FILE =
  '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const DOMAINS_SHA =
  '8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6';
const OUT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'docs',
  'screenshots',
);
fs.mkdirSync(OUT, { recursive: true });

const REDIRECT_FILE = '/tmp/hometasks-vault-redirect.html';
const STORE_KEY = 'hometasks-solana-v1';
const failures = [];

function log(...args) {
  console.log('[vault-smoke]', ...args);
}
function fail(step, detail) {
  failures.push(`${step}: ${detail}`);
  log('FALHOU', step, '-', detail);
}

const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--allow-file-access-from-files',
    `--hatch-webgl-allowed-domains-file=${DOMAINS_FILE}`,
    `--hatch-webgl-allowed-domains-sha256=${DOMAINS_SHA}`,
  ],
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

function writeRedirect(target) {
  fs.writeFileSync(
    REDIRECT_FILE,
    `<!doctype html><meta http-equiv="refresh" content="0; url=${target}"><p>redirecting</p>`,
  );
}

async function goto(url) {
  writeRedirect(url);
  await page.goto(`file://${REDIRECT_FILE}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForFunction(
    () => document.getElementById('root')?.children.length > 0,
    { timeout: 30000 },
  );
  await new Promise((r) => setTimeout(r, 2000));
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
  return page.evaluate(
    ({ text, exact }) => {
      const btns = [...document.querySelectorAll('button')];
      const btn = btns.find((b) => {
        const t = (b.textContent ?? '').trim();
        return exact ? t === text : t.includes(text);
      });
      if (!btn) return false;
      btn.click();
      return true;
    },
    { text, exact },
  );
}

async function setNativeValue(elHandle, value, eventName) {
  // O ElementHandle vai como argumento direto (não dentro de objeto):
  // dentro de objeto ele seria serializado como {} e o setter nativo
  // falharia com "Illegal invocation".
  await page.evaluate(
    (el, value, eventName) => {
      const proto =
        el.tagName === 'SELECT'
          ? HTMLSelectElement.prototype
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
    const labels = [...document.querySelectorAll('label')];
    const label = labels.find((l) => l.textContent?.includes(labelText));
    return label?.querySelector('select') ?? null;
  }, labelText);
  const el = handle.asElement();
  if (!el) return false;
  await setNativeValue(el, value, 'change');
  return true;
}

async function setInputByPlaceholder(placeholder, value) {
  const handle = await page.evaluateHandle((placeholder) => {
    const inputs = [...document.querySelectorAll('input')];
    return inputs.find((i) => i.placeholder === placeholder) ?? null;
  }, placeholder);
  const el = handle.asElement();
  if (!el) return false;
  await setNativeValue(el, value, 'input');
  return true;
}

async function getStore() {
  return page.evaluate((key) => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw).state ?? null;
    } catch {
      return null;
    }
  }, STORE_KEY);
}

async function waitForStore(predicate, timeout = 120000, label = 'estado') {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await getStore();
    if (state && predicate(state)) return state;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`tempo esgotado aguardando ${label}`);
}

async function setActingMember(memberId) {
  await page.evaluate(
    ({ key, memberId }) => {
      try {
        window.localStorage.setItem(key, memberId);
      } catch {
        // ignora
      }
    },
    { key: 'hometasks-solana-acting-member', memberId },
  );
}

// --- Passo 0: o navegador alcança o relay da devnet? ----------------------
await goto(`${BASE}/`);
const relayOk = await page.evaluate(async () => {
  try {
    const res = await fetch('http://127.0.0.1:8899/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
    });
    const data = await res.json();
    return data?.result === 'ok';
  } catch {
    return false;
  }
});
if (relayOk) {
  log('ok relay da devnet alcançável pelo navegador (getHealth ok)');
} else {
  fail(
    'relay devnet',
    'navegador não alcança http://127.0.0.1:8899 — suba o relay (node scripts/devnet-relay.mjs 8899) e o dev server com VITE_SOLANA_RPC_URL=http://127.0.0.1:8899',
  );
}

// --- Passo 1: família de exemplo + faucet (o airdrop do RPC está fechado) --
// O faucet do RPC da devnet está fechado (HTTP 410), então o botão
// "Airdrop 1 SOL" não existe mais: o caminho principal é o link para
// https://faucet.solana.com no cartão do membro, e a tentativa
// automática do RPC é só um best-effort que mostra a orientação do
// faucet. Este passo confere a nova UI e mede o saldo da Mãe: sem SOL
// de teste, os passos 2-5 (on-chain) ficam bloqueados — financiar a
// carteira via faucet.solana.com (captcha, no navegador) e rodar de novo.
let funded = false;
await goto(`${BASE}/`);
if (await clickButtonByText('Carregar família de exemplo')) {
  await new Promise((r) => setTimeout(r, 1500));
  log('ok família de exemplo');
} else {
  log('família de exemplo já carregada (botão ausente)');
}
await goto(`${BASE}/familia`);
const faucetUi = await page.evaluate(() => {
  const card = [...document.querySelectorAll('article')].find((a) => {
    const h3 = a.querySelector('h3');
    return h3 && h3.textContent?.trim() === 'Mãe';
  });
  if (!card) return { link: false, guidance: false, fallback: false };
  const link = [...card.querySelectorAll('a')].find((a) =>
    a.textContent?.includes('Pedir SOL no faucet'),
  );
  const fallbackBtn = [...card.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('Tentar airdrop automático'),
  );
  if (fallbackBtn) fallbackBtn.click();
  return {
    link: !!link && link.href.includes('faucet.solana.com'),
    guidance: card.textContent?.includes('Pedir SOL no faucet') ?? false,
    fallback: !!fallbackBtn,
  };
});
if (!faucetUi.link || !faucetUi.fallback) {
  fail(
    'faucet Mãe',
    `UI do faucet incompleta no cartão da Mãe (link: ${faucetUi.link}, botão de tentativa automática: ${faucetUi.fallback})`,
  );
} else if (await waitForText('airdrop automático da devnet está fechado', 60000)) {
  log('ok UI do faucet no cartão da Mãe (link + orientação; tentativa automática mostra o erro 410)');
} else {
  fail('faucet Mãe', 'a orientação do faucet não apareceu após a tentativa automática');
}
// Saldo on-chain da Mãe, lido do cartão.
const maeBalance = await page.evaluate(() => {
  const card = [...document.querySelectorAll('article')].find((a) => {
    const h3 = a.querySelector('h3');
    return h3 && h3.textContent?.trim() === 'Mãe';
  });
  const m = card?.textContent?.match(/(\d+[.,]\d{4}) SOL \(teste\)/);
  return m ? Number(m[1].replace(',', '.')) : null;
});
if (maeBalance !== null && maeBalance >= 0.02) {
  funded = true;
  log(`ok Mãe com ${maeBalance} SOL de teste — passos on-chain liberados`);
} else {
  log(
    `BLOQUEADO: Mãe com ${maeBalance ?? 'saldo desconhecido'} SOL de teste — ` +
      'financiar a carteira dela em https://faucet.solana.com (1 SOL) e rodar de novo; ' +
      'os passos on-chain (2-5) serão pulados',
  );
}

// --- Passos 2-5: só com SOL de teste (sem ele, pulados — ver passo 1) -----
if (funded) {
// --- Passo 2: depósito de R$ 100 no pote ------------------------------------
await goto(`${BASE}/pote`);
if (await clickButtonByText('Depositar no pote')) {
  if (await waitForText('Depósito feito!', 180000)) {
    log('ok depósito R$ 100 no pote');
  } else {
    fail('depósito', 'confirmação "Depósito feito!" não apareceu em 180 s');
  }
} else {
  fail('depósito', 'botão "Depositar no pote" não encontrado');
}

// --- Passo 3: aprovar a tarefa demo-t3 (90/10) ------------------------------
await setActingMember('demo-mae');
await goto(`${BASE}/tarefas`);
if (await clickButtonByText('Aprovar e pagar')) {
  try {
    await waitForStore(
      (s) =>
        s.tasks.find((t) => t.id === 'demo-t3')?.status === 'completed' &&
        Math.abs(s.pot.houseBalanceUSDC - 0.22) < 0.001,
      180000,
      'tarefa demo-t3 concluída e cofre com 0,22 HTUSD',
    );
    log('ok tarefa demo-t3 aprovada — cofre com 0,22 HTUSD');
  } catch (err) {
    const state = await getStore();
    fail(
      'aprovar tarefa',
      `${err.message} (tarefa: ${state?.tasks.find((t) => t.id === 'demo-t3')?.status}, cofre: ${state?.pot.houseBalanceUSDC})`,
    );
  }
} else {
  fail('aprovar tarefa', 'botão "Aprovar e pagar" não encontrado');
}

// --- Passo 4: proposta de saque 0,10 HTUSD para o Filho ----------------------
await goto(`${BASE}/cofre`);
if (!(await waitForText('0,22 HTUSD', 30000))) {
  log('aviso: saldo 0,22 HTUSD não apareceu no texto do cofre');
}
if (await clickButtonByText('Propor no cofre')) {
  await new Promise((r) => setTimeout(r, 500));
  await clickButtonByText('Sacar');
  await setSelectByLabel('Sacar para a carteira de', 'demo-filho');
  await setInputByPlaceholder('Ex.: pagar conta de luz', 'pagar conta de luz');
  await setInputByPlaceholder('Ex.: 2', '0.10');
  if (await clickButtonByText('Criar proposta')) {
    if (await waitForText('Proposta criada!', 30000)) {
      log('ok proposta de saque criada (0,10 HTUSD → Filho)');
    } else {
      fail('proposta saque', 'confirmação "Proposta criada!" não apareceu');
    }
  } else {
    fail('proposta saque', 'botão "Criar proposta" não encontrado');
  }
} else {
  fail('proposta saque', 'botão "Propor no cofre" não encontrado');
}

// Aprovar como Pai, Filha e Filho (a Mãe, proponente, já aprovou).
for (const memberId of ['demo-pai', 'demo-filha', 'demo-filho']) {
  await setActingMember(memberId);
  await goto(`${BASE}/cofre`);
  const clicked = await clickButtonByText('Aprovar', { exact: true });
  if (!clicked) {
    fail(`aprovar saque (${memberId})`, 'botão "Aprovar" não encontrado');
    break;
  }
  await new Promise((r) => setTimeout(r, 1500));
}
try {
  const state = await waitForStore(
    (s) =>
      s.vaultProposals.some(
        (p) => p.kind === 'withdraw' && p.status === 'executed' && !!p.executedTx,
      ),
    180000,
    'saque executado com tx na devnet',
  );
  const p = state.vaultProposals.find(
    (x) => x.kind === 'withdraw' && x.status === 'executed',
  );
  log(`ok saque executado na devnet — tx ${p?.executedTx} — cofre: ${state.pot.houseBalanceUSDC} HTUSD`);
} catch (err) {
  const state = await getStore();
  const p = state?.vaultProposals.find((x) => x.kind === 'withdraw');
  fail(
    'executar saque',
    `${err.message} (status: ${p?.status}, erro: ${p?.executionError ?? '—'})`,
  );
}

// --- Passo 5: proposta de investimento (staking de SOL, 0,05) ---------------
await setActingMember('demo-mae');
await goto(`${BASE}/cofre`);
if (await clickButtonByText('Propor no cofre')) {
  await new Promise((r) => setTimeout(r, 500));
  await clickButtonByText('Investir');
  await setSelectByLabel('Opção de investimento', 'lst-jitosol');
  await setInputByPlaceholder('Ex.: 2', '0.05');
  if (await clickButtonByText('Criar proposta')) {
    if (await waitForText('Proposta criada!', 30000)) {
      log('ok proposta de investimento criada (JitoSOL, 0,05 HTUSD)');
    } else {
      fail('proposta investimento', 'confirmação "Proposta criada!" não apareceu');
    }
  } else {
    fail('proposta investimento', 'botão "Criar proposta" não encontrado');
  }
} else {
  fail('proposta investimento', 'botão "Propor no cofre" não encontrado');
}
for (const memberId of ['demo-pai', 'demo-filha', 'demo-filho']) {
  await setActingMember(memberId);
  await goto(`${BASE}/cofre`);
  const clicked = await clickButtonByText('Aprovar', { exact: true });
  if (!clicked) {
    fail(`aprovar investimento (${memberId})`, 'botão "Aprovar" não encontrado');
    break;
  }
  await new Promise((r) => setTimeout(r, 1500));
}
try {
  const state = await waitForStore(
    (s) =>
      s.vaultPositions.some((pos) => pos.kind === 'lst-jitosol') &&
      s.vaultProposals.some((p) => p.kind === 'invest' && p.status === 'executed'),
    60000,
    'posição de JitoSOL criada',
  );
  log(`ok investimento executado — posição de JitoSOL criada — cofre: ${state.pot.houseBalanceUSDC} HTUSD`);
} catch (err) {
  const state = await getStore();
  fail(
    'executar investimento',
    `${err.message} (posições: ${state?.vaultPositions.length ?? 0})`,
  );
}

} else {
  fail(
    'financiamento',
    'carteira da Mãe sem SOL de teste — financiar 1 SOL em https://faucet.solana.com e rodar de novo (passos 2-5 pulados)',
  );
}

// --- Passo 6: proposta expirada (janela vencida, via localStorage) -----------
await page.evaluate((key) => {
  const raw = window.localStorage.getItem(key);
  if (!raw) return;
  const parsed = JSON.parse(raw);
  const now = Date.now();
  parsed.state.vaultProposals.unshift({
    id: 'smoke-expired-1',
    kind: 'withdraw',
    title: 'Sacar 0,01 HTUSD para Pai André — teste de expiração',
    proposerId: 'demo-mae',
    proposerName: 'Mãe',
    createdAt: new Date(now - 13 * 3600 * 1000).toISOString(),
    deadlineAt: new Date(now - 1 * 3600 * 1000).toISOString(),
    voterIds: ['demo-mae', 'demo-pai', 'demo-filha', 'demo-filho'],
    approvals: [{ memberId: 'demo-mae', approvedAt: new Date(now - 13 * 3600 * 1000).toISOString() }],
    status: 'pending',
    amountHTUSD: 0.01,
    destinationMemberId: 'demo-pai',
    destinationMemberName: 'Pai André',
    reason: 'teste de expiração',
  });
  window.localStorage.setItem(key, JSON.stringify(parsed));
}, STORE_KEY);
await goto(`${BASE}/cofre`);
if (await waitForText('Expirada', 30000)) {
  log('ok proposta vencida aparece como "Expirada"');
} else {
  fail('expiração', 'a proposta com janela vencida não apareceu como "Expirada"');
}

// --- Passo 7: captura da tela do cofre --------------------------------------
await page.screenshot({ path: path.join(OUT, '07-cofre.png'), fullPage: true });
log('ok captura 07-cofre.png');

await browser.close();
if (consoleErrors.length > 0) {
  log('ERROS DE CONSOLE/PÁGINA:');
  for (const e of [...new Set(consoleErrors)]) log(' -', String(e).slice(0, 300));
} else {
  log('Sem erros de console/página.');
}
if (failures.length > 0) {
  log(`FALHAS (${failures.length}):`);
  for (const f of failures) log(' -', f);
  process.exit(1);
}
log('SMOKE TEST DO COFRE: TUDO OK');
