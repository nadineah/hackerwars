// The panel changes of 2026-12-19, in the real extension (dist-e2e): the sign-in button; the model menus beside the chat
// box and in Edit Mode (they save; Settings has none); Settings' Low / Medium / High choices (mouse and keyboard; they
// save); no Built-in tools; "View account"; and a design's "time today" asking on a real page, answered with real
// clicks (a click made by the page's own scripts is not an answer). Everything chosen is put back; one small AI request.
//   node scripts/e2e/panel-changes.mjs
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const say = (...a) => console.log(...a);
let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  say(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const SITE = 'https://www.iana.org/help/example-domains';
const HOST = 'www.iana.org';

// ---------------------------------------------------------------- signed out: the sign-in button
{
  const f = await start({ who: 'none', label: 'panel-changes-out' });
  try {
    await f.go(SITE, 2500);
    await f.reopenPanel();
    await sleep(1200);
    await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (b && !document.querySelector('.settings-page')) b.click(); })()`);
    await sleep(1200);
    const card = await f.panel.run(`JSON.stringify({ text: [...document.querySelectorAll('.set-card')][0]?.innerText.trim(), buttons: [...document.querySelectorAll('.set-card')][0]?.querySelectorAll('button').length })`).then(JSON.parse);
    ok('signed out: the account card is one button, "Sign in or create an account"', card.text === 'Sign in or create an account' && card.buttons === 1, card);
    await f.shot(f.panel, '01-sign-in-button');
    await f.press('/^Sign in or create an account$/');
    const tab = await f.attach((t) => t.type === 'page' && /webwhimsy\.com\/(connect|sign-in)/.test(t.url), 20).catch(() => null);
    ok('...and it opens the website to sign in', !!tab);
  } finally {
    await f.close();
  }
}

// ---------------------------------------------------------------- signed in (the tester, on a plan)
const f = await start({ who: 'tester', designer: 'claude-haiku-5-5', artist: 'claude-haiku-5-5', label: 'panel-changes' });
let n = 1;
const shot = async (target, name) => f.shot(target, `${String(++n).padStart(2, '0')}-${name}`);
const stored = (key) => f.panel.run(`chrome.storage.local.get(${JSON.stringify(key)}).then((r) => JSON.stringify(r[${JSON.stringify(key)}] ?? null))`).then(JSON.parse);
/** Picks an option in a <select> the way React hears it. */
const pick = (selector, index, value) =>
  f.panel.run(`(() => { const el = document.querySelectorAll(${JSON.stringify(selector)})[${index}]; if (!el) return null; const v = ${JSON.stringify(value)} ?? [...el.options].map((o) => o.value).find((x) => x !== el.value); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); return v; })()`);
const selects = (selector) => f.panel.run(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(selector)})].map((s) => ({ value: s.value, disabled: s.disabled })))`).then(JSON.parse);
const openSettings = async () => {
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (b && !document.querySelector('.settings-page')) b.click(); })()`);
  await sleep(1200);
};
const back = async () => {
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);
  await sleep(800);
};
const before = await stored('settings');

try {
  await f.go(SITE, 2500);
  await f.reopenPanel();
  await sleep(1500);

  // ---- the chat's model menus
  const row = await selects('.model-row:not(.ed-model-row) select');
  ok('the chat has a Designer and an Illustrator menu beside its box', row.length === 2 && row.every((s) => !s.disabled), row);
  const boxAfterRow = await f.panel.run(`(() => { const r = document.querySelector('.model-row'); const t = document.querySelector('textarea'); return !!r && !!t && !!(r.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING); })()`);
  ok('...just above the text box', boxAfterRow);
  await shot(f.panel, 'chat-model-menus');
  const newDesigner = await pick('.model-row:not(.ed-model-row) select', 0);
  const newArtist = await pick('.model-row:not(.ed-model-row) select', 1);
  await sleep(800);
  let s = await stored('settings');
  ok('choosing a designer and an illustrator there saves them at once', s.model === newDesigner && s.artModel === newArtist, { model: s.model, art: s.artModel, newDesigner, newArtist });
  await f.reopenPanel();
  await sleep(1500);
  const again = await selects('.model-row:not(.ed-model-row) select');
  ok('...and a panel opened again shows them', again[0]?.value === newDesigner && again[1]?.value === newArtist, again);

  // ---- Settings
  await openSettings();
  const look = await f.panel.run(`JSON.stringify({ modelMenus: document.querySelectorAll('.settings-page .model-select').length, thinking: !!document.getElementById('set-thinking'), steppers: document.querySelectorAll('.settings-page .stepper').length, builtIn: /Built-in tools|Focus minutes/.test(document.querySelector('.settings-page')?.innerText || ''), sliders: document.querySelectorAll('.settings-page input[type=range]').length, view: [...document.querySelectorAll('.settings-page button')].some((b) => b.textContent.trim() === 'View account'), oldName: /Your account on Web Whimsy/.test(document.querySelector('.settings-page')?.innerText || '') })`).then(JSON.parse);
  ok('Settings has no model menus', look.modelMenus === 0, look);
  ok('...has "How hard the AI thinks" with nine Low / Medium / High choices and no sliders', look.thinking && look.steppers === 9 && look.sliders === 0, look);
  ok('...has no Built-in tools', !look.builtIn, look);
  ok('...and the account card says "View account"', look.view && !look.oldName, look);
  const press = (group, label) => f.panel.run(`(() => { const g = document.querySelector('.stepper[aria-label=${JSON.stringify(group)}]'); const b = g && [...g.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
  ok('pressing High for the designer at Subtle', await press('Designer thinking at Subtle', 'High'));
  await sleep(700);
  s = await stored('settings');
  const checked = await f.panel.run(`[...document.querySelector('.stepper[aria-label="Designer thinking at Subtle"]').querySelectorAll('button')].map((b) => b.getAttribute('aria-checked')).join()`);
  ok('...saves it and shows it chosen', s.thinking.designer[0] === 'high' && checked === 'false,false,true', { saved: s.thinking.designer, checked });
  await f.panel.run(`(() => { const b = document.querySelector('.stepper[aria-label="Designer thinking at Subtle"] button[aria-checked="true"]'); b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); })()`);
  await sleep(700);
  s = await stored('settings');
  const focused = await f.panel.run(`document.activeElement?.textContent`);
  ok('...the arrow keys move between Low, Medium and High (and the focus goes along)', s.thinking.designer[0] === 'medium' && focused === 'Medium', { saved: s.thinking.designer, focused });
  ok('Editor AI effort: Medium', await press('Editor AI effort', 'Medium'));
  await sleep(700);
  s = await stored('settings');
  ok('...saves it', s.editor.effort === 'medium', s.editor);
  await f.panel.run(`document.getElementById('set-thinking')?.scrollIntoView({ block: 'start' })`);
  await sleep(400);
  await shot(f.panel, 'settings-thinking');
  await back();

  // ---- Edit Mode's model menus
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Edit Mode"]'); if (b) b.click(); })()`);
  for (let i = 0; i < 30 && !(await f.panel.run(`!!document.querySelector('.ed-head')`)); i++) await sleep(500);
  await sleep(1500);
  for (let i = 0; i < 12 && !(await f.panel.run(`!!document.querySelector('.ed-claude')`)); i++) {
    await f.panel.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /Add or modify with Web Whimsy/.test(x.textContent || '')); if (b) b.click(); })()`);
    await sleep(500);
  }
  const ed = await selects('.ed-model-row select');
  ok('Edit Mode\'s AI box shows its Designer and Illustrator menus (not folded away)', ed.length === 2, ed);
  const edDesigner = await pick('.ed-model-row select', 0);
  await sleep(800);
  s = await stored('settings');
  ok('...choosing there saves Edit Mode\'s own designer, and leaves the chat\'s alone', s.editor.model === edDesigner && s.model === newDesigner, { editor: s.editor.model, chat: s.model });
  await f.panel.run(`document.querySelector('.ed-model-row')?.scrollIntoView({ block: 'center' })`);
  await shot(f.panel, 'edit-mode-menus');
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Exit Edit Mode"]'); if (b) b.click(); })()`);
  await sleep(1500);

  // ---- a design's "time today" on a real page
  await f.panel.run(`chrome.storage.local.get('ww-focus').then((r) => chrome.storage.local.set({ 'ww-focus': { ...(r['ww-focus'] || {}), sites: [], declined: [], track: false } }))`);
  say('   asking for a design with "time today" (one small AI request)…');
  await f.type('Add a small card in the bottom right corner that shows how much time I have spent on this site today. Keep everything else as it is.');
  const w = await f.waitDone(180_000);
  say(`   made in ${w.seconds.toFixed(0)} s`);
  await sleep(2500);
  const onPage = () => f.page.run(`JSON.stringify({ today: !!document.querySelector('[data-ww-part="today"]'), text: document.querySelector('[data-ww-part="today"]')?.textContent?.trim().slice(0, 160) || '', seen: [...(document.querySelector('[data-ww-part="today"]')?.querySelectorAll('[data-ww-part]') ?? [])].filter((x) => x.hidden && getComputedStyle(x).display !== 'none').map((x) => x.getAttribute('data-ww-part')) })`).then(JSON.parse);
  let pageNow = await onPage();
  ok('the design shows "time today", which asks first', pageNow.today && /Count your time on this site\?/.test(pageNow.text), pageNow);
  ok('...and nothing that is hidden shows (whatever the design\'s CSS)', pageNow.seen?.length === 0, pageNow.seen);
  if (pageNow.today) {
    await f.page.run(`document.querySelector('[data-ww-part="today"]').scrollIntoView({ block: 'center' })`);
    await sleep(500);
    await shot(f.page, 'page-time-today-asks');
    // the page's own script presses it: not an answer
    await f.page.run(`[...document.querySelectorAll('[data-ww-part="choice"]')].find((b) => b.textContent === 'Count my time')?.click()`);
    await sleep(1200);
    ok('a click made by the page\'s own script does not answer it', !((await stored('ww-focus'))?.sites ?? []).includes(HOST) && /Count your time/.test((await onPage()).text));
    /** A real click, as a person makes it, on the part with this text. */
    const realClick = async (text) => {
      const at = await f.page.run(`(() => { const b = [...document.querySelectorAll('[data-ww-part="choice"], [data-ww-part="open"]')].find((x) => x.textContent === ${JSON.stringify(text)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`).then((v) => (v ? JSON.parse(v) : null));
      if (!at) return false;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
      await sleep(1500);
      return true;
    };
    ok('a person presses "Count my time"', await realClick('Count my time'));
    let focus = await stored('ww-focus');
    pageNow = await onPage();
    ok('...this site, and only this site, is counted, and the design shows its minutes', focus?.sites?.join() === HOST && !focus.track && /min/.test(pageNow.text) && !/Count your time/.test(pageNow.text), { focus, pageNow });
    await shot(f.page, 'page-time-today-counting');
    await realClick('Today ▾');
    ok('...today\'s list has "Stop counting", and a person presses it', await realClick('Stop counting'));
    focus = await stored('ww-focus');
    pageNow = await onPage();
    ok('...not counted any more, remembered, and the design says so with "Turn on"', !(focus?.sites ?? []).includes(HOST) && (focus?.declined ?? []).includes(HOST) && /Not counting time here/.test(pageNow.text) && /Turn on/.test(pageNow.text), { focus, pageNow });
    ok('...with nothing hidden showing', pageNow.seen?.length === 0, pageNow.seen);
    await shot(f.page, 'page-time-today-stopped');
    const times = await stored('ww-time');
    ok('...and what was counted here is forgotten', !Object.values(times ?? {}).some((day) => HOST in day), times);
  }
  const cost = costOf(await f.transcript());
  say(`AI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  if (cost.rows.length) fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} panel-changes ${cost.usd.toFixed(4)}\n`);
} finally {
  // (put back: the chat's models, the focus answers, and the test design on this site)
  // (the settings record exactly as it was stored before; the focus answers cleared; the test design on this site gone)
  await f.panel.run(`chrome.storage.local.get(null).then((all) => Promise.all([${before === null ? "chrome.storage.local.remove('settings')" : `chrome.storage.local.set({ settings: ${JSON.stringify(before)} })`}, chrome.storage.local.set({ 'ww-focus': { ...(all['ww-focus'] || {}), sites: [], declined: [] } }), chrome.storage.local.remove(Object.keys(all).filter((k) => k === 'site:${HOST}' || (k.startsWith('convo:') && all[k]?.host === '${HOST}')))]))`).catch(() => undefined);
  const after = await stored('settings').catch(() => 'unreadable');
  ok('(settings put back exactly as they were)', JSON.stringify(after) === JSON.stringify(before), { after, before });
  say(`\n${fails ? `${fails} FAILED` : 'all passed'}   screenshots: ${path.resolve(f.out)}`);
  await f.close();
}
process.exit(fails ? 1 : 0);
