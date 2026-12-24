// Motion in an inline picture, in a real browser, with no AI: a design with one drawn picture is put straight into the
// extension's storage, the page is loaded, the mouse is moved onto the picture, and the page is asked what colour the
// part has. For the faults a unit test cannot see (2026-12-24: a balloon that should have changed colour under the
// mouse never did, because the browser reads a hyphen in the id an animation begins on as a time offset).
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online
//   node scripts/e2e/hover.mjs          (exit code 1 when a check fails)
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://example.com/';
const HOST = new URL(SITE).hostname;
const TOKEN = 'ww-asset-art:ba1100ba1100';
// (ids with a hyphen and with a dot, as an illustrator may well write them: both broke the trigger once)
const BALLOON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 180">
  <g id="hot-air.balloon">
    <ellipse id="body-1" cx="60" cy="70" rx="48" ry="60" fill="#e0605a">
      <set attributeName="fill" to="#5a8de0" begin="hot-air.balloon.mouseover" end="hot-air.balloon.mouseout"/>
    </ellipse>
    <path id="string" d="M60 130Q52 150 60 176" fill="none" stroke="#555" stroke-width="2"/>
  </g>
  <g id="spark-le">
    <circle cx="100" cy="20" r="6" fill="#ffd54a"/>
    <animateTransform attributeName="transform" type="translate" values="0 0;0 12;0 0" dur="1s" repeatCount="indefinite"/>
  </g>
