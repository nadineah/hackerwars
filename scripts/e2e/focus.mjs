// The focus tools in a real browser with the test build: the floating timer appears when switched on, opens, starts,
// keeps one timer for every tab, and time per site is counted (only when switched on). No AI is called.
//   WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs && node scripts/e2e/focus.mjs [--shots <folder>]
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './harness.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const page = (title) => `<!doctype html><html><head><title>${title}</title><style>body{font:16px/1.6 Georgia,serif;margin:40px auto;max-width:720px;color:#222;background:#fbfaf7}</style></head><body><h1>${title}</h1>${'<p>Some long reading for a quiet afternoon. '.repeat(3)}</p>`.repeat(1) + '<p>'.concat('Words '.repeat(400), '</p></body></html>');
const { SITE, page: tab, panel, ok, done } = await launch({ pages: { '/': page('A reading page'), '/two': page('Another page') } });

const shot = async (target, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  const r = await target.cmd('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(r.result.data, 'base64'));
};
const hostThere = () => tab.run(`!!document.querySelector('ww-focus')`);

try {
  ok('nothing shows while the focus tools are off', !(await hostThere()));
  await panel.run(`chrome.storage.local.set({ 'ww-focus': { widget: true, track: true, look: 'teacup', focus: 25, rest: 5, longRest: 15, rounds: 4 } })`);
  await sleep(1200);
  ok('switched on, the widget appears on the open page at once', await hostThere());
  await shot(tab, '1-folded');

  // open it: a click on the button in the corner (its shadow root is closed, so like a person: by where it is)
  const [w, h] = JSON.parse(await tab.run(`JSON.stringify([innerWidth, innerHeight])`));
  const click = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased']) await tab.cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  await click(w - 18 - 40, h - 18 - 22);
  await sleep(600);
  await shot(tab, '2-open');
  // start: the first control button, inside the opened card (bottom-right); its place depends on the card's size
  const before = await panel.run(`chrome.storage.local.get('ww-focus-state').then((r) => r['ww-focus-state'] ?? null)`);
  ok('no timer is running yet', !before || before.since === null, before);
  // (the card is 296 px wide in the corner; start is the round button under the time, about 222 px from the right edge and 111 from the bottom)
  let started = false;
  for (const dy of [111, 104, 118]) {
    for (const dx of [222, 214, 230]) {
      await click(w - dx, h - dy);
      await sleep(250);
      const st = await panel.run(`chrome.storage.local.get('ww-focus-state').then((r) => r['ww-focus-state'] ?? null)`);
      if (st && typeof st.since === 'number') { started = true; break; }
    }
    if (started) break;
  }
  ok('the start button starts one timer, kept for every tab', started);
  await sleep(1500);
  await shot(tab, '3-running');

  // a second tab shows the same running timer
  await tab.cmd('Target.createTarget', { url: `${SITE}/two` });
  await sleep(2500);
  const state = await panel.run(`chrome.storage.local.get('ww-focus-state').then((r) => r['ww-focus-state'])`);
  ok('the timer is still running after another page opens', typeof state?.since === 'number', state);

  // time per site: counted while the page is looked at (beats every 5 s, kept every 30 s or when hidden)
  await panel.run(`chrome.tabs.query({ url: '${SITE}/' }).then((t) => chrome.tabs.update(t[0].id, { active: true }))`);
  await tab.run(`window.focus()`);
  for (let i = 0; i < 8; i++) {
    await tab.cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200 + i * 10, y: 300 });
    await sleep(5000);
  }
  const times = await panel.run(`chrome.storage.local.get('ww-time').then((r) => r['ww-time'] ?? null)`);
  const counted = times ? Object.values(times).flatMap((d) => Object.entries(d)) : [];
  ok('time on the site is counted under its name only (no address, no title)', counted.some(([host, s]) => host === '127.0.0.1' && s > 0) && !JSON.stringify(times).includes('reading'), times);

  await panel.run(`chrome.storage.local.set({ 'ww-focus': { widget: false, track: false } })`);
  await sleep(1000);
  ok('switched off, the widget goes away', !(await hostThere()));
  // the settings page shows the section
  await panel.run(`document.querySelector('[aria-label="Settings"], button[title="Settings"]')?.click()`);
  await sleep(800);
  ok('the panel builds without errors', panel.errors.length === 0, panel.errors);
} catch (e) {
  ok('the run finished', false, String(e?.stack ?? e));
}
await done();
