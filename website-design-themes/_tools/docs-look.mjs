// A look at Google Docs in the hidden checks' signed-in profile: the test document (or another address), with or without a
// theme, and optionally one thing opened on it. Prints what is on the page (never the account's name or address).
//   node docs-look.mjs [--theme <id part>] [--url <address>] [--open <selector>] [--name <file>]
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { SWEEP_PROFILE, TEST_DOC, themeOnLoad } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const url = opt('--url', TEST_DOC);
const out = path.join(import.meta.dirname, '../audit/docs');
fs.mkdirSync(out, { recursive: true });
let css = '';
if (opt('--theme')) {
  const folders = themeFolders();
  const id = [...folders.keys()].find((k) => k.includes(opt('--theme')));
  if (!id) throw new Error(`No theme matches ${opt('--theme')}`);
  css = asExtension(fs.readFileSync(path.join(folders.get(id), 'theme.css'), 'utf8'));
}
const b = await launch({ headless: true, width: 1440, height: 900, profile: SWEEP_PROFILE });
try {
  const { page } = b;
  if (css) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: themeOnLoad(css) });
  await page.send('Page.navigate', { url });
  await sleep(7000);
  // (scrolled down this many pixels, with the mouse wheel over the page)
  if (opt('--scroll')) {
    for (let left = Number(opt('--scroll')); left > 0; left -= 400) await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: Math.min(400, left) });
    await sleep(1500);
  }
  if (opt('--open')) {
    const at = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(opt('--open'))}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (at) for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    console.log('opened:', !!at);
    await sleep(1500);
  }
  const info = await page.eval(`(() => ({ elements: document.querySelectorAll('*').length, signedIn: !!document.querySelector('[aria-label*="Google Account"]'), editor: !!document.querySelector('.kix-appview-editor'), pages: document.querySelectorAll('.kix-page-paginated, .kix-page').length, canvas: document.querySelectorAll('canvas.kix-canvas-tile-content').length, themed: !!document.getElementById('ww-theme') }))()`);
  console.log(JSON.stringify(info));
  const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  const file = path.join(out, `${opt('--name', 'look')}.jpg`);
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log('written:', file);
} finally {
  await b.close();
}
