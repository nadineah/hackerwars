// What a Docs theme costs in the REAL extension, its script included: the test document with no theme, with the built
// theme, and (--against <folder>) with another design as its maker's extension saved it. Each is put on, the page is
// opened afresh, and three things are measured several times: doing nothing (what its animations and its script cost at
// rest), typing (44 characters, 40 ms apart) and scrolling (12 wheel turns). The main thread's work and the frames
// drawn are read from Chrome. What is typed stays in the test document (refill it after with docs-fill.mjs).
//   node website-design-themes/_tools/docs-ext-perf.mjs <theme id part> [--against <folder>] [--rounds 3]
import fs from 'node:fs';
import path from 'node:path';
import { asInstalled, asMade, onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const ROUNDS = Number(opt('--rounds', 3));
const theme = asInstalled(args[0]);
const other = opt('--against', '') ? asMade(opt('--against'), 'the design as first made') : null;
const modes = [['no theme', false], [`${theme.meta.title} (new)`, theme], ...(other ? [[other.id, other]] : [])];
const t = await onDocument(theme, 'perf', { theme: false });
const { page } = t;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const metrics = async () => Object.fromEntries(((await page.cmd('Performance.getMetrics')).result?.metrics ?? []).map((m) => [m.name, m.value]));
/** `frames`: count the frames drawn (asking for every frame is work of its own, and makes animations that run off the main thread show up on it: not used for the measurement at rest). */
async function measure(fn, frames = true) {
  if (frames) await page.run(`(() => { window.__frames = 0; window.__run = true; const tick = () => { if (!window.__run) return; window.__frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  const m0 = await metrics();
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  const m1 = await metrics();
  const drawn = frames ? await page.run(`(() => { window.__run = false; return window.__frames; })()`) : 0;
  const d = (k) => Math.round((m1[k] - m0[k]) * 1000);
  return { busy: d('TaskDuration'), script: d('ScriptDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration'), fps: frames ? Math.round((drawn / ms) * 1000) : 0, ms };
}
const typeBurst = async () => {
  for (const ch of 'the quick brown fox jumps over the lazy dog ') {
    await page.cmd('Input.insertText', { text: ch });
    await sleep(40);
  }
};
const scroll = async () => {
  for (let i = 0; i < 12; i++) {
    await t.wheel(i < 6 ? 220 : -220, 700, 500);
    await sleep(60);
  }
  await sleep(300);
};
const KINDS = [['rest', 'at rest, 4 seconds', () => sleep(4000), 4], ['type', 'typing 44 characters', typeBurst, 44], ['scroll', 'scrolling 12 wheel turns', scroll, 12]];
const results = Object.fromEntries(modes.map(([name]) => [name, { rest: [], type: [], scroll: [], load: [] }]));
try {
  await page.cmd('Performance.enable');
  for (let r = 0; r < ROUNDS; r++) {
    for (const [name, which] of r % 2 ? [...modes].reverse() : modes) {
      await t.setTheme(which);
      const t0 = Date.now();
      await t.f.go(t.doc, 0);
      results[name].load.push(Date.now() - t0);
      await sleep(11000); // (past the page's own settling, and the fireflies' rest after it)
      results[name].rest.push(await measure(KINDS[0][2], false));
      await t.mouse(700, 480);
      await sleep(400);
      await t.key('End', 2);
      await sleep(600);
      results[name].type.push(await measure(typeBurst));
      await sleep(8500); // (the fireflies are at rest again)
      results[name].scroll.push(await measure(scroll));
      console.log(`round ${r + 1}: ${name} measured`);
    }
  }
  console.log(`\nGoogle Docs in the real extension, median of ${ROUNDS} rounds (each on a freshly opened page)`);
  console.log(`  page ready after (ms): ${modes.map(([n]) => `${n}: ${median(results[n].load)}`).join(' | ')}`);
  for (const [kind, label, , n] of KINDS) {
    console.log(`  ${label}`);
    for (const k of ['busy', 'script', 'style', 'layout', 'fps'].filter((x) => kind !== 'rest' || x !== 'fps')) {
      console.log(`    ${k.padEnd(7)}${modes.map(([name]) => `${name.slice(0, 28)}: ${String(median(results[name][kind].map((x) => x[k]))).padStart(5)}`).join('   ')}${k === 'busy' && kind !== 'rest' ? `   (per ${kind === 'type' ? 'key' : 'turn'}: ${modes.map(([name]) => (median(results[name][kind].map((x) => x.busy)) / n).toFixed(1)).join(' / ')} ms)` : ''}`);
    }
  }
  const out = path.join('website-design-themes', 'audit', 'docs');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${theme.id}-ext-perf.json`), JSON.stringify({ id: theme.id, at: new Date().toISOString(), rounds: ROUNDS, results }, null, 1));
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await t.close();
}
