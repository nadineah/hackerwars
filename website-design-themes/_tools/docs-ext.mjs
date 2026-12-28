// A built Google Docs theme on the test document in the REAL extension (the test build dist-e2e, the hidden checks'
// signed-in profile), stored the way a theme installed from the website is: its CSS, its pictures, and its script
// (approved). For looking at a theme and trying what its script makes. No AI is used. Run from the repository folder.
//   import { onDocument } from './docs-ext.mjs';  const t = await onDocument('moonlit', 'label');  ...  await t.close();
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from '../../scripts/e2e/flows-lib.mjs';
import { themeFolders } from './audit.mjs';

export { sleep };
const HOST = 'docs.google.com';

/** The theme as the extension stores an installed one: pictures apart (art), named in the CSS by short tokens. */
export function asInstalled(idPart) {
  const folders = themeFolders();
  const id = [...folders.keys()].find((k) => k.includes(idPart));
  if (!id) throw new Error(`No theme matches ${idPart}`);
  const dir = folders.get(id);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'));
  const art = {};
  let css = meta.css;
  for (const p of meta.pictures ?? []) {
    const token = p.hash.slice(0, 12);
    art[`art:${token}`] = { data: `data:image/webp;base64,${fs.readFileSync(path.join(dir, p.file)).toString('base64')}`, w: 0, h: 0, prompt: 'A picture that came with a shared theme' };
    css = css.split(`ww-pic:${p.hash}`).join(`ww-asset-art:${token}`);
  }
  const code = meta.script?.code ?? '';
  const now = Date.now();
  const design = {
    id: 'aaaaaaaa-0000-4000-8000-0000000d0c5a', host: HOST, scope: 'site', name: meta.title, prompt: '', css, ops: [], edits: [], enabled: true, createdAt: now, updatedAt: now,
    community: { themeId: id, versionId: 'v1', version: 1, slug: id, hash: meta.hash, creator: 'Web Whimsy Studio', pathScope: meta.pathScope, displacedIds: [], origin: 'https://webwhimsy.com', installedAt: now },
    ...(code ? { script: { code, about: meta.script.about, approved: [crypto.createHash('sha256').update(code).digest('hex')] } } : {}),
  };
  return { id, dir, meta, art, design };
}

/** A design as the extension saved it for its maker (a folder with design.css, script.js, arts.json and design.json for its added parts): for comparing. */
export function asMade(dir, name = 'As made') {
  const read = (f, d) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : d);
  const code = read('script.js', '').trim();
  const now = Date.now();
  const design = {
    id: 'bbbbbbbb-0000-4000-8000-0000000d0c5a', host: HOST, scope: 'site', name, prompt: '', css: read('design.css', ''), ops: JSON.parse(read('design.json', '{}')).ops ?? [], edits: [], enabled: true, createdAt: now, updatedAt: now,
    ...(code ? { script: { code, about: 'as made', approved: [crypto.createHash('sha256').update(code).digest('hex')] } } : {}),
  };
  return { id: name, dir, meta: { title: name }, art: JSON.parse(read('arts.json', '{}')), design };
}

/**
 * The test browser with the theme on the test document. `theme: false` starts without it (the plain page).
 * Gives: page (cmd, run), shot(name, clip?), mouse(x, y), click(selector or JS giving an element), keys(text),
 * key(name), wheel(dy), setTheme(on), reload(), ours() (what the script made, and its errors), close().
 */
export async function onDocument(idPart, label = 'docs-ext', { theme = true, url } = {}) {
  const t = typeof idPart === 'string' ? asInstalled(idPart) : idPart;
  const f = await start({ label });
  const { page, panel } = f;
  const doc = url ?? fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  /** The theme on or off; or another theme (asInstalled, asMade) in its place. */
  const setTheme = async (on) => {
    const which = on === true ? t : on || null;
    if (which) for (const [k, v] of Object.entries(which.art)) await panel.run(`chrome.storage.local.set({ ${JSON.stringify(k)}: ${JSON.stringify(v)} }).then(() => 'ok')`);
    await panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${HOST}`)}: ${JSON.stringify(which ? [which.design] : [])} }).then(() => 'ok')`);
    await sleep(1200);
  };
  const shot = async (name, clip) => {
    const r = await page.cmd('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
    const file = path.join(f.out, `${name}.png`);
    if (r.result?.data) fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    return file;
  };
  const mouse = async (x, y, { down = true } = {}) => {
    await page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    if (!down) return;
    await page.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await page.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  /** The middle of an element: a selector, or JavaScript that gives the element. */
  const where = (target) => page.run(`(() => { const e = ${/^(document\b|\[\.\.\.|\()/.test(target) ? target : `document.querySelector(${JSON.stringify(target)})`}; if (!e) return ''; const r = e.getBoundingClientRect(); return r.width ? JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : ''; })()`).then((s) => (s ? JSON.parse(s) : null));
  const click = async (target, opts) => {
    const at = await where(target);
    if (at) await mouse(at.x, at.y, opts);
    return !!at;
  };
  const drag = async (from, to) => {
    await page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, button: 'none' });
    await page.cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) await page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8, button: 'left', buttons: 1 });
    await page.cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', clickCount: 1 });
  };
  /** Typed as a person types: real key presses, `gap` ms apart. */
  const keys = async (text, gap = 35) => {
    for (const ch of text) {
      if (ch === '\n') await key('Enter');
      else {
        await page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch });
        await page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
      }
      await sleep(gap);
    }
  };
  const KEYS = { Enter: 13, Escape: 27, Backspace: 8, End: 35, Home: 36, a: 65, v: 86, z: 90 };
  const key = async (name, modifiers = 0) => {
    const base = { key: name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, windowsVirtualKeyCode: KEYS[name], modifiers, ...(name === 'Enter' ? { text: '\r' } : {}) };
    await page.cmd('Input.dispatchKeyEvent', { type: name === 'Enter' ? 'keyDown' : 'rawKeyDown', ...base });
    await page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  const wheel = (dy, x = 720, y = 520) => page.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy });
  const ours = () => page.run(`JSON.stringify({ running: Object.keys(document.documentElement.dataset).filter((k) => /^wwScript[a-z0-9]+$/i.test(k)).length, errors: Object.entries(document.documentElement.dataset).filter(([k]) => /Error/.test(k)).map(([, v]) => v), made: [...new Set([...document.querySelectorAll('[class^="ww-"]')].map((e) => String(e.className).split(' ')[0]))] })`).then(JSON.parse);
  const reload = async (settle = 12000) => { await f.go(doc, settle); };

  await f.go(`https://${HOST}/`, 2500);
  await f.reopenPanel();
  const extension = await panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${extension}`, 2200);
  await page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(extension)}, userScriptsAccess: true }).then(() => 'on').catch((e) => 'failed: ' + e.message)`);
  await setTheme(theme);
  await reload(14000);
  return { ...t, f, page, panel, doc, out: f.out, shot, mouse, click, where, drag, keys, key, wheel, ours, setTheme, reload, close: async () => { await setTheme(false); await f.close(); } };
}
