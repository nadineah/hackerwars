// A set of pictures of a Docs theme with a word goal, for looking it over: the page, its goal's states and settings,
// its finishes, and some of Docs' own parts with it on. Taken in the real extension on the test document, with the
// account's picture hidden (anon-docs.js). Run docs-fill.mjs first, and again after (the last picture types a few words).
//   node website-design-themes/_tools/docs-showcase.mjs <moonlit|pink> <folder to write to>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { onDocument, sleep } from './docs-ext.mjs';

const [which, outDir] = process.argv.slice(2);
const T = {
  moonlit: { id: 'moonlit', key: 'ww_moonlit_study_v1', w: 'ww-goal', base: { goal: 2000, sparkle: true, finish: 'potion', keep: true, k: 1 } },
  pink: { id: 'google-docs-pink', key: 'ww_docs_pink_v1', w: 'ww-pk', base: { goal: 500, pinker: true, keep: true, k: 1 } },
}[which];
if (!T || !outDir) throw new Error('usage: docs-showcase.mjs <moonlit|pink> <folder>');
fs.mkdirSync(outDir, { recursive: true });
const sharp = createRequire(path.resolve('web/package.json'))('sharp');
const anon = fs.readFileSync(path.join(import.meta.dirname, 'anon-docs.js'), 'utf8');
const t = await onDocument(T.id, `showcase-${which}`);
const run = (js) => t.page.run(js);
const docId = (t.doc.match(/\/d\/([\w-]+)/) || [])[1];
/** What the goal keeps, set for a picture, and the page opened afresh with it. */
const load = async (over = {}, mine = { base: 0, peak: 0 }, settle = 11000) => {
  await run(`localStorage.setItem(${JSON.stringify(T.key)}, ${JSON.stringify(JSON.stringify({ ...T.base, ...over, docs: { [docId]: { ...mine, t: Date.now() } } }))})`);
  await t.reload(settle);
  await run(anon);
};
const save = async (name, clip, scale = 1) => {
  await t.mouse(1290, 470, { down: false });
  const r = await t.page.cmd('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale } } : {}) });
  await sharp(Buffer.from(r.result.data, 'base64')).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(outDir, `${name}.jpg`));
  console.log('  ', name);
};
/** The goal and what is above it, close up. */
const goalBox = async (up = 330, wide = 230) => {
  const b = JSON.parse(await run(`(() => { const r = document.querySelector('.${T.w}').getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.width, r.height]); })()`));
  const y = Math.max(0, b[1] - up);
  return { x: 0, y, width: Math.min(1440, b[0] + b[2] + wide), height: Math.min(900 - y, b[3] + up + 40) };
};
const esc = async () => { for (let i = 0; i < 3; i++) { await t.key('Escape'); await sleep(250); } };
const opened = async (name, target, wait = 1400) => { await t.click(target); await sleep(wait); await save(name); await esc(); };

try {
  const total = Number(String(await run(`document.getElementById('kix-documentmetrics-widget-content')?.textContent ?? ''`)).replace(/\D/g, '')) || 166;
  await load();
  await save('01-page');
  await save('02-goal', await goalBox(60, 120), 2);
  await t.click(`.${T.w}-more`);
  await sleep(600);
  await save('03-settings', await goalBox(which === 'moonlit' ? 470 : 300), 2);

  if (which === 'moonlit') {
    // the three finishes, as shown when one is chosen in the settings
    for (const [i, name, frames] of [[0, 'potion', [[1300, 'a'], [3500, 'b']]], [1, 'fireworks', [[2300, 'a']]], [2, 'moon', [[1500, 'a'], [3300, 'b']]]]) {
      await t.click(`document.querySelectorAll('.ww-goal-finish')[${i}]`);
      for (const [ms, tag] of frames) {
        await sleep(ms);
        if (name === 'fireworks') await save(`04-${name}`); else await save(`04-${name}-${tag}`, await goalBox(640), 1.5);
      }
      await sleep(Math.max(600, 6200 - frames.reduce((a, [ms]) => a + ms, 0)));
    }
    await t.click('document.querySelectorAll(".ww-goal-finish")[0]');
    await sleep(6000);
    // the glitter on the way (shown here by switching "Sparkles on the way" off and on)
    await t.click('.ww-goal-switch');
    await sleep(400);
    await t.click('.ww-goal-switch');
    await sleep(650);
    await save('05-glitter', await goalBox(470), 2);
    await t.click('.ww-goal-more');
    // the goal reached: how it rests
    await load({ goal: 100 }, { base: 0, peak: 4 });
    await save('06-reached', await goalBox(200, 160), 2);
    await load({ goal: 100, finish: 'moon' }, { base: 0, peak: 4 });
    await save('06-reached-moon', await goalBox(200, 160), 2);
  } else {
    await t.click(`.${T.w}-more`);
    // how pink: pale at no words, halfway, all pink
    await load({ goal: 500 }, { base: total, peak: 0 });
    await sleep(1500);
    await save('04-pale');
    await load({ goal: 500 }, { base: Math.max(0, total - 250), peak: 2 });
    await sleep(1500);
    await save('04-half');
    await load({ goal: 100 }, { base: 0, peak: 4 });
    await save('04-all-pink-goal', await goalBox(60, 120), 2);
  }
  // Docs not counting: what the goal says then
  await load({ keep: false });
  await save('07-turn-on', await goalBox(60, 120), 2);
  await t.click(`.${T.w}-reset`);
  await sleep(3500);
  await t.click(`.${T.w}-more`);
  await sleep(400);

  // some of Docs' own parts with the theme on
  await load();
  await opened('08-file-menu', '#docs-file-menu');
  await opened('08-format-menu', '#docs-format-menu');
  await opened('08-styles', '[aria-label^="Styles list"]');
  await opened('08-font-list', '#docs-font-family');
  await t.click('#docs-tools-menu');
  await sleep(700);
  await t.click(`[...document.querySelectorAll('.goog-menuitem')].filter((m) => m.offsetParent && /^Preferences/.test(m.textContent)).pop()`);
  await sleep(1600);
  await save('08-dialog');
  await esc();
  await opened('08-comments', '#docs-docos-commentsbutton', 2500);
  await t.click('#docs-docos-commentsbutton');
  await sleep(900);
  await t.mouse(50, 155);
  await sleep(1800);
  await run(anon);
  await save('08-outline');
  await t.click('[aria-label="Hide tabs & outlines"]');
  await sleep(700);

  if (which === 'pink') {
    // the goal reached while writing: a sky of hearts (four words are typed at the end of the document)
    await load({ goal: 100 }, { base: Math.max(0, total - 97), peak: 3 });
    await t.mouse(700, 500);
    await sleep(300);
    await t.key('End', 2);
    await sleep(400);
    await t.keys(' rose petal sugar plum ');
    await sleep(2300);
    await save('09-goal-hearts');
  }
  await run(`localStorage.removeItem(${JSON.stringify(T.key)})`);
  fs.writeFileSync(path.join(outDir, 'made.txt'), new Date().toISOString());
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 700));
} finally {
  await t.close();
}
