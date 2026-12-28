// Every menu, list, dialog and panel of a Google Docs document that can be opened, with a built theme on, in the real
// extension: one picture each, and contact sheets of six for looking through them quickly. Nothing is saved or
// changed: each thing is opened with real presses and closed with Escape. No AI is used.
//   node website-design-themes/_tools/docs-gallery.mjs <theme id part> [--only menus,toolbar,dialogs,panels] [--label x]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const t = await onDocument(args[0], opt('--label', 'gallery'));
const run = (js) => t.page.run(js);
const sharp = createRequire(path.resolve('web/package.json'))('sharp');

/** A visible menu item whose words match (the innermost, last opened menu first). */
const item = (re) => `[...document.querySelectorAll('.goog-menuitem, [role="menuitem"], [role="menuitemcheckbox"], [role="option"]')].filter((m) => m.offsetParent && ${re}.test(m.textContent)).pop()`;
const hover = async (target) => { const at = await t.where(target); if (at) await t.mouse(at.x, at.y, { down: false }); return !!at; };
const rightClick = async (x, y) => {
  await t.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await t.page.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', clickCount: 1 });
  await t.page.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', clickCount: 1 });
};
const closeAll = async () => {
  for (let i = 0; i < 3; i++) { await t.key('Escape'); await sleep(250); }
  await t.mouse(700, 520, { down: false });
  await sleep(350);
};
const shots = [];
/** One thing opened and pictured: `steps` are [kind, what] pairs. */
async function show(group, name, steps, { settle = 900, keep = false } = {}) {
  if (only && !only.includes(group)) return;
  let ok = true;
  for (const [kind, what, extra] of steps) {
    if (kind === 'click') ok = (await t.click(what)) && ok;
    else if (kind === 'item') ok = (await t.click(item(what))) && ok;
    else if (kind === 'hover') ok = (await hover(what)) && ok;
    else if (kind === 'hoverItem') ok = (await hover(item(what))) && ok;
    else if (kind === 'key') await t.key(what, extra ?? 0);
    else if (kind === 'right') await rightClick(what, extra);
    else if (kind === 'type') await t.keys(what);
    else if (kind === 'wait') await sleep(what);
    await sleep(kind === 'wait' ? 0 : 650);
  }
  await sleep(settle);
  const file = await t.shot(`${String(shots.length + 1).padStart(2, '0')}-${group}-${name}`);
  shots.push({ file, name: `${group}: ${name}`, ok });
  console.log(`${ok ? 'ok     ' : 'MISSING'} ${group}: ${name}`);
  if (!keep) await closeAll();
}

