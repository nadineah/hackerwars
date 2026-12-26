// The approval dialog in the real panel (dist-e2e, the test Chrome), with no AI: a design with a script that was not
// approved is put into the extension's storage.
//   - the dialog shows; Cancel closes it, switches the script off and leaves the look on
//   - the script switched on again: the dialog asks again (it used to stay away for the life of the panel)
//   - Save and Enable JavaScript: approved, the dialog goes, the script runs
//   node scripts/e2e/script-dialog.mjs
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://en.wikipedia.org/wiki/Candle';
const HOST = 'en.wikipedia.org';
const ID = 'e2e00000-0000-4000-8000-0000000d1a10';
const CODE = "document.documentElement.setAttribute('data-ww-dialog', 'running');\nwhimsy.onStop(() => document.documentElement.removeAttribute('data-ww-dialog'));";

let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '').slice(0, 300)); return cond; };

const f = await start({ label: 'script-dialog' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2000);
  await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set').catch((e) => 'failed: ' + e.message)`);
  await sleep(600);
  await f.go(SITE, 3000);
  await f.reopenPanel();
  await f.panel.run(`(async () => {
    const key = 'site:${HOST}';
    const now = Date.now();
    const list = ((await chrome.storage.local.get(key))[key] || []).filter((d) => d.id !== ${JSON.stringify(ID)});
    list.push({ id: ${JSON.stringify(ID)}, host: '${HOST}', scope: 'site', name: 'Dialog check', prompt: 'e2e', css: 'body{outline:3px solid rgb(1,2,3)}', ops: [], enabled: true, createdAt: now, updatedAt: now, script: { code: ${JSON.stringify(CODE)}, about: 'Marks the page.' } });
    await chrome.storage.local.set({ [key]: list });
  })()`);
  await sleep(1500);
  await f.reopenPanel();
  await sleep(1500);
  const dialog = () => f.panel.run(`!!document.querySelector('.js-dialog')`);
  const design = () => f.panel.run(`chrome.storage.local.get('site:${HOST}').then((s) => { const d = (s['site:${HOST}'] || []).find((x) => x.id === ${JSON.stringify(ID)}); return JSON.stringify({ off: !!d.script.off, approved: (d.script.approved || []).length, enabled: d.enabled }); })`).then(JSON.parse);
  const ran = () => f.page.run(`document.documentElement.getAttribute('data-ww-dialog')`);
  const press = (label) => f.panel.run(`(() => { const b = [...document.querySelectorAll('.js-dialog button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);

  ok('a script that was not approved: the dialog asks, and nothing runs', (await dialog()) && (await ran()) === null);
  await press('Cancel');
  await sleep(1200);
  let d = await design();
  ok('Cancel: the dialog goes, the script is switched off, the look stays on', !(await dialog()) && d.off && d.enabled && d.approved === 0 && (await ran()) === null, d);
  // the script switched on again (what "Turn on JavaScript" on the theme's row does)
  await f.panel.run(`chrome.runtime.sendMessage({ type: 'ww:mutate', host: '${HOST}', action: 'scriptOff', id: ${JSON.stringify(ID)}, off: false })`).catch(() => undefined);
  await sleep(1500);
  d = await design();
  if (d.off) {
    // (the message has another shape here: switch it on in storage, as the row's button ends up doing)
    await f.panel.run(`(async () => { const key = 'site:${HOST}'; const list = (await chrome.storage.local.get(key))[key]; await chrome.storage.local.set({ [key]: list.map((x) => (x.id === ${JSON.stringify(ID)} ? { ...x, script: { ...x.script, off: false } } : x)) }); })()`);
    await sleep(1500);
    d = await design();
  }
  ok('switched on again in the same panel: the dialog asks again, and still nothing runs', !d.off && (await dialog()) && (await ran()) === null, d);
  await press('Save and Enable JavaScript');
  await sleep(2500);
  d = await design();
  ok('Save and Enable JavaScript: approved, the dialog goes, the script runs on the open page', d.approved === 1 && !(await dialog()) && (await ran()) === 'running', { d, ran: await ran() });
  await f.panel.run(`(async () => { const key = 'site:${HOST}'; const list = (await chrome.storage.local.get(key))[key] || []; await chrome.storage.local.set({ [key]: list.filter((x) => x.id !== ${JSON.stringify(ID)}) }); })()`);
} catch (e) {
  fails++;
  console.log('error:', String(e.message).slice(0, 400));
} finally {
  console.log(fails ? `${fails} FAILED` : 'all passed');
  await f.close();
}
