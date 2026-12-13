// Text contrast on a theme's site, without and with the theme (contrast-check.js), in a clean Chrome with nobody signed in.
//   node contrast.mjs <theme id part> [--urls <url,url,...>] [--dark|--light] [--json <file>]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTheme, loadCollections, themeId, withPictures } from './build.mjs';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const flag = (name) => args.includes(name);
const rules = await import(pathToFileURL(path.join(import.meta.dirname, '.cache/theme-core.mjs')).href);
const CHECK = fs.readFileSync(path.join(import.meta.dirname, 'contrast-check.js'), 'utf8');

let found = null;
for (const c of await loadCollections()) for (const t of c.themes) if (themeId(c, t).includes(args[0])) found ??= [c, t];
if (!found) throw new Error(`No theme matches ${args[0]}`);
const [c, t] = found;
const built = await buildTheme(c, t, rules);
if (!built.report.ok) { console.log('INVALID', JSON.stringify(built.report.errors.slice(0, 6))); process.exit(1); }
const css = asExtension(withPictures(built));
const dark = flag('--dark') ? true : flag('--light') ? false : !!(t.palette ?? c.palette).dark;
const urls = (opt('--urls') ?? t.url).split(',');
const results = [];
for (const url of urls) {
  const b = await launch({ width: 1440, height: 900 });
  try {
    await b.page.scheme(dark);
    await b.page.goto(url, 7000);
    const before = await b.page.eval(CHECK);
    await b.page.css(css);
    await sleep(2500);
    // (a site that reloads itself after the first paint drops the style: put it back before measuring)
    await b.page.css(css);
    // (wait for the theme to take hold: its zoom, when it has one, is the sign)
    const wantZoom = /html{zoom:/.test(built.css);
    for (let i = 0; i < 20; i++) { await sleep(500); if (!wantZoom || (await b.page.eval(`getComputedStyle(document.documentElement).zoom`)) !== '1') break; }
    await sleep(800);
    // (a headless page has no running clock, so colour fades the site starts would hang halfway: end them, as a real screen would)
    await b.page.eval(`document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish())`);
    await sleep(300);
    const after = await b.page.eval(CHECK);
    if (flag('--debug')) console.log('debug', JSON.stringify(await b.page.eval(`[document.getElementById('ww-theme')?.sheet?.cssRules.length, getComputedStyle(document.documentElement).zoom, document.documentElement.getAttribute('style'), [...document.querySelectorAll('style')].filter(s=>/zoom/.test(s.textContent)).length, location.href]`)));
    results.push({ url, before, after });
    console.log(`${themeId(c, t)} ${url}
  before: ${before.checked} texts, median ${before.median}:1, ${before.failing} below AA, ${before.belowAAA} below AAA (${before.skipped} on pictures skipped)
  after (zoom ${after.zoom}):  ${after.checked} texts, median ${after.median}:1, ${after.failing} below AA, ${after.belowAAA} below AAA (${after.skipped} on pictures skipped)`);
    for (const f of after.worst.slice(0, 6)) console.log(`    ${f.got}:1 (needs ${f.need}) "${f.text}" ${f.fg} on ${f.bg} ${f.el}`);
  } finally {
    await b.close();
  }
}
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(results, null, 1));
