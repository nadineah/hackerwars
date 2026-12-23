// Makes a new theme on the test Google Doc from one request, at Subtle and Themed, and measures the parts a theme can
// make stand out by mistake (docs 2026-12-22 investigation): the icon's 64px box over the title, the title shown twice
// or cut off, the toolbar's fields boxed, and every part that blended in before and stands out now. Spends AI money
// (the default designer and illustrator, through the test admin account). Nothing is shared; the test profile only.
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/docs-regress.mjs [--runs 2] [--levels 1,2] [--label name] [--say "request"]
//   (WW_EXT_DIR=dist-other to try another build)
import fs from 'node:fs';
import path from 'node:path';
import { costOf, sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const RUNS = Number(one('runs', '2'));
const LEVELS = one('levels', '1,2').split(',').map(Number);
const SAY = one('say', 'Cozy fantasy writing aesthetic.');
const LABEL = one('label', 'docs-regress');
// (--site: another page than the test Doc; the Docs-only measures then just read false)
const DOC = one('site', '') || fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
const HOST = new URL(DOC).hostname;

/** Measured in the page: the three spots, and the parts that blended in before the theme and stand out now. */
const MEASURE = `(() => {
  const parse = (c) => { const m = c && c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,\\/]+/).map(Number); return { r, g, b, a }; };
  const near = (x, y) => x && y && Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b) < 12;
  const ground = (el) => { for (let n = el.parentElement; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  const solid = (el) => { const c = parse(getComputedStyle(el).backgroundColor); return !!c && c.a > 0.5; };
  const textShows = (el) => { const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false; const f = parse(cs.getPropertyValue('-webkit-text-fill-color')) || parse(cs.color); const gr = ground(el); return !!f && f.a > 0.4 && Math.abs(f.r - gr.r) + Math.abs(f.g - gr.g) + Math.abs(f.b - gr.b) > 60; };
  const overlaps = (a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top; };
  const brand = document.querySelector('#docs-branding-container');
  const field = document.querySelector('input.docs-title-input');
  const label = document.querySelector('.docs-title-input-label-inner');
  const file = document.querySelector('#docs-file-menu');
  const boxed = [...document.querySelectorAll('input.docs-omnibox-input, input.goog-toolbar-combo-button-input')].filter((el) => solid(el) && !near(parse(getComputedStyle(el).backgroundColor), ground(el))).map((el) => el.className.split(' ')[0]);
  // every part that blended in before (the theme's own styles off for a moment) and stands out now
  const ours = [...document.querySelectorAll('style[data-whimsyweb]')];
  const parts = [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.width * r.height < innerWidth * innerHeight * 0.05; }).slice(0, 4000);
  const look = (el) => { const c = parse(getComputedStyle(el).backgroundColor); return { see: !c || c.a <= 0.5, blends: !c || c.a <= 0.5 || near(c, ground(el)), hidden: el instanceof HTMLInputElement && !!el.value && !textShows(el) }; };
  ours.forEach((s) => (s.disabled = true));
  const before = parts.map(look);
  ours.forEach((s) => (s.disabled = false));
  const standOut = [];
  parts.forEach((el, i) => { const a = look(el), b = before[i]; if ((b.blends && !a.blends) || (b.see && !a.see && [...document.querySelectorAll('input, a, [role=menuitem]')].some((o) => o !== el && !el.contains(o) && !o.contains(el) && overlaps(el, o))) || (b.hidden && !a.hidden)) standOut.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList.length ? '.' + el.classList[0] : '')); });
  return JSON.stringify({
    iconBox: !!brand && solid(brand) && ((field && overlaps(brand, field)) || (file && overlaps(brand, file))),
    titleTwice: !!field && !!label && textShows(field) && textShows(label),
    titleCut: (!!field && textShows(field) && field.scrollWidth > field.clientWidth + 1) || (!!label && textShows(label) && [label, label.parentElement].some((e) => e && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)),
    boxed,
    standOut: [...new Set(standOut)],
    // parts now laid out against another box than without the theme, and moved or resized by it (any site)
    reanchored: (() => { const ps = [...document.querySelectorAll('body *')].filter((e) => { const p = getComputedStyle(e).position; const q = e.getBoundingClientRect(); return (p === 'absolute' || p === 'fixed') && q.width >= 24 && q.height >= 24; }).slice(0, 400); const geo = () => ps.map((e) => { const q = e.getBoundingClientRect(); return [e.offsetParent, q.left, q.top, q.width, q.height]; }); ours.forEach((x) => (x.disabled = true)); const a = geo(); ours.forEach((x) => (x.disabled = false)); const b = geo(); return ps.filter((e, i) => a[i][0] !== b[i][0] && Math.abs(a[i][1] - b[i][1]) + Math.abs(a[i][2] - b[i][2]) + Math.abs(a[i][3] - b[i][3]) + Math.abs(a[i][4] - b[i][4]) > 8).map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList.length ? '.' + e.classList[0] : '')); })(),
    wider: document.documentElement.scrollWidth - innerWidth,
  });
})()`;

const rows = [];
// --remeasure <label>: no AI; each saved theme.css of those runs applied again and measured as it is measured now
const AGAIN = one('remeasure', '');
if (AGAIN) {
  const f = await start({ label: `remeasure-${AGAIN}` });
  try {
    for (const d of fs.readdirSync(path.join('bench-out', 'flows')).filter((x) => x.includes(`-${AGAIN}-L`)).sort()) {
      const css = fs.readFileSync(path.join('bench-out', 'flows', d, 'theme.css'), 'utf8');
      await f.panel.run(`chrome.storage.local.set({ 'site:${HOST}': [${JSON.stringify({ id: 'again', host: HOST, scope: 'site', name: d, prompt: '', css, ops: [], enabled: true, createdAt: 1, updatedAt: 1 })}] }).then(() => 'ok')`);
      await f.go(DOC, 8000);
      const row = { run: d, ...JSON.parse(await f.page.run(MEASURE)) };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    await f.close();
  }
  fs.writeFileSync(path.join('bench-out', 'flows', `${AGAIN}-remeasured.json`), JSON.stringify(rows, null, 1));
  process.exit(0);
}
for (const level of LEVELS) {
  for (let run = 1; run <= RUNS; run++) {
    const f = await start({ designer: 'gemini-helium', artist: 'gpt-6.2-sol', label: `${LABEL}-L${level}-${run}` });
    try {
      await f.panel.run(`localStorage.setItem('ww.levelSince', '2'); localStorage.setItem('ww.level', '${level}')`);
      await f.go(DOC, 8000);
      await f.reopenPanel();
      await sleep(1500);
      if (!(await f.type(SAY))) throw new Error('the request could not be sent');
      const done = await f.waitDone();
      await sleep(4000);
      const m = JSON.parse(await f.page.run(MEASURE));
      const cost = Math.round(costOf(await f.transcript()).usd * 10000) / 10000;
      const made = await f.stored(`(all) => (all['site:${HOST}'] || []).map((d) => ({ name: d.name, level: d.level, css: d.css }))`);
      fs.writeFileSync(path.join(f.out, 'theme.css'), made[0]?.css ?? '');
      const shot = await f.page.cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1440, height: 130, scale: 1 } });
      fs.writeFileSync(path.join(f.out, 'header.png'), Buffer.from(shot.result.data, 'base64'));
      const row = { level, run, seconds: Math.round(done.seconds), cost, name: made[0]?.name, ...m, out: f.out };
      rows.push(row);
      console.log(JSON.stringify(row));
    } catch (e) {
      console.log(JSON.stringify({ level, run, error: e.message }));
      rows.push({ level, run, error: e.message });
    } finally {
      await f.close();
    }
  }
}
const sum = path.join('bench-out', 'flows', `${LABEL}-summary.json`);
fs.writeFileSync(sum, JSON.stringify(rows, null, 1));
console.log('summary:', path.resolve(sum));
