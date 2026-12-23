// What the page's checks say about each version of a saved chat, as a follow-up turn would hear them: every version is
// applied through the real extension on the test Doc and checked against the version before it (no AI). For the
// Parchment & Sage chat of 2026-12-22 (bench-out/fixtures/parchment, git-ignored: the owner's own theme).
//   node scripts/e2e/replay-checks.mjs [--from 1] [--to 22]
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const DIR = path.join('bench-out', 'fixtures', 'parchment');
const convo = Object.values(JSON.parse(fs.readFileSync(path.join(DIR, 'convo.json'), 'utf8'))).find((c) => c.messages.length > 40);
const arts = JSON.parse(fs.readFileSync(path.join(DIR, 'arts.json'), 'utf8'));
const snaps = [];
const asked = [];
let said = '';
for (const m of convo.messages) {
  if (m.role === 'user') said = m.text;
  if (m.snapshot) (snaps.push(m.snapshot), asked.push(said));
}
// the rules a version added (as the extension reads them: shared/cssRules.ts)
const rules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2].trim() })).filter((r) => r.sel && !r.sel.startsWith('@'));
const added = (a, b) => {
  const had = new Set(rules(a).map((r) => `${r.sel}{${r.body}}`));
  return [...new Set(rules(b).filter((r) => !had.has(`${r.sel}{${r.body}}`)).flatMap((r) => r.sel.split(',').map((s) => s.trim())))];
};

const f = await start({ label: 'replay-checks' });
const out = [];
try {
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  for (const [k, v] of Object.entries(arts)) await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(k)}: ${JSON.stringify(v)} }).then(() => 'ok')`);
  const tab = async () => f.worker.run(`chrome.tabs.query({}).then((ts) => ts.find((t) => /docs\\.google\\.com/.test(t.url || '')).id)`);
  for (let v = Number(one('from', '1')); v <= Number(one('to', String(snaps.length - 1))); v++) {
    const d = { id: 'ps', host: 'docs.google.com', scope: 'site', name: 'Parchment & Sage', prompt: '', css: snaps[v].css, ops: snaps[v].ops ?? [], edits: snaps[v].edits ?? [], enabled: true, createdAt: 1, updatedAt: v };
    await f.panel.run(`chrome.storage.local.set({ 'site:docs.google.com': [${JSON.stringify(d)}] }).then(() => 'ok')`);
    await f.go(doc, 6000);
    // (the first version is a new design: compared with the site; the others with the version before)
    const msg = { type: 'ww:checks', ...(v > 1 ? { before: { id: 'ps', css: snaps[v - 1].css }, changed: added(snaps[v - 1].css, snaps[v].css) } : {}) };
    const t0 = Date.now();
    const report = await f.worker.run(`chrome.tabs.sendMessage(${await tab()}, ${JSON.stringify(msg)})`);
    const ms = Date.now() - t0;
    const lines = String(report).split('\n').filter((l) => /^(Layout moved|Moved or resized|Split control|Still the site's colour|The site's own colours|Parts that blended|See-through boxes|Text shown twice|Text cut off)/.test(l));
    out.push({ v, asked: asked[v], ms, lines });
    console.log(`\nv${v} (${ms} ms) after "${asked[v].slice(0, 70)}"`);
    for (const l of lines) console.log('   ', l.slice(0, 330));
    await sleep(200);
  }
} finally {
  fs.writeFileSync(path.join(f.out, 'replay.json'), JSON.stringify(out, null, 1));
  await f.close();
}
