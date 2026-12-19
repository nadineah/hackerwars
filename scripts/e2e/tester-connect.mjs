// Signs the test build of the extension in as the tester, the way a person does it: the extension's own "Continue"
// opens the website's Connect page in a visible test browser. If the tester is signed in to the website there (the
// OWNER signs in by hand; no password is handled here), the page's "Continue" is pressed and the website hands the
// extension its sign-in. That sign-in is kept in %USERPROFILE%\.webwhimsy\tester-session.json (never in the repository,
// never printed), so later test runs can start as the tester without anyone signing in again.
//   node scripts/e2e/tester-connect.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, sleep } from './flows-lib.mjs';

const FILE = path.join(os.homedir(), '.webwhimsy', 'tester-session.json');
const WAIT_MS = 9 * 60_000;
const f = await start({ who: 'none', headless: false, label: 'tester-connect' });
let n = 0;
const shot = (target, name) => f.shot(target, `${String(++n).padStart(2, '0')}-${name}`).catch(() => undefined);
try {
  await sleep(1200);
  await f.panel.run(`(() => { if (document.querySelector('.settings-page')) return true; const b = document.querySelector('button[aria-label="Settings"]'); if (b) b.click(); return !!b; })()`);
  await sleep(900);
  await shot(f.panel, 'ext-settings-signed-out');
  const pressed = await f.panel.run(`(() => { const b = document.querySelector('button.sign-in'); if (!b) return false; b.click(); return true; })()`);
  console.log(pressed ? 'The extension’s "Continue" opened the website.' : 'The extension’s "Continue" button was not found.');
  const t0 = Date.now();
  let who = '';
  let said = '';
  let continued = false;
  let tab = null;
  while (pressed && Date.now() - t0 < WAIT_MS) {
    who = await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:account:get' }).then((x) => (x && x.email ? JSON.stringify({ plan: x.plan, paying: x.paying, waiting: !!x.waiting }) : ''))`).catch(() => '');
    if (who) break;
    // the tab the extension opened: the Connect page (signed in to the website), or the sign-in page (not signed in)
    tab ??= await f.attach((t) => /webwhimsy\.com\/(connect|sign-in)/.test(t.url), 1).catch(() => null);
    if (tab) {
      const at = await tab.run(`JSON.stringify({ path: location.pathname, h1: document.querySelector('h1')?.textContent?.trim() || '', who: document.querySelector('.sign-in-who')?.textContent?.trim() ? 'shown' : '', problem: document.querySelector('.alert.error')?.textContent?.trim() || '' })`).then(JSON.parse).catch(() => null);
      const now = at ? `${at.path} "${at.h1}"${at.problem ? ` (${at.problem})` : ''}` : '';
      if (now && now !== said) {
        console.log(`   the website: ${now}${at.path === '/sign-in' ? ' : sign in there as the tester' : ''}`);
        said = now;
        await shot(tab, `web-${at.path.replace(/\W+/g, '') || 'page'}`);
      }
      if (at?.path === '/connect' && at.who && !continued) {
        continued = await tab.run(`(() => { const b = [...document.querySelectorAll('.sign-in button')].find((x) => x.textContent.trim() === 'Continue'); if (!b) return false; b.click(); return true; })()`).catch(() => false);
        if (continued) {
          await sleep(4000);
          await shot(tab, 'web-connect-after-continue');
          console.log('   the website, after Continue:', await tab.run(`(document.querySelector('h1')?.textContent?.trim() || '') + ' ' + (document.querySelector('.alert.error')?.textContent?.trim() || '')`).catch(() => ''));
        }
      }
    }
    await sleep(3000);
  }
  if (!who) console.log('Nobody signed in within the time: nothing was kept.');
  else {
    const record = await f.panel.run(`new Promise((res) => { const o = indexedDB.open('whimsyweb-account', 1); o.onsuccess = () => { const r = o.result.transaction('account', 'readonly').objectStore('account').get('me'); r.onsuccess = () => res(JSON.stringify(r.result || null)); r.onerror = () => res('null'); }; o.onerror = () => res('null'); })`).then(JSON.parse);
    if (record?.refreshToken) {
      fs.writeFileSync(FILE, JSON.stringify({ uid: record.uid, email: record.email, refreshToken: record.refreshToken, at: Date.now() }));
      console.log(`The extension is signed in (${who}); its sign-in is kept for later test runs.`);
    } else console.log('The extension is signed in, but its sign-in could not be read.');
    await sleep(1500);
    await shot(f.panel, 'ext-settings-signed-in');
  }
  console.log('screenshots:', path.resolve(f.out));
} finally {
  await f.close();
}
