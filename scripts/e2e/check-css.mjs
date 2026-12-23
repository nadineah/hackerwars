// Applies a theme's CSS on a page through the real extension (test profile) and prints what the page's checks say about
// it, as the AI would hear them after a save. No AI.
//   node scripts/e2e/check-css.mjs theme.css [--site URL] [--before earlier.css]   (default site: the test Doc)
import fs from 'node:fs';
import path from 'node:path';
import { start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const SITE = one('site', '') || fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
const HOST = new URL(SITE).hostname;
const css = fs.readFileSync(argv[0], 'utf8');
const before = one('before', '') ? fs.readFileSync(one('before', ''), 'utf8') : '';

const f = await start({ label: 'check-css' });
try {
  await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${HOST}`)}: [${JSON.stringify({ id: 'checked', host: HOST, scope: 'site', name: 'checked', prompt: '', css, ops: [], enabled: true, createdAt: 1, updatedAt: 1 })}] }).then(() => 'ok')`);
  await f.go(SITE, 7000);
  const tab = await f.worker.run(`chrome.tabs.query({}).then((ts) => ts.find((t) => (t.url || '').includes(${JSON.stringify(HOST)})).id)`);
  const t0 = Date.now();
  const report = await f.worker.run(`chrome.tabs.sendMessage(${tab}, ${JSON.stringify({ type: 'ww:checks', ...(before ? { before: { id: 'checked', css: before } } : {}) })})`);
  console.log(`(${Date.now() - t0} ms)\n${report}`);
} finally {
  await f.close();
}
