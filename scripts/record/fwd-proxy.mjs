// Local forward proxy: bridges Chromium -> egress proxy.
// Chromium's CONNECT through the egress proxy fails with
// ERR_TUNNEL_CONNECTION_FAILED (auth handshake), while curl works.
// This proxy terminates Chromium's unauthenticated CONNECT, re-issues
// it to the egress proxy with Proxy-Authorization, and pipes bytes.
// Same egress, same credentials, no bypass: all traffic still goes
// through the VM's egress proxy.
import net from 'node:net';
import http from 'node:http';

const UPSTREAM_HOST = 'hatch-egress-proxy';
const UPSTREAM_PORT = 3128;
const _m = (process.env.https_proxy ?? process.env.HTTPS_PROXY ?? '').match(/^https?:\/\/([^:]+):([^@]+)@/);
const UP_AUTH = 'Basic ' + Buffer.from(_m ? _m[1] + ':' + _m[2] : '').toString('base64');
const LISTEN_PORT = 8899;

const server = net.createServer((client) => {
  let buf = Buffer.alloc(0);
  let handled = false;
  client.on('data', (chunk) => {
    if (handled) return;
    buf = Buffer.concat([buf, chunk]);
    const end = buf.indexOf('\r\n\r\n');
    if (end === -1) return;
    handled = true;
    const head = buf.slice(0, end).toString('latin1');
    const rest = buf.slice(end + 4);
    const firstLine = head.split('\r\n')[0];
    const m = firstLine.match(/^(\w+)\s+(\S+)\s+HTTP\/[\d.]+/);
    if (!m) { client.destroy(); return; }
    const [, method, target] = m;
    if (method === 'CONNECT') {
      const up = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
        up.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: ${UP_AUTH}\r\nProxy-Connection: keep-alive\r\n\r\n`);
      });
      let upBuf = Buffer.alloc(0);
      let upDone = false;
      const onUpData = (c) => {
        if (upDone) return;
        upBuf = Buffer.concat([upBuf, c]);
        const e = upBuf.indexOf('\r\n\r\n');
        if (e === -1) return;
        upDone = true;
        const respHead = upBuf.slice(0, e).toString('latin1');
        const status = parseInt(respHead.split(' ')[1] ?? '0', 10);
        if (status !== 200) {
          console.log('upstream CONNECT failed:', target, respHead.split('\r\n')[0]);
          client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
          up.destroy();
          return;
        }
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        const leftover = upBuf.slice(e + 4);
        if (leftover.length) client.write(leftover);
        if (rest.length) up.write(rest);
        // Remove this listener BEFORE piping: otherwise every chunk
        // would be written to the client twice (here + via the pipe).
        up.removeListener('data', onUpData);
        up.pipe(client);
        client.pipe(up);
      };
      up.on('data', onUpData);
      up.on('error', (e) => { console.log('upstream err', target, e.message); client.destroy(); });
      client.on('error', () => up.destroy());
    } else {
      // Plain HTTP request with absolute URI: forward as-is to upstream.
      const up = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
        const lines = head.split('\r\n').slice(1).filter((l) => !/^proxy-authorization:/i.test(l));
        up.write(`${firstLine}\r\nProxy-Authorization: ${UP_AUTH}\r\n${lines.join('\r\n')}\r\n\r\n`);
        if (rest.length) up.write(rest);
      });
      up.on('data', (c) => client.write(c));
      up.on('error', (e) => { console.log('upstream http err', target, e.message); client.destroy(); });
      client.on('data', (c) => { try { up.write(c); } catch {} });
      client.on('error', () => up.destroy());
    }
  });
  client.on('error', () => {});
});
server.listen(LISTEN_PORT, '127.0.0.1', () => {
  console.log(`forward proxy listening on 127.0.0.1:${LISTEN_PORT}`);
});
