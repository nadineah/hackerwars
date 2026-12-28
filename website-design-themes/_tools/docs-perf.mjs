// How a theme feels on Google Docs where it matters: typing and scrolling. One page of the test document, the theme
// switched off and on in turn (the same page each time, as perf-compare's trustworthy test): typing bursts (characters
// typed 40 ms apart, as a quick typist) and wheel scrolling, measuring the main thread's work and the frames drawn.
// What is typed goes at the end of the test document (refill it after with docs-fill.mjs).
//   node docs-perf.mjs <theme id part> [--rounds 4]
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { SWEEP_PROFILE, TEST_DOC } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const ROUNDS = Number(opt('--rounds', 4));
const folders = themeFolders();
const id = [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const css = asExtension(fs.readFileSync(path.join(folders.get(id), 'theme.css'), 'utf8'));

const b = await launch({ headless: true, width: 1440, height: 900, profile: SWEEP_PROFILE });
const { page } = b;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const clickAt = async (x, y) => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  await sleep(400);
};
/** The theme on or off, as the extension puts it on (the last style sheet of the page). */
const theme = (on) => page.eval(`(() => { let s = document.getElementById('ww-theme'); if (!s) { s = document.createElement('style'); s.id = 'ww-theme'; document.documentElement.appendChild(s); } s.textContent = ${on ? JSON.stringify(css) : "''"}; return true; })()`);
/** Main-thread work and frames while `fn` runs (Performance metrics before and after, frames counted by rAF). */
async function measure(fn) {
  await page.eval(`(() => { window.__frames = 0; window.__run = true; const tick = () => { if (!window.__run) return; window.__frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); return true; })()`);
  const m0 = Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  const m1 = Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const frames = await page.eval(`(() => { window.__run = false; return window.__frames; })()`);
  const d = (k) => Math.round((m1[k] - m0[k]) * 1000);
  return { busy: d('TaskDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration'), fps: Math.round((frames / ms) * 1000), ms };
}
const typeBurst = async () => {
  for (const ch of 'the quick brown fox jumps over the lazy dog ') {
    await page.send('Input.insertText', { text: ch });
    await sleep(40);
  }
};
const scroll = async () => {
  for (let i = 0; i < 12; i++) {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: i < 6 ? 220 : -220 });
    await sleep(60);
  }
  await sleep(300);
};
try {
  await page.send('Performance.enable');
  await page.goto(TEST_DOC, 7000);
  const results = { off: { type: [], scroll: [] }, on: { type: [], scroll: [] } };
  for (let r = 0; r < ROUNDS; r++) {
    for (const mode of r % 2 ? ['on', 'off'] : ['off', 'on']) {
      await theme(mode === 'on');
      await sleep(1500);
      // the end of the document, to type there
      await clickAt(700, 480);
      await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35, modifiers: 2 });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35, modifiers: 2 });
      await sleep(600);
      results[mode].type.push(await measure(typeBurst));
      await sleep(800);
      results[mode].scroll.push(await measure(scroll));
    }
  }
  const sum = (mode, kind, k) => median(results[mode][kind].map((x) => x[k]));
  console.log(`\n${id} on Google Docs, median of ${ROUNDS} rounds (same page, theme switched off and on)`);
  for (const [kind, label, n] of [['type', 'typing 44 characters', 44], ['scroll', 'scrolling 12 wheel turns', 12]]) {
    console.log(`  ${label}`);
    for (const k of ['busy', 'style', 'layout', 'fps']) {
      const off = sum('off', kind, k), on = sum('on', kind, k);
      console.log(`    ${k.padEnd(7)} off ${String(off).padStart(6)}  on ${String(on).padStart(6)}  ${k === 'fps' ? '' : `x${(on / Math.max(1, off)).toFixed(2)}`}${k === 'busy' ? `   (${(on / n).toFixed(1)} ms per ${kind === 'type' ? 'key' : 'turn'} with the theme)` : ''}`);
    }
  }
  const out = path.join(import.meta.dirname, '../audit/docs', `${id}-perf.json`);
  fs.writeFileSync(out, JSON.stringify({ id, at: new Date().toISOString(), results }, null, 1));
} finally {
  await b.close();
}
