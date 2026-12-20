// The product as someone sees it in each state, in the real extension (dist-e2e) and on the live website, with a
// screenshot of every step:
//   out   nobody signed in (the extension; the website in a private window)
//   in    the tester's account (free, or subscribed: it says which): the extension with the sign-in kept by
//         tester-connect.mjs, the website as it is signed in to in the test browser
//   node scripts/e2e/states.mjs out | in [--ai] [--links]
//     --ai: also makes one small design, to see credits being used
//     --links: only the extension's link to the account page, then its Sign out (does the website sign out too?)
//     --site-out: only the website's Sign out (does the extension sign out too?)
//   Signing out ends the website's sign-in, which only a person can make again: a plain run signs nothing out.
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep, costOf } from './flows-lib.mjs';

const phase = process.argv[2] ?? 'out';
const AI = process.argv.includes('--ai');
const LINKS = process.argv.includes('--links');
const SITE_OUT = process.argv.includes('--site-out');
const BOLD = process.argv.includes('--bold');
const SITE = 'https://webwhimsy.com';
const say = (...a) => console.log(...a);
const f = await start({ who: phase === 'out' ? 'none' : 'tester', designer: 'claude-haiku-5-5', artist: 'claude-haiku-5-5', label: `states-${phase}` });
let n = 0;
const shot = async (target, name) => {
  const file = `${String(++n).padStart(2, '0')}-${name}`;
  await f.shot(target, file);
  return `${file}.jpg`;
};
const panelSays = () => f.panel.run(`JSON.stringify({ error: document.querySelector('.chat-error, .error')?.textContent?.trim().slice(0, 200) || '', toast: document.querySelector('.toast')?.textContent?.trim() || '', levels: [...document.querySelectorAll('.level-row button')].map((b) => b.textContent.trim().replace(/\\s*\\(comes with a plan\\)/, '') + (b.classList.contains('locked') ? ' [locked]' : '')) })`).then(JSON.parse);
const back = () => f.panel.run(`(() => { const b = document.querySelector('button[aria-label="Back"]'); if (b) b.click(); return !!b; })()`);
const openSettings = () => f.panel.run(`(() => { if (document.querySelector('.settings-page')) return true; const b = document.querySelector('button[aria-label="Settings"]'); if (b) b.click(); return !!b; })()`);
/** A page of the website, with what it shows at the top, and a screenshot. */
const visit = async (target, url, name, settle = 3500) => {
  await target.cmd('Page.navigate', { url });
  await sleep(settle);
  const seen = await target.run(`JSON.stringify({ at: location.pathname + location.search, title: document.title, h1: document.querySelector('h1')?.textContent?.trim().slice(0, 80) || '', nav: [...document.querySelectorAll('.site-header nav a, header nav a')].map((a) => a.textContent.trim()).join(' | ') })`).then(JSON.parse).catch(() => ({}));
  say(`   ${url.replace(SITE, '') || '/'} -> ${seen.at}  "${seen.h1 || seen.title}"${seen.nav ? `  [${seen.nav}]` : ''}  (${await shot(target, name)})`);
  return seen;
};

