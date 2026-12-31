// Simplified and Advanced mode in the real panel (no AI is used): the switch under New theme, what each mode shows,
// that switching leaves the chat, its versions and the stored model choices alone, and that the mode is kept after
// the panel reloads and after it is closed and opened again (localStorage, read before the first paint).
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs --online && node scripts/e2e/chat-mode.mjs
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const STATE = path.join('bench-out', 'flows', 'state-svg-edited.json');
const DOC_FILE = path.join('bench-out', 'flows', 'doc.txt');
let fails = 0;
const ok = (n, c, x) => {
  if (!c) fails++;
  console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)?.slice(0, 400));
};

const f = await start({ label: 'chat-mode' });
let panel = f.panel;
const look = () =>
  panel.run(`JSON.stringify({
    switch: document.querySelector('.mode-switch') ? (document.querySelector('.mode-switch').getAttribute('aria-checked') === 'true' ? 'on' : 'off') : null,
    scope: !!document.querySelector('.composer .scope'),
    place: !!document.querySelector('.composer .scope-place'),
    images: !!document.querySelector('.composer .art-check'),
    artOn: !!document.querySelector('.composer .art-check input')?.checked,
    perms: !!document.querySelector('.perms-btn'),
    models: !!document.querySelector('.composer .model-row'),
    restore: document.querySelectorAll('.ver-go').length,
    tags: [...document.querySelectorAll('.thread .ver')].map((v) => v.textContent.replace(/[·\\s]/g, '')).filter(Boolean),
    bubbles: document.querySelectorAll('.thread .bubble').length,
    undo: !!document.querySelector('button[aria-label="Undo"]'),
    redo: !!document.querySelector('button[aria-label="Redo"]'),
    stored: localStorage.getItem('ww.chatMode'),
  })`).then(JSON.parse);
