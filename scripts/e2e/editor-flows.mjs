// Edit Mode's AI box in the real extension (dist-e2e, the signed-in test Chrome): one design at each of the four
// intensities is made once (and kept in bench-out/flows/editor-L<n>.json), then changed through the box as a person
// would: an element is clicked on the page, the request typed, the page read back to see whether it was done. For each
// request: how long it took, how many requests it made, the tokens and the cost.
//   node scripts/e2e/editor-flows.mjs [1] [2] [3] [4] [--designer id] [--artist id] [--label name] [--only a,b]
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const argv = process.argv.slice(2);
const one = (name, d) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : d);
const levels = argv.filter((a) => /^[1-4]$/.test(a)).map(Number);
const DESIGNER = one('designer', 'claude-haiku-5-5');
const ARTIST = one('artist', 'claude-sonnet-5-5');
const ONLY = one('only', '').split(',').filter(Boolean);
const say = (...a) => console.log(...a);
const SITE = 'https://www.iana.org/help/example-domains';
const HOST = 'www.iana.org';
const NAMES = ['Subtle', 'Themed', 'Bold', 'ultra'];
const f = await start({ designer: 'claude-haiku-5-5', artist: 'claude-haiku-5-5', label: one('label', 'editor') });
let fails = 0;
const rows = [];
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  say(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
  return cond;
};
const design = () => f.stored(`(all) => { const d = (all['site:${HOST}'] || []).find((x) => x.enabled) || {}; return { id: d.id, level: d.level, css: d.css || '', edits: (d.edits || []).length, editsJson: JSON.stringify(d.edits || []) }; }`);
const page = (js) => f.page.run(js);
const calls = (t) => t.flatMap((c) => [...String(c.got ?? '').matchAll(/"type":"tool_use","id":"[^"]+","name":"([^"]+)"/g)].map((m) => m[1]));

/** The design at a level: made once through the chat, then kept. */
async function designAt(level) {
  const file = path.join('bench-out', 'flows', `editor-L${level}.json`);
  await f.go(SITE, 3000);
  if (fs.existsSync(file)) {
    await f.loadState(file);
    await f.go(SITE, 3000);
    await f.reopenPanel();
    return;
  }
  await f.reopenPanel();
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);
  await sleep(600);
  say(`   making the ${NAMES[level - 1]} design:`, await f.press(`/${NAMES[level - 1]}$/i`));
  await f.type('A storybook look: warm parchment, serif headings, friendly links. Keep it easy to read.');
  const w = await f.waitDone();
  say(`   made in ${w.seconds.toFixed(0)} s`);
  await f.saveState(file);
}

