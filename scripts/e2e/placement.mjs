// Where a design's inserted picture really ends up on a page, with no AI: a design is put straight into the
// extension's storage (its CSS, one insert op, a drawn picture), the page is loaded, and the page is asked where the
// picture is, what covers it, and whether the site's own parts moved. For finding out why an accent picture was
// hidden or pushed the header down (2026-12-24).
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/placement.mjs [--site https://www.youtube.com/] [--case name]
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => {
  const i = argv.lastIndexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual;
};
const SITE = one('site', 'https://www.youtube.com/');
const HOST = new URL(SITE).hostname;
const ONLY = one('case', '');

const PEBBLES = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 52"><g id="teal"><ellipse cx="30" cy="30" rx="26" ry="16" fill="#7abfb6"/></g><g id="coral"><ellipse cx="90" cy="28" rx="24" ry="17" fill="#e38d79"/></g><g id="sand"><ellipse cx="150" cy="31" rx="27" ry="15" fill="#d5c3ae"/></g></svg>';
const TOKEN = 'ww-asset-art:5ea91a55b1e5';
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(PEBBLES).toString('base64')}`;

/** The placements seen in the runs of 2026-12-24, and others to compare them with. */
const CASES = {
  // (the designer asked for it "right after the logo": inside the header's own row)
  'after-logo': { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: 'ytd-topbar-logo-renderer#logo', position: 'afterend', svg: TOKEN }], css: '.ww-acc{width:48px!important;height:22px!important;margin-left:2px!important;flex-shrink:0!important;pointer-events:none!important;align-self:center!important}' },
  // (first in the feed's container, in the flow of the page)
  'top-of-feed': { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: 'ytd-rich-grid-renderer', position: 'afterbegin', svg: TOKEN }], css: '.ww-acc{display:block!important;width:240px!important;height:30px!important;margin:4px 16px 0 auto!important;pointer-events:none!important}' },
  // (the same with the rules a later fix added)
  'top-of-feed-fixed-up': { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: 'ytd-rich-grid-renderer', position: 'afterbegin', svg: TOKEN }], css: '.ww-acc{display:block!important;width:240px!important;height:30px!important;margin:4px 16px 0 auto!important;position:relative!important;z-index:2005!important;opacity:1!important;pointer-events:auto!important}' },
  // (a layer of its own over the page: what the first run did, and it showed)
  'fixed-layer': { ops: [{ op: 'insert', tag: 'div', className: 'ww-acc', target: 'ytd-app', position: 'afterbegin', svg: TOKEN }], css: '.ww-acc{position:fixed!important;top:58px!important;right:28px!important;width:150px!important;height:39px!important;z-index:2!important;pointer-events:none!important}' },
};

const ASK = `JSON.stringify((() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const name = (el) => el ? (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')).slice(0, 70) : null;
  const acc = document.querySelector('.ww-acc');
  const mast = document.querySelector('ytd-masthead, header, #mw-header, .vector-header');
  const chips = document.querySelector('ytd-feed-filter-chip-bar-renderer');
  const out = { masthead: mast ? { ...box(mast), position: getComputedStyle(mast).position } : null, chips: chips ? { ...box(chips), position: getComputedStyle(chips).position, holder: name(chips.closest('#frosted-glass, #header, #chips-wrapper') ?? chips.parentElement) } : null };
  if (!acc) return { ...out, picture: 'NOT IN THE PAGE' };
  const r = acc.getBoundingClientRect();
  const svg = acc.querySelector('svg');
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  const chain = [];
  for (let el = acc.parentElement; el && chain.length < 6; el = el.parentElement) { const cs = getComputedStyle(el); chain.push(name(el) + ' [' + cs.display + (cs.display.includes('flex') ? ' ' + cs.flexDirection : '') + ', ' + cs.position + (cs.overflow !== 'visible' ? ', overflow ' + cs.overflow : '') + ']'); }
  // what is drawn over its middle (an element that is not it or inside it, and not one of its ancestors)
  const covered = at && at !== acc && !acc.contains(at) && !at.contains(acc);
  const cover = covered ? at : null;
  let coverWhy = null;
  if (cover) { let el = cover; while (el && getComputedStyle(el).position === 'static') el = el.parentElement; coverWhy = el ? name(el) + ' [' + getComputedStyle(el).position + ', z-index ' + getComputedStyle(el).zIndex + ']' : null; }
  // (what is stacked at its middle, top first: as the page says it, and with everything made to answer the mouse)
  const stackOf = () => document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).slice(0, 9).map((e) => name(e) + (e === acc || acc.contains(e) ? ' <<PICTURE' : ''));
  const stack = stackOf();
  const probe = document.createElement('style');
  probe.textContent = '*:not(#ww-probe-a):not(#ww-probe-b):not(#ww-probe-c){pointer-events:auto!important}';
  document.documentElement.append(probe);
  const stackProbed = stackOf();
  probe.remove();
  out.stack = stack;
  out.stackProbed = stackProbed;
  return { ...out, picture: { ...box(acc), hasSvg: !!svg, svg: svg ? box(svg) : null, after: name(acc.previousElementSibling), before: name(acc.nextElementSibling), parents: chain, pointerEvents: getComputedStyle(acc).pointerEvents, atItsMiddle: name(at), coveredBy: cover ? name(cover) : null, coverLayer: coverWhy } };
})())`;

const f = await start({ label: 'placement' });
const rows = [];
try {
  await f.go(SITE, 7000);
  await f.reopenPanel();
  await sleep(1200);
  const before = JSON.parse(await f.page.run(ASK));
  console.log(JSON.stringify({ case: '(no design)', masthead: before.masthead, chips: before.chips }));
  for (const [name, c] of Object.entries(CASES)) {
    if (ONLY && ONLY !== name) continue;
    const now = Date.now();
    const design = { id: `place-${name}`, host: HOST, scope: 'site', name: `Placement ${name}`, prompt: 'placement test', css: c.css, ops: c.ops, enabled: true, createdAt: now, updatedAt: now };
    await f.panel.run(`chrome.storage.local.set(${JSON.stringify({ [`site:${HOST}`]: [design], 'art:5ea91a55b1e5': { data: dataUrl, w: 200, h: 52, prompt: 'Sea glass pebbles' } })}).then(() => 'ok')`);
    await f.go(SITE, 7000);
    const got = JSON.parse(await f.page.run(ASK));
    await f.shot(f.page, name);
    // what the page's own checks say of it (what the designer is told after a save), and what its page context lists
    const checks = await f.panel.run(`chrome.tabs.query({}).then((tabs) => { const t = tabs.find((x) => (x.url || '').startsWith(${JSON.stringify(new URL(SITE).origin)})); return t ? chrome.tabs.sendMessage(t.id, { type: 'ww:checks' }) : ''; }).then((r) => String(r || '').split('\\n').filter((l) => /^Picture/.test(l)).join(' | '))`).catch((e) => `(${e.message})`);
    rows.push({ case: name, asked: `${c.ops[0].position} ${c.ops[0].target}`, ...got, checks });
    console.log(JSON.stringify({ case: name, asked: `${c.ops[0].position} ${c.ops[0].target}`, masthead: got.masthead, picture: got.picture, checks }));
  }
  await f.panel.run(`chrome.storage.local.remove(${JSON.stringify([`site:${HOST}`, 'art:5ea91a55b1e5'])}).then(() => 'ok')`);
} catch (e) {
  console.log(JSON.stringify({ error: e.message }));
} finally {
  fs.writeFileSync(path.join(f.out, 'placement.json'), JSON.stringify(rows, null, 1));
  console.log('out:', f.out);
  await f.close();
}
