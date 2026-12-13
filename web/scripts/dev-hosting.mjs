// Development only: stands in for Firebase Hosting on http://localhost:3000, the way webwhimsy.com is put together.
// The static pages in site/dist (the waitlist homepage, privacy, admin...) are served first, with clean URLs;
// everything else goes to the library's Next.js dev server (default port 3001), hot reload included.
// Usage, from web/: npx next dev -p 3001 -H 127.0.0.1   then   node scripts/dev-hosting.mjs
// Not served here: /api/waitlist and the other calls of the separate `server` functions (they 404 locally).
import { createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 3000);
const NEXT_PORT = Number(process.env.NEXT_PORT || 3001);
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };

/** The file Hosting would serve for this path, if any (cleanUrls: /privacy is privacy.html, / is index.html). */
function staticFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p.startsWith('/_next/')) return null; // the dev server's own files, not the copy from the last deploy
  for (const c of p === '/' ? ['index.html'] : [p, `${p}.html`, `${p}/index.html`]) {
    const f = path.join(dist, c);
    if (!f.startsWith(dist + path.sep)) return null;
    try { if (statSync(f).isFile()) return f; } catch { /* try the next */ }
  }
  return null;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = (req.method === 'GET' || req.method === 'HEAD') && staticFile(url.pathname);
  if (file) {
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    return createReadStream(file).pipe(res);
  }
  const up = http.request({ host: '127.0.0.1', port: NEXT_PORT, method: req.method, path: req.url, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end(`The Next.js dev server is not running on port ${NEXT_PORT}.`); });
  req.pipe(up);
});

// hot reload's websocket goes straight through
server.on('upgrade', (req, socket, head) => {
  const up = net.connect(NEXT_PORT, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
});

server.listen(PORT, '127.0.0.1', () => console.log(`Local Hosting ready on http://localhost:${PORT} (site/dist first, then Next.js on ${NEXT_PORT})`));
