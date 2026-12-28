// A theme installed from the LIVE website into the real extension, the way a person does it: its page on the site,
// "Apply theme", the extension's confirmation (in a separate window: its box on the page only turns on when really in
// view, which a test window never is), and then the theme on the site it is for. For a Google Docs theme it is looked
// at on the test document, on Docs' list of documents and on Sheets (where it must NOT show). No AI is used.
// The test extension's themes for that site are removed first and again at the end.
//   node scripts/e2e/install-from-site.mjs <theme slug> [<theme slug> ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sleep, start } from './flows-lib.mjs';

const slugs = process.argv.slice(2);
if (!slugs.length) throw new Error('Name a theme: node scripts/e2e/install-from-site.mjs <slug>');
const SITE = 'https://webwhimsy.com';
const KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // (the website's public Firebase key, as in flows-lib.mjs)
const HOST = 'docs.google.com';
const f = await start({ label: 'install-from-site' });
const web = f.page;
let n = 0, fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const shot = async (name, target = web) => {
  const file = `${String(++n).padStart(2, '0')}-${name}.png`;
  const r = await target.cmd('Page.captureScreenshot', { format: 'png' });
  if (r.result?.data) fs.writeFileSync(path.join(f.out, file), Buffer.from(r.result.data, 'base64'));
  return file;
};
const go = async (url, settle = 2500) => {
  await web.cmd('Page.navigate', { url });
  for (let i = 0; i < 80; i++) {
    await sleep(500);
    if ((await web.run('document.readyState').catch(() => '')) === 'complete') break;
  }
  await sleep(settle);
};
const briefly = (p, ms = 8000) => Promise.race([p, sleep(ms).then(() => null)]);
const click = async (target, x, y) => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await briefly(target.cmd('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }));
};
const rectOf = (target, re) => briefly(target.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => ${re}.test(x.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), disabled: b.disabled, text: b.textContent.trim() }; })()`));
const installed = () => f.worker.run(`chrome.storage.local.get(${JSON.stringify(`site:${HOST}`)}).then((x) => JSON.stringify((x[${JSON.stringify(`site:${HOST}`)}] || []).map((d) => ({ name: d.name, on: d.enabled, from: d.community?.slug ?? null, pages: d.community?.pathScope ?? null, script: d.script ? { chars: d.script.code.length, approved: (d.script.approved || []).length, off: !!d.script.off } : null, pictures: (d.css.match(/ww-asset-art:[0-9a-f]+/g) || []).length }))))`).then(JSON.parse);
const onPage = () => web.run(`JSON.stringify({ at: location.pathname.replace(/[A-Za-z0-9_-]{25,}/, '<id>'), picture: getComputedStyle(document.body, '::before').backgroundImage.startsWith('url('), themed: [...document.querySelectorAll('style')].some((s) => /ww-goal|ww-pk-/.test(s.textContent)), widget: !!document.querySelector('.ww-goal, .ww-pk'), running: Object.keys(document.documentElement.dataset).filter((k) => /^wwScript[a-z0-9]+$/i.test(k)).length, errors: Object.entries(document.documentElement.dataset).filter(([k]) => /Error/.test(k)).map(([, v]) => v), goal: (document.querySelector('.ww-goal, .ww-pk')?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 60) })`).then(JSON.parse);

try {
  await web.cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // scripts of themes run only with "Allow User Scripts" on (each person switches it on once; the test profile forgets it)
  await f.go(`https://${HOST}/`, 2000);
  await f.reopenPanel();
  const extension = await f.panel.run('chrome.runtime.id');
  await f.go(`chrome://extensions/?id=${extension}`, 2200);
  await web.run(`chrome.developerPrivate.updateExtensionConfiguration({ extensionId: ${JSON.stringify(extension)}, userScriptsAccess: true }).then(() => 'on').catch((e) => 'failed: ' + e.message)`);
  await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${HOST}`)}: [] }).then(() => 'ok')`);
  // signed in on the website as the test account (before launch the library is shown to admins only)
  await go(`${SITE}/explore`);
  if (!/\/explore/.test(await web.run('location.pathname'))) {
    const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split('\n').map((l) => l.trim());
    const got = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
    await go(`${SITE}/sign-in`);
    await web.run(`fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: ${JSON.stringify(got.idToken)} }) }).then((r) => r.status)`);
  }
  const doc = fs.readFileSync(path.join('bench-out', 'flows', 'doc.txt'), 'utf8').trim();

  for (const slug of slugs) {
    console.log(`\n== ${slug}`);
    await go(`${SITE}/themes/${slug}`, 4000);
    const page = JSON.parse(await web.run(`JSON.stringify({ at: location.pathname, h1: (document.querySelector('h1')?.textContent || '').trim(), by: [...document.querySelectorAll('a[href^="/creators/"]')].map((a) => a.textContent.trim())[0] ?? '', script: /script/i.test(document.body.innerText), apply: [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => /apply|add to|install/i.test(t)), previews: document.querySelectorAll('img[src*="/api/v1/media"], img[src*="media"]').length })`));
    check('its page is on the live site', page.at === `/themes/${slug}` && !!page.h1, JSON.stringify(page));
    await shot(`${slug}-page`);
    const pressed = await web.run(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Apply theme$/.test(x.textContent.trim()) && !x.disabled); if (!b) return ''; b.click(); return b.textContent.trim(); })()`);
    check('"Apply theme" can be pressed', !!pressed, pressed || 'no such button');
    await sleep(3500);
    const inPage = await f.attach((t) => t.url.includes('/confirm.html') && t.url.includes('in=page'), 20).catch(() => null);
    if (!inPage) throw new Error('the extension\'s confirmation did not open on the page');
    console.log('the extension asks:', await briefly(inPage.run(`document.querySelector('#app').innerText.replace(/\\n+/g, ' | ').slice(0, 900)`)));
    await shot(`${slug}-asked`);
    const frame = await web.run(`(() => { const w = Math.min(480, innerWidth - 32), h = Math.min(720, innerHeight - 32); return { x: (innerWidth - w) / 2, y: (innerHeight - h) / 2 }; })()`);
    const out = await rectOf(inPage, '/separate window/');
    if (!out) throw new Error('no "separate window" button');
    await click(web, frame.x + out.x, frame.y + out.y);
    const popup = await f.attach((t) => t.url.includes('/confirm.html') && !t.url.includes('in=page'), 20).catch(() => null);
    if (!popup) throw new Error('the separate confirmation window did not open');
    await sleep(2000);
    await shot(`${slug}-confirm`, popup);
    // every tick box it shows (what a person agrees to: e.g. letting its script run) is ticked with the mouse
    const boxes = (await briefly(popup.run(`JSON.stringify([...document.querySelectorAll('input[type="checkbox"]')].filter((b) => !b.checked && !b.disabled).map((b) => { const r = b.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: (b.closest('label')?.textContent || '').trim().slice(0, 80) }; }))`))) ?? '[]';
    for (const b of JSON.parse(boxes)) { console.log('  ticked:', b.label); await click(popup, b.x, b.y); await sleep(300); }
    const apply = await rectOf(popup, '/^Apply/');
    check('the confirmation\'s Apply can be pressed', !!apply && !apply.disabled, JSON.stringify(apply));
    await click(popup, apply.x, apply.y);
    let have = [];
    for (let i = 0; i < 14; i++) { await sleep(2000); have = await installed(); if (have.some((d) => d.from === slug)) break; }
    const mine = have.find((d) => d.from === slug);
    check('it is in the extension, switched on, with its pictures and its script', !!mine && mine.on && mine.pictures >= 1 && !!mine.script, JSON.stringify(have));
    console.log('the website says:', await web.run(`[...document.querySelectorAll('.alert, .apply-box')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim()).join(' || ').slice(0, 300)`));

    await briefly(popup.run('window.close()'), 2000);
    await go(doc, 11000);
    let p = await onPage();
    check('on a document: the look is on at once; its script waits to be approved', p.picture && !p.widget && p.running === 0, JSON.stringify(p));
    await shot(`${slug}-document-before-approval`);
    // the extension's panel asks about the script: what it does, and "Save and Enable JavaScript"
    await f.reopenPanel();
    await sleep(2500);
    const asks = await f.panel.run(`(document.querySelector('.js-dialog')?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 700)`);
    check('the panel asks to approve the script, saying what it does', /approve this script/i.test(asks) && /word goal/.test(asks), asks.slice(0, 160));
    await shot(`${slug}-panel-asks`, f.panel);
    await f.pressSoon('/^Save and Enable JavaScript/');
    await sleep(2500);
    await go(doc, 12000);
    p = await onPage();
    check('approved: on a document its script runs without an error and the word goal is there', p.picture && p.widget && p.running === 1 && p.errors.length === 0, JSON.stringify(p));
    await shot(`${slug}-document`);
    await go(`https://${HOST}/document/u/0/`, 7000);
    p = await onPage();
    check('on Docs\' list of documents: nothing of it shows', !p.picture && !p.widget, JSON.stringify(p));
    await shot(`${slug}-docs-home`);
    await go(`https://${HOST}/spreadsheets/u/0/`, 7000);
    p = await onPage();
    check('on Google Sheets: nothing of it is there at all', !p.picture && !p.widget && !p.themed && p.running === 0, JSON.stringify(p));
    await shot(`${slug}-sheets`);
  }
  const end = await installed();
  console.log('\nin the extension at the end:', JSON.stringify(end.map((d) => `${d.name} (${d.on ? 'on' : 'off'})`)));
} catch (e) {
  fails++;
  console.log('ERROR', String(e.stack || e).slice(0, 700));
} finally {
  await f.panel.run(`chrome.storage.local.set({ ${JSON.stringify(`site:${HOST}`)}: [] }).then(() => 'ok')`).catch(() => {});
  console.log(fails ? `${fails} FAILED` : 'all passed');
  console.log('out:', path.resolve(f.out));
  await f.close();
}
