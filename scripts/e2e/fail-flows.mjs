// Failures in the real extension (dist-e2e, in the signed-in test Chrome): the connection gone before and during a
// request, the panel reloaded, the page reloaded or gone elsewhere while a design is made, and stopping. The network
// is cut at the browser (nothing on our server or a provider is touched); the designs are made by the cheapest model.
//   node scripts/e2e/fail-flows.mjs [offline] [mid] [panel] [reload] [away] [stop]     (none named: all)
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const want = process.argv.slice(2);
const runs = (name) => !want.length || want.includes(name);
const say = (...a) => console.log(...a);
const f = await start({ designer: 'claude-haiku-5-5', artist: 'claude-haiku-5-5', label: 'failures' });
const SITE = 'https://example.com/';
let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  say(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const net = (offline) => f.worker.cmd('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
/** What the panel shows: the error (and whether it offers to try again), whether it is busy, what is in the box. */
const look = () =>
  f.panel
    .run(`JSON.stringify({ error: document.querySelector('.chat-error')?.childNodes[0]?.textContent?.trim() || document.querySelector('.error')?.textContent?.trim() || '', again: !!document.querySelector('.retry-btn'), busy: !!document.querySelector('.bubble.thinking'), box: document.querySelector('textarea')?.value || '', bubbles: [...document.querySelectorAll('.bubble')].map((b) => (b.className.includes('user') ? 'USER: ' : 'AI: ') + b.textContent.trim().slice(0, 160)) })`)
    .then(JSON.parse);
const designs = (host = 'example.com') => f.stored(`(all) => (all['site:${host}'] || []).map((d) => ({ id: d.id, on: d.enabled, css: (d.css || '').length }))`);
const chats = () => f.stored(`(all) => Object.entries(all).filter(([k]) => k.startsWith('convo:')).map(([, c]) => ({ host: c.host, users: c.messages.filter((m) => m.role === 'user').length, last: (c.messages.at(-1)?.text || '').slice(0, 200) }))`);
const RAW = /\b[45]\d\d\b|API error|TypeError|Failed to fetch|JSON|undefined|stack/;
const wipe = async () => {
  await f.panel.run(`chrome.storage.local.get(null).then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => /^(site|convo|art):/.test(k))))`);
  await f.go(SITE, 2500);
  await f.reopenPanel();
  await sleep(800);
  await f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); })()`);
  await sleep(600);
};
const applied = () => f.page.run(`!!document.querySelector('style[data-whimsyweb], style[id^="whimsyweb"], style[id^="ww-"]') || [...document.querySelectorAll('style')].some((s) => /whimsy|ww-/.test(s.id + s.className))`).catch(() => false);

try {
  if (runs('offline')) {
    say('\n== no connection when it is sent, then "Try again" once there is one');
    await wipe();
    await net(true);
    ok('typed and sent', await f.type('Make this page a cosy cream and brown, with a serif heading.'));
    await f.waitDone(60_000);
    let v = await look();
    say('   shown:', JSON.stringify(v));
    await f.shot(f.panel, 'offline-error');
    ok('no connection: said in plain words that nothing was changed, with "Try again", and it is not left busy', /internet connection/.test(v.error) && /Nothing was changed/.test(v.error) && v.again && !v.busy && !RAW.test(v.error), v);
    ok('...what was typed is back in the box, and nothing was saved', /cosy cream/.test(v.box) && (await designs()).length === 0, [v.box, await designs()]);
    await net(false);
    ok('"Try again" pressed', !!(await f.press('/^Try again$/')));
    const w = await f.waitDone();
    v = await look();
    const d = await designs();
    const c = await chats();
    say('   after trying again:', JSON.stringify({ seconds: w.seconds, error: v.error, designs: d, chats: c }));
    ok('with the connection back it is made, once: one design, one message of theirs in the chat', !v.error && d.length === 1 && d[0].on && d[0].css > 20 && c.length === 1 && c[0].users === 1, [v, d, c]);
  }

  if (runs('mid')) {
    say('\n== the connection goes while the design is being written');
    await wipe();
    await net(false);
    ok('typed and sent', await f.type('Make this page a calm sea blue, with rounded corners on the box.'));
    await sleep(Number(process.env.CUT_AFTER_MS) || 1500);
    await net(true);
    const w = await f.waitDone(120_000);
    let v = await look();
    const d = await designs();
    say('   shown:', JSON.stringify({ seconds: w.seconds, ...v, designs: d }));
    await f.shot(f.panel, 'mid-error');
    // (either it had not been saved yet: nothing is changed and it says so; or it had: the design stays, and the reply says the checking stopped)
    const cut = !!v.error && !RAW.test(v.error) && d.length === 0;
    const kept = await f.stored(`(all) => Object.entries(all).filter(([k]) => k.startsWith('convo:')).map(([, c]) => c.messages.at(-1)?.text || '').join(' | ')`);
    say('   the reply as kept:', JSON.stringify(kept));
    const saved = d.length === 1 && d[0].css > 20 && /saved and applied, but I couldn’t finish checking it/.test(kept) && !RAW.test(kept);
    // (the whole turn was over before the connection went: nothing failed)
    const finished = d.length === 1 && !v.error && w.seconds < 4;
    ok('the connection goes part way: it ends (not left busy), in plain words, with nothing half-made: either nothing was changed, or the design is saved and the reply says so', !v.busy && (cut || saved) && !finished, [v, d, kept]);
    await net(false);
    if (cut && v.again) {
      await f.press('/^Try again$/');
      await f.waitDone();
      const after = await designs();
      ok('...and trying again with the connection back makes it, once', after.length === 1 && (await chats())[0]?.users === 1, [after, await chats()]);
    }
  }

  if (runs('panel')) {
    say('\n== the panel is closed and opened again while a design is made');
    await wipe();
    ok('typed and sent', await f.type('Make this page a soft sage green with a darker green heading.'));
    await sleep(3000);
    await f.reopenPanel();
    await sleep(1500);
    const during = await look();
    say('   right after reopening:', JSON.stringify({ busy: during.busy, error: during.error, bubbles: during.bubbles }));
    let d = [];
    for (let i = 0; i < 60 && !(d = await designs()).some((x) => x.css > 20); i++) await sleep(2000);
    await sleep(6000);
    await f.reopenPanel();
    await sleep(1500);
    const v = await look();
    const c = await chats();
    say('   in the end:', JSON.stringify({ designs: d, chats: c, bubbles: v.bubbles, error: v.error }));
    await f.shot(f.panel, 'panel-reopened');
    ok('the design is finished and saved all the same, once, and the chat has it', d.length === 1 && d[0].on && c.length === 1 && c[0].users === 1 && c[0].last.length > 0 && !v.busy, [d, c, v]);
    ok('...and the page shows it', await applied());
  }

  if (runs('reload')) {
    say('\n== the page is reloaded while a design is made');
    await wipe();
    ok('typed and sent', await f.type('Make this page warm terracotta with a cream box.'));
    await sleep(3000);
    await f.page.cmd('Page.reload');
    const w = await f.waitDone(180_000);
    const v = await look();
    const d = await designs();
    say('   in the end:', JSON.stringify({ seconds: w.seconds, error: v.error, busy: v.busy, designs: d, bubbles: v.bubbles.slice(-2) }));
    await f.shot(f.panel, 'page-reloaded');
    ok('it ends (not left busy): a saved design, or plain words and nothing changed', !v.busy && ((d.length === 1 && d[0].css > 20 && !v.error) || (d.length === 0 && !!v.error && !RAW.test(v.error))), [v, d]);
  }

  if (runs('away')) {
    say('\n== the tab goes to another site while a design is made');
    await wipe();
    ok('typed and sent', await f.type('Make this page lavender with a deep purple heading.'));
    await sleep(3000);
    await f.page.cmd('Page.navigate', { url: 'https://www.iana.org/help/example-domains' });
    const w = await f.waitDone(180_000);
    const v = await look();
    const here = await designs();
    const there = await designs('www.iana.org');
    // (the extension's own style elements on the other site: a saved design's, or one shown while it was written)
    const ours = await f.page.run(`JSON.stringify([...document.querySelectorAll('style[data-ww], style[data-whimsyweb]')].map((s) => ({ id: s.id, design: s.getAttribute('data-whimsyweb'), chars: (s.textContent || '').length, start: (s.textContent || '').slice(0, 80) })))`).then(JSON.parse).catch(() => []);
    say('   the extension’s styles on the other site:', JSON.stringify(ours));
    const elsewhere = ours.filter((s) => s.chars > 0).length;
    say('   in the end:', JSON.stringify({ seconds: w.seconds, error: v.error, busy: v.busy, 'example.com': here, 'iana.org': there, stylesOnTheOtherSite: elsewhere }));
    ok('it ends (not left busy), and the design made for one site is never saved for, or shown on, the other', !v.busy && there.length === 0 && elsewhere === 0 && !RAW.test(v.error), [v, here, there, elsewhere]);
  }

  if (runs('stop')) {
    say('\n== stopped by the person while a design is made');
    await wipe();
    ok('typed and sent', await f.type('Make this page mint green with a navy heading.'));
    await sleep(2500);
    const pressed = await f.press('/^Stop/');
    await sleep(2500);
    const v = await look();
    const d = await designs();
    say('   after Stop:', JSON.stringify({ pressed, ...v, designs: d }));
    ok('Stop: it stops at once, shows no error, puts what was typed back, and saves nothing', !!pressed && !v.busy && !v.error && /mint green/.test(v.box) && d.length === 0, [pressed, v, d]);
    ok('...and the next request is made as usual', (await f.press('/^(send|transform) ✦/i')) && (await f.waitDone()) && (await designs()).length === 1, await designs());
  }
} finally {
  await net(false).catch(() => undefined);
  const cost = costOf(await f.transcript());
  say(`\nAI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} failures ${want.join('+') || 'all'} ${cost.usd.toFixed(4)}\n`);
  say('written:', path.resolve(f.out));
  await f.close();
}
say(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
