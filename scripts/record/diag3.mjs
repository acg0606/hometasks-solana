import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage',
    '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
    '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6',
    '--proxy-server=http://198.19.0.1:3128'],
});
const page = await browser.newPage();
await page.authenticate({ username: 'hatch-runtime', password: '12140d587cea43c09b23589ba5f52704' });
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0,70), r.failure()?.errorText));
for (const url of ['https://example.com', 'https://api.coingecko.com/api/v3/ping', 'https://api.devnet.solana.com']) {
  const r = await page.evaluate(async (u) => {
    try {
      const res = await fetch(u, { method: u.includes('devnet') ? 'POST' : 'GET', headers: {'Content-Type':'application/json'}, body: u.includes('devnet') ? JSON.stringify({jsonrpc:'2.0',id:1,method:'getHealth'}) : undefined, signal: AbortSignal.timeout(20000) });
      return 'HTTP ' + res.status + ' ' + (await res.text()).slice(0, 100);
    } catch (e) { return 'ERR ' + String(e).slice(0,100); }
  }, url);
  console.log(url, '->', r);
}
await browser.close();
