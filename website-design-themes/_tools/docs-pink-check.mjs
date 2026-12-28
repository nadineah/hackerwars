// The Google Docs Pink theme's word goal, tried in the real extension on the test document: the settings, the page
// getting pinker with the words written (and the switch for it), counting while typing and deleting, hearts at each
// quarter and at the goal, Reset, reloading, moving and sizing it. Prints PASS/FAIL lines and keeps pictures. No AI.
// What it types stays in the test document: refill it after (docs-fill.mjs).
//   node website-design-themes/_tools/docs-pink-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { onDocument, sleep } from './docs-ext.mjs';

const t = await onDocument('google-docs-pink', 'pink-check');
const run = (js) => t.page.run(js);
let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const goal = () => run(`(() => { const w = document.querySelector('.ww-pk'); if (!w) return ''; const r = w.getBoundingClientRect(); return JSON.stringify({ count: w.querySelector('.ww-pk-count').textContent, of: w.querySelector('.ww-pk-of').textContent, fill: w.querySelector('.ww-pk-fill').style.width, cls: w.className.replace('ww-pk', '').trim(), k: w.style.getPropertyValue('--ww-k'), box: [r.left, r.top, r.width, r.height].map(Math.round), hearts: w.querySelectorAll('.ww-pk-fx i').length, sky: document.querySelectorAll('.ww-pk-sky i').length, pk: document.body.style.getPropertyValue('--pk'), veil: Number(getComputedStyle(document.body, '::after').opacity).toFixed(2), bar: getComputedStyle(document.querySelector('#docs-toolbar-wrapper')).backgroundColor, on: w.querySelector('.ww-pk-switch').getAttribute('aria-checked'), docs: (document.getElementById('kix-documentmetrics-widget-content')?.textContent || '').trim() }); })()`).then((s) => (s ? JSON.parse(s) : null));
const num = (s) => Number(String(s).replace(/\D/g, ''));
const toEnd = async () => { await t.mouse(700, 500); await sleep(300); await t.key('End', 2); await sleep(300); };
const words = (n, tag = 'rose') => Array.from({ length: n }, (_, i) => `${tag}${i % 7}`).join(' ') + ' ';
const near = async (name) => {
  const g = await goal();
  const clip = { x: Math.max(0, g.box[0] - 30), y: Math.max(0, g.box[1] - 300), width: g.box[2] + 190, height: Math.min(900, g.box[3] + 340), scale: 1.5 };
  clip.height = Math.min(900 - clip.y, clip.height);
  const r = await t.page.cmd('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(path.join(t.out, `${name}.png`), Buffer.from(r.result.data, 'base64'));
};
try {
  const made = await t.ours();
  check('the script runs without an error', made.running === 1 && made.errors.length === 0, JSON.stringify(made.errors));
  await sleep(3000);
  let g = await goal();
  if (g && g.count === '\u2013') { await t.click('.ww-pk-reset'); await sleep(4000); await t.click('document.querySelectorAll(".ww-pk-switch")[1]'); await sleep(300); await t.click('.ww-pk-more'); await sleep(400); g = await goal(); console.log('(Docs was not counting: "Turn on" pressed, and "Keep Docs counting" switched on for this run)'); }
  check('the word goal shows Docs\' own count', !!g && num(g.count) === num((g.docs.match(/\d[\d,. ]*/g) || ['0']).pop()), `widget ${g?.count}, Docs "${g?.docs}"`);
  await t.shot('01-all-pink');

  await t.click('.ww-pk-more');
  await sleep(500);
  check('the little arrow opens the settings', /is-open/.test((await goal()).cls));
  console.log('settings say:', await run(`document.querySelector('.ww-pk-panel').innerText.replace(/\\n+/g, ' | ')`));
  await near('02-settings');
  // a goal the test can type: 50 words, counted from zero
  for (let i = 0; i < 4; i++) { await t.click('.ww-pk-step button:first-child'); await sleep(200); }
  await t.click('.ww-pk-more');
  await sleep(300);
  await t.click('.ww-pk-reset');
  await sleep(2200);
  g = await goal();
  check('the goal is 50, counted from zero', num(g.of) === 50 && g.count === '0', `${g.count} ${g.of}`);
  check('at zero words the page is pale', g.pk === '0.15' && Number(g.veil) > 0.6, `--pk ${g.pk}, veil ${g.veil}, toolbar ${g.bar}`);
  await t.shot('03-pale-at-zero');
  const pale = g;

  await toEnd();
  const seen = [];
  for (const [mark, said] of [[13, /a little pinker/i], [25, /halfway pink/i], [38, /nearly all pink/i]]) {
    await t.keys(words(mark - num((await goal()).count) + 1));
    await sleep(800);
    const m = await goal();
    seen.push(m.pk);
    check(`at ${mark} of 50 words: hearts and a word about it`, m.hearts > 0 && said.test(m.of), `${m.count}: "${m.of}", hearts ${m.hearts}, --pk ${m.pk}`);
    if (mark === 25) { await sleep(1500); await t.shot('04-half-pink'); }
    await sleep(3200);
  }
  check('the page got pinker step by step', Number(seen[0]) > 0.15 && Number(seen[1]) > Number(seen[0]) && Number(seen[2]) > Number(seen[1]), `--pk ${['0.15', ...seen].join(' -> ')}`);
  g = await goal();
  check('and the toolbar with it', g.bar !== pale.bar, `${pale.bar} -> ${g.bar}`);
  for (let i = 0; i < 12; i++) await t.key('Backspace');
  await sleep(1600);
  const less = await goal();
  check('deleting two words takes two off', num(less.count) === num(g.count) - 2, `${g.count} -> ${less.count}`);

  await t.keys(words(50 - num(less.count) + 1, 'bow'));
  await sleep(900);
  let m = await goal();
  check('at the goal: all pink, and a sky of hearts', /is-done/.test(m.cls) && m.pk === '1' && m.sky > 20 && /all pink/i.test(m.of), `${m.count}: ${m.of}, --pk ${m.pk}, hearts in the sky ${m.sky}`);
  await sleep(1300);
  await t.shot('05-goal-hearts');
  await sleep(7000);
  m = await goal();
  check('the hearts are gone again afterwards', m.sky === 0 && m.hearts === 0);

  // the switch
  await t.click('.ww-pk-reset');
  await sleep(1800);
  check('Reset: zero and pale again', (await goal()).count === '0' && (await goal()).pk === '0.15');
  await t.keys(words(3, 'ink'));
  await sleep(1600);
  check('typing right after Reset goes into the document and is counted', (await goal()).count === '3', (await goal()).count);
  await t.click('.ww-pk-more');
  await sleep(400);
  await t.click('.ww-pk-switch');
  await sleep(1800);
  g = await goal();
  check('"Pinker as you write" off: all pink at once', g.on === 'false' && g.pk === '1' && Number(g.veil) < 0.05, `--pk ${g.pk}, veil ${g.veil}`);
  await near('06-switch-off');
  await t.click('.ww-pk-switch');
  await sleep(1800);
  g = await goal();
  check('on again: pale again for 3 of 50 words', g.on === 'true' && Number(g.pk) < 0.3, `--pk ${g.pk}`);
  await t.click('.ww-pk-more');
  await sleep(300);

  const before = await goal();
  await t.reload(11000);
  g = await goal();
  check('after a reload the count, the goal, the switch and how pink it is are as they were', !!g && g.count === before.count && g.of === before.of && g.on === before.on && g.pk === before.pk, `${before.count} ${before.of} pk ${before.pk} -> ${g?.count} ${g?.of} pk ${g?.pk}`);
  check('and nothing is celebrated on opening', !/is-cheer/.test(g.cls) && g.hearts === 0 && g.sky === 0);

  const from = { x: g.box[0] + 60, y: g.box[1] + 10 };
  await t.drag(from, { x: 1180, y: 190 });
  await sleep(500);
  const moved = await goal();
  check('it can be dragged', Math.abs(moved.box[0] - (g.box[0] + 1180 - from.x)) < 6, `${g.box} -> ${moved.box}`);
  await t.click('.ww-pk-more');
  await sleep(500);
  const p = JSON.parse(await run(`(() => { const r = document.querySelector('.ww-pk-panel').getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)); })()`));
  check('near the top right its settings open inside the window', p[0] >= 0 && p[1] >= 0 && p[2] <= 1440 && p[3] <= 900, JSON.stringify(p));
  await t.shot('07-moved-settings');
  await t.click('.ww-pk-more');
  await sleep(300);
  const grip = await t.where('.ww-pk-grip');
  await t.drag(grip, { x: grip.x + 70, y: grip.y + 20 });
  await sleep(500);
  const sized = await goal();
  check('its corner makes it bigger', sized.box[2] > moved.box[2] + 30, `${moved.box[2]} -> ${sized.box[2]} wide`);
  await t.reload(10000);
  const kept = await goal();
  check('place and size are kept over a reload', !!kept && Math.abs(kept.box[0] - sized.box[0]) < 4 && kept.k === sized.k, `${sized.box} -> ${kept?.box}`);
} catch (e) {
  fails++;
  console.log('ERROR', String(e.stack || e).slice(0, 700));
} finally {
  await run(`localStorage.removeItem('ww_docs_pink_v1')`).catch(() => {});
  console.log(fails ? `${fails} FAILED` : 'all passed');
  console.log('out:', t.out);
  await t.close();
}
