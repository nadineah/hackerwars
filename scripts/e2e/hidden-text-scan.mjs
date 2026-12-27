// No AI. What the readability pass corrects on text hidden from screen readers (aria-hidden), on several sites: library
// themes and two plain "stress" designs (dark and light backgrounds, no text colours) are applied through the real
// extension. For each page: the corrections on such text, whether the site itself shows each (measured here in a
// simpler way than the extension does, with every style of ours off), whether the same words show twice, and how long
// the pass switched the design off for its measurement (at load and while scrolling).
// An entry "in doubt" is one to look at in the saved crops (design and site side by side).
//   node scripts/e2e/hidden-text-scan.mjs [--only youtube,twitch] [--max 50]
import fs from 'node:fs';
import path from 'node:path';

import { sleep, start } from './flows-lib.mjs';
const argv = process.argv.slice(2);
const one = (n, d) => (argv.includes('--' + n) ? argv[argv.indexOf('--' + n) + 1] : d);

const SITES = {
  wikipedia: 'https://en.wikipedia.org/wiki/Garden',
  youtube: 'https://www.youtube.com/results?search_query=garden+tour',
  youtubehome: 'https://www.youtube.com/',
  twitch: 'https://www.twitch.tv/',
  spotify: 'https://open.spotify.com/',
  roblox: 'https://www.roblox.com/charts',
  pinterest: 'https://www.pinterest.com/',
  calendar: 'https://calendar.google.com/calendar/u/0/r',
};
const stress = (colour) => `html,body,body *:not(img,video,canvas,svg,svg *,iframe){background-color:${colour}!important;background-image:none!important}`;
const seed = (name) => fs.readFileSync(path.join('web', 'seed', 'themes', name + '.css'), 'utf8');
const JOBS = [
  ['wikipedia', 'enchanted-night-themed-wikipedia'],
  ['wikipedia', 'STRESS dark'],
  ['wikipedia', 'STRESS light'],
  ['youtube', 'midnight-black-subtle-youtube'],
  ['youtube', 'hearthside-christmas-ultra-youtube'],
  ['youtube', 'kawaii-dream-bold-youtube'],
  ['youtube', 'STRESS dark'],
  ['youtube', 'STRESS light'],
  ['youtubehome', 'enchanted-night-subtle-youtube'],
  ['youtubehome', 'STRESS dark'],
  ['twitch', 'midnight-black-subtle-twitch'],
  ['twitch', 'enchanted-night-themed-twitch'],
  ['twitch', 'matcha-latte-ultra-twitch'],
  ['twitch', 'STRESS dark'],
  ['twitch', 'STRESS light'],
  ['spotify', 'enchanted-night-ultra-spotify'],
  ['spotify', 'clear-view-bold-spotify'],
  ['spotify', 'matcha-latte-themed-spotify'],
  ['spotify', 'STRESS dark'],
  ['spotify', 'STRESS light'],
  ['roblox', 'enchanted-night-bold-roblox'],
  ['roblox', 'midnight-black-subtle-roblox'],
  ['roblox', 'STRESS dark'],
  ['roblox', 'STRESS light'],
  ['pinterest', 'cloud-nine-themed-pinterest'],
  ['pinterest', 'STRESS dark'],
  ['pinterest', 'STRESS light'],
  ['calendar', 'clear-view-themed-calendar'],
  ['calendar', 'STRESS dark'],
  ['calendar', 'STRESS light'],
];
const only = one('only', '') ? one('only', '').split(',') : null;
const jobs = JOBS.filter((j) => !only || only.includes(j[0])).slice(0, Number(one('max', '500')));

// ---- in the content script's own world: how long the design's styles were off for a measurement
const TIMER = `(() => { if (globalThis.__wwT) return 'had'; const T = (globalThis.__wwT = { spans: [], t0: 0, open: false, closing: false }); const d = Object.getOwnPropertyDescriptor(HTMLStyleElement.prototype, 'disabled'); Object.defineProperty(HTMLStyleElement.prototype, 'disabled', { configurable: true, get: d.get, set(v) { if (v && !T.open) { T.open = true; T.t0 = performance.now(); } if (!v && T.open) T.closing = true; d.set.call(this, v); } }); const o = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'); Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { const v = o.get.call(this); if (T.closing) { T.spans.push(Math.round((performance.now() - T.t0) * 10) / 10); T.open = false; T.closing = false; } return v; } }); return 'set'; })()`;

