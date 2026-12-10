import puppeteer from 'puppeteer-core';
const proxy = process.env.https_proxy ?? '';
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage',
    '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
    '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
    `--proxy-server=${proxy}`],
});
const page = await browser.newPage();
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0,80), r.failure()?.errorText));
for (const url of ['https://example.com', 'https://api.coingecko.com/api/v3/ping', 'https://api.devnet.solana.com']) {
  const r = await page.evaluate(async (u) => {
    try { const res = await fetch(u, { method: 'GET', signal: AbortSignal.timeout(15000) }); return 'HTTP ' + res.status; }
    catch (e) { return 'ERR ' + String(e).slice(0,100); }
  }, url);
  console.log(url, '->', r);
}
await browser.close();
