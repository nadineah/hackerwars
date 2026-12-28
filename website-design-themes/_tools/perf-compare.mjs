// One theme on its live site, theme off against theme on, as a person would feel it (headless Chrome):
//   reload    a fresh page load with the theme put on at the start of the page, as the extension does: time until the
//             page has settled (no changes for 600 ms), largest paint, and the style, layout and script work it took
//   same page one loaded page with the theme's sheet switched off and on in turn: one full restyle, 40 small page
//             changes (as audit-live.mjs) and main-thread work over 3 quiet seconds. The trustworthy numbers.
// Runs alternate off/on so the network and Google's servers affect both the same; the first pair is a warm-up.
// Pinterest and Google Calendar use the hidden checks' own signed-in profile (inject.mjs, SWEEP_PROFILE).
//   node perf-compare.mjs <theme id part> [--runs 5]
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { signedInSite, SWEEP_PROFILE, themeOnLoad, workUrl } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : d);
const RUNS = opt('--runs', 5);
const folders = themeFolders();
const id = [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const meta = JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
const css = asExtension(meta.css);
const signedIn = signedInSite(meta.site);

// at the start of every page: settle tracking and largest paint; and (theme on) the theme (inject.mjs)
const TRACK = `(() => {
  window.__ww = { last: performance.now(), lcp: 0 };
  new MutationObserver(() => { window.__ww.last = performance.now(); }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ww.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
})()`;
const THEME = themeOnLoad(css);

const b = await launch({ headless: true, width: 1440, height: 900, profile: signedInSite(meta.site) ? SWEEP_PROFILE : undefined });
const { page } = b;
await page.send('Performance.enable');
const metrics = async () => Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const work = (a, z) => ({
  style: Math.round((z.RecalcStyleDuration - a.RecalcStyleDuration) * 1000),
  layout: Math.round((z.LayoutDuration - a.LayoutDuration) * 1000),
  script: Math.round((z.ScriptDuration - a.ScriptDuration) * 1000),
  busy: Math.round((z.TaskDuration - a.TaskDuration) * 1000),
});
/** Waits until nothing on the page has changed for `quiet` ms; returns when the last change was (page time). */
async function settled(quiet = 600, max = 20000) {
  const until = Date.now() + max;
  while (Date.now() < until) {
    const s = await page.eval(`({ now: performance.now(), last: window.__ww?.last ?? 0 })`).catch(() => null);
    if (s && s.now - s.last > quiet) return s.last;
    await sleep(100);
  }
  return null;
}

let themeScript = null;
async function setTheme(on) {
  if (themeScript) { await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: themeScript }); themeScript = null; }
  if (on) themeScript = (await page.send('Page.addScriptToEvaluateOnNewDocument', { source: THEME })).identifier;
}
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: TRACK });
await page.scheme(meta.appearance === 'dark');

async function reload() {
  const a = await metrics();
  await page.send('Page.navigate', { url: workUrl(meta) });
  await sleep(500);
  const last = await settled();
  const z = await metrics();
  const lcp = await page.eval('window.__ww.lcp');
  const els = await page.eval('document.getElementsByTagName("*").length');
  const themed = await page.eval('!!document.getElementById("ww-theme")');
  // (counters can restart with a new renderer: then the whole of the new one's count is this load's)
  const w = z.TaskDuration >= a.TaskDuration ? work(a, z) : work({ RecalcStyleDuration: 0, LayoutDuration: 0, ScriptDuration: 0, TaskDuration: 0 }, z);
  return { settle: last && Math.round(last), lcp: Math.round(lcp), elements: els, themed, ...w };
}


const FULL = `(() => {
  const deep = [...document.querySelectorAll('body *')].pop() || document.body;
  const t = [];
  for (let i = 0; i < 9; i++) { const t0 = performance.now(); document.documentElement.style.setProperty('--ww-audit', String(i)); getComputedStyle(deep).color; document.body.offsetHeight; t.push(performance.now() - t0); }
  document.documentElement.style.removeProperty('--ww-audit');
  t.sort((a, b) => a - b); return +t[4].toFixed(1);
})()`;
const CHURN = `(() => {
  const host = document.querySelector('[role="main"], main, #content, body') || document.body;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.textContent = 'x'; host.appendChild(d); getComputedStyle(document.body).color; document.body.offsetHeight; d.remove(); getComputedStyle(document.body).color; }
  return Math.round(performance.now() - t0);
})()`;

