// Typing and scrolling with a Docs theme off and on, on the SAME open page (the trustworthy comparison: between page
// loads Docs' own cost moves more than a theme's), in the real extension with the theme's script. The extension puts
// a theme on and takes it off without a reload. No frame counter runs while measuring (it makes animations that run
// off the main thread show up on it). What is typed stays in the test document (refill it after with docs-fill.mjs).
//   node website-design-themes/_tools/docs-ext-ab.mjs <theme id part> [--rounds 6]
import { onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const ROUNDS = Number(args.includes('--rounds') ? args[args.indexOf('--rounds') + 1] : 6);
const t = await onDocument(args[0], 'ab', { theme: false });
const { page } = t;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const metrics = async () => Object.fromEntries(((await page.cmd('Performance.getMetrics')).result?.metrics ?? []).map((m) => [m.name, m.value]));
async function measure(fn) {
  const a = await metrics();
  await fn();
  const b = await metrics();
  const d = (k) => Math.round((b[k] - a[k]) * 1000);
  return { busy: d('TaskDuration'), script: d('ScriptDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration') };
}
const typeBurst = async () => { for (const ch of 'the quick brown fox jumps over the lazy dog ') { await page.cmd('Input.insertText', { text: ch }); await sleep(40); } };
const scroll = async () => { for (let i = 0; i < 12; i++) { await t.wheel(i < 6 ? 220 : -220, 700, 500); await sleep(60); } await sleep(300); };
const got = { off: { type: [], scroll: [], rest: [] }, on: { type: [], scroll: [], rest: [] } };
try {
  await page.cmd('Performance.enable');
  await t.mouse(700, 480);
  await sleep(400);
  await t.key('End', 2);
  for (let r = 0; r < ROUNDS; r++) {
    for (const mode of r % 2 ? ['on', 'off'] : ['off', 'on']) {
      await t.setTheme(mode === 'on');
      await sleep(mode === 'on' ? 9000 : 3500); // (its script has started and its fireflies are at rest again)
      got[mode].rest.push(await measure(() => sleep(3000)));
      got[mode].type.push(await measure(typeBurst));
      await sleep(8000);
      got[mode].scroll.push(await measure(scroll));
    }
    console.log(`round ${r + 1} of ${ROUNDS}`);
  }
  console.log(`\n${t.meta.title} on the same page, off and on in turn, median of ${ROUNDS} (ms of main-thread work)`);
  for (const [kind, label, n] of [['type', 'typing, per key', 44], ['scroll', 'scrolling, per wheel turn', 12], ['rest', 'at rest, per second', 3]]) {
    const v = (mode, k) => median(got[mode][kind].map((x) => x[k])) / n;
    console.log(`  ${label.padEnd(28)} off ${v('off', 'busy').toFixed(1).padStart(6)}   on ${v('on', 'busy').toFixed(1).padStart(6)}   (of that, style: ${v('off', 'style').toFixed(1)} / ${v('on', 'style').toFixed(1)}; script: ${v('off', 'script').toFixed(1)} / ${v('on', 'script').toFixed(1)})`);
  }
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await t.close();
}
