import puppeteer from 'puppeteer-core';
const proxy = process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '';
const m = proxy.match(/^https?:\/\/([^:]+):([^@]+)@/);
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage',
    '--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt',
    '--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6'],
});
const page = await browser.newPage();
if (m) await page.authenticate({ username: m[1], password: m[2] });
page.on('requestfailed', (r) => console.log('REQFAIL', r.url().slice(0,70), r.failure()?.errorText));
for (const url of ['https://example.com', 'https://api.coingecko.com/api/v3/ping', 'https://api.devnet.solana.com']) {
  const r = await page.evaluate(async (u) => {
    try {
      const opts = { signal: AbortSignal.timeout(20000) };
      if (u.includes('devnet')) { opts.method='POST'; opts.headers={'Content-Type':'application/json'}; opts.body=JSON.stringify({jsonrpc:'2.0',id:1,method:'getHealth'}); }
      const res = await fetch(u, opts);
      return 'HTTP ' + res.status + ' ' + (await res.text()).slice(0, 90);
    } catch (e) { return 'ERR ' + String(e).slice(0,80); }
  }, url);
  console.log(url, '->', r);
}
await browser.close();
