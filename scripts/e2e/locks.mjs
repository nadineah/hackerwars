// What the panel shows of the free tier: Bold and Ultra locked, the way to the plan, the thinking settings locked, the
// account card of a free account, and free AI waiting at a limit. The panel is the real one (dist-e2e); only what the
// server says of the account is put in its place (the live server does not say yet until it is deployed). No AI is used.
//   node scripts/e2e/locks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep } from './flows-lib.mjs';

const say = (...a) => console.log(...a);
const f = await start({ label: 'locks' });
try {
  const url = fs.existsSync('bench-out/flows/doc.txt') ? fs.readFileSync('bench-out/flows/doc.txt', 'utf8').trim() : 'https://example.com/';
  await f.go(url, 3000);
  const as = (state) =>
    f.panel.run(`(() => {
      const real = window.__realSend || (window.__realSend = chrome.runtime.sendMessage.bind(chrome.runtime));
      const state = ${JSON.stringify(state)};
      chrome.runtime.sendMessage = (m, ...rest) => (m && m.type === 'ww:account:get' ? Promise.resolve(state) : real(m, ...rest));
      window.dispatchEvent(new Event('focus'));
      return true;
    })()`);
  const FREE = { available: true, email: 'someone@example.com', plan: 'free', left: 600000, used: 0, usedEver: 0, renews: null, paying: false, admin: false, intro: 600000, themesLeft: 2, paused: null };
  const look = () => f.panel.run(`JSON.stringify({ levels: [...document.querySelectorAll('.level-row button')].map((b) => ({ name: b.textContent.trim(), locked: b.classList.contains('locked'), on: b.classList.contains('on'), title: b.title })), upgrade: document.querySelector('.upgrade')?.textContent?.trim() || '' })`).then(JSON.parse);

  await as(FREE);
  await sleep(800);
  // (a newly installed extension opens on Settings)
  if (await f.panel.run("!!document.querySelector('.settings-page')")) say('left Settings:', await f.panel.run("(() => { const b = document.querySelector('.settings-page')?.closest('.app, body')?.querySelector('header button, .set-top button, button[aria-label*=ack]'); if (!b) return null; b.click(); return b.getAttribute('aria-label') || b.textContent; })()"));
  await sleep(900);
  say('free account, the composer:', JSON.stringify(await look()));
  await f.shot(f.panel, '1-free-levels');
  say('pressed:', await f.press('/^Bold/'));
  await sleep(500);
  const after = await look();
  say('after pressing Bold:', JSON.stringify(after));
  await f.shot(f.panel, '2-free-bold-pressed');
  // (Ultra is Advanced's: Simplified, where this runs, has no such button)
  say('an Ultra button in Simplified (none is expected):', await f.panel.run(`[...document.querySelectorAll('.level-row button')].some((b) => /^Ultra/.test(b.textContent.trim()))`));

  say('settings:', await f.press('/Settings/'));
  await sleep(900);
  await f.panel.run(`(() => { const d = document.querySelector('.advanced'); if (d) d.open = true; return !!d; })()`);
  await sleep(300);
  say('account card:', await f.panel.run(`[...document.querySelectorAll('.set-card')].find((c) => /Account/.test(c.textContent))?.innerText?.replace(/\\n+/g, ' | ').slice(0, 600)`));
  say('thinking settings:', await f.panel.run(`JSON.stringify({ locked: document.querySelector('.advanced')?.classList.contains('locked'), badge: document.querySelector('.plan-badge')?.textContent?.trim(), choices: [...document.querySelectorAll('.settings-page .stepper')].map((g) => (g.querySelector('button')?.disabled ? 'locked' : 'open') + ':' + (g.querySelector('[aria-checked="true"]')?.textContent || '')).join(' '), upgrade: document.querySelector('details.advanced .upgrade')?.textContent?.trim() })`));
  await f.shot(f.panel, '3-free-settings');
  await f.panel.run(`document.querySelector('.advanced')?.scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await f.shot(f.panel, '4-free-thinking');

  // free AI waiting at the day's limit
  await as({ ...FREE, paused: { kind: 'day', resets: Date.now() - (Date.now() % 86400000) + 86400000 } });
  await sleep(800);
  await f.panel.run(`document.querySelector('.settings-page')?.scrollTo?.(0, 0); window.scrollTo(0, 0)`);
  say('paused:', await f.panel.run(`document.querySelector('.account-paused')?.textContent`));
  await f.shot(f.panel, '5-free-paused');

  // with a plan: nothing locked
  await as({ ...FREE, plan: 'plus', left: 5600000, paying: true, themesLeft: null, renews: Date.now() + 20 * 86400000 });
  await sleep(800);
  say('with a plan, thinking settings:', await f.panel.run(`JSON.stringify({ locked: document.querySelector('.advanced')?.classList.contains('locked'), choices: [...document.querySelectorAll('.settings-page .stepper')].map((g) => (g.querySelector('button')?.disabled ? 'locked' : 'open') + ':' + (g.querySelector('[aria-checked="true"]')?.textContent || '')).join(' ') })`));
  await f.shot(f.panel, '6-plan-settings');
  say('written:', path.resolve(f.out));
} finally {
  await f.close();
}
