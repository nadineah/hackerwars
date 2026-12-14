// Looks at a theme on its real website, in a clean Chrome with nobody signed in.
//   node shoot.mjs <theme id part> [--url <url>] [--dark|--light] [--scroll <px>] [--out <png>] [--final] [--js "<run before the picture>"] [--wait ms]
// --final saves before.png and after.png (2x) into the theme's screenshots folder and runs the click-through check.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTheme, loadCollections, themeDir, themeId, withPictures } from './build.mjs';
import { HIT_GRID, launch, signedInProfile, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const flag = (name) => args.includes(name);
const rules = await import(pathToFileURL(path.join(import.meta.dirname, '.cache/theme-core.mjs')).href);

let found = null;
for (const c of await loadCollections()) for (const t of c.themes) if (themeId(c, t).includes(args[0])) found ??= [c, t];
if (!found) throw new Error(`No theme matches ${args[0]}`);
const [c, t] = found;
const built = await buildTheme(c, t, rules);
if (!built.report.ok) { console.log('INVALID', JSON.stringify(built.report.errors.slice(0, 6), null, 1)); process.exit(1); }
const s = built.report.stats;
console.log(themeId(c, t), `${s.bytes}B, drawings ${s.dataUriChars}, pictures ${built.pictures.size}`, built.report.warnings.length ? `warnings: ${[...new Set(built.report.warnings.map((w) => w.code))]}` : '');
// (as the extension applies it: extension.mjs)
const css = asExtension(withPictures(built));

const url = opt('--url', t.url);
const dark = flag('--dark') ? true : flag('--light') ? false : !!(t.palette ?? c.palette).dark;
const [w, h] = (opt('--size', '1440x900')).split('x').map(Number);
// Pinterest and Calendar show nothing useful signed out: a copy of the review window's signed-in profile (cdp.mjs)
const signedIn = ['pinterest', 'calendar'].includes(t.site) || flag('--signed-in');
const profile = signedIn ? signedInProfile() : undefined;
const b = await launch({ width: w, height: h, profile });
const { page } = b;
// a signed-in Calendar shows the account's own events, Pinterest its picture: made up or hidden in every picture (screenshots are public)
const anonFile = { calendar: 'anon-calendar.js', pinterest: 'anon-pinterest.js' }[t.site];
const anon = anonFile && signedIn ? fs.readFileSync(path.join(import.meta.dirname, anonFile), 'utf8') : null;
const anonymise = async () => { if (anon) console.log('anonymised:', JSON.stringify(await page.eval(anon))); };
try {
  await page.scheme(dark);
  await page.goto(url, Number(opt('--wait', 6000)));
  if (t.prepare) await page.eval(t.prepare).catch((e) => console.log('prepare failed:', e.message));
  await anonymise();
  const scroll = Number(opt('--scroll', 0));
  if (scroll) { await page.wheel(scroll); await sleep(1500); }
  const dir = path.join(themeDir(c, t), 'screenshots');
  let before = null;
  if (flag('--final')) {
    await sleep(500);
    before = await page.eval(HIT_GRID);
    await anonymise();
    await page.shot(path.join(dir, 'before.png'), { scale: 2 });
  }
  console.log('rules applied:', await page.css(css));
  await sleep(1800);
  // (a headless page has no running clock, so colour fades the site starts would hang halfway: end them, as a real screen would)
  await page.eval(`document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish())`).catch(() => {});
  await sleep(300);
  if (opt('--js')) { console.log('js:', JSON.stringify(await page.eval(opt('--js')))); await sleep(1200); }
  if (flag('--final')) {
    await anonymise();
    await page.shot(path.join(dir, 'after.png'), { scale: 2 });
    const after = await page.eval(HIT_GRID);
    // a decoration that took clicks would show as the page itself (the element its pseudo-element belongs to) on top of what was there
    const host = /^(HTML|BODY|YTD-APP)\.|^DIV\.(root|rbx-body)\b/;
    const swallowed = after.filter((v, i) => v !== before[i] && host.test(v) && !host.test(before[i])).length;
    console.log(`click-through: ${swallowed} of ${after.length} points are covered by something that takes the click`);
  }
  const out = opt('--out');
  if (out) { await anonymise(); await page.shot(out); }
} finally {
  await b.close();
  if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
