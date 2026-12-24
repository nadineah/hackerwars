// Where an inserted picture lands on different kinds of sites, with no AI. On each site a part of the top bar's row
// is picked (the first link near the top that sits in a row), a design asks for a picture right after it, and the page
// is asked: is the picture beside that part, did the bar keep its height, does it show. Then the same for a picture
// asked for first inside the page's main content. (placement.mjs does this on YouTube with the placements the AI chose.)
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/placement-sites.mjs [url ...]
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const SITES = process.argv.slice(2).length ? process.argv.slice(2) : ['https://en.wikipedia.org/wiki/Cat', 'https://github.com/microsoft/vscode', 'https://www.bbc.com/news', 'https://www.reddit.com/r/aww/', 'https://www.amazon.com/'];
const PEBBLES = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 52"><g id="teal"><ellipse cx="30" cy="30" rx="26" ry="16" fill="#7abfb6"/></g><g id="coral"><ellipse cx="90" cy="28" rx="24" ry="17" fill="#e38d79"/></g><g id="sand"><ellipse cx="150" cy="31" rx="27" ry="15" fill="#d5c3ae"/></g></svg>';
const TOKEN = 'ww-asset-art:5ea91a55b1e5';
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(PEBBLES).toString('base64')}`;

/** In the page: a part of the top bar's row to put a picture after, and the main content, each with a selector. */
const FIND = `JSON.stringify((() => {
  const pathOf = (el) => { const parts = []; for (let e = el; e && e !== document.body; e = e.parentElement) { if (e.id && /^[A-Za-z][\\w-]*$/.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) { parts.unshift('#' + e.id); return parts.join(' > '); } const same = [...e.parentElement.children].filter((c) => c.tagName === e.tagName); parts.unshift(e.tagName.toLowerCase() + (same.length > 1 ? ':nth-of-type(' + (same.indexOf(e) + 1) + ')' : '')); } return 'body > ' + parts.join(' > '); };
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const isRow = (el) => { const cs = getComputedStyle(el); return el.children.length >= 2 && ((/flex/.test(cs.display) && !/column/.test(cs.flexDirection)) || (/grid/.test(cs.display) && cs.gridTemplateColumns.trim().split(/\\s+/).length > 1)); };
  let item = null;
  for (const a of document.querySelectorAll('a[href], button')) {
    const r = a.getBoundingClientRect();
    if (r.top < 0 || r.top > 110 || r.width < 24 || r.height < 12 || r.left > innerWidth * 0.6) continue;
    let e = a;
    while (e.parentElement && e.parentElement !== document.body && !isRow(e.parentElement)) e = e.parentElement;
    if (e.parentElement && e.parentElement !== document.body && isRow(e.parentElement) && e.getBoundingClientRect().top < 120) { item = e; break; }
  }
  let bar = null;
  for (let e = item; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') { bar = e; } }
  const top = bar ?? item?.closest('header, [role="banner"], nav') ?? null;
  const main = document.querySelector('main, [role="main"], #content, article');
  return { item: item ? { sel: pathOf(item), ...box(item) } : null, bar: top ? { sel: pathOf(top), ...box(top), stays: !!bar } : null, main: main ? { sel: pathOf(main), ...box(main) } : null };
})())`;

const measure = (barSel, itemSel) => `JSON.stringify((() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const q = (s) => { try { return s ? document.querySelector(s) : null; } catch { return null; } };
  const acc = document.querySelector('.ww-acc');
  const bar = q(${JSON.stringify(barSel)});
  const item = q(${JSON.stringify(itemSel)});
  if (!acc) return { picture: null, bar: bar ? box(bar) : null };
  const cs = getComputedStyle(acc);
  return { picture: { ...box(acc), position: cs.position, layer: acc.getAttribute('data-ww-layer'), hasSvg: !!acc.querySelector('svg') }, bar: bar ? box(bar) : null, item: item ? box(item) : null };
})())`;

const f = await start({ label: 'placement-sites' });
const rows = [];
const checksOf = (origin) => f.panel.run(`chrome.tabs.query({}).then((tabs) => { const t = tabs.find((x) => (x.url || '').startsWith(${JSON.stringify(origin)})); return t ? chrome.tabs.sendMessage(t.id, { type: 'ww:checks' }) : ''; }).then((r) => String(r || '').split('\\n').filter((l) => /^Picture/.test(l)).join(' | '))`).catch((e) => `(${e.message})`);
try {
  for (const site of SITES) {
    const host = new URL(site).hostname;
    const origin = new URL(site).origin;
    const row = { site: host };
    try {
      await f.go(site, 6000);
      await f.reopenPanel();
      await sleep(1000);
      const found = JSON.parse(await f.page.run(FIND));
      row.found = { item: found.item?.sel?.slice(0, 90), bar: found.bar ? `${found.bar.sel.slice(0, 60)} ${found.bar.w}x${found.bar.h}${found.bar.stays ? ' (stays in place)' : ''}` : null, main: found.main?.sel?.slice(0, 60) };
      const cases = [];
      if (found.item) cases.push(['after-item', { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: found.item.sel, position: 'afterend', svg: TOKEN }], css: '.ww-acc{width:56px!important;height:20px!important;margin-left:4px!important;pointer-events:none!important}' }]);
      if (found.main) cases.push(['top-of-main', { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: found.main.sel, position: 'afterbegin', svg: TOKEN }], css: '.ww-acc{display:block!important;width:240px!important;height:30px!important;margin:4px 0!important;pointer-events:none!important}' }]);
      for (const [name, c] of cases) {
        const now = Date.now();
        const design = { id: `sites-${name}`, host, scope: 'site', name: `Placement ${name}`, prompt: 'placement test', css: c.css, ops: c.ops, enabled: true, createdAt: now, updatedAt: now };
        await f.panel.run(`chrome.storage.local.set(${JSON.stringify({ [`site:${host}`]: [design], 'art:5ea91a55b1e5': { data: dataUrl, w: 200, h: 52, prompt: 'Sea glass pebbles' } })}).then(() => 'ok')`);
        await f.go(site, 6000);
        const got = JSON.parse(await f.page.run(measure(found.bar?.sel ?? '', found.item?.sel ?? '')));
        const checks = await checksOf(origin);
        await f.shot(f.page, `${host}-${name}`);
        const p = got.picture;
        const out = { asked: `${c.ops[0].position} ${c.ops[0].target.slice(0, 70)}`, picture: p ? `${p.w}x${p.h} at ${p.x},${p.y} (${p.position}${p.layer ? `, layer ${p.layer}` : ''})` : 'NOT IN THE PAGE', notSeen: /Picture not seen/.test(checks), checks: checks.slice(0, 260) };
        if (name === 'after-item') {
          out.barHeight = found.bar && got.bar ? `${found.bar.h} -> ${got.bar.h}` : 'no bar';
          out.barKept = !found.bar || !got.bar || Math.abs(found.bar.h - got.bar.h) <= 1;
          // (beside the part: its left edge at the part's right edge, give or take the margin, and within the part's height)
          out.beside = !!p && !!got.item && Math.abs(p.x - (got.item.x + got.item.w)) <= 12 && p.y + p.h / 2 >= got.item.y - 4 && p.y + p.h / 2 <= got.item.y + got.item.h + 4;
        }
        row[name] = out;
      }
      await f.panel.run(`chrome.storage.local.remove(${JSON.stringify([`site:${host}`, 'art:5ea91a55b1e5'])}).then(() => 'ok')`);
    } catch (e) {
      row.error = e.message;
    }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
} finally {
  fs.writeFileSync(path.join(f.out, 'placement-sites.json'), JSON.stringify(rows, null, 1));
  console.log('out:', f.out);
  await f.close();
}
