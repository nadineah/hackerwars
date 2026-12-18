// What the REAL extension costs on a theme's site (not the stand-in the other tools use): the test build is loaded in
// Chrome, the theme is installed as a design the way the extension stores one, and page loads and scrolling are
// profiled with it off and on. The extension's own work is added up per function, so each part (finding players,
// pinning player colours, the contrast and pop-up checks, applying the theme) shows what it costs.
// Public sites only (a fresh, signed-out profile). Pictures are left out of the CSS (the extension stores them apart).
//   from the repo root:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs   (and, for readable names, an unminified
//   content.js: see the note at the end of this file)
//   node website-design-themes/_tools/ext-perf.mjs <theme id part> [--runs 3]
//   node website-design-themes/_tools/ext-perf.mjs --run bench-out/live/<run> [--runs 3]   a design the AI made in a live
//     run (scripts/e2e/live.mjs): its CSS as saved at the end of the run, on that run's page
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from '../../scripts/e2e/harness.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const RUNS = Number(args.includes('--runs') ? args[args.indexOf('--runs') + 1] : 3);
/** A live run's design as it was saved at the end: its first full design, then each fix added on top. */
function fromRun(dir) {
  let css = '';
  for (const c of JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'))) {
    for (const part of c.got?.candidates?.[0]?.content?.parts ?? []) {
      const a = part.functionCall?.name === 'submit_design' ? part.functionCall.args : null;
      if (a) css = a.change === 'edit' ? `${css}
${a.css ?? ''}` : String(a.css ?? '');
    }
  }
  return { title: path.basename(dir), targetUrl: JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).url, css };
}
const runDir = args.includes('--run') ? args[args.indexOf('--run') + 1] : '';
const folders = runDir ? new Map() : themeFolders();
const id = runDir ? path.basename(runDir) : [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const meta = runDir ? fromRun(runDir) : JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
// --url <address>: another page of the same site (a design made on a results page, measured on a watch page)
if (args.includes('--url')) meta.targetUrl = args[args.indexOf('--url') + 1];
const host = new URL(meta.targetUrl).host;
const css = meta.css.replace(/url\("?data:image\/[^)"]+"?\)/g, 'none');
const now = Date.now();
// --installed: as a theme installed from the website (the extension leaves those as drawn: no border or player tidying)
const installed = args.includes('--installed')
  ? { community: { themeId: id, versionId: 'v1', version: 1, slug: id, hash: 'perf', creator: 'Web Whimsy Studio', pathScope: { mode: 'all' }, displacedIds: [], origin: 'https://webwhimsy.com', installedAt: now } }
  : {};
const design = { id: 'perf-' + id, host, scope: 'site', name: meta.title, prompt: '', css, ops: [], enabled: true, level: 3, createdAt: now, updatedAt: now, ...installed };

const { page, panel, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: 9351 });
const cmd = page.cmd;
await cmd('Runtime.enable');
await cmd('Performance.enable');
await cmd('Profiler.enable');
await cmd('Profiler.setSamplingInterval', { interval: 250 });
const metrics = async () => Object.fromEntries(((await cmd('Performance.getMetrics')).result?.metrics ?? []).map((m) => [m.name, m.value]));
const setTheme = (on) => panel.run(on ? `chrome.storage.local.set({ ${JSON.stringify(`site:${host}`)}: [${JSON.stringify(design)}] })` : `chrome.storage.local.remove(${JSON.stringify(`site:${host}`)})`);

/** Self time per extension function (ms), from a CPU profile. */
function extensionTime(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const dt = new Map();
  for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000);
  const fn = {}; let total = 0;
  for (const [nodeId, ms] of dt) {
    const n = byId.get(nodeId);
    if (!n || !/^chrome-extension:\/\/.+\/content\.js/.test(n.callFrame.url)) continue;
    const name = n.callFrame.functionName || '(anonymous)';
    fn[name] = (fn[name] ?? 0) + ms; total += ms;
  }
  return { total, fn };
}
/** Extension time with the style and layout work its calls caused (a getComputedStyle inside the extension, and so on). */
function extensionInclusive(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  // booked to the nearest NAMED extension function on the stack (callbacks are anonymous), and the outermost named one
  const ext = (nodeId) => {
    let any = false, named = null, outer = null;
    for (let id = nodeId; id != null; id = parent.get(id)) {
      const n = byId.get(id);
      if (!/content\.js/.test(n.callFrame.url)) continue;
      any = true;
      const f = n.callFrame.functionName;
      if (f && f !== '__name') { named ??= f; outer = f; }
    }
    return any ? `${named ?? '(anonymous)'}  < ${outer ?? 'top level'}` : null;
  };
  const top = {}; let total = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const who = ext(profile.samples[i]);
    if (!who) continue;
    const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    top[who] = (top[who] ?? 0) + ms; total += ms;
  }
  return { total, top };
}