try {
  await t.mouse(700, 500);
  await show('page', 'document', []);
  // ---- the menu bar, and a submenu of each where there is one
  for (const [menu, sub] of [['file', '/^Download/'], ['edit', null], ['view', '/^Mode/'], ['insert', '/^Table/'], ['format', '/^Text/'], ['tools', '/^Spelling/'], ['extensions', '/^Add-ons/'], ['help', null]]) {
    await show('menus', menu, [['click', `#docs-${menu}-menu`]], { keep: !!sub });
    if (sub) await show('menus', `${menu}-submenu`, [['hoverItem', sub]]);
  }
  await show('menus', 'right-click on the page', [['right', 640, 400]]);
  // ---- the toolbar: everything on it that opens something
  const bar = JSON.parse(await run(`JSON.stringify([...document.querySelectorAll('#docs-toolbar [role="button"], #docs-toolbar [role="listbox"], #docs-toolbar [role="combobox"], #docs-toolbar-mode-switcher, #docs-toolbar .goog-toolbar-menu-button, #docs-toolbar .goog-toolbar-combo-button')].filter((b) => b.offsetParent && b.id && (b.getAttribute('aria-haspopup') === 'true' || /menu-button|combo-button|select/.test(b.className))).map((b) => ({ id: b.id, label: (b.getAttribute('aria-label') || b.getAttribute('data-tooltip') || b.id).slice(0, 40) })))`));
  const seen = new Set();
  for (const b of bar) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    await show('toolbar', b.label.replace(/[^\w ]+/g, '').trim() || b.id, [['click', `[id="${b.id}"]`]]);
  }
  await show('toolbar', 'a button under the pointer (tooltip)', [['hover', '#boldButton'], ['wait', 1200]]);
  // ---- dialogs
  await show('dialogs', 'word count', [['click', '#docs-tools-menu'], ['item', '/^Word count/']], { settle: 1500 });
  await show('dialogs', 'page setup', [['click', '#docs-file-menu'], ['item', '/^Page setup/']], { settle: 1500 });
  await show('dialogs', 'find and replace', [['click', '#docs-edit-menu'], ['item', '/^Find and replace/']], { settle: 1500 });
  await show('dialogs', 'preferences', [['click', '#docs-tools-menu'], ['item', '/^Preferences/']], { settle: 1500 });
  await show('dialogs', 'special characters', [['click', '#docs-insert-menu'], ['item', '/^Special characters/']], { settle: 2500 });
  await show('dialogs', 'keyboard shortcuts', [['click', '#docs-help-menu'], ['item', '/^Keyboard shortcuts/']], { settle: 2500 });
  await show('dialogs', 'insert link', [['click', '#insertLinkButton']], { settle: 1200 });
  await show('dialogs', 'share', [['click', '#docs-titlebar-share-client-button [role="button"]']], { settle: 4500 });
  await show('dialogs', 'details', [['click', '#docs-file-menu'], ['item', '/^Details/']], { settle: 2000 });
  await show('dialogs', 'rename (title focused)', [['click', 'input.docs-title-input']], { settle: 600 });
  // ---- panels
  await show('panels', 'comments', [['click', '#docs-docos-commentsbutton']], { settle: 2500 });
  await show('panels', 'tabs and outline', [['click', '.left-sidebar-container [role="button"], .navigation-widget-floating-navigation-button [role="button"], [aria-label*="tabs & outlines" i]']], { settle: 1500, keep: true });
  await show('panels', 'tabs and outline, a tab\'s menu', [['click', '.chapter-item [aria-label*="options" i], .chapter-item-label-and-buttons-container [role="button"]']], { settle: 900 });
  await t.click('.left-sidebar-container [aria-label*="Close" i], [aria-label*="Close tabs" i], [aria-label*="Hide tabs" i]');
  await show('panels', 'side panel opened', [['click', '.companion-collapser-button']], { settle: 2000, keep: true });
  await show('panels', 'side panel: Keep', [['click', '.app-switcher-button[aria-label="Keep"]']], { settle: 5000, keep: true });
  await t.click('.companion-collapser-button');
  await sleep(700);
  await t.click('[aria-label="Hide side panel"]');
  await show('panels', 'meet menu', [['click', '#docs-meet-in-editors-entrypointbutton']], { settle: 2500 });
  await show('panels', 'dictionary', [['click', '#docs-tools-menu'], ['item', '/^Dictionary/']], { settle: 3000 });
  await show('panels', 'version history', [['click', '#docs-revisions-appbarbutton']], { settle: 6000 });
  await t.key('Escape');
  await sleep(1500);
  await show('page', 'scrolled down', [['wait', 300]], { settle: 300, keep: true });
  await t.wheel(900);
  await sleep(1200);
  await show('page', 'after scrolling', []);

  // ---- contact sheets: six pictures each, half size, with their names
  const label = (text) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="26"><rect width="720" height="26" fill="#111"/><text x="8" y="18" font-family="Arial" font-size="14" fill="#fff">${text.replace(/[<&>]/g, ' ')}</text></svg>`);
  for (let i = 0; i < shots.length; i += 6) {
    const part = shots.slice(i, i + 6);
    const tiles = await Promise.all(part.map(async (s, j) => [
      { input: await sharp(s.file).resize({ width: 720 }).toBuffer(), left: (j % 2) * 720, top: Math.floor(j / 2) * 476 + 26 },
      { input: label(`${i + j + 1}. ${s.name}${s.ok ? '' : '  (NOT OPENED)'}`), left: (j % 2) * 720, top: Math.floor(j / 2) * 476 },
    ]));
    await sharp({ create: { width: 1440, height: Math.ceil(part.length / 2) * 476, channels: 3, background: '#000' } }).composite(tiles.flat()).jpeg({ quality: 82 }).toFile(path.join(t.out, `sheet-${String(i / 6 + 1).padStart(2, '0')}.jpg`));
  }
  fs.writeFileSync(path.join(t.out, 'gallery.json'), JSON.stringify(shots.map((s) => ({ ...s, file: path.basename(s.file) })), null, 1));
  console.log(`${shots.length} pictures, ${Math.ceil(shots.length / 6)} sheets; not opened: ${shots.filter((s) => !s.ok).map((s) => s.name).join(', ') || 'none'}`);
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 700));
} finally {
  console.log('out:', t.out);
  await t.close();
}
