// Which words does Google Docs count? Tokens with punctuation inside are inserted one at a time (with a space on each
// side, no key press) and taken out again; for each: how much Docs' own counter went up, against a count by white space.
// Also puts the test Doc's text back as it was before today's runs left words in it (undo of everything typed here).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { sleep, start } = await import(pathToFileURL(path.resolve('scripts/e2e/flows-lib.mjs')).href);
const f = await start({ label: 'docs-count-rule' });
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const press = (find) => P(`(() => { const el = ${find}; if (!el) return null; const r = el.getBoundingClientRect(); const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 }; for (const [T, n] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) el.dispatchEvent(new T(n, at)); return true; })()`);
const DIALOG = `[...document.querySelectorAll('[role=dialog]')].find((x) => x.getBoundingClientRect().height > 0 && /Word Count/i.test(x.innerText || ''))`;
async function docsOwnCount(pill) {
  await press(`document.getElementById('docs-tools-menu')`);
  await sleep(600);
  await press(`[...document.querySelectorAll('.goog-menuitem')].find((x) => /^Word count/.test((x.innerText || '').trim()) && x.getBoundingClientRect().height > 0)`);
  await sleep(1300);
  const got = await P(`(() => { const d = ${DIALOG}; if (!d) return null; const m = /Words\\s*([0-9,]+)/.exec(d.innerText.replace(/\\s+/g, ' ')); const box = d.querySelector('input[type=checkbox]'); return { words: m ? Number(m[1].replace(/,/g, '')) : null, shown: box ? box.checked : null }; })()`);
  if (got && pill !== undefined && got.shown !== pill) { await press(`(${DIALOG}).querySelector('input[type=checkbox]')`); await sleep(400); await press(`[...(${DIALOG}).querySelectorAll('button, [role=button]')].find((b) => /^OK$/i.test((b.innerText || '').trim()))`); }
  else await press(`[...(${DIALOG} || document).querySelectorAll('button, [role=button]')].find((b) => /^Cancel$/i.test((b.innerText || '').trim()))`);
  await sleep(700);
  return got;
}
const pill = `(() => { const p = document.querySelector('.kix-documentmetrics-widget'); const m = /([0-9,]+)\\s+words?/.exec(p?.innerText || ''); return m ? Number(m[1].replace(/,/g, '')) : null; })()`;
const text = `window._docs_annotate_getAnnotatedText('').then((a) => a.getText())`;
const white = `((s) => (s.match(/\\S+/g) || []).length)`;
const undo = async () => {
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
};
// waits until the pill has stood still for a second
const settled = async () => { let last = null; let same = 0; for (let i = 0; i < 40; i++) { const v = await P(pill); if (v === last) { if (++same >= 5) return v; } else { same = 0; last = v; } await sleep(200); } return last; };
const TOKENS = ['plain', 'aa.bb', 'aa,bb', 'aa!bb', 'aa?bb', 'aa:bb', 'aa;bb', 'aa-bb', 'aa—bb', 'aa–bb', 'aa/bb', 'aa\\bb', "aa'bb", 'aa’bb', 'aa"bb', 'aa(bb)', 'aa_bb', 'aa@bb', 'aa&bb', 'aa+bb', 'aa=bb', 'aa*bb', 'aa#bb', 'aa%bb', 'aa|bb', 'aa~bb', 'aa<bb', 'aa[bb]', 'aa{bb}', '3.5', '1,000', '10:30', 'www.site.com', 'e.g.', 'aa...bb', 'aa…bb', '-', '—', '...', '&', '5', '#', 'aa.', '.aa', 'a.b.c'];
try {
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  await f.panel.run(`chrome.storage.local.set({ 'site:docs.google.com': [] }).then(() => 'ok')`);
  await f.go(doc, 8000);
  await docsOwnCount(true);
  await sleep(2500);
  // the caret at the end of the document's first paragraph of plain text (a click in the document, then End)
  const at = await P(`(() => { const c = document.querySelector('canvas.kix-canvas-tile-content'); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 215) }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(400);
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
  await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
  await sleep(400);
  const base = { pill: await settled(), white: await P(`${text}.then(${white})`) };
  console.log('before:', JSON.stringify(base));
  const rows = [];
  for (const tok of TOKENS) {
    await f.page.cmd('Input.insertText', { text: ` ${tok}` });
    await sleep(500);
    const p = await settled();
    const w = await P(`${text}.then(${white})`);
    rows.push({ token: tok, docs: p - base.pill, white: w - base.white });
    await undo();
    await sleep(500);
    const back = await settled();
    if (back !== base.pill) { await undo(); await sleep(600); if ((await settled()) !== base.pill) { console.log('could not undo after', tok); break; } }
  }
  console.log('\ntoken | Docs counts | by white space');
  for (const r of rows) console.log(`${r.token.padEnd(14)} ${r.docs}  ${r.white}${r.docs !== r.white ? '   <-- differs' : ''}`);
  console.log('\nafter:', JSON.stringify({ pill: await settled(), white: await P(`${text}.then(${white})`) }));
  await docsOwnCount(false);
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await f.close();
}
