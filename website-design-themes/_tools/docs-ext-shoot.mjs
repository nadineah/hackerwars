// The library's two pictures of a Docs theme that has a script, taken in the REAL extension (the stand-in the other
// tools use cannot run a script, so what the script makes would be missing): before.png (no theme) and after.png, at
// twice the size, into the theme's screenshots folder. The account's picture and name are hidden (anon-docs.js).
// Run docs-fill.mjs first: the pictures show the test document as it is.
//   node website-design-themes/_tools/docs-ext-shoot.mjs <theme id part> [--keep <localStorage key>=<json>]
import fs from 'node:fs';
import path from 'node:path';
import { onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const keep = args.includes('--keep') ? args[args.indexOf('--keep') + 1] : '';
const anon = fs.readFileSync(path.join(import.meta.dirname, 'anon-docs.js'), 'utf8');
const t = await onDocument(args[0], 'shoot', { theme: false });
const dir = path.join(t.dir, 'screenshots');
fs.mkdirSync(dir, { recursive: true });
const shoot = async (name) => {
  await t.page.run(anon);
  await t.mouse(1300, 560, { down: false }); // (the pointer rests off the page and the toolbar)
  await sleep(500);
  const r = await t.page.cmd('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1440, height: 900, scale: 2 } });
  fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(r.result.data, 'base64'));
  console.log('written:', path.join(dir, `${name}.png`));
};
try {
  await shoot('before');
  // (what the theme's script keeps in the browser, set for the picture: e.g. a goal that suits the test document)
  if (keep) await t.page.run(`localStorage.setItem(${JSON.stringify(keep.slice(0, keep.indexOf('=')))}, ${JSON.stringify(keep.slice(keep.indexOf('=') + 1))})`);
  await t.setTheme(true);
  await t.reload(13000);
  console.log('made:', JSON.stringify(await t.ours()));
  await shoot('after');
  if (keep) await t.page.run(`localStorage.removeItem(${JSON.stringify(keep.slice(0, keep.indexOf('=')))})`);
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await t.close();
}