</svg>`;
const design = {
  id: 'hover-test', host: HOST, scope: 'site', name: 'Hover test', prompt: 'hover test', enabled: true, createdAt: Date.now(), updatedAt: Date.now(),
  css: '.ww-balloon{position:fixed!important;left:300px!important;top:160px!important;width:120px!important;height:180px!important;pointer-events:auto!important;z-index:5!important}',
  ops: [{ op: 'insert', tag: 'div', className: 'ww-balloon', target: 'body', position: 'beforeend', svg: TOKEN }],
};

const READ = `JSON.stringify((() => {
  const svg = document.querySelector('.ww-balloon svg');
  if (!svg) return { there: false };
  const body = svg.querySelector('[data-part="body-1"]');
  const spark = svg.querySelector('[data-part="spark-le"]');
  const r = svg.getBoundingClientRect();
  return { there: true, x: r.x, y: r.y, w: r.width, h: r.height, fill: body ? getComputedStyle(body).fill : null, bodyId: body?.id, begins: [...svg.querySelectorAll('[begin]')].map((a) => a.getAttribute('begin')), sparkY: spark ? Math.round(spark.getBoundingClientRect().y * 10) / 10 : null };
})())`;

let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra));
};

const f = await start({ label: 'hover' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  await sleep(1000);
  await f.panel.run(`chrome.storage.local.set(${JSON.stringify({ [`site:${HOST}`]: [design], 'art:ba1100ba1100': { data: `data:image/svg+xml;base64,${Buffer.from(BALLOON).toString('base64')}`, w: 120, h: 180, prompt: 'A balloon' } })}).then(() => 'ok')`);
  await f.go(SITE, 3000);
  const rest = JSON.parse(await f.page.run(READ));
  ok('the picture is in the page, inline, where the design placed it', rest.there && Math.round(rest.x) === 300 && Math.round(rest.w) === 120, rest);
  ok('its ids are letters, digits and underscores, and its animation begins on its own part under that id', /^\w+$/.test(rest.bodyId ?? '-') && (rest.begins ?? []).some((b) => /^\w+\.mouseover$/.test(b)), rest);
  ok('at rest the balloon has its own colour', rest.fill === 'rgb(224, 96, 90)', rest.fill);
  await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rest.x + rest.w / 2, y: rest.y + rest.h * 0.38 });
  await sleep(400);
  const over = JSON.parse(await f.page.run(READ));
  await f.shot(f.page, 'hover');
  ok('with the mouse on it, it has the colour its animation sets', over.fill === 'rgb(90, 141, 224)', over.fill);
  await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 500 });
  await sleep(400);
  const away = JSON.parse(await f.page.run(READ));
  ok('...and its own colour again when the mouse has left', away.fill === 'rgb(224, 96, 90)', away.fill);
  // motion that always runs: the part is somewhere else a little later
  const ys = new Set();
  for (let i = 0; i < 6; i++) {
    ys.add(JSON.parse(await f.page.run(READ)).sparkY);
    await sleep(170);
  }
  ok('a part with motion that always runs is moving', ys.size >= 3, [...ys]);
  // ---- the page's checks say when something of the page lies over a picture, also something that ignores the mouse
  const checks = () => f.panel.run(`chrome.tabs.query({}).then((tabs) => { const t = tabs.find((x) => (x.url || '').startsWith(${JSON.stringify(new URL(SITE).origin)})); return t ? chrome.tabs.sendMessage(t.id, { type: 'ww:checks' }) : ''; }).then((r) => String(r || '').split('\\n').filter((l) => /^Picture not seen/.test(l)).join(' | '))`).catch((e) => `(${e.message})`);
  const clear = await checks();
  ok('a picture nothing lies over is not reported', clear === '', clear);
  await f.page.run(`(() => { const d = document.createElement('div'); d.id = 'site-overlay'; d.style.cssText = 'position:fixed;left:260px;top:120px;width:220px;height:260px;background:#ffffff;pointer-events:none !important;z-index:50'; document.body.append(d); return 'ok'; })()`);
  await sleep(300);
  const hiddenNow = await checks();
  ok('one that a part of the page covers is reported, with what covers it (though that part ignores the mouse)', /Picture not seen \(div\.ww-balloon[^)]*\): div#site-overlay lies over it/.test(hiddenNow), hiddenNow);
  const left = JSON.parse(await f.page.run(`JSON.stringify({ probe: document.querySelectorAll('[data-ww-probe]').length, own: document.querySelector('.ww-balloon').style.getPropertyValue('pointer-events'), overlay: document.getElementById('site-overlay').style.getPropertyValue('pointer-events') + ' ' + document.getElementById('site-overlay').style.getPropertyPriority('pointer-events') })`));
  ok('...and the look leaves nothing behind on the page: the part that ignored the mouse by its own style ignores it again', left.probe === 0 && left.own === '' && left.overlay === 'none important', left);
  await f.page.run(`document.getElementById('site-overlay')?.remove()`);

  // ---- a button whose look is a picture: pointing at the button moves the picture, and a click still presses the button
  const onButton = { ...design, id: 'hover-button', css: '.ww-btn-art{position:absolute!important;inset:0!important;pointer-events:auto!important}', ops: [{ op: 'insert', tag: 'div', className: 'ww-btn-art', target: '#site-button', position: 'afterbegin', svg: TOKEN }] };
  await f.panel.run(`chrome.storage.local.set(${JSON.stringify({ [`site:${HOST}`]: [onButton] })}).then(() => 'ok')`);
  await f.go(SITE, 3000);
  await f.page.run(`(() => { const b = document.createElement('button'); b.id = 'site-button'; b.textContent = 'Go'; b.style.cssText = 'position:fixed;left:600px;top:200px;width:180px;height:120px'; window.__clicks = 0; b.addEventListener('click', () => window.__clicks++); document.body.append(b); return 'ok'; })()`);
  await sleep(1500);
  const READ_BUTTON = `JSON.stringify((() => {
    const svg = document.querySelector('#site-button .ww-btn-art svg');
    const body = svg?.querySelector('[data-part="body-1"]');
    const r = body?.getBoundingClientRect();
    return { there: !!body, x: r ? r.x + r.width / 2 : 0, y: r ? r.y + r.height / 2 : 0, fill: body ? getComputedStyle(body).fill : null, clicks: window.__clicks };
  })())`;
  const btn = JSON.parse(await f.page.run(READ_BUTTON));
  ok('a picture put inside a button of the site is shown inside it', btn.there && btn.fill === 'rgb(224, 96, 90)', btn);
  if (btn.there) {
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: btn.x, y: btn.y });
    await sleep(400);
    const btnOver = JSON.parse(await f.page.run(READ_BUTTON));
    ok('...pointing at the button moves the picture (its colour changes)', btnOver.fill === 'rgb(90, 141, 224)', btnOver.fill);
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: btn.x, y: btn.y, button: 'left', clickCount: 1 });
    await sleep(300);
    const btnClicked = JSON.parse(await f.page.run(READ_BUTTON));
    await f.shot(f.page, 'hover-button');
    ok('...and a click on the picture presses the button', btnClicked.clicks === 1, btnClicked.clicks);
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 500 });
  }

  // ---- Edit Mode: a picture element added by hand or by its AI is a background, unless its picture answers the mouse
  const added = { ...design, id: 'hover-edit', css: '', ops: [], edits: [{ id: 'eabc999', target: { selectors: ['body'], tag: 'body' }, label: 'Added image', origin: 'site', insert: { kind: 'image', position: 'inside' }, css: { 'background-image': `url("${TOKEN}")`, width: '120px', height: '180px', 'background-size': 'contain', 'background-repeat': 'no-repeat' }, updatedAt: Date.now() }] };
  await f.panel.run(`chrome.storage.local.set(${JSON.stringify({ [`site:${HOST}`]: [added] })}).then(() => 'ok')`);
  await f.go(SITE, 3000);
  const READ_ADDED = `JSON.stringify((() => {
    const el = document.querySelector('[data-ww-inline]');
    const svg = el?.querySelector('svg');
    if (!el || !svg) return { there: false, added: document.querySelectorAll('[data-ww-add]').length };
    const body = svg.querySelector('[data-part="body-1"]');
    const r = svg.getBoundingClientRect();
    return { there: true, x: r.x, y: r.y, w: r.width, h: r.height, fill: body ? getComputedStyle(body).fill : null, background: getComputedStyle(el).backgroundImage };
  })())`;
  const still = JSON.parse(await f.page.run(READ_ADDED));
  ok('Edit Mode: a picture element whose picture answers the mouse is shown inline, in place of its background image', still.there && still.background === 'none' && still.fill === 'rgb(224, 96, 90)', still);
  if (still.there) {
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: still.x + still.w / 2, y: still.y + still.h * 0.38 });
    await sleep(400);
    const onIt = JSON.parse(await f.page.run(READ_ADDED));
    await f.shot(f.page, 'hover-edit-mode');
    ok('...and changes colour with the mouse on it', onIt.fill === 'rgb(90, 141, 224)', onIt.fill);
    await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 500 });
  }
  await f.panel.run(`chrome.storage.local.remove(${JSON.stringify([`site:${HOST}`, 'art:ba1100ba1100'])}).then(() => 'ok')`);
} catch (e) {
  fails++;
  console.log('FAIL the test did not finish:', e.message);
} finally {
  fs.writeFileSync(path.join(f.out, 'hover.json'), JSON.stringify({ fails }));
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  await f.close();
  process.exit(fails ? 1 : 0);
}
