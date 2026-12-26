// Edit Mode's AI writes the theme's script (docs/spec-javascript.md), in the real extension with the real AI (dist-e2e,
// the signed-in test Chrome; a few cents). On a page with no theme yet:
//   - the box has Interactive Effects beside Allow Artwork
//   - a request that needs a script: the script is saved on a theme made for it, as a version; the approval dialog
//     shows over Edit Mode; nothing runs before "Save and Enable JavaScript"; after it, the effect follows the pointer
//   - "take it away again": the script goes and stops on the open page
//   - Interactive Effects unticked: no script is written, and the reply says what it needs
//   node scripts/e2e/editor-script.mjs [--designer id]
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const DESIGNER = argv.includes('--designer') ? argv[argv.indexOf('--designer') + 1] : 'claude-haiku-5-5';
const SITE = 'https://www.iana.org/help/example-domains';
const HOST = 'www.iana.org';
const H1 = `document.querySelector('h1')`;
const say = (...a) => console.log(...a);
let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  say(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '')?.slice(0, 600));
  return cond;
};

const f = await start({ label: 'editor-script' });
const design = () => f.stored(`(all) => { const d = (all['site:${HOST}'] || []).find((x) => x.enabled) || {}; const c = Object.entries(all).filter(([k]) => k.startsWith('convo:')).map(([, v]) => v).find((v) => v.designId === d.id); return { id: d.id, name: d.name, edits: (d.edits || []).length, code: d.script?.code || '', about: d.script?.about || '', approved: (d.script?.approved || []).length, off: !!d.script?.off, versions: (c?.messages || []).filter((m) => m.snapshot).map((m) => (m.changes || []).join(' | ')) }; }`);
const marks = () => f.page.run(`JSON.stringify(Object.keys(document.documentElement.dataset).filter((k) => k.startsWith('wwScript')))`).then(JSON.parse);
const dialog = () => f.panel.run(`!!document.querySelector('.js-dialog')`);
const inEdit = () => f.panel.run(`!!document.querySelector('.ed-claude')`);
const openBox = () => f.panel.run(`(() => { if (document.querySelector('.ed-claude')) return true; const b = [...document.querySelectorAll('button')].find((x) => /Add or modify with AI/.test(x.textContent || '')); if (!b) return false; b.click(); return true; })()`);
async function enterEdit() {
  if (await inEdit()) return true;
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);
  await sleep(400);
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Edit Mode"]'); if (b) b.click(); return !!b; })()`);
  for (let i = 0; i < 30 && !(await f.panel.run(`!!document.querySelector('.ed-head')`)); i++) await sleep(500);
  await sleep(1500);
  for (let i = 0; i < 12 && !(await inEdit()); i++) {
    await openBox();
    await sleep(500);
  }
  return inEdit();
}
const exitEdit = async () => {
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Exit Edit Mode"]'); if (b) b.click(); return !!b; })()`);
  await sleep(1500);
};
async function select(js) {
  const at = await f.page.run(`(() => { const el = ${js}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) }; })()`);
  if (!at) return null;
  await sleep(300);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await f.page.cmd('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  for (let i = 0; i < 16; i++) {
    const name = await f.panel.run(`document.querySelector('.ed-sel-name')?.textContent || ''`);
    if (name) return name;
    await sleep(300);
  }
  return '';
}
/** A request typed into the box and sent; waits for it to end. Says the reply, what could not be done, and its cost. */
async function askBox(name, text) {
  const before = (await f.transcript()).length;
  await openBox();
  await sleep(300);
  const typed = await f.panel.run(`(() => { const ta = document.querySelector('.ed-claude textarea'); if (!ta || ta.disabled) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  const sent = typed && (await f.panel.run(`(() => { const b = [...document.querySelectorAll('.ed-claude .composer button')].find((x) => /^Send$/.test(x.textContent.trim()) && !x.disabled); if (!b) return false; b.click(); return true; })()`));
  if (!sent) return ok(`${name}: sent`, false, { typed }) && null;
  const t0 = Date.now();
  await sleep(1500);
  for (let i = 0; i < 400 && (await f.panel.run(`!!document.querySelector('.ed-claude .bubble.thinking')`)); i++) await sleep(500);
  await sleep(900);
  const shown = await f.panel.run(`JSON.stringify({ reply: [...document.querySelectorAll('.ed-claude .bubble.assistant:not(.thinking)')].at(-1)?.innerText?.trim().slice(0, 600) || '', error: document.querySelector('.ed-claude .ed-reply')?.textContent?.trim() || '' })`).then(JSON.parse);
  const t = (await f.transcript()).slice(before);
  const cost = costOf(t);
  say(`   ${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s, ${t.length} requests, $${cost.usd.toFixed(4)}`);
  say(`      reply: ${shown.reply.replace(/\s+/g, ' ').slice(0, 300)}${shown.error ? ` | ERROR: ${shown.error}` : ''}`);
  await f.shot(f.panel, `${name}-panel`);
  return shown;
}
/** How the heading is drawn with the pointer at a place (its transform, and its own inline style). */
const lookAt = async (x, y) => {
  await f.page.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sleep(700);
  return f.page.run(`(() => { const el = ${H1}; return getComputedStyle(el).transform + ' | ' + (el.getAttribute('style') || '') + ' | ' + el.className; })()`);
};

try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  // Chrome's own switch for user scripts (it does not stay on between runs)
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2000);
  await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
  await sleep(600);
  await f.go(SITE, 3000);
  await f.reopenPanel();

  ok('no theme on this page to begin with', !(await design()).id);
  ok('Edit Mode opens with its AI box', await enterEdit());
  await f.panel.run(`(() => { const d = document.querySelector('.ed-model-row'); const a = d?.querySelector('select'); if (!a || a.value === ${JSON.stringify(DESIGNER)}) return; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(a, ${JSON.stringify(DESIGNER)}); a.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const boxes = await f.panel.run(`JSON.stringify((() => { const row = document.querySelector('.ed-claude .ed-checks'); const labels = [...(row?.querySelectorAll('label') ?? [])]; const tops = labels.map((l) => Math.round(l.getBoundingClientRect().top)); return { words: labels.map((l) => l.textContent.trim().replace(/\\s*\\(.*$/, '')), ticked: labels.map((l) => l.querySelector('input').checked), oneRow: tops.length === 2 && Math.abs(tops[0] - tops[1]) < 6, fits: labels.every((l) => l.getBoundingClientRect().right <= innerWidth) }; })())`).then(JSON.parse);
  ok('the box has Allow Artwork and Interactive Effects on one row; Interactive Effects is ticked', boxes.words.join('|') === 'Allow Artwork|Interactive Effects' && boxes.ticked[1] === true && boxes.oneRow && boxes.fits, boxes);
  await f.shot(f.panel, 'box');
  say('   selected:', await select(H1));

  // ---- a request that needs a script
  const first = await askBox('lean', 'Make this heading lean a little toward the mouse pointer as I move it around the page.');
  let d = await design();
  ok('a theme was made here, with a script and what it does; it is not approved', !!d.id && d.code.length > 40 && d.about.length > 10 && d.approved === 0 && !first?.error, { ...d, code: d.code.slice(0, 200) });
  ok('…saved as a version of the theme (“Script: added”)', d.versions.some((v) => /Script: added/.test(v)), d.versions);
  ok('the script keeps to the rules it was given (whimsy.signal, no eval, no network)', /whimsy\.(signal|onStop)/.test(d.code) && !/\beval\(|new Function|fetch\(|XMLHttpRequest|document\.write/.test(d.code), d.code.slice(0, 400));
  ok('the approval dialog shows over Edit Mode, and nothing runs before it is answered', (await dialog()) && (await marks()).length === 0, { dialog: await dialog(), marks: await marks() });
  ok('the reply says it starts once approved', /approv/i.test(first?.reply ?? ''), first?.reply);
  await f.shot(f.panel, 'dialog');
  fs.writeFileSync(path.join(f.out, 'script.js'), d.code);
  await f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => x.textContent.trim() === 'Save and Enable JavaScript'); b?.click(); return !!b; })()`);
  await sleep(2500);
  d = await design();
  ok('Save and Enable JavaScript: approved, the dialog goes, the script runs on the open page', d.approved === 1 && !(await dialog()) && (await marks()).length === 1, { approved: d.approved, marks: await marks() });
  await exitEdit();
  const left = await lookAt(80, 300);
  const right = await lookAt(1100, 300);
  ok('out of Edit Mode, the heading follows the pointer (it is drawn differently with the pointer left and right)', left !== right, { left, right });
  await f.shot(f.page, 'lean-page');

  // ---- taken away again
  ok('back in Edit Mode', await enterEdit());
  say('   selected:', await select(H1));
  const gone = await askBox('remove', 'Take the leaning toward the pointer away again.');
  d = await design();
  ok('“take it away again”: the theme has no script any more, and it stopped on the open page', !d.code && (await marks()).length === 0 && !gone?.error, { code: d.code.slice(0, 120), marks: await marks(), versions: d.versions });
  ok('…as a version too (“Script: removed”)', d.versions.some((v) => /Script: removed/.test(v)), d.versions);

  // ---- Interactive Effects unticked: no script
  await f.panel.run(`(() => { const box = [...document.querySelectorAll('.ed-claude .ed-checks label')].find((l) => /Interactive Effects/.test(l.textContent))?.querySelector('input'); if (box?.checked) box.click(); return !!box; })()`);
  await sleep(400);
  const off = await askBox('unticked', 'Make this heading shake for a moment every time I press a key.');
  d = await design();
  ok('Interactive Effects unticked: no script is written, and the reply says it needs Interactive Effects', !d.code && /Interactive Effects/i.test(`${off?.reply}`), { code: d.code.slice(0, 120), reply: off?.reply });
} catch (e) {
  fails++;
  say('error:', String(e?.message ?? e).slice(0, 500));
} finally {
  const cost = costOf(await f.transcript());
  say(`\nAI cost of this run: $${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} editor-script ${cost.usd.toFixed(4)}\n`);
  say('written:', path.resolve(f.out));
  await f.close();
}
say(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
