// The Moonlit theme's word goal, tried in the real extension on the test document: the settings, the three finishes,
// counting while typing and deleting, the glitter on the way, Reset, reloading, switching Docs' own count on, moving
// and sizing it, and the fireflies' waking and settling. Prints PASS/FAIL lines and keeps pictures. No AI is used.
// What it types stays in the test document: refill it after (docs-fill.mjs).
//   node website-design-themes/_tools/docs-goal-check.mjs [theme id part] [--only settings,finishes,count,...]
import fs from 'node:fs';
import path from 'node:path';
import { onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const want = (part) => !only || only.includes(part);
const t = await onDocument(args[0] && !args[0].startsWith('--') ? args[0] : 'moonlit', 'goal-check');
const run = (js) => t.page.run(js);
let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const goal = () => run(`(() => { const w = document.querySelector('.ww-goal'); if (!w) return ''; const r = w.getBoundingClientRect(); return JSON.stringify({ count: w.querySelector('.ww-goal-count').textContent, of: w.querySelector('.ww-goal-of').textContent, fill: w.querySelector('.ww-goal-fill').style.width, cls: w.className.replace('ww-goal', '').trim(), finish: w.dataset.finish, k: w.style.getPropertyValue('--ww-k'), box: [r.left, r.top, r.width, r.height].map(Math.round), sparks: w.querySelectorAll('.ww-goal-fx i').length, prize: !!w.querySelector('.ww-goal-prize svg'), docs: (document.getElementById('kix-documentmetrics-widget-content')?.textContent || '').trim(), kept: localStorage.getItem('ww_moonlit_study_v1') }); })()`).then((s) => (s ? JSON.parse(s) : null));
const num = (s) => Number(String(s).replace(/\D/g, ''));
/** Types a goal into the widget's settings (they must be open) and presses Enter. */
const typeGoal = async (n) => {
  await t.click('.ww-goal-step input');
  await sleep(250);
  await t.keys(String(n));
  await t.key('Enter');
  await sleep(400);
};
const docsCount = (g) => num((g.docs.match(/\d[\d,. ]*/g) || ['0']).pop());
const near = async (name, pad = 150, scale = 1.5) => {
  const g = await goal();
  const clip = { x: Math.max(0, g.box[0] - 30), y: Math.max(0, g.box[1] - pad - 190), width: Math.min(1440, g.box[2] + 190), height: g.box[3] + pad + 220, scale };
  clip.height = Math.min(900 - clip.y, clip.height);
  const r = await t.page.cmd('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(path.join(t.out, `${name}.png`), Buffer.from(r.result.data, 'base64'));
};
const toEnd = async () => { await t.mouse(700, 500); await sleep(300); await t.key('End', 2); await sleep(300); };
const words = (n, tag = 'moth') => Array.from({ length: n }, (_, i) => `${tag}${i % 7}`).join(' ') + ' ';
const settle = () => sleep(1600);

try {
  const made = await t.ours();
  check('the script runs without an error', made.running === 1 && made.errors.length === 0, JSON.stringify(made.errors));
  await sleep(3000);
  let g = await goal();
  if (g && g.count === '\u2013') { await t.click('.ww-goal-reset'); await sleep(4000); await t.click('document.querySelectorAll(".ww-goal-switch")[1]'); await sleep(300); await t.click('.ww-goal-more'); await sleep(400); g = await goal(); console.log('(Docs was not counting: "Turn on" pressed, and "Keep Docs counting" switched on for this run)'); }
  check('the word goal is there and shows Docs\' own count', !!g && num(g.count) === docsCount(g) - (JSON.parse(g.kept || '{}').docs ? Object.values(JSON.parse(g.kept).docs)[0]?.base ?? 0 : 0), `widget ${g?.count}, Docs "${g?.docs}"`);
  check('nothing of the switching-on is left open', (await run(`[...document.querySelectorAll('.goog-menu, [role="dialog"]')].filter((m) => m.offsetParent).length + (document.body.classList.contains('ww-wc-setup') ? 1 : 0) + document.querySelectorAll('#docs-menubar .goog-control-hover, #docs-menubar .goog-control-open').length`)) === 0);
  await near('01-goal');

  if (want('settings')) {
    await t.click('.ww-goal-more');
    await sleep(500);
    g = await goal();
    check('the little arrow opens the settings', /is-open/.test(g.cls) && (await run(`getComputedStyle(document.querySelector('.ww-goal-panel')).display`)) === 'block');
    await near('02-settings', 260);
    console.log('settings say:', await run(`document.querySelector('.ww-goal-panel').innerText.replace(/\\n+/g, ' | ')`));
    await typeGoal(2000);
    check('a goal can be typed into the settings', num((await goal()).of) === 2000, (await goal()).of);
    await t.click('.ww-goal-step button:first-child');
    await sleep(300);
    check('100 words fewer with the minus button', num((await goal()).of) === 1900, (await goal()).of);
    await t.click('.ww-goal-step button:last-child');
    await sleep(300);
    check('and back with the plus button', num((await goal()).of) === 2000);
    await t.click('.ww-goal-switch');
    await sleep(300);
    check('the sparkles switch turns off', (await run(`document.querySelector('.ww-goal-switch').getAttribute('aria-checked')`)) === 'false');
    await t.click('.ww-goal-switch');
    await sleep(300);
    check('and on again', (await run(`document.querySelector('.ww-goal-switch').getAttribute('aria-checked')`)) === 'true');
  }

  if (want('finishes')) {
    if (!/is-open/.test((await goal()).cls)) { await t.click('.ww-goal-more'); await sleep(400); }
    for (const [i, name] of ['potion', 'fireworks', 'moon'].entries()) {
      await t.click(`document.querySelectorAll('.ww-goal-finish')[${i}]`);
      let mid = null;
      for (const [ms, tag] of [[500, 'a'], [1300, 'b'], [1500, 'c'], [1500, 'd']]) {
        await sleep(ms);
        // (the sample first: a whole-window picture takes long enough for a three-second preview to be over)
        if (tag === 'b') mid = { g: await goal(), sparks: await run(`document.querySelectorAll('.ww-burst i').length`), seen: await run(`[...document.querySelectorAll('.ww-burst i, .ww-goal-fx i')].filter((i) => Number(getComputedStyle(i).opacity) > 0.2).length`) };
        if (name === 'fireworks') await t.shot(`03-${name}-${tag}`); else await near(`03-${name}-${tag}`, 330);
      }
      g = mid.g;
      console.log(`  ${name}: sparks that can be seen at that moment: ${mid.seen}`);
      check(`choosing ${name} shows it`, g.finish === name && /is-finishing/.test(g.cls) && (name === 'fireworks' ? mid.sparks > 50 && mid.seen > 5 : g.prize), g.cls);
      await sleep(3400);
      g = await goal();
      check(`after ${name} is shown, the count is as before`, !/is-done|is-finishing/.test(g.cls) && (await run(`document.querySelectorAll('.ww-goal-sky').length`)) === 0, g.cls);
    }
    await t.click('document.querySelectorAll(".ww-goal-finish")[0]');
    await sleep(6200);
    await t.click('.ww-goal-more');
    await sleep(400);
    check('the arrow closes the settings', !/is-open/.test((await goal()).cls));
  }

  if (want('count')) {
    await toEnd();
    const before = await goal();
    await t.keys(' ' + words(5));
    await settle();
    g = await goal();
    check('typing five words adds five', num(g.count) === num(before.count) + 5 && num(g.count) === docsCount(g) - (docsCount(before) - num(before.count)), `${before.count} -> ${g.count}, Docs "${g.docs}"`);
    for (let i = 0; i < 12; i++) await t.key('Backspace');
    await settle();
    const after = await goal();
    check('deleting two words takes two off', num(after.count) === num(g.count) - 2, `${g.count} -> ${after.count}`);
    await t.keys(words(2));
    await settle();
  }

  if (want('fireflies')) {
    await toEnd();
    await t.keys('glow ', 60);
    const lit = await run(`JSON.stringify({ cls: document.querySelector('.ww-firefly-layer').className, moving: document.querySelector('.ww-firefly').getAnimations().filter((a) => a.playState === 'running').length, rate: document.querySelector('.ww-firefly').getAnimations()[0]?.playbackRate })`);
    check('fireflies wake while typing', /is-typing/.test(lit) && JSON.parse(lit).moving > 0 && JSON.parse(lit).rate === 2, lit);
    await sleep(2200);
    const slow = await run(`JSON.stringify({ cls: document.querySelector('.ww-firefly-layer').className, rate: document.querySelector('.ww-firefly').getAnimations()[0]?.playbackRate })`);
    check('a second after the last key they slow', /is-slowing/.test(slow) && !/is-typing/.test(slow), slow);
    await sleep(6200);
    const rest = await run(`JSON.stringify({ cls: document.querySelector('.ww-firefly-layer').className, opacity: Number(getComputedStyle(document.querySelector('.ww-firefly-layer')).opacity).toFixed(2), moving: document.querySelector('.ww-firefly').getAnimations().filter((a) => a.playState === 'running').length })`);
    check('and are at rest about seven seconds after it', !/is-typing|is-slowing/.test(rest) && JSON.parse(rest).moving === 0 && Number(JSON.parse(rest).opacity) < 0.62, rest);
  }

  if (want('milestones')) {
    // a goal the test can type: 100 words, counted from zero
    await t.click('.ww-goal-more');
    await sleep(400);
    await typeGoal(100);
    await t.click('.ww-goal-more');
    await sleep(300);
    await t.click('.ww-goal-reset');
    await sleep(500);
    g = await goal();
    check('the goal is 100 now, counted from zero', num(g.of) === 100 && g.count === '0', `${g.count} ${g.of}`);
    await toEnd();
    for (const [mark, said] of [[25, /a quarter in/i], [50, /halfway/i], [75, /nearly there/i]]) {
      await t.keys(words(mark - num((await goal()).count) + 1, 'fern'));
      await sleep(700);
      const m = await goal();
      await near(`04-glitter-${mark}`, 120);
      check(`glitter at ${mark} of 100 words, with a word about it`, m.sparks > 0 && said.test(m.of) && /is-cheer/.test(m.cls), `${m.count}: "${m.of}", sparks ${m.sparks}`);
      await sleep(3600);
      check('then the goal is shown again, and the glitter is gone', /100/.test((await goal()).of) && (await goal()).sparks === 0);
    }
    g = await goal();
    await t.keys(words(100 - num(g.count) + 1, 'owl'));
    await sleep(700);
    let m = await goal();
    check('reaching the goal plays the finish', /is-done/.test(m.cls) && /is-finishing/.test(m.cls) && /goal reached/i.test(m.of), `${m.count}: ${m.cls}`);
    for (const [ms, tag] of [[0, 'a'], [900, 'b'], [1100, 'c'], [1300, 'd'], [1300, 'e']]) { await sleep(ms); await near(`05-finish-${tag}`, 330); }
    await sleep(1600);
    m = await goal();
    await near('05-finish-rest', 330);
    check('and it stays as reached, with the full count below', /is-done/.test(m.cls) && !/is-finishing/.test(m.cls) && num(m.count) >= 100 && /goal reached/i.test(m.of), `${m.count} ${m.of}`);
    await t.shot('05-finish-page');
    await t.keys(words(3, 'elm'));
    await settle();
    const more = await goal();
    check('the count goes on past the goal, without a second finish', num(more.count) === num(m.count) + 3 && !/is-finishing/.test(more.cls), `${more.count}`);
  }

  if (want('reset')) {
    const before = await goal();
    await t.click('.ww-goal-reset');
    await sleep(500);
    g = await goal();
    check('Reset starts from zero', g.count === '0' && !/is-done/.test(g.cls), `${before.count} -> ${g.count}; ${g.cls}`);
    // (no click into the page first: the writing must still have the keyboard)
    await t.keys(words(4, 'ink'));
    await settle();
    g = await goal();
    check('typing right after Reset goes into the document and is counted', g.count === '4', `count ${g.count}, Docs "${g.docs}"`);
    // words from before the Reset deleted: the count goes below zero and says so (the owner, 2026-12-29)
    for (let i = 0; i < 7; i++) await t.key('Backspace', 2);
    await settle();
    g = await goal();
    check('deleting more than was written since Reset shows a negative count', g.count === '\u22123' && g.fill === '0%', `count ${g.count}, fill ${g.fill}, Docs "${g.docs}"`);
    await t.keys(' ' + words(7, 'oak'));
    await settle();
    g = await goal();
    check('...and writing counts up from there', g.count === '4', `count ${g.count}, Docs "${g.docs}"`);
    await near('06-after-reset');
  }

  if (want('reload')) {
    const before = await goal();
    await t.reload(11000);
    g = await goal();
    check('after a reload the count, the goal and the finish are as they were', !!g && g.count === before.count && g.of === before.of && g.finish === before.finish, `${before.count} ${before.of} -> ${g?.count} ${g?.of}`);
    check('and nothing is celebrated on opening', !/is-finishing|is-cheer/.test(g.cls) && g.sparks === 0, g.cls);
    // (typed straight away, without a click: what a reload alone does in this test browser, to compare the switching-on with)
    await t.keys(words(2, 'bay'));
    await settle();
    console.log(`(typing straight after a plain reload, without a click: ${g.count} -> ${(await goal()).count})`);
  }

  if (want('switch-on')) {
    // Docs forgets "Display word count while typing" on every reload. After a fresh load each time:
    // "Keep Docs counting" off: the theme changes nothing by itself, and "Turn on" ticks it once (and opens the
    // settings); the person switches "Keep Docs counting" on: it is ticked by itself on opening; switched off: not.
    const seen = () => run(`JSON.stringify({ count: document.querySelector('.ww-goal-count')?.textContent ?? null, button: document.querySelector('.ww-goal-reset')?.textContent ?? null, label: document.querySelector('.ww-goal-reset')?.getAttribute('aria-label') ?? null, keep: document.querySelectorAll('.ww-goal-switch')[1]?.getAttribute('aria-checked') ?? null, open: document.querySelector('.ww-goal').classList.contains('is-open'), menus: [...document.querySelectorAll('.goog-menu')].filter((m) => m.offsetParent).length, dialogs: [...document.querySelectorAll('[role="dialog"]')].filter((m) => m.offsetParent).length, hover: document.querySelectorAll('#docs-menubar .goog-control-hover, #docs-menubar .goog-control-open').length, keyboard: document.activeElement?.className?.toString().slice(0, 28) ?? '' })`).then(JSON.parse).catch(() => null);
    const tidy = (s) => s.menus === 0 && s.dialogs === 0 && s.hover === 0 && /texteventtarget/.test(s.keyboard);
    const keepSwitch = 'document.querySelectorAll(".ww-goal-switch")[1]';
    await run(`(() => { const k = 'ww_moonlit_study_v1'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.keep = false; localStorage.setItem(k, JSON.stringify(s)); return true; })()`);
    await t.reload(9000);
    let s = await seen();
    check('"Keep Docs counting" off: after a reload Docs is not counting, and the theme changes nothing by itself', s.count === '\u2013' && s.button === 'Turn on' && /this once/.test(s.label) && s.keep === 'false' && tidy(s), JSON.stringify(s));
    await near('07-turn-on');
    await t.click('.ww-goal-reset');
    let t0 = Date.now(), came = 0;
    while (Date.now() - t0 < 8000 && !came) { await sleep(300); s = await seen(); if (s?.count && s.count !== '\u2013') came = Date.now() - t0; }
    await sleep(1500);
    s = await seen();
    check('pressing "Turn on" switches Docs\' count on, opens the settings, and decides nothing for later', came > 0 && s.button === 'Reset' && s.keep === 'false' && s.open, came ? `the count came ${(came / 1000).toFixed(1)} s after the press` : 'no count after 8 s');
    check('no menu or dialog is left open, and the keyboard is with the writing', tidy(s), JSON.stringify(s));
    await near('07-settings-with-keep', 420);
    await t.click(keepSwitch);
    await sleep(400);
    check('"Keep Docs counting" can be switched on there', (await seen()).keep === 'true');
    await t.click('.ww-goal-more');
    for (let round = 1; round <= 2; round++) {
      await t.f.go(t.doc, 500);
      t0 = Date.now();
      came = 0;
      while (Date.now() - t0 < 14000 && !came) { await sleep(400); s = await seen(); if (s?.count && s.count !== '\u2013') came = Date.now() - t0; }
      await sleep(1500);
      s = await seen();
      check(`with "Keep Docs counting" on: on opening the document again the count is switched on by itself (round ${round})`, came > 0 && tidy(s), came ? `the count came ${(came / 1000).toFixed(1)} s after the page was ready` : 'no count after 14 s; ' + JSON.stringify(s));
    }
    await t.click('.ww-goal-more');
    await sleep(500);
    await t.click(keepSwitch);
    await sleep(400);
    await t.click('.ww-goal-more');
    await t.reload(9000);
    s = await seen();
    check('"Keep Docs counting" switched off again: after a reload nothing is changed by itself', s.count === '\u2013' && s.button === 'Turn on' && s.keep === 'false' && tidy(s), JSON.stringify(s));
    await t.click('.ww-goal-reset');
    await sleep(4000);
    check('and "Turn on" works again', (await seen()).button === 'Reset', JSON.stringify(await seen()));
    await t.click('.ww-goal-more');
    await sleep(300);
  }

  if (want('move')) {
    g = await goal();
    const from = { x: g.box[0] + 60, y: g.box[1] + 12 };
    await t.drag(from, { x: 1180, y: 190 });
    await sleep(500);
    const moved = await goal();
    check('it can be dragged', Math.abs(moved.box[0] - (g.box[0] + 1180 - from.x)) < 6 && Math.abs(moved.box[1] - (g.box[1] + 190 - from.y)) < 6, `${g.box} -> ${moved.box}`);
    await t.click('.ww-goal-more');
    await sleep(500);
    const p = await run(`(() => { const r = document.querySelector('.ww-goal-panel').getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)); })()`);
    const [pl, pt, pr, pb] = JSON.parse(p);
    check('near the top right its settings open inside the window', pl >= 0 && pt >= 0 && pr <= 1440 && pb <= 900, p);
    await t.shot('08-moved-settings');
    await t.click('.ww-goal-more');
    await sleep(300);
    const grip = await t.where('.ww-goal-grip');
    await t.drag(grip, { x: grip.x + 70, y: grip.y + 20 });
    await sleep(500);
    const sized = await goal();
    check('its corner makes it bigger', sized.box[2] > moved.box[2] + 30 && Number(sized.k) > 1, `${moved.box[2]} -> ${sized.box[2]} wide, k ${sized.k}`);
    await near('09-bigger', 60);
    await t.reload(10000);
    const kept = await goal();
    check('place and size are kept over a reload', !!kept && Math.abs(kept.box[0] - sized.box[0]) < 4 && Math.abs(kept.box[1] - sized.box[1]) < 4 && kept.k === sized.k, `${sized.box} -> ${kept?.box}`);
  }
  await t.shot('10-end');
} catch (e) {
  fails++;
  console.log('ERROR', String(e.stack || e).slice(0, 700));
} finally {
  // the test profile is left as found: the goal's own notes are removed
  await run(`localStorage.removeItem('ww_moonlit_study_v1')`).catch(() => {});
  console.log(fails ? `${fails} FAILED` : 'all passed');
  console.log('out:', t.out);
  await t.close();
}