const settings = () => panel.run(`chrome.storage.local.get('settings').then((s) => JSON.stringify({ model: s.settings?.model, artModel: s.settings?.artModel, thinking: s.settings?.thinking }))`);
const reloadPanel = async () => {
  await panel.run('location.reload()').catch(() => undefined);
  await sleep(2500);
};
const flip = async () => {
  await panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(500);
};
/** Closes the panel's window, then opens the panel for the same tab again (as closing the side panel and opening it). */
const reloadExtension = async () => {
  const url = await panel.run('location.href');
  const mine = (await f.page.cmd('Target.getTargets')).result.targetInfos.filter((t) => t.type === 'page' && t.url === url);
  panel.close();
  for (const t of mine) await f.page.cmd('Target.closeTarget', { targetId: t.targetId });
  await sleep(2000);
  console.log('     (panel closed; still open:', (await f.page.cmd('Target.getTargets')).result.targetInfos.filter((t) => t.url === url).length, ')');
  await f.page.cmd('Target.createTarget', { url, newWindow: true });
  panel = await f.attach((t) => t.url === url, 20);
  if (!panel) throw new Error('the panel did not open again');
  await panel.cmd('Runtime.enable');
  await panel.cmd('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(3000);
};

try {
  if (!(await f.loadState(STATE))) throw new Error(`no saved state at ${STATE} (run scripts/e2e/flows.mjs first)`);
  // (Advanced's choices, set before: they must still be there after Simplified sends nothing of them)
  await panel.run(`chrome.storage.local.get('settings').then((s) => chrome.storage.local.set({ settings: { ...s.settings, model: 'claude-sonnet-5-5', artModel: 'claude-sonnet-5-5', thinking: { designer: ['high', 'high', 'high', 'high'], art: ['medium', 'medium', 'medium', 'medium'] } } })).then(() => 'ok')`);
  const before = await settings();
  await f.go(fs.readFileSync(DOC_FILE, 'utf8').trim(), 9000);
  await reloadPanel();
  await sleep(1500);

  const fresh = await look();
  ok('a new user starts in Simplified mode (nothing stored yet)', fresh.stored === null && fresh.switch === 'off', fresh);
  // (since 2026-12-30: Simplified shows neither Allow Artwork nor Interactive Effects; docs/spec-guided-creation.md)
  ok('Simplified hides Apply to, where it applies, the model menus and the two permission boxes', !fresh.scope && !fresh.place && !fresh.images && !fresh.perms && !fresh.models, fresh);
  ok('Simplified keeps version labels, Undo and Redo, and hides going back to a version', fresh.tags.length > 0 && fresh.undo && fresh.redo && fresh.restore === 0, fresh);
  await f.shot(panel, '1-simple');

  await flip();
  const adv = await look();
  ok('the Advanced mode switch turns on at once', adv.switch === 'on' && adv.stored === 'advanced', adv);
  // (since 2026-12-26: Apply to goes once a chat has its first message, the address line is gone, and Allow Artwork is in the Permissions menu)
  ok('Advanced shows its controls again: the Permissions menu, the model menus, going back to a version', adv.perms && adv.models && adv.restore > 0 && !adv.scope, adv);
  ok('switching keeps the chat and its versions', adv.bubbles === fresh.bubbles && JSON.stringify(adv.tags) === JSON.stringify(fresh.tags), { fresh, adv });
  await f.shot(panel, '2-advanced');

  await reloadPanel();
  ok('Advanced is kept after the panel reloads', (await look()).switch === 'on');
  await reloadExtension();
  const back = await look();
  ok('Advanced is kept after the panel is closed and opened again', back.switch === 'on' && back.models, back);

  await flip();
  await reloadPanel();
  ok('Simplified is kept after the panel reloads', (await look()).switch === 'off');
  await reloadExtension();
  const simpleAgain = await look();
  ok('Simplified is kept after the panel is closed and opened again', simpleAgain.switch === 'off' && !simpleAgain.models, simpleAgain);
  ok('the chat is the same after all of it', simpleAgain.bubbles === fresh.bubbles, { fresh, simpleAgain });
  ok("Advanced mode's stored models and thinking are untouched", (await settings()) === before, { before, after: await settings() });
  // Edit Mode from either chat mode: the heading says Edit Mode, Exit leads back, the editor keeps all its AI controls
  const editRound = async (want) => {
    await panel.run(`document.querySelector('button[aria-label="Edit Mode"]').click()`);
    await sleep(2500);
    // (the AI box is folded at first: opened, as a person would)
    await panel.run(`(() => { const h = document.querySelector('button[aria-controls="ed-card-claude"]'); if (h && h.getAttribute('aria-expanded') !== 'true') h.click(); })()`);
    await sleep(800);
    const inEd = JSON.parse(await panel.run(`JSON.stringify({
      heading: document.querySelector('header .brand-name')?.textContent, headingShown: (document.querySelector('header .brand-name')?.offsetWidth ?? 0) > 0,
      logo: !!document.querySelector('header .brand-logo'), exit: document.querySelector('header .exit-btn')?.textContent.trim(), exitTip: document.querySelector('header .exit-btn')?.title,
      pencil: !!document.querySelector('header .edit-toggle'), headerFits: [...document.querySelectorAll('header, header *')].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 0.5) && document.querySelector('header .file-btn').getBoundingClientRect().right <= document.querySelector('header .exit-btn').getBoundingClientRect().left && document.querySelector('header .brand-name').getBoundingClientRect().right <= document.querySelector('header .file-btn').getBoundingClientRect().left,
      models: [...document.querySelectorAll('#ed-card-claude .model-select select')].length, paint: !!document.querySelector('.ed-paint input'), shots: [...document.querySelectorAll('.ed-shot-tools button')].map((b) => b.textContent.trim()),
    })`));
    ok(`Edit Mode from ${want}: the heading says Edit Mode beside the logo, Exit says Return to chat, no pencil, the header fits`, inEd.heading === 'Edit Mode' && inEd.headingShown && inEd.logo && inEd.exit === 'Exit' && inEd.exitTip === 'Return to chat' && !inEd.pencil && inEd.headerFits, inEd);
    ok(`Edit Mode from ${want}: designer and illustrator menus, raster images, Screenshot and Snip are all there`, inEd.models === 2 && inEd.paint && inEd.shots.some((t) => /Screenshot/.test(t)) && inEd.shots.some((t) => /Snip/.test(t)), inEd);
    await f.shot(panel, `4-edit-from-${want}`);
    await panel.run(`document.querySelector('header .exit-btn').click()`);
    await sleep(1500);
    const out = await look();
    const head = JSON.parse(await panel.run(`JSON.stringify({ heading: document.querySelector('header .brand-name')?.textContent, pencil: !!document.querySelector('header .edit-toggle'), exit: !!document.querySelector('header .exit-btn') })`));
    ok(`Exit returns to the chat in ${want} mode, with the Web Whimsy heading and the pencil back`, head.heading === 'Web Whimsy' && head.pencil && !head.exit && out.switch === (want === 'simple' ? 'off' : 'on') && out.models === (want === 'advanced') && out.bubbles === fresh.bubbles, { head, out });
  };
  await editRound('simple');
  await flip();
  await editRound('advanced');
  await flip();

  // Allow Artwork: Advanced's choice, in its Permissions menu (opened to read it). Simplified shows no box for it, and
  // going through Simplified leaves the choice as it was; it is kept when the panel reloads.
  await flip();
  const ART = `[...document.querySelectorAll('.art-check')].find((l) => /^Allow Artwork/.test(l.textContent.trim()))`;
  const openPerms = async () => {
    await panel.run(`(() => { const b = document.querySelector('.perms-btn'); if (b && !document.querySelector('.perms-menu')) b.click(); })()`);
    await sleep(250);
  };
  const art = async () => {
    await openPerms();
    return JSON.parse(await panel.run(`JSON.stringify({ on: !!${ART}?.querySelector('input')?.checked, label: ${ART}?.querySelector('span')?.textContent.trim(), tip: ${ART}?.title })`));
  };
  const tickArt = async () => {
    await openPerms();
    await panel.run(`${ART}.querySelector('input').click()`);
  };
  const artBefore = await art();
  ok('Allow Artwork: its name and the tooltip about credits', artBefore.label === 'Allow Artwork' && /May use additional credits\. Vector graphics remain available when disabled\./.test(artBefore.tip), artBefore);
  await tickArt();
  await sleep(300);
  await flip();
  ok('Simplified shows no Allow Artwork or Interactive Effects box', !(await look()).images && !(await look()).perms);
  await flip();
  const artOther = await art();
  await reloadPanel();
  const artReloaded = await art();
  ok('Allow Artwork turned off in Advanced is still off after a visit to Simplified and after a reload', artBefore.on && !artOther.on && !artReloaded.on, { artBefore, artOther, artReloaded });
  await tickArt();
  await flip();

  // the wording: the menu over the chat is the Theme menu, and its items fit
  await panel.run(`document.querySelector('.file-btn').click()`);
  await sleep(400);
  const menu = JSON.parse(await panel.run(`JSON.stringify({ kicker: document.querySelector('.file-kicker')?.textContent, items: [...document.querySelectorAll('.file-pop .menu-item')].map((b) => b.textContent.trim()), overflow: [...document.querySelectorAll('.file-pop .menu-item, .file-btn')].some((b) => b.scrollWidth > b.clientWidth + 1) })`));
  ok('the menu says Theme, its items say theme, nothing is cut off', menu.kicker === 'Theme' && menu.items.includes('New theme') && menu.items.some((i) => i.startsWith('Open another theme')) && !menu.items.some((i) => /design/i.test(i)) && !menu.overflow, menu);
  await f.shot(panel, '3-theme-menu');
  await panel.run(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  console.log('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
