// Looks at a theme on its real website, in a clean Chrome with nobody signed in.
//   node shoot.mjs <theme id part> [--url <url>] [--dark|--light] [--scroll <px>] [--out <png>] [--final] [--js "<run before the picture>"] [--wait ms]
//                  [--port <n>] [--hide-ads] [--signed-in]
// --final saves before.png and after.png (2x) into the theme's screenshots folder and runs the click-through check.
// --port: a fixed debugging port (the sweep and speed tests pick random ones in 9400-9900: use one outside that range when
//   they may be running). --hide-ads: takes the site's ads out of both pictures (they spoil a preview; HIDE_ADS below).
// Signed-in sites (Pinterest, Calendar) use the hidden checks' own signed-in profile (inject.mjs SWEEP_PROFILE), never a copy
// of the review window's (Google cancelled that session once): only one Chrome can use it at a time.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTheme, loadCollections, themeDir, themeId, withPictures } from './build.mjs';
import { HIT_GRID, launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { SWEEP_PROFILE, TEST_DOC } from './inject.mjs';

/** Ads, by site: hidden (not removed, so the page lays out as if they were not there). */
const HIDE_ADS = {
  youtube: 'ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-banner-promo-renderer,ytd-statement-banner-renderer,ytd-promoted-sparkles-web-renderer,#masthead-ad,ytd-rich-item-renderer:has(ytd-ad-slot-renderer),ytd-rich-section-renderer:has(ytd-statement-banner-renderer),ytd-player-legacy-desktop-watch-ads-renderer,#player-ads,.ytp-ad-module',
  twitch: '#directory-rectangle,.tw-tower>div:has(#directory-rectangle),[data-test-selector="sda-wrapper"],[data-a-target="video-ad-label"],[aria-label="Advertisement"],[class*="stream-display-ad"],div:has(>[data-a-target="sda-frame"])',
  pinterest: '[data-grid-item]:has([data-test-id*="promoted"],[aria-label*="Promoted"],[title="Promoted"])',
  spotify: '[data-testid="signup-bar"],[data-testid="embedded-ad"],[data-testid="sponsored-ad"]',
  roblox: '#Skyscraper-Abp-Left,#Skyscraper-Abp-Right,.abp,.ad-container',
  calendar: '',
};
/** Pinterest marks promoted pins only in their text ("Sponsored", "Promoted"): hide those grid items too. */
const HIDE_ADS_JS = (site) => `(() => {
  const sel = ${JSON.stringify(HIDE_ADS[site] || '')};
  const st = document.getElementById('ww-shoot-ads') || Object.assign(document.createElement('style'), { id: 'ww-shoot-ads' });
  st.textContent = sel ? sel + '{display:none!important}' : '';
  document.head.append(st);
  let n = 0;
  if (${JSON.stringify(site)} === 'pinterest') for (const g of document.querySelectorAll('[data-grid-item]')) if (/\\b(Sponsored|Promoted)\\b/.test(g.innerText)) { g.style.setProperty('display', 'none', 'important'); n++; }
  // (Twitch notices over a category, "May Contain Labeled Content": the box around the title with its close button)
  if (${JSON.stringify(site)} === 'twitch') for (const h of document.querySelectorAll('p,strong,h2,h3,span')) if (/^May Contain Labeled Content$/.test(h.textContent.trim())) {
    let box = h; while (box.parentElement && !box.querySelector('button')) box = box.parentElement;
    if (box !== document.body) { box.style.setProperty('display', 'none', 'important'); n++; }
  }
  if (${JSON.stringify(site)} === 'youtube') for (const r of document.querySelectorAll('ytd-rich-item-renderer,ytd-compact-video-renderer,yt-lockup-view-model')) if (/\\bSponsored\\b/.test(r.innerText)) { r.style.setProperty('display', 'none', 'important'); n++; }
  return (sel ? document.querySelectorAll(sel).length : 0) + n;
})()`;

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

// (Docs: the test document, never a theme's public address)
const url = opt('--url', t.site === 'docs' && TEST_DOC ? TEST_DOC : t.url);
const dark = flag('--dark') ? true : flag('--light') ? false : !!(t.palette ?? c.palette).dark;
const [w, h] = (opt('--size', '1440x900')).split('x').map(Number);
// Pinterest and Calendar show nothing useful signed out: the hidden checks' own signed-in profile (inject.mjs)
const signedIn = ['pinterest', 'calendar', 'docs'].includes(t.site) || flag('--signed-in');
const profile = signedIn ? SWEEP_PROFILE : undefined;
const b = await launch({ width: w, height: h, profile, ...(opt('--port') ? { port: Number(opt('--port')) } : {}) });
const { page } = b;
// Pinterest shows the account's own picture: hidden in every picture (screenshots are public). Calendar is left as it is
// (the owner, 2026-12-15: the events on it are fine to show); --anon makes it up as before.
const anonFile = { pinterest: 'anon-pinterest.js', docs: 'anon-docs.js', ...(flag('--anon') ? { calendar: 'anon-calendar.js' } : {}) }[t.site];
const anon = anonFile && signedIn ? fs.readFileSync(path.join(import.meta.dirname, anonFile), 'utf8') : null;
const anonymise = async () => {
  if (anon) console.log('anonymised:', JSON.stringify(await page.eval(anon)));
  if (flag('--hide-ads')) console.log('ads hidden:', await page.eval(HIDE_ADS_JS(t.site)));
  // --hide "<selectors>": parts of a signed-in page that are nobody else's business (a YouTube home's subscriptions, the account picture)
  if (opt('--hide')) console.log('hidden:', await page.eval(`(() => { const st = document.getElementById('ww-shoot-hide') || Object.assign(document.createElement('style'), { id: 'ww-shoot-hide' }); st.textContent = ${JSON.stringify(opt('--hide') + '{display:none!important}')}; document.head.append(st); return document.querySelectorAll(${JSON.stringify(opt('--hide'))}).length; })()`));
};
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
  // (the profile is the hidden checks' own, kept: never removed here)
}
