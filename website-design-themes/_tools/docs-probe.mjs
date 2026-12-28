// Reads Google Docs' page structure (with a theme on, optionally something opened) for writing a theme's rules: what
// draws an element's edges and background, and the classes around a piece of text. Never prints the account's details.
//   node docs-probe.mjs --theme <id part> [--open <selector>] --text "Comments" --sel "<selector>" ...
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { SWEEP_PROFILE, TEST_DOC, themeOnLoad } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
let css = '';
if (opt('--theme')) {
  const folders = themeFolders();
  const id = [...folders.keys()].find((k) => k.includes(opt('--theme')));
  css = asExtension(fs.readFileSync(path.join(folders.get(id), 'theme.css'), 'utf8'));
}
const b = await launch({ headless: true, width: 1440, height: 900, profile: SWEEP_PROFILE });
try {
  const { page } = b;
  if (css) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: themeOnLoad(css) });
  await page.goto(opt('--url', TEST_DOC), 6000);
  if (opt('--open')) {
    const at = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(opt('--open'))}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (at) for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    await sleep(1800);
  }
  const describe = `(e) => { const s = getComputedStyle(e); const path = []; for (let n = e; n && n !== document.body && path.length < 4; n = n.parentElement) path.unshift(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\\s+/).slice(0, 3).join('.') : '')); return { path: path.join(' > '), border: s.border, outline: s.outline, shadow: s.boxShadow, bg: s.backgroundColor, color: s.color, font: s.fontFamily.slice(0, 40) + ' ' + s.fontSize }; }`;
  for (const t of all('--text')) {
    const found = await page.eval(`(() => { const d = ${describe}; const hits = [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(t)}); return hits.slice(0, 3).map(d); })()`);
    console.log(`text "${t}":`, JSON.stringify(found, null, 1));
  }
  for (const s of all('--sel')) {
    const found = await page.eval(`(() => { const d = ${describe}; return [...document.querySelectorAll(${JSON.stringify(s)})].slice(0, 3).map(d); })()`);
    console.log(`selector ${s}:`, JSON.stringify(found, null, 1));
  }
} finally {
  await b.close();
}
