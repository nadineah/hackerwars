// Does a word count widget written by the AI follow what a person does besides typing? (owner, 2026-12-26: pasted
// words, a deleted paragraph.) A saved run's design and script (docs-script-chat.mjs: turnN.css, turnN.js) are put on
// the test Doc with no AI, the script approved and run by the extension itself, and the widget's number is read against
// the document's own count: after words are put in without any key press (as a paste from the mouse menu), after a
// paste with Ctrl+V, and after a whole paragraph is selected and deleted. What was changed is undone at the end.
//   node scripts/e2e/docs-widget-edits.mjs --run bench-out/flows/<run folder> [--turn 3]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, usual) => { const i = argv.lastIndexOf(`--${name}`); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : usual; };
const RUN = one('run', '');
const TURN = one('turn', '3');
const css = fs.readFileSync(path.join(RUN, `turn${TURN}.css`), 'utf8');
// (the saved file begins with a line of what the script does; the script itself follows)
const code = fs.readFileSync(path.join(RUN, `turn${TURN}.js`), 'utf8').split('\n').slice(1).join('\n').trim();

const f = await start({ label: 'widget-edits' });
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const truth = () => P(`fetch(location.pathname.replace(/\\/edit.*$/, '/export?format=txt')).then(async (r) => ((await r.text()).trim().match(/\\S+/g) || []).length)`);
const widget = () => P(`(() => { const w = [...document.querySelectorAll('[class^="ww-"], [class*=" ww-"]')].find((e) => /word/i.test(e.className) && /\\d/.test(e.innerText || '')); const m = w && /\\d[\\d,]*/.exec(w.innerText.replace(/2,000|2000/g, '')); return m ? Number(m[0].replace(/,/g, '')) : null; })()`);
const key = async (k, code, vk, modifiers = 0) => {
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
};
const click = async (x, y, count = 1) => {
  for (let c = 1; c <= count; c++) for (const type of ['mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: c });
};
/**
 * The widget's number against the document's: the document is asked once (its address for the plain text answers
 * with an error page when asked every second), then the widget is watched until it shows that number (or `maxMs`).
 */
const follow = async (name, maxMs = 24000) => {
  const t0 = Date.now();
  await sleep(2500);
  const d = await truth();
  let w = null;
  for (;;) {
    w = await widget();
    if (w === d || Date.now() - t0 > maxMs) break;
    await sleep(1000);
  }
  const line = { step: name, widget: w, document: d, agrees: w === d, afterSeconds: Math.round((Date.now() - t0) / 1000) };
  console.log(JSON.stringify(line));
  return line;
};
const out = [];
try {
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  // Chrome's switch for user scripts (it does not stay on in the test profile), then the design with its script approved
  await f.go('https://docs.google.com/', 2500);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  console.log('user scripts:', await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'on').catch((e) => 'failed: ' + e.message)`));
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const d = { id: 'aaaaaaaa-0000-4000-8000-00000000beef', host: 'docs.google.com', scope: 'site', name: 'Widget test', prompt: '', css, ops: [], edits: [], enabled: true, createdAt: 1, updatedAt: 2, script: { code, about: 'test', approved: [hash] } };
  await f.panel.run(`chrome.storage.local.set({ 'site:docs.google.com': [${JSON.stringify(d)}] }).then(() => 'ok')`);
  await f.page.cmd('Emulation.setDeviceMetricsOverride', { width: 1046, height: 924, deviceScaleFactor: 1, mobile: false });
  await f.go(doc, 7000);
  console.log('script:', await P(`Object.entries(document.documentElement.dataset).filter(([k]) => /^wwScript/.test(k))`));
  out.push(await follow('at the start'));
  const at = await P(`(() => { const c = document.querySelector('canvas.kix-canvas-tile-content'); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 260), para: { x: Math.round(r.left + 200), y: Math.round(r.top + 215) } }; })()`);
  // words put in with no key press at all (a paste from the mouse menu, dictation, a suggestion taken)
  await click(at.x, at.y);
  await sleep(400);
  await f.page.cmd('Input.insertText', { text: ' alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu ' });
  out.push(await follow('twelve words put in with no key press'));
  // a paste with Ctrl+V (the browser's own paste, from the clipboard)
  await f.page.run(`navigator.clipboard.writeText(' one two three four five six seven eight ').catch(() => null)`).catch(() => null);
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2, commands: ['paste'] });
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
  out.push(await follow('a paste with Ctrl+V'));
  // a whole paragraph selected (three clicks) and deleted
  await click(at.para.x, at.para.y, 3);
  await sleep(400);
  await key('Delete', 'Delete', 46);
  out.push(await follow('a paragraph selected and deleted'));
  await f.shot(f.page, 'after');
} finally {
  for (let i = 0; i < 12; i++) { await key('z', 'KeyZ', 90, 2); await sleep(150); }
  await sleep(3000);
  console.log('document after undo:', await truth(), 'words');
  fs.writeFileSync(path.join(f.out, 'result.json'), JSON.stringify(out, null, 1));
  await f.close();
}