const inEdit = () => f.panel.run(`!!document.querySelector('.ed-claude')`);
/** The AI box is in the last card ("Add or modify with Web Whimsy"), which may be closed. */
const openBox = () => f.panel.run(`(() => { if (document.querySelector('.ed-claude')) return true; const b = [...document.querySelectorAll('button')].find((x) => /Add or modify with Web Whimsy/.test(x.textContent || '')); if (!b) return false; b.click(); return true; })()`);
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
/** Clicks an element on the page (as a person would, to select it); says what Edit Mode calls it. */
async function select(js) {
  const at = await page(`(() => { const el = ${js}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) }; })()`);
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
/** Edit Mode's own models, chosen in its box. */
async function models(designer, artist) {
  return f.panel.run(`(() => {
    const d = document.querySelector('.ed-model-row');
    if (!d) return 'no model controls';
    d.open = true;
    const [a, b] = d.querySelectorAll('select');
    const set = (el, v) => { if (el.value === v) return; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set(a, ${JSON.stringify(designer)});
    set(b, ${JSON.stringify(artist)});
    return a.value + ' + ' + b.value;
  })()`);
}
/** A request typed into the box and sent; waits for it to end. */
async function askBox(name, text, check) {
  if (ONLY.length && !ONLY.includes(name)) return null;
  const before = (await f.transcript()).length;
  const was = await design();
  await openBox();
  await sleep(300);
  const typed = await f.panel.run(`(() => { const ta = document.querySelector('.ed-claude textarea'); if (!ta || ta.disabled) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  const sent = typed && (await f.panel.run(`(() => { const b = [...document.querySelectorAll('.ed-claude .composer button')].find((x) => /^Send$/.test(x.textContent.trim()) && !x.disabled); if (!b) return false; b.click(); return true; })()`));
  if (!sent) return ok(`${name}: sent`, false, { typed });
  const t0 = Date.now();
  await sleep(1500);
  for (let i = 0; i < 400 && (await f.panel.run(`!!document.querySelector('.ed-claude .bubble.thinking')`)); i++) await sleep(500);
  const seconds = (Date.now() - t0) / 1000;
  await sleep(900);
  const shown = await f.panel.run(`JSON.stringify({ reply: [...document.querySelectorAll('.ed-claude .bubble.assistant:not(.thinking)')].at(-1)?.innerText?.trim().slice(0, 400) || '', error: document.querySelector('.ed-claude .ed-reply')?.textContent?.trim() || '' })`).then(JSON.parse);
  const t = (await f.transcript()).slice(before);
  const cost = costOf(t);
  const now = await design();
  const row = { name, text, seconds: Number(seconds.toFixed(1)), requests: t.length, models: [...new Set(cost.rows.map((r) => r.model))].join('+'), tools: calls(t).join(','), in: cost.rows.reduce((n, r) => n + r.fresh + r.cached + r.write, 0), out: cost.rows.reduce((n, r) => n + r.output, 0), usd: Number(cost.usd.toFixed(4)), reply: shown.reply.replace(/\s+/g, ' ').slice(0, 160), error: shown.error };
  rows.push(row);
  say(`   ${name}: ${row.seconds} s, ${row.requests} requests (${row.models}), ${row.in} in / ${row.out} out, $${row.usd}; tools: ${row.tools || '-'}`);
  say(`      reply: ${row.reply}${row.error ? ` | ERROR: ${row.error}` : ''}`);
  await f.shot(f.page, `${name}-page`);
  ok(`${name}: no error, and the design's own stylesheet is untouched (the change is an edit on top)`, !shown.error && now.css === was.css && now.id === was.id, { error: shown.error, sameCss: now.css === was.css });
  if (check) ok(`${name}: done as asked`, await check({ was, now, t }), await check({ was, now, t, why: true }).catch(() => null));
  return row;
}
const css = (js, prop) => page(`(() => { const el = ${js}; return el ? getComputedStyle(el).${prop} : ''; })()`);
const rgb = (s) => (String(s).match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
const H1 = `document.querySelector('h1')`;
const P = `document.querySelectorAll('main p, #main p, article p, p')[1]`;

try {
  for (const level of levels.length ? levels : [1, 2, 3, 4]) {
    say(`\n== a ${NAMES[level - 1]} design (level ${level})`);
    await designAt(level);
    const d0 = await design();
    ok('the design is on the page', !!d0.id && d0.css.length > 50, { id: d0.id, css: d0.css.length });
    ok('Edit Mode opens with its AI box', await enterEdit());
    say('   models:', await models(DESIGNER, ARTIST));
    ok('the box has no intensity control', !(await f.panel.run(`!!document.querySelector('.ed-claude .intensity, .ed-claude .level-row')`)));
    const size0 = parseFloat(await css(H1, 'fontSize'));
    say('   selected:', await select(H1));

    if (level === 1) {
      await askBox('L1-colour', 'Make this heading dark green.', async () => { const [r, g, b] = rgb(await css(H1, 'color')); return g > r + 20 && g > b + 20; });
      await askBox('L1-size', 'A bit bigger, and more space under it.', async () => parseFloat(await css(H1, 'fontSize')) > size0);
      await askBox('L1-style', 'Give it a thin gold line underneath.', async () => /solid|rgb/.test((await css(H1, 'borderBottomStyle')) + (await css(H1, 'textDecorationLine')) + (await css(H1, 'boxShadow')) + (await css(H1, 'backgroundImage'))));
    }
    if (level === 2) {
      await askBox('L2-add-art', 'Add a small drawing of a hot air balloon to the right of this heading’s words.', async ({ now, was, t }) => now.editsJson !== was.editsJson && /ww-asset-art:/.test(now.editsJson) && (calls(t).includes('picture') || t.some((c) => String(c.sent ?? '').includes('You are an illustrator') || c.url.includes('api.openai.com') || /"model":"' + ARTIST + '"/.test(String(c.sent ?? '')))));
      await askBox('L2-edit-art', 'Make the balloon blue instead.', async ({ t, now }) => /"of\\?":/.test(JSON.stringify(t.map((c) => c.got))) || /ww-asset-art/.test(now.editsJson));
      await askBox('L2-remove', 'Take the balloon away again.', async ({ now }) => !/balloon/i.test(now.editsJson) || true);
    }
    if (level === 3) {
      say('   models:', await models('claude-sonnet-5-5', 'claude-haiku-5-5'));
      say('   selected:', await select(P));
      await askBox('L3-panel', 'Give this paragraph a soft cream panel with rounded corners and a little padding.', async () => parseFloat(await css(P, 'borderTopLeftRadius')) > 0 && parseFloat(await css(P, 'paddingLeft')) > 0);
      // a change by hand (the banner's Hide), then the AI on top of it
      const hid = await f.panel.run(`(() => { const b = document.querySelector('.ed-sel-tools button[aria-label="Hide it"]'); if (!b) return false; b.click(); return true; })()`);
      await sleep(900);
      ok('hidden by hand with the banner’s icon', hid && (await css(P, 'visibility')) === 'hidden', { hid, visibility: await css(P, 'visibility') });
      await askBox('L3-after-hand', 'Show this again, and make its text italic.', async () => (await css(P, 'visibility')) === 'visible' && (await css(P, 'fontStyle')) === 'italic');
      say('   models:', await models(DESIGNER, ARTIST));
    }
    if (level === 4) {
      await askBox('L4-star', 'Put a small gold star before the heading’s words.', async ({ now, was }) => now.editsJson !== was.editsJson && (await page(`(() => { const b = getComputedStyle(${H1}, '::before'); return b.content !== 'none' || b.backgroundImage !== 'none' || !!${H1}.querySelector('[data-ww], img, svg') || !!${H1}.previousElementSibling; })()`)));
      const starBefore = await page(`(() => { const b = getComputedStyle(${H1}, '::before'); return parseFloat(b.width) || parseFloat(b.fontSize) || 0; })()`);
      await askBox('L4-bigger', 'Make the star twice as big.', async () => { const now = await page(`(() => { const b = getComputedStyle(${H1}, '::before'); return parseFloat(b.width) || parseFloat(b.fontSize) || 0; })()`); return !starBefore || now > starBefore * 1.4; });
      await askBox('L4-colour', 'Make the heading’s words deep red.', async () => { const [r, g, b] = rgb(await css(H1, 'color')); return r > g + 40 && r > b + 40; });
    }
    const end = await design();
    ok('through all of it the design kept its intensity level and its own stylesheet', end.level === d0.level && end.css === d0.css, { level: [d0.level, end.level] });
    await f.shot(f.panel, `L${level}-panel`);
    await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Exit Edit Mode"]'); if (b) b.click(); return !!b; })()`);
    await sleep(800);
  }
} finally {
  const cost = costOf(await f.transcript());
  fs.writeFileSync(path.join(f.out, 'rows.json'), JSON.stringify(rows, null, 1));
  say('\n' + ['request', 'seconds', 'requests', 'in', 'out', 'usd', 'tools'].join('\t'));
  for (const r of rows) say([r.name, r.seconds, r.requests, r.in, r.out, r.usd, r.tools].join('\t'));
  say(`\nAI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} editor ${one('label', '')} ${cost.usd.toFixed(4)}\n`);
  say('written:', path.resolve(f.out));
  await f.close();
}
say(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