const runs = { off: [], on: [] };
const same = { off: [], on: [] };
const SAME = 16;
try {
  for (let r = 0; r <= RUNS; r++) {
    for (const on of r % 2 ? [true, false] : [false, true]) {
      await setTheme(on);
      const load = await reload();
      if (signedIn && load.elements < 500) throw new Error(`Signed out: the page has ${load.elements} elements (Google's sign-in page). Sign in once in the sweep profile (see inject.mjs).`);
      const row = { load };
      if (r > 0) runs[on ? 'on' : 'off'].push(row);
      console.log(`${r ? 'run ' + r : 'warm-up'} ${on ? 'ON ' : 'off'}  load settle ${load.settle}ms lcp ${load.lcp}ms style ${load.style} layout ${load.layout} script ${load.script} busy ${load.busy}ms (${load.elements} el${load.themed ? ', themed' : ''})`);
    }
  }
  // the same page, theme sheet switched on and off in turn: what the theme adds to the site's own work, with the page's
  // state, Google's background work and the debugging connection the same for both (comparing separate loads is too noisy)
  await setTheme(true);
  // a site can now and then hand the hidden browser a near-empty page (Roblox did: 6 elements); measuring that is
  // measuring nothing, so load again until the page is really there
  let sameLoad = await reload();
  for (let tries = 1; sameLoad.elements < 500 && tries < 4; tries++) { await sleep(3000); sameLoad = await reload(); }
  if (sameLoad.elements < 500) throw new Error(`The page for the same-page test has only ${sameLoad.elements} elements: the site did not load`);
  console.log(`same-page test on a page of ${sameLoad.elements} elements`);
  for (let i = 0; i < SAME; i++) {
    for (const on of i % 2 ? [true, false] : [false, true]) {
      await page.eval(`document.getElementById('ww-theme').sheet.disabled = ${!on}; document.body.offsetHeight`);
      await sleep(200);
      const row = { full: await page.eval(FULL), churn: await page.eval(CHURN) };
      if (i < 6) { const a = await metrics(); await sleep(3000); row.idle = work(a, await metrics()); }
      same[on ? 'on' : 'off'].push(row);
    }
  }
} finally {
  await b.close();
}

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const pick = (rows, f) => med(rows.map(f));
const table = [
  ['reload: settled (ms)', (x) => x.load.settle], ['reload: largest paint (ms)', (x) => x.load.lcp],
  ['reload: style work (ms)', (x) => x.load.style], ['reload: layout work (ms)', (x) => x.load.layout],
  ['reload: script work (ms)', (x) => x.load.script], ['reload: main thread busy (ms)', (x) => x.load.busy],
];
const sameTable = [
  ['full restyle (ms)', (x) => x.full], ['40 small changes (ms)', (x) => x.churn], ['idle busy per 3 s (ms)', (x) => x.idle?.busy],
];
console.log(`\n${id} (${meta.site}), median of ${RUNS} runs each`);
const summary = {};
for (const [name, f] of table) {
  const off = pick(runs.off, f), on = pick(runs.on, f);
  summary[name] = { off, on };
  console.log(`  ${name.padEnd(32)} off ${String(off).padStart(6)}   on ${String(on).padStart(6)}   ${off ? 'x' + (on / off).toFixed(2) : ''}`);
}
console.log(`  same page, theme switched on and off ${SAME} times each (the trustworthy comparison)`);
for (const [name, f] of sameTable) {
  const off = med(same.off.map(f).filter((v) => v != null)), on = med(same.on.map(f).filter((v) => v != null));
  summary[name] = { off, on };
  console.log(`  ${name.padEnd(32)} off ${String(off).padStart(6)}   on ${String(on).padStart(6)}   ${off ? 'x' + (on / off).toFixed(2) : ''}`);
}
const out = path.join(import.meta.dirname, '../audit/perf', `${id}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ id, site: meta.site, at: new Date().toISOString(), runs, same, summary }, null, 2) + '\n');
