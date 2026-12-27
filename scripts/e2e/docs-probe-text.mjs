// Google Docs' own function for extensions, _docs_annotate_getAnnotatedText(id) (found by docs-memory-probe2.mjs):
//  a. what getText() gives (lengths and counts only, never the text), for our own extension id and for no id
//  b. does it follow an edit, and how soon; is one answer live or must it be asked again
//  c. while typing by keys for some seconds: when Docs' pill changes against the text (is the pill "three seconds behind"?)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { sleep, start } = await import(pathToFileURL(path.resolve('scripts/e2e/flows-lib.mjs')).href);
const f = await start({ label: 'docs-memory-probe3' });
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const say = (name, v) => console.log(`\n-- ${name}\n${JSON.stringify(v).slice(0, 3000)}`);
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
const words = `((s) => (String(s).match(/\\S+/g) || []).length)`;
const clickDoc = async () => {
  const at = await P(`(() => { const c = document.querySelector('canvas.kix-canvas-tile-content'); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 200) }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(500);
};
const undo = async (n) => {
  for (let i = 0; i < n; i++) {
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90 });
    await sleep(150);
  }
};
try {
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  await f.panel.run(`chrome.storage.local.set({ 'site:docs.google.com': [] }).then(() => 'ok')`);
  const extId = await f.panel.run('chrome.runtime.id');
  await f.go(doc, 8000);
  const own = await docsOwnCount(true);
  await sleep(3500);
  say('Docs\' own count', { dialog: own?.words, pill: await P(pill) });

  // a. what the function answers
  for (const [name, id] of [['our own extension id', extId], ['no id (an empty text)', '']]) {
    say(`getAnnotatedText with ${name}`, await P(`(async () => { const t0 = performance.now(); const a = await Promise.race([window._docs_annotate_getAnnotatedText(${JSON.stringify(id)}), new Promise((d) => setTimeout(() => d('no answer in 5 s'), 5000))]); if (!a || typeof a !== 'object') return { answer: String(a) }; const text = a.getText(); const sel = a.getSelection(); const ann = a.getAnnotations(); return { ms: Math.round(performance.now() - t0), textType: typeof text, length: typeof text === 'string' ? text.length : null, words: typeof text === 'string' ? ${words}(text) : null, selection: Array.isArray(sel) ? sel.length + ' range(s)' : typeof sel, annotations: ann && typeof ann === 'object' ? Object.keys(ann).slice(0, 8) : typeof ann }; })()`));
  }

  // b. does one answer follow an edit, or must it be asked again
  await P(`window._docs_annotate_getAnnotatedText(${JSON.stringify(extId)}).then((a) => { window.__wwA = a; return true; })`);
  await clickDoc();
  await f.page.cmd('Input.insertText', { text: ' zebrayak walrusquokka numbat ' });
  await sleep(250);
  say('0.25 s after three words were inserted with no key press', await P(`(async () => { const kept = window.__wwA.getText(); const t0 = performance.now(); const fresh = (await window._docs_annotate_getAnnotatedText(${JSON.stringify(extId)})).getText(); return { keptAnswerWords: ${words}(kept), keptHasNew: kept.includes('zebrayak'), askedAgainWords: ${words}(fresh), askedAgainHasNew: fresh.includes('zebrayak'), askingAgainMs: Math.round((performance.now() - t0) * 10) / 10, pill: ${pill} }; })()`));
  await sleep(600);
  await undo(1);
  await sleep(800);

  // c. typing by keys for some seconds: the text's count and the pill's, every 100 ms
  const watch = P(`new Promise((done) => { const t0 = performance.now(); const rows = []; let lastT = null; let lastP = null; const iv = setInterval(async () => { const now = Math.round(performance.now() - t0); const t = ${words}((await window._docs_annotate_getAnnotatedText(${JSON.stringify(extId)})).getText()); const p = ${pill}; if (t !== lastT || p !== lastP) { rows.push([now, t, p]); lastT = t; lastP = p; } if (now > 14000) { clearInterval(iv); done(rows); } }, 100); })`);
  await sleep(500);
  const text = 'one two three four five six seven eight nine ten ';
  for (const ch of text) {
    const key = ch === ' ' ? { key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32 } : { key: ch, code: `Key${ch.toUpperCase()}`, text: ch, windowsVirtualKeyCode: ch.toUpperCase().charCodeAt(0) };
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
    await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    await sleep(110);
  }
  const rows = await watch;
  say('typing ten words by keys (about 5.5 s of typing from 500 ms on): [ms, words in the text, words on the pill] at each change', rows);
  await undo(70);
  await sleep(3500);
  say('at the end', { pill: await P(pill), text: await P(`window._docs_annotate_getAnnotatedText(${JSON.stringify(extId)}).then((a) => ({ words: ${words}(a.getText()), typedGone: !/zebrayak|seven eight/.test(a.getText()) }))`) });
  await docsOwnCount(false);
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await f.close();
}
