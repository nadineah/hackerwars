// A look at Intensity's Ultra in the real panel (no AI is used): before, during its burst, and after; that choosing it
// moves nothing in the row; and the word about credits under the row.   node scripts/e2e/ultra-look.mjs
import fs from 'node:fs';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const f = await start({ label: 'ultra' });
const rects = () =>
  f.panel.run(`JSON.stringify([...document.querySelectorAll('.level-row button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(b.offsetLeft), Math.round(b.offsetWidth)]; }))`);
try {
  await f.go(fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim(), 9000);
  await f.reopenPanel();
  if (!(await f.panel.run(`!!document.querySelector('.level-row')`))) await f.press('/^\\+?\\s*new theme$/i');
  await sleep(1200);
  await f.panel.run(`document.querySelector('.level-row').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  const before = await rects();
  await f.shot(f.panel, '1-before');
  await f.panel.run(`[...document.querySelectorAll('.level-row button')].find((b) => /ultra/i.test(b.textContent)).click()`);
  await sleep(110);
  const during = await rects();
  await f.shot(f.panel, '2-burst');
  await sleep(600);
  const after = await rects();
  await f.shot(f.panel, '3-after');
  const words = await f.panel.run(`JSON.stringify({ hint: document.querySelector('.intensity-hint')?.textContent, warn: document.querySelector('.intensity-warn')?.textContent, rays: document.querySelectorAll('.ultra-burst i').length })`);
  console.log('before', before, '\nduring', during, '\nafter ', after, '\n', words);
  console.log(before === during && during === after ? 'ok   nothing in the row moved' : 'FAIL the row moved');
  // Advanced: Apply to with where it applies beside it (a line of its own when it does not fit)
  await f.panel.run(`document.querySelector('.mode-switch').click()`);
  await sleep(500);
  await f.panel.run(`document.querySelector('.composer .scope').scrollIntoView({ block: 'center' })`);
  const place = () => f.panel.run(`(() => { const p = document.querySelector('.scope-place'), b = [...document.querySelectorAll('.scope .seg')].pop(); return JSON.stringify({ text: p.textContent, sameRow: Math.abs(p.getBoundingClientRect().top - b.getBoundingClientRect().top) < 12 }); })()`);
  console.log('whole site:', await place());
  await f.shot(f.panel, '4-whole-site');
  await f.panel.run(`[...document.querySelectorAll('.scope .seg')].find((b) => /this page/i.test(b.textContent)).click()`);
  await sleep(500);
  console.log('this page:', await place());
  await f.shot(f.panel, '5-this-page');
  console.log('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
