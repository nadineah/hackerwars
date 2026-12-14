// Which of a theme's rules cost time on its live site (headless Chrome):
//   restyle   each rule is left out in turn and one full restyle of the page is timed (median of 7): the rules whose
//             absence saves the most are the costly ones
//   animated  each animated rule is stopped in turn and the style recalculations over 2 seconds are counted: the ones
//             that make Chrome restyle every frame
//   node audit-rules.mjs <theme id> [--top 12]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, signedInProfile, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { themeFolders } from './audit.mjs';

const csstree = createRequire(path.join(import.meta.dirname, '../../package.json'))('css-tree');
const args = process.argv.slice(2);
const top = Number(args.includes('--top') ? args[args.indexOf('--top') + 1] : 12);
const folders = themeFolders();
const id = [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const meta = JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
const css = asExtension(meta.css);

// the theme's top-level rules, as text (at-rules whole)
const ast = csstree.parse(css, { parseValue: false, parseRulePrelude: false });
const rules = [];
ast.children.forEach((node) => rules.push(csstree.generate(node)));

const profile = ['pinterest', 'calendar'].includes(meta.site) ? signedInProfile() : undefined;
const b = await launch({ headless: true, profile, width: 1440, height: 900 });
const { page } = b;
const FULL = `(() => {
  const deep = [...document.querySelectorAll('body *')].pop() || document.body;
  const times = [];
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now();
    document.documentElement.style.setProperty('--ww-audit', String(Math.random()));
    getComputedStyle(deep).color; document.body.offsetHeight;
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return times[3];
})()`;
const recalcs = async (ms) => {
  const read = async () => (await page.send('Performance.getMetrics')).metrics.find((m) => m.name === 'RecalcStyleCount').value;
  const a = await read(); await sleep(ms); return (await read()) - a;
};
/** All the page's main-thread work over 3 idle seconds, painting included (ms). */
const busy = async () => {
  const read = async () => (await page.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
  const a = await read(); await sleep(3000); return Math.round(((await read()) - a) * 1000);
};
const still = (r) => r.replace(/animation(-name)?\s*:[^;}]*/g, 'animation:none');
try {
  await page.scheme(meta.appearance === 'dark');
  await page.goto(meta.targetUrl, meta.site === 'calendar' ? 12000 : 7000);
  await page.send('Performance.enable');
  const none = await page.eval(FULL);
  await page.css(rules.join('\n'));
  await sleep(1500);
  const all = await page.eval(FULL);
  const allRecalcs = await recalcs(2000);
  console.log(`${id}: ${rules.length} rules; full restyle ${none.toFixed(1)}ms without the theme, ${all.toFixed(1)}ms with it; ${allRecalcs} restyles in 2s idle`);
  const saved = [];
  for (let i = 0; i < rules.length; i++) {
    await page.css(rules.filter((_, j) => j !== i).join('\n'));
    const t = await page.eval(FULL);
    saved.push({ i, ms: all - t });
  }
  saved.sort((a, b) => b.ms - a.ms);
  console.log(`\nRules that cost the most (time saved without them):`);
  for (const s of saved.slice(0, top)) console.log(`  ${s.ms.toFixed(1).padStart(6)}ms  ${rules[s.i].replace(/:where\(:not\(\[data-ww-(player|holds-player)\][^)]*\)\)\)?/g, '').slice(0, 170)}`);
  const animated = rules.map((r, i) => [r, i]).filter(([r]) => /animation(-name)?\s*:\s*(?!none)/.test(r) && !/^@/.test(r));
  if (animated.length && allRecalcs > 20) {
    await page.css(rules.map(still).join('\n'));
    await sleep(500);
    const none = await busy();
    await page.css(rules.join('\n'));
    await sleep(500);
    console.log(`\nAnimations: the page's work over 3 idle seconds is ${await busy()}ms with all of them, ${none}ms with none. Each one alone:`);
    for (const [r, i] of animated) {
      await page.css(rules.map((x, j) => (j === i ? x : still(x))).join('\n'));
      await sleep(500);
      console.log(`  ${String(await busy()).padStart(5)}ms  ${r.replace(/:where\(:not\(\[data-ww-(player|holds-player)\][^)]*\)\)\)?/g, '').slice(0, 150)}`);
    }
  }
} finally {
  await b.close();
  if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
