// A look at a built Docs theme in the real extension on the test document: the page, what its script made, close-ups
// of the parts named, and (--open a,b,c) some things opened and pictured one after another:
//   file, tools, styles, share, outline, comments, link, scrolled   (a menu's id part, or one of these names)
//   node website-design-themes/_tools/docs-ext-look.mjs <theme id part> [label] [--open file,styles,share] [--size 1920x1080]
import fs from 'node:fs';
import { onDocument, sleep } from './docs-ext.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const [idPart, label = 'look'] = args;
const t = await onDocument(idPart, label.startsWith('--') ? 'look' : label);
/** A close-up, twice the size, of the area round an element. */
const closeUp = async (name, selector, pad = 14) => {
  const r = await t.page.run(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return ''; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top, width: r.width, height: r.height }); })()`);
  if (!r) return console.log('not there:', selector);
  const b = JSON.parse(r);
  const clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + 2 * pad, height: b.height + 2 * pad, scale: 2 };
  const shot = await t.page.cmd('Page.captureScreenshot', { format: 'png', clip });
  fs.writeFileSync(`${t.out}/${name}.png`, Buffer.from(shot.result.data, 'base64'));
};
const esc = async () => { for (let i = 0; i < 3; i++) { await t.key('Escape'); await sleep(250); } };
const OPEN = {
  styles: ['[aria-label^="Styles list"]'],
  share: ['#docs-titlebar-share-client-button [role="button"]', 5000],
  comments: ['#docs-docos-commentsbutton', 2500],
  link: ['#insertLinkButton'],
  meet: ['#docs-meet-in-editors-entrypointbutton', 2500],
  bullets: ['#bulletedListPresetMenuButton'],
};
try {
  if (opt('--size', '')) {
    const [width, height] = opt('--size').split('x').map(Number);
    await t.page.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(1500);
  }
  console.log('made:', JSON.stringify(await t.ours()));
  console.log('page:', await t.page.run(`JSON.stringify({ w: innerWidth, h: innerHeight, htmlBg: getComputedStyle(document.documentElement).backgroundColor, menus: [...document.querySelectorAll('.goog-menu')].filter((m) => m.offsetParent).length, counter: document.getElementById('kix-documentmetrics-widget-content')?.textContent ?? null, goal: (document.querySelector('.ww-goal, .ww-pk')?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 80) })`));
  await t.shot('01-top');
  await closeUp('02-goal', '.ww-goal, .ww-pk', 20);
  await closeUp('03-header', '#docs-chrome', 0);
  await closeUp('04-book', '.companion-collapser-button-container', 30);
  let n = 5;
  for (const what of opt('--open', '').split(',').filter(Boolean)) {
    const name = `${String(n++).padStart(2, '0')}-${what}`;
    if (what === 'scrolled') { await t.wheel(700); await sleep(1200); await t.shot(name); await t.wheel(-700); await sleep(600); continue; }
    if (what === 'outline') {
      await t.mouse(50, 155);
      await sleep(1800);
      await t.shot(name);
      await t.click('[aria-label="Hide tabs & outlines"]');
      await sleep(700);
      continue;
    }
    const [target, wait = 1300] = OPEN[what] ?? [`#docs-${what}-menu`];
    console.log(`${what}: opened ${await t.click(target)}`);
    await sleep(wait);
    await t.shot(name);
    await esc();
  }
  await sleep(300);
} catch (e) {
  console.log('ERROR', String(e.stack || e).slice(0, 600));
} finally {
  console.log('out:', t.out);
  await t.close();
}
