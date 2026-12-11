// Capturas de tela do app rodando (para README/DEMO.md).
// Uso: npm run dev (em outro terminal) e depois:
//   node scripts/shots.mjs [http://127.0.0.1:5173]
// Usa o Chrome da imagem (/opt/meta-chromium/chrome) via
// puppeteer-core — sem baixar navegador (o download é bloqueado
// por política). O Chrome da imagem bloqueia navegação direta para
// localhost (Local Network Access); por isso cada captura começa
// por um `file://` de redirecionamento, que é um iniciador
// confiável e destrava a navegação. Carrega a família de exemplo,
// visita as 4 telas principais e salva PNGs em docs/screenshots/.
// Também registra erros de console e de página.
// Se o proxy de egresso estiver configurado no ambiente, o script
// tenta autenticar nele para que os preços do CoinGecko apareçam
// ao vivo; sem ele, o app mostra o fallback rotulado (esperado).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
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

const REDIRECT_FILE = '/tmp/hometasks-shots-redirect.html';

function writeRedirect(target) {
  fs.writeFileSync(
    REDIRECT_FILE,
    `<!doctype html><meta http-equiv="refresh" content="0; url=${target}"><p>redirecting</p>`,
  );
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

// Autenticação no proxy de egresso (quando houver), para os preços
// do CoinGecko carregarem ao vivo durante as capturas.
const proxyUrl = process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '';
const proxyMatch = proxyUrl.match(/^https?:\/\/([^:]+):([^@]+)@/);
if (proxyMatch) {
  await page.authenticate({
    username: proxyMatch[1],
    password: proxyMatch[2],
  });
}

async function waitForApp() {
  await page.waitForFunction(
    () => document.getElementById('root')?.children.length > 0,
    { timeout: 30000 },
  );
  await new Promise((r) => setTimeout(r, 2500));
}

async function shot(name, url, setup) {
  // Navegação via file:// (ver o comentário no topo do arquivo).
  writeRedirect(url);
  await page.goto(`file://${REDIRECT_FILE}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await waitForApp();
  if (setup) await setup();
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  console.log('ok', name);
}

// Início: carrega a família de exemplo antes da captura.
await shot('01-home.png', `${BASE}/`, async () => {
  const seedBtn = await page.evaluateHandle(() => {
    const btns = [...document.querySelectorAll('button')];
    return (
      btns.find((b) => /Carregar família de exemplo/i.test(b.textContent)) ??
      null
    );
  });
  const el = seedBtn.asElement();
  if (el) {
    await el.click();
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Espera a cotação ao vivo chegar (a primeira busca no proxy pode
  // demorar alguns segundos); sem isso a captura sai com o fallback.
  await page
    .waitForFunction(
      () =>
        document.body.textContent?.includes('atualizado agora mesmo') ||
        document.body.textContent?.includes('atualizado há'),
      { timeout: 20000 },
    )
    .catch(() => console.log('aviso: preços ao vivo não chegaram a tempo'));
});
await shot('02-tarefas.png', `${BASE}/tarefas`);
await shot('03-pote.png', `${BASE}/pote`);
await shot('04-personagens.png', `${BASE}/personagens`);
await shot('05-defi.png', `${BASE}/defi`);

// Cofre: injeta uma proposta pendente + posição de exemplo no estado
// guardado (só para a captura de documentação — não é dado do app) e
// fotografa a página. O saldo do cofre na captura (5,20 HTUSD) é o
// valor injetado para a foto, não um saldo real da devnet.
await shot('07-cofre.png', `${BASE}/cofre`, async () => {
  await page.evaluate(() => {
    const KEY = 'hometasks-solana-v1';
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const now = Date.now();
    parsed.state.pot = { ...parsed.state.pot, houseBalanceUSDC: 5.2 };
    parsed.state.vaultPositions = [
      {
        id: 'shot-pos-1',
        proposalId: 'shot-vault-1',
        kind: 'lst-jitosol',
        label: 'JitoSOL — liquid staking (Jito)',
        investedHTUSD: 1.5,
        solAmount: 0.026,
        entrySolUSD: 57,
        apy: 0.0538,
        createdAt: new Date(now - 2 * 3600 * 1000).toISOString(),
        simulated: true,
      },
    ];
    parsed.state.vaultProposals = [
      {
        id: 'shot-vault-1',
        kind: 'invest',
        title: 'Investir 2,00 HTUSD em JitoSOL',
        proposerId: 'demo-mae',
        proposerName: 'Mãe',
        createdAt: new Date(now - 3600 * 1000).toISOString(),
        deadlineAt: new Date(now + 11 * 3600 * 1000).toISOString(),
        voterIds: ['demo-mae', 'demo-pai', 'demo-filha', 'demo-filho'],
        approvals: [
          { memberId: 'demo-mae', approvedAt: new Date(now - 3600 * 1000).toISOString() },
          { memberId: 'demo-pai', approvedAt: new Date(now - 1800 * 1000).toISOString() },
        ],
        status: 'pending',
        investmentKind: 'lst-jitosol',
        amountHTUSD: 2,
      },
    ];
    window.localStorage.setItem(KEY, JSON.stringify(parsed));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp();
  await new Promise((r) => setTimeout(r, 800));
});

await browser.close();
if (consoleErrors.length > 0) {
  console.log('ERROS DE CONSOLE/PÁGINA:');
  for (const e of [...new Set(consoleErrors)]) {
    console.log(' -', String(e).slice(0, 300));
  }
} else {
  console.log('Sem erros de console/página.');
}
