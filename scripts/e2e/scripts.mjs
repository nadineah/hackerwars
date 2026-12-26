// Designs' JavaScript in the real extension (dist-e2e, the signed-in test Chrome), with no AI: a design with a
// hand-written script is put straight into the extension's storage and the page is asked what happened.
//   - not approved: nothing runs; approved: it runs on the open page, and again after a reload (Chrome's registration)
//   - it hears typing (a count, never the keys) and sets a value the CSS can use
//   - switched off, or its design switched off: it stops and takes its marks away
//   node scripts/e2e/scripts.mjs [--allow]     (--allow first turns on "Allow User Scripts" for the extension in the
//                                               TEST profile: a Chrome setting, switched only with the owner's yes)
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://en.wikipedia.org/wiki/Candle';
const HOST = 'en.wikipedia.org';
const ID = 'e2e00000-0000-4000-8000-00000000c0de';
const CODE = `
let keys = 0;
document.documentElement.setAttribute('data-ww-e2e', 'running');
document.addEventListener('keydown', () => { keys++; document.documentElement.style.setProperty('--ww-e2e-keys', String(keys)); }, { signal: whimsy.signal, capture: true });
whimsy.onStop(() => { document.documentElement.removeAttribute('data-ww-e2e'); document.documentElement.style.removeProperty('--ww-e2e-keys'); });
`.trim();

let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '').slice(0, 300)); return cond; };

const f = await start({ label: 'scripts' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  if (process.argv.includes('--allow')) {
    await f.go(`chrome://extensions/?id=${id}`, 2500);
    const set = await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
    console.log('Allow User Scripts in the test profile:', set);
    await sleep(800);
    await f.go(SITE, 3000);
    await f.reopenPanel();
  }
  const able = () => f.panel.run(`chrome.userScripts ? chrome.userScripts.getScripts().then(() => true).catch(() => false) : Promise.resolve(false)`);
  if (!ok('Chrome lets the extension run user scripts', await able())) throw new Error('user scripts are not allowed in this profile: run once with --allow');

  // the design, with its script in the three states
  const put = (script, enabled = true) => f.panel.run(`(async () => {
    const key = 'site:${HOST}';
    const now = Date.now();
    const list = ((await chrome.storage.local.get(key))[key] || []).filter((d) => d.id !== ${JSON.stringify(ID)});
    const script = ${JSON.stringify(script)};
    if (script && script.approve) { const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script.code)); script.approved = [[...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')]; delete script.approve; }
    if (script !== null) list.push({ id: ${JSON.stringify(ID)}, host: '${HOST}', scope: 'site', name: 'Script check', prompt: 'e2e', css: '', ops: [], enabled: ${enabled}, createdAt: now, updatedAt: now, ...(script ? { script } : {}) });
    await chrome.storage.local.set({ [key]: list });
    return true;
  })()`);
  const seen = () => f.page.run(`JSON.stringify({ mark: document.documentElement.getAttribute('data-ww-e2e'), keys: document.documentElement.style.getPropertyValue('--ww-e2e-keys'), running: Object.keys(document.documentElement.dataset).filter((k) => k.startsWith('wwScript')).length })`).then(JSON.parse);
  const registered = () => f.panel.run(`chrome.userScripts.getScripts().then((s) => s.filter((x) => x.id === ${JSON.stringify(ID)}).length)`);
  const type = async (n) => { for (let i = 0; i < n; i++) { await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); await f.page.cmd('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 }); } };

  await put({ code: CODE, about: 'Counts key presses.' });
  await sleep(1500);
  let s = await seen();
  ok('a script that was not approved does not run, and is not registered', s.mark === null && (await registered()) === 0, s);

  await put({ code: CODE, about: 'Counts key presses.', approve: true });
  await sleep(2000);
  s = await seen();
  ok('approved: it runs on the page that is open, with no reload', s.mark === 'running' && s.running === 1, s);
  ok('...and is registered with Chrome for this website', (await registered()) === 1);
  await type(5);
  await sleep(300);
  s = await seen();
  ok('it hears typing and sets a value the CSS can use', s.keys === '5', s);

  await f.go(SITE, 3500);
  s = await seen();
  ok('after a reload it runs again (from Chrome\'s registration), once', s.mark === 'running' && s.running === 1, s);

  await put({ code: CODE, about: 'Counts key presses.', approve: true, off: true });
  await sleep(1500);
  s = await seen();
  ok('its script switched off: it stops and takes its marks away, and is no longer registered', s.mark === null && s.running === 0 && (await registered()) === 0, s);

  await put({ code: CODE, about: 'Counts key presses.', approve: true });
  await sleep(1800);
  ok('switched on again: it runs again without a new approval', (await seen()).mark === 'running');
  await put({ code: CODE + '\n// changed', about: 'Counts key presses.', approved: [] });
  await sleep(1500);
  s = await seen();
  ok('a changed script stops the old one and waits for approval', s.mark === null && (await registered()) === 0, s);

  await put({ code: CODE, about: 'Counts key presses.', approve: true }, false);
  await sleep(1500);
  ok('a design that is switched off runs no script', (await seen()).mark === null && (await registered()) === 0);

  await put(null);
  await sleep(800);
  ok('the design deleted: nothing is left registered', (await registered()) === 0);
} catch (e) {
  fails++;
  console.log('error:', e.message);
} finally {
  await f.close();
  console.log(fails ? `${fails} failed` : 'all passed');
}
