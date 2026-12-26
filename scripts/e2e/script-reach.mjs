// What a design's script can reach, asked from inside the script itself (real extension, no AI): a hand-written
// script reports on the extension's APIs, the extension's files, the page's own JavaScript variables and the page's
// cookies, once run beside the site's code (the usual way) and once inside it ("Use site's own code").
//   node scripts/e2e/script-reach.mjs      (turns on "Allow User Scripts" for the extension in the TEST profile)
import { sleep, start } from './flows-lib.mjs';

const SITE = 'https://en.wikipedia.org/wiki/Candle';
const HOST = 'en.wikipedia.org';
const ID = 'e2e00000-0000-4000-8000-00000000eac4';
const code = (ext) => `
(async () => {
  const out = {};
  out.chrome = typeof chrome;
  out.runtimeKeys = typeof chrome !== 'undefined' && chrome.runtime ? Object.keys(chrome.runtime).sort().join(',') : 'none';
  out.sendMessage = typeof chrome !== 'undefined' && chrome.runtime ? typeof chrome.runtime.sendMessage : 'none';
  out.storage = typeof chrome !== 'undefined' ? typeof chrome.storage : 'none';
  out.tabs = typeof chrome !== 'undefined' ? typeof chrome.tabs : 'none';
  out.userScripts = typeof chrome !== 'undefined' ? typeof chrome.userScripts : 'none';
  out.pageVariable = typeof window.__wwPageSecret;
  try { const r = await fetch('chrome-extension://${ext}/manifest.json'); out.extensionFile = 'read ' + r.status; } catch (e) { out.extensionFile = 'blocked'; }
  try { const r = await fetch('chrome-extension://${ext}/background.js'); out.extensionCode = 'read ' + r.status; } catch (e) { out.extensionCode = 'blocked'; }
  out.seesPageText = (document.body.innerText || '').length > 100;
  out.sameSiteRequest = await fetch(location.href, { method: 'HEAD' }).then((r) => 'answered ' + r.status).catch(() => 'blocked');
  document.documentElement.setAttribute('data-ww-reach', JSON.stringify(out));
})();
whimsy.onStop(() => document.documentElement.removeAttribute('data-ww-reach'));
`.trim();

let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra ?? '').slice(0, 400)); return cond; };

const f = await start({ label: 'script-reach' });
try {
  await f.go(SITE, 3000);
  await f.reopenPanel();
  const id = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${id}`, 2200);
  await f.page.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(id)}, userScriptsAccess: true }).then(() => 'set')`);
  await sleep(600);
  const put = (script) => f.panel.run(`(async () => {
    const key = 'site:${HOST}';
    const now = Date.now();
    const list = ((await chrome.storage.local.get(key))[key] || []).filter((d) => d.id !== ${JSON.stringify(ID)});
    const script = ${JSON.stringify(script)};
    if (script) { const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script.siteCode ? script.code + '\\u0000site' : script.code)); script.approved = [[...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('')]; list.push({ id: ${JSON.stringify(ID)}, host: '${HOST}', scope: 'site', name: 'Reach check', prompt: 'e2e', css: '', ops: [], enabled: true, createdAt: now, updatedAt: now, script }); }
    await chrome.storage.local.set({ [key]: list });
    return true;
  })()`);
  const reach = async () => {
    await f.go(SITE, 3500);
    await f.page.run(`window.__wwPageSecret = 'the page keeps this in memory'`);
    // (the page's variable is set after the load here, so the script is run once more to look for it)
    await sleep(300);
    return JSON.parse((await f.page.run(`document.documentElement.getAttribute('data-ww-reach')`)) || 'null');
  };

  await put({ code: code(id), about: 'Reports what it can reach.' });
  let r = await reach();
  console.log('beside the site\'s code:', JSON.stringify(r));
  if (ok('the script ran', !!r)) {
    ok('no way to message the extension', r.sendMessage !== 'function', r);
    ok('no extension storage, tabs or user-scripts API', r.storage !== 'object' && r.tabs !== 'object' && r.userScripts !== 'object', r);
    ok('the extension\'s own code cannot be read', r.extensionCode === 'blocked', r);
    ok('it works on the page: it sees the page\'s text', r.seesPageText === true, r);
  }
  // the page's own variables: looked for while the script runs (the variable is set first, then the script started again)
  const sees = async (siteCode) => {
    await put(null);
    await f.go(SITE, 3000);
    await f.page.run(`window.__wwPageSecret = 'the page keeps this in memory'`);
    await put({ code: code(id), about: 'Reports what it can reach.', ...(siteCode ? { siteCode: true } : {}) });
    await sleep(2500);
    return JSON.parse((await f.page.run(`document.documentElement.getAttribute('data-ww-reach')`)) || 'null');
  };
  r = await sees(false);
  ok('beside the site\'s code: the page\'s own JavaScript variables are not seen', r?.pageVariable === 'undefined', r);
  r = await sees(true);
  console.log('inside the site\'s code:', JSON.stringify(r));
  ok('inside the site\'s code ("Use site\'s own code"): the page\'s variables are seen', r?.pageVariable === 'string', r);
  ok('...and still no extension API there', r?.sendMessage !== 'function' && r?.storage !== 'object', r);
  await put(null);
  await sleep(500);
} catch (e) {
  fails++;
  console.log('error:', e.message);
} finally {
  await f.close();
  console.log(fails ? `${fails} failed` : 'all passed');
}
