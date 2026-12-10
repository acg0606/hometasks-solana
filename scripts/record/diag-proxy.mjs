import puppeteer from 'puppeteer-core';
const proxy = process.env.https_proxy ?? '';
async function test(name, extraArgs, useAuth) {
  const browser = await puppeteer.launch({
    executablePath: '/opt/meta-chromium/chrome',
    headless: true,
    args: ['--no-sandbox','--disable-dev-shm-usage','--hatch-webgl-allowed-domains-file=/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt','--hatch-webgl-allowed-domains-sha256=8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6', ...extraArgs],
  });
  const page = await browser.newPage();
  if (useAuth) {
    const m = proxy.match(/^https?:\/\/([^:]+):([^@]+)@/);
    if (m) await page.authenticate({ username: m[1], password: m[2] });
  }
  const r = await page.evaluate(async () => {
    try {
      const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=brl', { signal: AbortSignal.timeout(15000) });
      return 'HTTP ' + res.status + ' ' + (await res.text()).slice(0, 80);
    } catch (e) { return 'FETCH-ERR ' + String(e).slice(0,120); }
  });
  console.log(name, '->', r);
  await browser.close();
}
await test('default+auth', [], true);
await test('explicit-proxy-server', [`--proxy-server=${proxy}`], false);
