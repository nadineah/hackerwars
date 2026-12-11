// A page to look at many live runs at once: for each run of a panel (bench-out/live/panel-*.json) its after picture,
// what it was asked, by which model, and what it cost. Opens in any browser; nothing is sent anywhere.
//   node scripts/e2e/live-gallery.mjs <name> panel-a.json [panel-b.json …]     -> bench-out/live/gallery-<name>.html (+ .png)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [name, ...files] = process.argv.slice(2);
if (!name || !files.length) {
  console.log('Usage: node scripts/e2e/live-gallery.mjs <name> <panel.json> [...]');
  process.exit(2);
}
const base = path.resolve('bench-out/live');
const panels = files.map((f) => JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// one row per prompt and site; one column per panel (model)
const keys = [...new Set(panels.flat().map((r) => `${r.prompt}|${r.site}`))];
const cell = (r) => {
  if (!r) return '<td></td>';
  const rel = path.relative(base, path.resolve(r.dir)).split(path.sep).join('/');
  return `<td><a href="${esc(rel)}/after-1.jpg"><img src="${esc(rel)}/after-1-small.jpg" loading="lazy"></a><p><b>${esc(r.designer)}</b>${r.reviewer && r.reviewer !== 'off' ? ` + ${esc(r.reviewer)}` : ''} · $${r.usd.toFixed(3)} · ${r.requests} requests · ${Math.round(r.seconds)}s</p></td>`;
};
const rows = keys.map((k) => `<tr><th>${esc(k.split('|')[1])}<br><span>${esc(k.split('|')[0])}</span></th>${panels.map((p) => cell(p.find((r) => `${r.prompt}|${r.site}` === k))).join('')}</tr>`).join('\n');
const sums = panels.map((p) => `<td><b>${esc(p[0]?.designer ?? '')}</b>${p[0]?.reviewer && p[0].reviewer !== 'off' ? ` + ${esc(p[0].reviewer)}` : ''}: ${p.length} designs, $${(p.reduce((n, r) => n + r.usd, 0) / Math.max(1, p.length)).toFixed(3)} each, ${Math.round(p.reduce((n, r) => n + r.seconds, 0) / Math.max(1, p.length))}s each</td>`).join('');
const html = `<!doctype html><meta charset="utf-8"><title>Live runs: ${esc(name)}</title><style>
body{font:14px/1.4 system-ui,sans-serif;margin:16px;background:#f4f4f2;color:#222}
table{border-collapse:collapse}td,th{padding:6px;vertical-align:top}th{text-align:left;width:110px}th span{font-weight:400;color:#666}
img{width:${panels.length > 2 ? 520 : 640}px;display:block;border:1px solid #ccc}p{margin:4px 0 10px}
</style><h1>Live runs: ${esc(name)}</h1><p>Click a picture for the full-size one. Costs are the extension's estimates.</p>
<table><tr><th></th>${sums}</tr>
${rows}</table>`;
const out = path.join(base, `gallery-${name}.html`);
fs.writeFileSync(out, html);
console.log('written:', out);
// a picture of the page too (a headless browser, if there is one)
const BROWSER = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
if (BROWSER) {
  const w = 130 + panels.length * (panels.length > 2 ? 536 : 656);
  const h = 120 + keys.length * ((panels.length > 2 ? 328 : 404) + 46);
  const png = out.replace(/\.html$/, '.png');
  spawnSync(BROWSER, ['--headless=new', '--disable-gpu', `--screenshot=${png}`, `--window-size=${w},${h}`, '--hide-scrollbars', `file:///${out.split(path.sep).join('/')}`], { stdio: 'ignore', timeout: 60000 });
  if (fs.existsSync(png)) console.log('picture:', png);
}
