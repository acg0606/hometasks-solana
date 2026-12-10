import puppeteer from 'puppeteer-core';
const mode = process.argv[2] ?? 'direct';
const args = ['--no-sandbox','--disable-dev-shm-usage',
  '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
  '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6'];
if (mode === 'proxy') args.push('--proxy-server=http://198.19.0.1:3128');
if (mode === 'noproxy') args.push('--no-proxy-server');
const browser = await puppeteer.launch({ executablePath: '/opt/meta-chromium/chrome', headless: true, args });
const page = await browser.newPage();
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0,70), r.failure()?.errorText));
for (const url of ['https://example.com', 'https://api.coingecko.com/api/v3/ping']) {
  const r = await page.evaluate(async (u) => {
    try { const res = await fetch(u, { signal: AbortSignal.timeout(15000) }); return 'HTTP ' + res.status; }
    catch (e) { return 'ERR ' + String(e).slice(0,80); }
  }, url);
  console.log(mode, url, '->', r);
}
await browser.close();
