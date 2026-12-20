// The free tier's limits, live, in the real extension (dist-e2e) and on the website, signed in as the tester while the
// tester's account is a free one (set up by hand beforehand). A screenshot of every step.
//   node scripts/e2e/free-limits.mjs themes    two decorative library themes, a third refused, an accessibility one free
//   node scripts/e2e/free-limits.mjs credits   a request with too little free AI left
//   node scripts/e2e/free-limits.mjs cap       a request while everyone's free AI is at its limit
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const step = process.argv[2] || 'themes';
const say = (...a) => console.log(...a);
const f = await start({ who: 'tester', designer: 'claude-haiku-5-5', artist: 'claude-haiku-5-5', label: `free-${step}` });
let n = 0;
const shot = async (target, name) => {
  const file = `${String(++n).padStart(2, '0')}-${name}`;
  await f.shot(target, file);
  return `${file}.jpg`;
};
const card = () => f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 500) || '(no card)'`);
const openSettings = async () => {
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (b && !document.querySelector('.settings-page')) b.click(); })()`);
  await sleep(1800);
};
const back = () => f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);

const seenPopups = new Set();
try {
  if (step === 'themes') {
    const web = f.page;
    await web.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const [slug, label] of [['panda-youtube', 'first decorative'], ['panda-twitch', 'second decorative'], ['enchanted-night-for-wikipedia-themed', 'third decorative'], ['easy-read-for-twitch-themed', 'accessibility'], ['panda-youtube', 'the first again']]) {
      await web.cmd('Page.navigate', { url: `https://webwhimsy.com/themes/${slug}` });
      await sleep(6000);
      const pressed = await web.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Apply theme|Apply again)$/.test(x.textContent.trim())); if (!b) return 'no Apply button: ' + [...document.querySelectorAll('button')].map((x) => x.textContent.trim()).filter(Boolean).slice(0, 6).join(' / '); b.scrollIntoView({ block: 'center' }); b.click(); return 'pressed'; })()`);
      // the extension asks on the page; its box only turns on when really in view (a test window never is), so its
      // "Confirm in a separate window instead" is used, and Apply theme there is pressed with the mouse, as a person does
      await sleep(2500);
      // (a window that closes as it is answered never answers back: nothing waits on it for long)
      const briefly = (p) => Promise.race([p, sleep(8000).then(() => null)]);
      const click = async (target, x, y) => {
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await briefly(target.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }));
      };
      await click(web, 527, 616);
      // (the newest one: an earlier theme's window may still be open)
      let seenUrl = '';
      const popup = await f.attach((t) => t.url.includes('/confirm.html') && !seenPopups.has(t.url) && (seenUrl = t.url), 20).catch(() => null);
      if (seenUrl) seenPopups.add(seenUrl);
      if (popup) {
        await sleep(2500);
        const at = await briefly(popup.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /Apply/.test(x.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: b.disabled }); })()`).then((s) => (s ? JSON.parse(s) : null)).catch(() => null));
        if (at && !at.disabled) await click(popup, at.x, at.y);
        else say('   (the separate window had no Apply button to press:', JSON.stringify(at), ')');
      } else say('   (no separate confirmation window opened)');
      await sleep(6000);
      const said = await web.run(`[...document.querySelectorAll('.alert, [role=status], [role=alert]')].map((x) => x.textContent.trim()).filter(Boolean).join(' || ').slice(0, 400)`);
      say(`   ${label} (${slug}): ${pressed} -> ${said || '(nothing said)'}  (${await shot(web, `web-${label.replace(/\W+/g, '-')}`)})`);
    }
    await f.reopenPanel();
    await sleep(1200);
    await openSettings();
    say('   extension, account card:', await card(), `(${await shot(f.panel, 'ext-settings')})`);
  } else {
    await f.go('https://www.iana.org/help/example-domains', 2500);
    await f.reopenPanel();
    await sleep(1500);
    await openSettings();
    say('   extension, account card:', await card(), `(${await shot(f.panel, 'ext-settings-before')})`);
    await back();
    await sleep(800);
    say('   sent a request:', await f.type('Make the page a soft cream with a brown serif heading.'));
    const w = await f.waitDone(120_000);
    const after = await f.chat();
    say(`   after ${w.seconds.toFixed(0)} s:`, JSON.stringify({ error: after.error, reply: (after.bubbles.at(-1) ?? '').slice(0, 160) }), `(${await shot(f.panel, 'ext-after-request')})`);
    await openSettings();
    say('   account card afterwards:', await card(), `(${await shot(f.panel, 'ext-settings-after')})`);
    const cost = costOf(await f.transcript());
    say(`   AI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  }
  say('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
