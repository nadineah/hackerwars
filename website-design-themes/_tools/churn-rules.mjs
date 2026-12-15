// Which of a theme's rules make the site's own small page changes slow (headless Chrome, live site): the theme is put
// on, then 40 small changes are timed with each top-level rule left out in turn, with no theme rules at all (only the
// extension's player marks), and with the whole theme. The rules whose absence saves the most are the costly ones.
//   node churn-rules.mjs <theme id part> [--top 10]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { signedInSite, SWEEP_PROFILE, themeOnLoad } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const csstree = createRequire(path.join(import.meta.dirname, '../../package.json'))('css-tree');
const args = process.argv.slice(2);
const top = Number(args.includes('--top') ? args[args.indexOf('--top') + 1] : 10);
const folders = themeFolders();
const id = [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const meta = JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
const css = asExtension(meta.css);
const rules = [];
csstree.parse(css, { parseValue: false, parseRulePrelude: false }).children.forEach((n) => rules.push(csstree.generate(n)));

const CHURN = `(() => {
  const host = document.querySelector('[role="main"], main, #content, body') || document.body;
  const t0 = performance.now();
  for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.textContent = 'x'; host.appendChild(d); getComputedStyle(document.body).color; document.body.offsetHeight; d.remove(); getComputedStyle(document.body).color; }
  return performance.now() - t0;
})()`;
const setCss = (text) => page.eval(`document.getElementById('ww-theme').textContent = ${JSON.stringify(text)}`);
const time = async () => { const t = []; for (let i = 0; i < 3; i++) t.push(await page.eval(CHURN)); t.sort((a, b) => a - b); return +t[1].toFixed(1); };

const b = await launch({ headless: true, width: 1440, height: 900, profile: signedInSite(meta.site) ? SWEEP_PROFILE : undefined });
const { page } = b;
try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: themeOnLoad(css) });
  await page.scheme(meta.appearance === 'dark');
  await page.goto(meta.targetUrl, /calendar/i.test(meta.site) ? 9000 : 6000);
  const els = await page.eval('document.getElementsByTagName("*").length');
  if (signedInSite(meta.site) && els < 500) throw new Error(`Signed out (${els} elements)`);
  const whole = await time();
  await setCss('');
  const none = await time();
  const costs = [];
  for (let i = 0; i < rules.length; i++) {
    await setCss(rules.filter((_, j) => j !== i).join('\n'));
    costs.push({ i, saves: +(whole - (await time())).toFixed(1), rule: rules[i].replace(/url\("data:[^"]+"\)/g, 'url(…)').slice(0, 160) });
  }
  await setCss(css);
  console.log(`${id}: 40 small changes take ${whole} ms with the theme, ${none} ms with no theme rules (player marks only), ${els} elements`);
  costs.sort((a, b) => b.saves - a.saves);
  for (const c of costs.slice(0, top)) console.log(`  saves ${String(c.saves).padStart(7)} ms  #${c.i}  ${c.rule}`);
} finally {
  await b.close();
}