async function measure(on, scroll) {
  await setTheme(on);
  await sleep(400);
  await cmd('Profiler.start');
  const a = await metrics();
  await cmd('Page.navigate', { url: meta.targetUrl });
  await sleep(7000);
  if (scroll) for (let i = 0; i < 8; i++) { await cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: 900 }); await sleep(700); }
  const z = await metrics();
  const { result } = await cmd('Profiler.stop');
  const themed = await page.run(`!!document.querySelector('style[data-whimsyweb]')`).catch(() => null);
  return { themed, busy: Math.round((z.TaskDuration - a.TaskDuration) * 1000), style: Math.round((z.RecalcStyleDuration - a.RecalcStyleDuration) * 1000), script: Math.round((z.ScriptDuration - a.ScriptDuration) * 1000), self: extensionTime(result.profile), incl: extensionInclusive(result.profile) };
}

const rows = { off: [], on: [] };
try {
  await cmd('Page.navigate', { url: meta.targetUrl }); // the first load: cookies and caches, not counted
  await sleep(6000);
  for (let r = 0; r < RUNS; r++) {
    for (const on of r % 2 ? [true, false] : [false, true]) {
      const m = await measure(on, true);
      rows[on ? 'on' : 'off'].push(m);
      console.log(`run ${r + 1} ${on ? 'ON ' : 'off'} themed=${m.themed}  busy ${m.busy} ms  style ${m.style} ms  script ${m.script} ms  extension: own ${Math.round(m.self.total)} ms, with what it caused ${Math.round(m.incl.total)} ms`);
    }
  }
} finally {
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };
  for (const k of ['off', 'on']) {
    if (!rows[k].length) continue;
    console.log(`\n${k}: median busy ${med(rows[k].map((x) => x.busy))} ms, style ${med(rows[k].map((x) => x.style))} ms, extension (with what it caused) ${Math.round(med(rows[k].map((x) => x.incl.total)))} ms  (one load + 8 scrolls)`);
    const sum = {};
    for (const row of rows[k]) for (const [f, ms] of Object.entries(row.incl.top)) sum[f] = (sum[f] ?? 0) + ms / rows[k].length;
    for (const [f, ms] of Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(`   ${ms.toFixed(1).padStart(8)} ms  ${f}`);
  }
  fs.mkdirSync(path.join(import.meta.dirname, '../audit/perf'), { recursive: true });
  fs.writeFileSync(path.join(import.meta.dirname, '../audit/perf', `ext-${id}.json`), JSON.stringify({ id, at: new Date().toISOString(), rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.map(({ self, incl, ...x }) => ({ ...x, top: incl.top }))])) }, null, 2) + '\n');
  await done(0);
}
// An unminified content.js for readable function names (from the repo root, after the test build):
//   node -e "require('esbuild').buildSync({ entryPoints: { content: 'src/content/index.ts' }, outdir: 'dist-e2e', bundle: true,
//     format: 'iife', target: 'chrome120', keepNames: true, define: { 'process.env.NODE_ENV': '\"production\"',
//     __WW_SITE_URL__: '\"http://localhost:3000\"', __WW_ACCOUNT__: '{\"api\":\"\",\"auth\":\"https://\",\"key\":\"\"}', __WW_E2E__: 'true' } })"