// ---- in the page: the corrections on text hidden from screen readers
const LOOK = `(() => {
  const ours = [...document.querySelectorAll('style[data-whimsyweb], style#ww-live-style, style[data-ww-contrast], style#ww-contrast-style, style#ww-shared-contrast')];
  const all = [...document.querySelectorAll('[data-ww-fix]')];
  const hid = all.filter((e) => e.closest('[aria-hidden="true"]') && !(e instanceof SVGElement));
  const nums = (c) => (c.match(/[0-9.]+/g) || []).map(Number);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
  const ground = (el) => { for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const b = nums(s.backgroundColor); if (b.length >= 3 && (b.length < 4 || b[3] > 0.5)) return b; } return [255, 255, 255]; };
  const opacity = (el) => { let o = 1; for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return Math.round(o * 100) / 100; };
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/ +/g, ' ').trim();
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '');
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  // the same words, in another element lying over this one
  const wanted = new Set(hid.map(own).filter((t) => t.length >= 2));
  const same = new Map();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const p = n.parentElement; if (!p) continue; const t = own(p); if (wanted.has(t)) same.set(t, (same.get(t) || new Set()).add(p)); }
  const twin = (e) => { const t = own(e); const r = e.getBoundingClientRect(); for (const o of same.get(t) || []) { if (o === e || o.contains(e) || e.contains(o) || !seen(o)) continue; const q = o.getBoundingClientRect(); const iw = Math.min(r.right, q.right) - Math.max(r.left, q.left), ih = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (iw > 0 && ih > 0 && iw * ih >= 0.5 * Math.max(r.width * r.height, q.width * q.height)) return name(o); } return ''; };
  const now = hid.map((e) => ({ name: name(e), text: own(e).slice(0, 30), fix: e.getAttribute('data-ww-fix'), box: box(e), inView: box(e).y >= 0 && box(e).y < innerHeight && box(e).x >= 0 && box(e).x < innerWidth, colourNow: getComputedStyle(e).color, twin: twin(e) }));
  const had = new Set(document.getAnimations());
  ours.forEach((s) => (s.disabled = true));
  void document.documentElement.offsetWidth;
  for (const t of document.getAnimations()) if (t instanceof CSSTransition && !had.has(t)) t.cancel();
  const site = hid.map((e) => { const c = nums(getComputedStyle(e).color); const g = ground(e); return { colour: c.join(','), ground: g ? g.join(',') : 'picture', ratio: g ? ratio(c, g) : null, alpha: c.length > 3 ? c[3] : 1, opacity: opacity(e), seen: seen(e) }; });
  ours.forEach((s) => (s.disabled = false));
  void document.documentElement.offsetWidth;
  for (const t of document.getAnimations()) if (t instanceof CSSTransition && !had.has(t)) t.cancel();
  return { corrections: all.length, onHidden: hid.length, which: now.map((n, i) => ({ ...n, site: site[i] })) };
})()`;

const f = await start({ label: 'hidden-text-scan' });
const rows = [];
const used = new Set();
let world = null;
let mainFrame = '';
await f.page.cmd('Page.enable');
f.page.on((d) => {
  if (d.method !== 'Runtime.executionContextCreated') return;
  const c = d.params.context;
  if (c.auxData?.type !== 'isolated' || !String(c.origin || '').startsWith('chrome-extension://')) return;
  void f.page.cmd('Runtime.evaluate', { contextId: c.id, expression: TIMER, returnByValue: true });
  if (!mainFrame || c.auxData.frameId === mainFrame) world = c;
});
const spans = async () => {
  if (!world) return null;
  const got = await f.page.cmd('Runtime.evaluate', { contextId: world.id, expression: `JSON.stringify(globalThis.__wwT ? globalThis.__wwT.spans : null)`, returnByValue: true });
  try { return JSON.parse(got.result?.result?.value ?? 'null'); } catch { return null; }
};
const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0));
const told = (a) => (a ? `${a.length}x ${sum(a)}ms (longest ${a.length ? Math.round(Math.max(...a)) : 0})` : 'no timer');
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });

