// What the library-flow tests share (flows.mjs): the real extension in the signed-in test profile (signed.mjs), signed
// in to our server, with the panel's own buttons pressed as a person would press them. Nothing of the Google account is
// printed; pictures of pages go to bench-out/flows (not in git).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchSigned, sleep } from './signed.mjs';

export { sleep };
const HOME = path.join(os.homedir(), '.webwhimsy');
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)

/** Starts the browser, signs the extension in to our server (account.txt) and sets the models. */
/**
 * `who`: whose account the extension is signed in to. 'admin' (the usual): the test admin of account.txt. 'none':
 * signed out. 'site': whoever is signed in to the website in the test browser, by the website's own pass for the
 * extension (the person signed in there themselves; no password is handled here).
 */
export async function start({ designer = 'claude-haiku-5-5', artist = 'claude-sonnet-5-5', label = 'flow', headless = true, who = 'admin', site = 'https://webwhimsy.com' } = {}) {
  let account = null;
  if (who === 'admin') {
    const [email, password] = fs.readFileSync(path.join(HOME, 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
    const got = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
    if (!got.refreshToken) throw new Error('signing in as the account in account.txt failed');
    account = { uid: got.localId, email: got.email, refreshToken: got.refreshToken };
  }
  const b = await launchSigned({ headless });
  if (who === 'site') {
    await b.page.cmd('Page.navigate', { url: `${site}/account` });
    await sleep(6000);
    const pass = await b.page.run(`fetch('/api/extension-token', { method: 'POST' }).then(async (r) => (r.ok ? (await r.json()).token : 'status ' + r.status), (e) => 'failed ' + e)`);
    if (!/^ey/.test(String(pass))) {
      await b.close();
      throw new Error(`Nobody is signed in to ${site} in the test browser (${String(pass).slice(0, 40)}): sign in there first.`);
    }
    const got = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: pass, returnSecureToken: true }) }).then((r) => r.json());
    if (!got.refreshToken) throw new Error('the website’s pass for the extension was not accepted');
    const claims = JSON.parse(Buffer.from(got.idToken.split('.')[1], 'base64url').toString());
    account = { uid: claims.user_id ?? claims.sub, email: claims.email ?? '', refreshToken: got.refreshToken };
  }
  const out = path.join('bench-out', 'flows', `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${label}`);
  fs.mkdirSync(out, { recursive: true });
  const { panel, page, worker } = b;
  if (account) await panel.run(`new Promise((res, rej) => { const o = indexedDB.open('whimsyweb-account', 1); o.onupgradeneeded = () => o.result.createObjectStore('account'); o.onerror = () => rej(o.error); o.onsuccess = () => { const db = o.result; const tx = db.transaction('account', 'readwrite'); tx.objectStore('account').put(${JSON.stringify(account)}, 'me'); tx.oncomplete = () => (db.close(), res(true)); tx.onerror = () => rej(tx.error); }; })`);
  if (process.env.WW_OWN_KEYS) {
    const key = (file) => (fs.existsSync(path.join(HOME, file)) ? fs.readFileSync(path.join(HOME, file), 'utf8').trim() : '');
    const keys = { apiKey: '', openaiKey: key('openai.key.txt'), geminiKey: key('gemini.key') };
    const put = await panel.run(`new Promise((res, rej) => { const o = indexedDB.open('whimsyweb', 1); o.onupgradeneeded = () => o.result.createObjectStore('secrets'); o.onerror = () => rej(o.error); o.onsuccess = () => { const tx = o.result.transaction('secrets', 'readwrite'); tx.objectStore('secrets').put(${JSON.stringify(keys)}, 'keys'); tx.oncomplete = () => res('put'); tx.onerror = () => rej(tx.error); }; })`);
    console.log(`own keys: ${put} (OpenAI ${keys.openaiKey ? 'yes' : 'no'}, Gemini ${keys.geminiKey ? 'yes' : 'no'})`);
  }
  await panel.run(`chrome.storage.local.get('settings').then((s) => chrome.storage.local.set({ settings: { ...(s.settings || {}), model: ${JSON.stringify(designer)}, artModel: ${JSON.stringify(artist)} }, engine: { enabled: false } })).then(() => 'ok')`);

  // a confirm box of the panel ("Clear the chat of …?") is answered yes, and what it asked is kept
  const asked = [];
  await panel.cmd('Page.enable');
  panel.on((d) => {
    if (d.method !== 'Page.javascriptDialogOpening') return;
    asked.push(String(d.params?.message ?? ''));
    void panel.cmd('Page.handleJavaScriptDialog', { accept: true });
  });

  // ---- what goes to the AI and what comes back (bodies only, never a header), for the cost and for looking into a run
  const calls = new Map();
  await worker.cmd('Network.enable', { maxPostDataSize: 4_000_000 });
  worker.on((d) => {
    if (d.method === 'Network.requestWillBeSent' && /cloudfunctions\.net\/api\/ai\/|generativelanguage\.googleapis\.com|api\.openai\.com\/v1\/responses/.test(d.params.request.url)) calls.set(d.params.requestId, { at: Date.now(), url: d.params.request.url.split('?')[0], sent: d.params.request.postData ?? null, hasBody: d.params.request.hasPostData });
    else if (d.method === 'Network.responseReceived' && calls.has(d.params.requestId)) calls.get(d.params.requestId).status = d.params.response.status;
    else if (d.method === 'Network.loadingFinished' && calls.has(d.params.requestId)) {
      const c = calls.get(d.params.requestId);
      c.ms = Date.now() - c.at;
      c.pending = (async () => {
        if (c.sent === null && c.hasBody) c.sent = (await worker.cmd('Network.getRequestPostData', { requestId: d.params.requestId })).result?.postData ?? null;
        c.got = (await worker.cmd('Network.getResponseBody', { requestId: d.params.requestId })).result?.body ?? null;
      })();
    }
  });
  const transcript = async () => {
    await Promise.all([...calls.values()].map((c) => c.pending));
    return [...calls.values()].map((c) => ({ url: c.url, status: c.status, ms: c.ms, sent: c.sent, got: c.got }));
  };

  const shot = async (target, name) => {
    const r = await target.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    if (r.result?.data) fs.writeFileSync(path.join(out, `${name}.jpg`), Buffer.from(r.result.data, 'base64'));
  };
  /** Goes to a page and waits until it has loaded and settled. */
  const go = async (url, settle = 6000) => {
    await page.cmd('Page.navigate', { url });
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if ((await page.run('document.readyState').catch(() => '')) === 'complete') break;
    }
    await sleep(settle);
    return page.run('location.href');
  };
  /** Reloads the panel (as closing and opening it) and waits for it to know its tab. */
  const reopenPanel = async () => {
    await panel.run('location.reload()').catch(() => undefined);
    await sleep(2500);
  };
  /** Presses the first button (or menu item) in the panel whose words match; says what it pressed, or null. */
  const press = (pattern, within = 'document') =>
    panel.run(`(() => { const re = ${pattern}; const el = [...(${within}).querySelectorAll('button, [role=menuitem], [role=tab], [role=radio], a')].find((x) => !x.disabled && re.test(((x.getAttribute('aria-label') || '') + ' ' + (x.getAttribute('title') || '') + ' ' + (x.textContent || '')).trim())); if (!el) return null; el.click(); return (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 60); })()`);
  /** The same, tried for a few seconds (the panel draws itself again as the page loads). */
  const pressSoon = async (pattern, within = 'document', tries = 16) => {
    for (let i = 0; i < tries; i++) {
      const hit = await press(pattern, within).catch(() => null);
      if (hit) return hit;
      await sleep(500);
    }
    return null;
  };
  /**
   * Everything the extension has stored (designs, chats, pictures; never keys or the account), kept in a file between
   * runs: the browser starts each run with the extension newly installed (signed.mjs).
   */
  const saveState = async (file) => {
    const all = await panel.run("chrome.storage.local.get(null).then((a) => JSON.stringify(a))");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, all);
  };
  const loadState = async (file) => {
    if (!fs.existsSync(file)) return false;
    const all = JSON.parse(fs.readFileSync(file, 'utf8'));
    // (in pieces: one message can only be so large)
    const keys = Object.keys(all);
    for (let i = 0; i < keys.length; i += 20) await panel.run(`chrome.storage.local.set(${JSON.stringify(Object.fromEntries(keys.slice(i, i + 20).map((k) => [k, all[k]])))}).then(() => 'ok')`);
    return true;
  };
  /** What is stored, read as the panel reads it. */
  const stored = (expr) => panel.run(`chrome.storage.local.get(null).then((all) => JSON.stringify((${expr})(all)))`).then(JSON.parse);
  /** Waits until nothing is being made any more (the waiting bubble is gone); says the stages it saw. */
  const waitDone = async (maxMs = 300_000) => {
    const stages = [];
    const t0 = Date.now();
    await sleep(1500);
    for (;;) {
      const st = await panel.run(`(() => { const b = document.querySelector('.bubble.thinking'); return b ? b.textContent.trim().slice(0, 80) : ''; })()`).catch(() => '');
      if (st && stages.at(-1) !== st) stages.push(st);
      if (!st && Date.now() - t0 > 4000) break;
      if (Date.now() - t0 > maxMs) {
        stages.push('(gave up waiting)');
        break;
      }
      await sleep(700);
    }
    return { seconds: (Date.now() - t0) / 1000, stages };
  };
  /** Types a message in the chat box and sends it, as a person would; false when there was no box or no button. */
  const type = async (text) => {
    const typed = await panel.run(`(() => { const ta = document.querySelector('textarea'); if (!ta || ta.disabled) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ${JSON.stringify(text)}); ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    if (!typed) return false;
    await sleep(300);
    return !!(await pressSoon('/^(send|transform) ✦/i', 'document', 6));
  };
  /** Opens the Library and presses an item of a design's own menu (the three dots on its row); the row is found by its name. */
  const rowMenu = async (name, item) => {
    await pressSoon('/^library/i');
    await sleep(900);
    const row = `[...document.querySelectorAll('.drow')].find((r) => (${name}).test(r.querySelector('.drow-name')?.textContent || ''))`;
    const opened = await panel.run(`(() => { const r = ${row}; const b = r?.querySelector('.more-btn'); if (!b) return false; b.click(); return true; })()`);
    if (!opened) return null;
    await sleep(400);
    return pressSoon(item, `(${row})`, 6);
  };
  /** The chat as the panel shows it now: each bubble's words, and any error shown. */
  const chat = () => panel.run(`JSON.stringify({ bubbles: [...document.querySelectorAll('.bubble')].map((b) => (b.className.includes('user') ? 'USER: ' : 'AI: ') + b.textContent.trim().slice(0, 500)), error: document.querySelector('.error, [role=alert]')?.textContent?.trim().slice(0, 300) || '' })`).then(JSON.parse);
  const close = async () => {
    fs.writeFileSync(path.join(out, 'transcript.json'), JSON.stringify(await transcript(), null, 1));
    await b.close();
  };
  return { ...b, out, asked, shot, go, reopenPanel, press, pressSoon, rowMenu, type, saveState, loadState, stored, waitDone, chat, transcript, close };
}

/** What the AI requests of a run cost, by our server's prices (dollars), and how many there were. */
export function costOf(transcript) {
  const PRICE = { 'claude-sonnet-5-5': [2, 0.1, 2.5, 10], 'claude-haiku-5-5': [0.1, 0.01, 0.125, 0.5], 'claude-opus-5-5': [4, 0.2, 5, 20], 'gemini-3.8-flash': [0.75, 0.075, 0, 3.75], 'gemini-helium': [1.5, 0.075, 0, 7.5], 'gpt-6.2-sol': [2, 0.1, 2.5, 10] };
  let usd = 0;
  const rows = [];
  for (const c of transcript) {
    let sent = {};
    try { sent = JSON.parse(c.sent ?? '{}'); } catch { /* not JSON */ }
    const model = sent.model;
    const p = PRICE[model];
    const text = String(c.got ?? '');
    let fresh = 0, cached = 0, write = 0, output = 0;
    const last = (re) => { const all = [...text.matchAll(re)]; return all.length ? Number(all.at(-1)[1]) : 0; };
    if (/"usageMetadata"/.test(text)) {
      cached = last(/"cachedContentTokenCount":\s*(\d+)/g);
      fresh = last(/"promptTokenCount":\s*(\d+)/g) - cached;
      output = last(/"candidatesTokenCount":\s*(\d+)/g) + last(/"thoughtsTokenCount":\s*(\d+)/g);
    } else if (/"input_tokens_details"/.test(text)) {
      cached = last(/"cached_tokens":\s*(\d+)/g);
      write = last(/"cache_write_tokens":\s*(\d+)/g);
      fresh = last(/"input_tokens":\s*(\d+)/g) - cached - write;
      output = last(/"output_tokens":\s*(\d+)/g);
    } else {
      fresh = last(/"input_tokens":\s*(\d+)/g);
      cached = last(/"cache_read_input_tokens":\s*(\d+)/g);
      write = last(/"cache_creation_input_tokens":\s*(\d+)/g);
      output = last(/"output_tokens":\s*(\d+)/g);
    }
    const cost = p ? (fresh * p[0] + cached * p[1] + write * p[2] + output * p[3]) / 1e6 : 0;
    // (a painted picture is billed by the image model: taken from the server's own answer when it says)
    usd += cost;
    rows.push({ model: model ?? c.url.split('/').pop(), status: c.status, seconds: (c.ms ?? 0) / 1000, fresh, cached, write, output, usd: cost, tools: (sent.tools ?? sent.body?.tools ?? []).length });
  }
  return { usd, rows };
}