try {
  await f.go('https://www.iana.org/help/example-domains', 2500);
  await f.reopenPanel();
  await sleep(1200);

  let web = f.page;
  if (!LINKS && !SITE_OUT) {
    // ---------------------------------------------------------------- the extension
    say(`\n== the extension, ${phase === 'out' ? 'nobody signed in' : 'signed in'}`);
    const account = await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:get' }).then((x) => JSON.stringify({ signedIn: !!x?.email, plan: x?.plan, paying: x?.paying, admin: x?.admin, left: x?.left, intro: x?.intro, themesLeft: x?.themesLeft, paused: x?.paused ?? null, renews: !!x?.renews, waiting: x?.waiting ?? false }))`).then(JSON.parse);
    say('   the account, as the extension has it:', JSON.stringify(account));
    await openSettings();
    await sleep(900);
    say('   Settings, account card:', await f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 500)`));
    await shot(f.panel, 'ext-settings-account');
    await f.panel.run(`(() => { const d = document.querySelector('.advanced'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); } })()`);
    await sleep(400);
    say('   thinking settings:', await f.panel.run(`JSON.stringify({ locked: document.querySelector('.advanced')?.classList.contains('locked') ?? null, editorEffortDisabled: document.querySelector('.editor-effort button')?.disabled ?? null })`));
    await shot(f.panel, 'ext-settings-thinking');
    await back();
    await sleep(800);
    say('   the chat:', JSON.stringify(await panelSays()));
    await shot(f.panel, 'ext-chat');
    if ((await panelSays()).levels.some((l) => /locked/.test(l))) {
      await f.press('/Bold/');
      await sleep(500);
      say('   pressed Bold:', await f.panel.run(`document.querySelector('.upgrade')?.textContent?.trim() || '(nothing shown)'`));
      await shot(f.panel, 'ext-chat-bold-pressed');
    }
    if (phase === 'out') {
      // signed out: the main button says to sign in first, and does
      const main = await f.panel.run(`[...document.querySelectorAll('button.primary')].map((b) => b.textContent.trim()).find((t) => /Sign in to start|Transform|Send/.test(t)) || ''`);
      say('   the main button says:', JSON.stringify(main));
      await shot(f.panel, 'ext-chat-sign-in-to-start');
      await f.press('/^Sign in to start$/');
      const tab = await f.attach((t) => t.type === 'page' && /webwhimsy\.com\/(connect|sign-in)/.test(t.url), 20).catch(() => null);
      say('   pressing it opens the website to sign in:', !!tab);
    }
    if (AI) {
      if (BOLD) say('   chose Bold:', !!(await f.press('/Bold/')), JSON.stringify((await panelSays()).levels));
      say('   sent a request:', await f.type('Make the page a soft cream with a brown serif heading.'));
      const w = await f.waitDone(180_000);
      const after = await f.chat();
      say(`   after ${w.seconds.toFixed(0)} s:`, JSON.stringify({ error: after.error, reply: (after.bubbles.at(-1) ?? '').slice(0, 200) }));
      await shot(f.panel, 'ext-chat-after-request');
      await shot(f.page, 'page-after-request');
      const now = await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:get' }).then((x) => JSON.stringify({ left: x?.left, intro: x?.intro, used: x?.used }))`);
      say('   the account afterwards:', now);
    }
    await f.pressSoon('/^library/i');
    await sleep(900);
    await shot(f.panel, 'ext-library');

    // ---------------------------------------------------------------- the website
    say(`\n== the website, ${phase === 'out' ? 'nobody signed in (a private window)' : 'signed in'}`);
    if (phase === 'out') {
      // (a private window is asked of the browser itself: a page may not make one)
      const version = await fetch(`http://127.0.0.1:${f.port}/json/version`).then((r) => r.json());
      const ws = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((r) => (ws.onopen = r));
      let msg = 0;
      const browser = (method, params = {}) => new Promise((res) => { const id = ++msg; const on = (m) => { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener('message', on); res(d); } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id, method, params })); });
      const ctx = await browser('Target.createBrowserContext');
      const id = ctx.result?.browserContextId;
      if (!id) throw new Error(`no private window: ${JSON.stringify(ctx).slice(0, 200)}`);
      await browser('Target.createTarget', { url: `${SITE}/?states=1`, browserContextId: id, newWindow: true });
      web = await f.attach((t) => t.url.includes('states=1'), 30);
      if (!web) throw new Error('the private window did not open');
      await web.cmd('Runtime.enable');
      await web.cmd('Page.enable');
    }
    await web.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const [url, name] of [['/', 'web-home'], ['/explore', 'web-explore'], ['/library', 'web-library'], ['/publish', 'web-share'], ['/account', 'web-account'], ['/sign-in', 'web-sign-in'], ['/terms', 'web-terms'], ['/privacy', 'web-privacy'], ['/moderation', 'web-moderation'], ['/admin', 'web-dashboard']]) await visit(web, `${SITE}${url}`, name);
    if (phase !== 'out') {
      const plan = await web.run(`fetch('/api/account').then(async (r) => (r.ok ? JSON.stringify(await r.json()) : 'status ' + r.status))`);
      say('   /api/account says:', String(plan).slice(0, 300));
      const first = await web.run(`fetch('/explore').then((r) => r.text()).then((h) => (h.match(/href="\\/themes\\/([a-z0-9-]+)"/) || [])[1] || '')`);
      if (first) await visit(web, `${SITE}/themes/${first}`, 'web-theme');
    }
  }
  // ---------------------------------------------------------------- the website's Sign out: does the extension sign out too?
  if (phase !== 'out' && SITE_OUT) {
    say('\n== the website: Sign out');
    const signedIn = () => f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:get' }).then((x) => !!x?.email)`);
    say('   the extension is signed in before:', await signedIn());
    await web.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }).catch(() => undefined);
    await visit(web, `${SITE}/account`, 'web-account-before-sign-out');
    const pressed = await web.run(`(() => { const b = [...document.querySelectorAll('form button')].find((x) => x.textContent.trim() === 'Sign out'); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
    say('   pressed the website’s "Sign out":', pressed);
    await sleep(6000);
    say('   the website afterwards:', await web.run(`location.pathname + '  "' + (document.querySelector('h1')?.textContent?.trim() || document.title) + '"'`).catch(() => '?'), `(${await shot(web, 'web-after-sign-out')})`);
    await sleep(1000);
    say('   the extension is signed in after:', await signedIn());
    await openSettings();
    await sleep(900);
    say('   Settings, account card:', await f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 200)`));
    await shot(f.panel, 'ext-settings-after-website-sign-out');
  }

  // ---------------------------------------------------------------- the extension's own account links, and signing out
  if (phase !== 'out' && LINKS) {
    say('\n== the extension: its account link, and signing out');
    await openSettings();
    await sleep(900);
    say('   pressed "View account":', !!(await f.press('/^\\s*View account\\s*$/')));
    const tab = await f.attach((t) => /webwhimsy\.com\/(account|sign-in|$)/.test(t.url) && t.type === 'page' && !t.url.includes('states=1'), 12).catch(() => null);
    if (tab) {
      await sleep(3500);
      await tab.cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }).catch(() => undefined);
      say('   it opened:', await tab.run(`location.pathname + '  "' + (document.querySelector('h1')?.textContent?.trim() || document.title) + '"'`).catch(() => '?'), `(${await shot(tab, 'ext-account-link-opens')})`);
    } else say('   no tab of the website opened');
    say('   pressed "Sign out":', !!(await f.press('/^\\s*Sign out\\s*$/')));
    await sleep(1500);
    say('   Settings, account card:', await f.panel.run(`[...document.querySelectorAll('.set-card')][0]?.innerText?.replace(/\\n+/g, ' | ').slice(0, 200)`));
    await shot(f.panel, 'ext-settings-after-sign-out');
    // (in the tab the extension's link opened: is the website still signed in?)
    const after = tab ?? web;
    await Promise.race([after.cmd('Page.reload'), sleep(8000)]);
    await sleep(3500);
    say('   the website afterwards:', await after.run(`location.pathname + '  "' + (document.querySelector('h1')?.textContent?.trim() || document.title) + '"'`), `(${await shot(after, 'web-account-after-ext-sign-out')})`);
  }
  const cost = costOf(await f.transcript());
  say(`\nAI cost of this run: ${cost.usd.toFixed(4)} in ${cost.rows.length} requests`);
  if (cost.rows.length) fs.appendFileSync(path.join('bench-out', 'flows', 'spend.txt'), `${new Date().toISOString()} states ${phase} ${cost.usd.toFixed(4)}\n`);
  say('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