try {
  mainFrame = (await f.page.cmd('Page.getFrameTree')).result?.frameTree?.frame?.id ?? '';
  await f.page.cmd('Runtime.enable');
  let n = 0;
  for (const [site, theme] of jobs) {
    n++;
    const url = SITES[site];
    const host = new URL(url).hostname;
    const css = theme === 'STRESS dark' ? stress('#14161c') : theme === 'STRESS light' ? stress('#f4f1ea') : seed(theme);
    const key = 'site:' + host;
    used.add(key);
    await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(key)}: [${JSON.stringify({ id: 'scan', host, scope: 'site', name: theme, prompt: '', css, ops: [], enabled: true, createdAt: 1, updatedAt: Date.now() })}] }).then(() => 'ok')`);
    world = null;
    const at = await f.go(url, 8000);
    await sleep(1500);
    const row = { n, site, theme, at: String(at).slice(0, 80) };
    try {
      const atLoad = await spans();
      row.load = atLoad;
      row.top = await P(LOOK);
      const tag = String(n).padStart(2, '0') + '-' + site + '-' + theme.replace(/ /g, '-');
      const inView = (row.top.which || []).filter((x) => x.inView && x.box.w > 0).slice(0, 4);
      if (inView.length) {
        const clipOf = (b) => ({ x: Math.max(0, b.x - 60), y: Math.max(0, b.y - 30), width: Math.min(520, b.w + 120), height: Math.min(200, b.h + 60), scale: 2 });
        for (let i = 0; i < inView.length; i++) {
          const on = await f.page.cmd('Page.captureScreenshot', { format: 'png', clip: clipOf(inView[i].box) });
          if (on.result?.data) fs.writeFileSync(path.join(f.out, `${tag}-${i}-design.png`), Buffer.from(on.result.data, 'base64'));
        }
        await f.page.run(`document.querySelectorAll('style[data-whimsyweb], style#ww-live-style, style[data-ww-contrast], style#ww-contrast-style, style#ww-shared-contrast').forEach((s) => (s.disabled = true)), 1`);
        await sleep(350);
        for (let i = 0; i < inView.length; i++) {
          const off = await f.page.cmd('Page.captureScreenshot', { format: 'png', clip: clipOf(inView[i].box) });
          if (off.result?.data) fs.writeFileSync(path.join(f.out, `${tag}-${i}-site.png`), Buffer.from(off.result.data, 'base64'));
        }
        await f.page.run(`document.querySelectorAll('style[data-whimsyweb], style#ww-live-style, style[data-ww-contrast], style#ww-contrast-style, style#ww-shared-contrast').forEach((s) => (s.disabled = false)), 1`);
        await sleep(350);
        row.crops = inView.map((x, i) => `${tag}-${i}: ${x.name} "${x.text}"`);
      }
      const shot = await f.page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
      if (shot.result?.data) fs.writeFileSync(path.join(f.out, `${tag}.jpg`), Buffer.from(shot.result.data, 'base64'));
      // scrolling, as a person would with the wheel
      for (let i = 0; i < 6; i++) {
        await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 450, deltaX: 0, deltaY: 800 });
        await sleep(1000);
      }
      await sleep(1500);
      const afterScroll = await spans();
      row.scroll = afterScroll && atLoad ? afterScroll.slice(atLoad.length) : afterScroll;
      row.scrolled = await P(LOOK);
      // the page's checks (they switch the design off themselves: shows the timer works) and what they say
      const tab = await f.worker.run(`chrome.tabs.query({}).then((ts) => (ts.find((t) => (t.url || '').includes(${JSON.stringify(host)})) || {}).id)`);
      const checks = String(await f.worker.run(`chrome.tabs.sendMessage(${tab}, { type: 'ww:checks' }).catch((e) => 'ERROR ' + e.message)`));
      const afterChecks = await spans();
      row.checksOff = afterChecks && afterScroll ? afterChecks.length - afterScroll.length : null;
      row.says = checks.split('\n').filter((l) => /^Readability|shown twice|Text shown/i.test(l)).join(' / ').slice(0, 500);
    } catch (e) {
      row.error = String(e.message || e).slice(0, 200);
    }
    rows.push(row);
    const doubt = (x) => x.twin || !x.site.seen || x.site.opacity < 0.2 || x.site.alpha <= 0.4 || (x.site.ratio !== null && x.site.ratio < 1.5);
    const every = [...(row.top?.which || []), ...(row.scrolled?.which || [])];
    row.doubts = every.filter(doubt);
    console.log(`${String(n).padStart(2)} ${site.padEnd(11)} ${theme.padEnd(36)} fixes ${String(row.top?.corrections ?? '?').padStart(4)} > ${String(row.scrolled?.corrections ?? '?').padStart(4)} | on hidden text ${String(row.top?.onHidden ?? '?').padStart(3)} > ${String(row.scrolled?.onHidden ?? '?').padStart(3)} | in doubt ${row.doubts.length} | design off at load ${told(row.load)}, scrolling ${told(row.scroll)}, checks ${row.checksOff}x${row.error ? ' | ERROR ' + row.error : ''}`);
    if (row.says) console.log('     ' + row.says);
    for (const x of row.doubts.slice(0, 6)) console.log('     in doubt: ' + JSON.stringify({ name: x.name, text: x.text, fix: x.fix, twin: x.twin, site: x.site }));
    fs.writeFileSync(path.join(f.out, 'scan.json'), JSON.stringify(rows, null, 1));
  }
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 800));
} finally {
  for (const key of used) await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(key)}: [] }).then(() => 'ok')`).catch(() => undefined);
  console.log('written:', path.resolve(f.out));
  await f.close();
}
