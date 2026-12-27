// Docs' Tools > Word count from a script: do the made-up clicks need the element's place (clientX/clientY)?
// And: with the menu left open by a failed try, what does a second try do when it clicks Tools again, and when it
// first looks whether the item is already showing?
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { sleep, start } = await import(pathToFileURL(path.resolve('scripts/e2e/flows-lib.mjs')).href);
const f = await start({ label: 'docs-click-coords' });
const P = (expr) => f.page.run(`(async () => { try { return JSON.stringify(await (${expr})); } catch (e) { return JSON.stringify('ERROR ' + e.message); } })()`).then((s) => { try { return JSON.parse(s); } catch { return s; } });
const SETUP = `
window.__wwClick = (el, place) => { const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, view: window, ...(place ? { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 } : {}) }; for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, o)); };
window.__wwItem = () => [...document.querySelectorAll('.goog-menuitem')].find((x) => /^Word count/.test((x.textContent || '').trim()) && x.getBoundingClientRect().height > 0);
window.__wwDialog = () => [...document.querySelectorAll('[role=dialog]')].find((x) => x.getBoundingClientRect().height > 0 && /Word Count/i.test(x.textContent || ''));
window.__wwWait = (ms) => new Promise((r) => setTimeout(r, ms));
// one try: tools (unless the item shows already and look is true), item, dialog?
window.__wwTry = async (place, look) => {
  const shown = !!window.__wwItem();
  if (!(look && shown)) window.__wwClick(document.querySelector('#docs-tools-menu'), place);
  await window.__wwWait(500);
  const item = window.__wwItem();
  if (!item) return { menuWasOpen: shown, item: false };
  window.__wwClick(item, place);
  let dlg = null;
  for (let i = 0; i < 15 && !dlg; i++) { await window.__wwWait(200); dlg = window.__wwDialog(); }
  const out = { menuWasOpen: shown, item: true, dialog: !!dlg };
  if (dlg) { const c = [...dlg.querySelectorAll('button, [role=button]')].find((b) => /^Cancel$/i.test((b.textContent || '').trim())); if (c) window.__wwClick(c, true); await window.__wwWait(700); }
  out.menuLeftOpen = !!window.__wwItem();
  return out;
};
'ready'`;
try {
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();
  await f.panel.run(`chrome.storage.local.set({ 'site:docs.google.com': [] }).then(() => 'ok')`);
  const fresh = async () => { await f.go(doc, 7000); await f.page.run(SETUP); };
  await fresh();
  console.log('clicks with no place (0,0), as the AI first wrote them:      ', JSON.stringify(await P('window.__wwTry(false, false)')));
  console.log('  then a second try that clicks Tools again (with places):   ', JSON.stringify(await P('window.__wwTry(true, false)')));
  await fresh();
  console.log('clicks with no place again (a new load):                     ', JSON.stringify(await P('window.__wwTry(false, false)')));
  console.log('  then a second try that looks for the item first (places):  ', JSON.stringify(await P('window.__wwTry(true, true)')));
  await fresh();
  console.log('clicks at each element\'s own place:                           ', JSON.stringify(await P('window.__wwTry(true, true)')));
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  await f.close();
}
