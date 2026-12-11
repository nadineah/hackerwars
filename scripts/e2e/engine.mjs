// The design engine in a real browser: the built extension (test build), a local fixture page, the mock designer.
// What jsdom cannot show: that the sandbox page really has no network and stops a runaway script, that a draft really
// paints on the page before it is saved, and that the page still works afterwards (a click handler fires, typing works,
// nothing scrolls sideways). No AI is called and nothing leaves the machine.
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
// Run:          node scripts/e2e/engine.mjs            (set BROWSER to a Chromium or Edge binary if it is not found)
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EXT = path.resolve('dist-e2e');
const PORT = 9347;
const BROWSER = process.env.BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
if (!BROWSER || !fs.existsSync(path.join(EXT, 'manifest.json'))) {
  console.log(`BLOCKED: ${!BROWSER ? 'no browser found (set BROWSER)' : 'dist-e2e is not built (WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs)'}`);
  process.exit(2);
}
let fails = 0;
const ok = (name, cond, extra) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the fixture: a video homepage (fixed header, search, sidebar, a grid of cards, a button that counts clicks)
const cards = Array.from({ length: 12 }, (_v, i) => `<div class="card"><div class="thumb"></div><h3>Video title number ${i + 1}</h3><span class="meta">${i + 3}K views</span></div>`).join('');
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture Tube</title><style>
body{margin:0;font-family:Arial,sans-serif;background:#fff;color:#111}
header#masthead{position:fixed;top:0;left:0;right:0;height:56px;background:#fff;display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #ddd;z-index:5}
form[role=search]{display:flex;flex:1;max-width:520px;margin:0 auto}
input[name=search_query]{flex:1;height:36px;border:1px solid #ccc;border-radius:18px 0 0 18px;padding:0 14px;font-size:15px}
button#search-btn{height:38px;width:56px;border:1px solid #ccc;border-left:0;border-radius:0 18px 18px 0;background:#f4f4f4}
nav.guide{position:fixed;top:56px;left:0;bottom:0;width:220px;background:#fff;padding:8px}
a.guide-item{display:block;padding:10px 14px;border-radius:10px;color:#111;text-decoration:none}
main{margin:56px 0 0 236px;padding:20px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.card{background:#fff;border-radius:12px;padding:8px}
.thumb{height:130px;border-radius:10px;background:linear-gradient(135deg,#9ad,#cde)}
h3{font-size:15px;margin:8px 0 4px}.meta{font-size:12px;color:#666}
</style></head><body>
<header id="masthead"><a href="/" class="logo">FixtureTube</a><form role="search" onsubmit="return false"><input name="search_query" type="text" placeholder="Search"><button id="search-btn" type="button" aria-label="Search">Go</button></form><button id="count" type="button">Clicked 0</button></header>
<nav class="guide"><a class="guide-item" href="#home">Home</a><a class="guide-item" href="#subs">Subscriptions</a><a class="guide-item" href="#lib">Library</a></nav>
<main><h2>Trending</h2><div class="grid">${cards}</div></main>
<script>let n=0;document.getElementById('count').addEventListener('click',()=>{document.getElementById('count').textContent='Clicked '+(++n)});</script>
</body></html>`;
const hits = [];
const server = http.createServer((req, res) => {
  hits.push(req.url);
  res.writeHead(200, { 'content-type': req.url.endsWith('.js') ? 'text/javascript' : 'text/html', 'access-control-allow-origin': '*' });
  res.end(req.url === '/' ? PAGE : 'leaked');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const SITE = `http://127.0.0.1:${server.address().port}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-engine-e2e-'));
const browser = spawn(BROWSER, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, `--load-extension=${EXT}`, '--no-first-run', '--no-default-browser-check', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-size=1320,900', `${SITE}/`], { stdio: 'ignore' });
const done = async (code) => {
  browser.kill();
  server.close();
  await sleep(500);
  try {
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  } catch {
    /* the browser still holds a file: the temporary folder is left for the system to clear */
  }
  process.exit(code);
};

/** A session with one target: evaluate an expression in it. */
async function attach(find, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => []);
    const t = list.find(find);
    if (t) {
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((r) => (ws.onopen = r));
      let id = 0;
      const waiting = new Map();
      ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        waiting.get(d.id)?.(d);
        waiting.delete(d.id);
      };
      const cmd = (method, params = {}) => new Promise((res) => (waiting.set(++id, res), ws.send(JSON.stringify({ id, method, params }))));
      const run = async (expression) => {
        const d = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? 'evaluate failed');
        return d.result?.result?.value;
      };
      return { url: t.url, run, cmd };
    }
    await sleep(500);
  }
  return null;
}

try {
  const page = await attach((t) => t.type === 'page' && t.url.startsWith(SITE));
  // (the browser has extensions of its own: ours is the one whose manifest says so)
  let worker = null;
  for (let i = 0; i < 30 && !worker; i++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => []);
    for (const t of list.filter((x) => x.url.startsWith('chrome-extension://') && x.url.endsWith('background.js'))) {
      const w = await attach((x) => x.id === t.id, 1);
      if (w && (await w.run('chrome.runtime.getManifest().name').catch(() => '')) === 'Web Whimsy') worker = w;
    }
    if (!worker) await sleep(500);
  }
  if (!page || !worker) {
    console.log('BLOCKED: the browser did not load the extension (a managed browser may refuse unpacked extensions).');
    await done(2);
  }
  const id = new URL(worker.url).host;
  // the side panel opened as a tab (allowed in the test build): the engine is driven as the panel drives it
  await page.cmd('Target.createTarget', { url: `chrome-extension://${id}/sidepanel.html` });
  const panel = await attach((t) => t.url === `chrome-extension://${id}/sidepanel.html`);
  if (!panel) {
    console.log('BLOCKED: the extension page did not open.');
    await done(2);
  }
  await sleep(1500);
  const where = await panel.run(`location.href + " | chrome.storage: " + typeof (globalThis.chrome && chrome.storage) + " | " + document.title`);
  if (!/chrome.storage: object/.test(where)) {
    console.log("BLOCKED: the extension page has no extension APIs (" + where + ").");
    await done(2);
  }
  const before = await page.run(`JSON.stringify({ bg: getComputedStyle(document.body).backgroundColor, marks: document.querySelectorAll('[data-ww-e]').length })`).then(JSON.parse);
  ok('the fixture starts untouched', before.marks === 0 && before.bg === 'rgb(255, 255, 255)', before);

  await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-designer' }, reviewer: { provider: 'mock', model: 'mock-reviewer-issue' }, reviewConsent: true } })`);
  const tabId = await panel.run(`chrome.tabs.query({ url: '${SITE}/*' }).then((t) => t[0].id)`);
  // bring the fixture to the front (a screenshot is only ever taken of the tab that is showing)
  await panel.run(`chrome.tabs.update(${tabId}, { active: true })`);
  await sleep(500);

  // ---- a draft is on the page while the session runs, before anything is saved
  const watch = panel.run(`new Promise((res) => { const seen = []; const t = setInterval(async () => { const s = await chrome.storage.local.get('site:127.0.0.1'); const saved = (s['site:127.0.0.1'] || []).length; const st = await chrome.tabs.sendMessage(${tabId}, { type: 'ww:getState' }).catch(() => null); seen.push({ saved, applied: st && st.applied, ids: st ? st.appliedIds.length : 0 }); if (seen.length > 60 || saved) { clearInterval(t); res(JSON.stringify(seen)); } }, 150); })`);
  const result = await panel.run(`chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: 'a calm green meadow', scope: 'site', requestId: 'e2e-1', level: 2 }).then((r) => JSON.stringify({ ok: r.ok, error: r.error, name: r.design && r.design.name, edits: r.design && r.design.edits ? r.design.edits.length : 0, reply: r.conversation && r.conversation.messages.at(-1).text }))`).then(JSON.parse);
  ok('a chat turn with the engine on finishes with a saved design made of element edits', result.ok && result.name === 'Mock Meadow' && result.edits >= 3, result);
  const seen = JSON.parse(await watch);
  ok('the page showed the design as a draft while nothing was saved yet', seen.some((s) => s.saved === 0 && s.applied && s.ids > 0), seen.slice(0, 12));

  await sleep(1200);
  const after = await page.run(`JSON.stringify({
    bg: getComputedStyle(document.body).backgroundColor, htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    marks: document.querySelectorAll('[data-ww-e]').length,
    orn: getComputedStyle(document.getElementById('masthead'), '::after').content, ornPe: getComputedStyle(document.getElementById('masthead'), '::after').pointerEvents, ornBg: getComputedStyle(document.getElementById('masthead'), '::after').backgroundImage.slice(0, 30),
    ornB: getComputedStyle(document.getElementById('masthead'), '::before').content,
    heading: getComputedStyle(document.querySelector('main h2')).color,
    wide: document.documentElement.scrollWidth - innerWidth, added: document.querySelectorAll('[data-ww-add]').length, scripts: document.querySelectorAll('script').length, headPos: getComputedStyle(document.getElementById('masthead')).position })`).then(JSON.parse);
  ok('the saved design shows: the page colour, the heading colour, marked elements', (after.bg !== 'rgb(255, 255, 255)' || after.htmlBg === 'rgb(243, 247, 236)') && after.heading === 'rgb(61, 107, 39)' && after.marks > 0, after);
  // the mock designer hangs a 120px ornament in the header's top-right corner, where this page has a button: the page's
  // own check finds it covering a control, and the engine takes it off without another model turn
  const fixed = await panel.run(`chrome.storage.local.get('engineLedger').then((s) => (s.engineLedger || []).at(-1).counters.qaFixes)`);
  ok('an ornament the model put over a button was found by the page\'s check (real layout) and taken off', fixed >= 1 && after.orn === 'none' && after.ornB === 'none', { fixed, after });

  // ---- ornaments as the engine draws them, in real layout: shown as a draft, measured, then taken off again
  const PIC = `url(\\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Ccircle cx='5' cy='5' r='4' fill='%233a6'/%3E%3C/svg%3E\\")`;
  const draft = (selector, tag, css, placement) => `chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'draft', session: 'probe', ttlMs: 20000, quality: { decorations: [{ id: 'd1', selector: '${selector}', pseudo: '::after', placement: '${placement}' }], styled: [], layoutAllowed: false, contrastOn: true }, design: { id: 'probe-design', host: '127.0.0.1', scope: 'page', path: '/', name: 'p', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: Date.now(), edits: [{ id: 'e0000aa11', target: { selectors: [], tag: '${tag}', all: '${selector}', pseudo: '::after' }, label: 'o', origin: 'site', css: Object.assign({ content: '""', position: 'absolute', 'background-image': "${PIC}", 'background-size': 'contain', 'background-repeat': 'no-repeat', 'pointer-events': 'none' }, ${JSON.stringify(css)}), updatedAt: 1 }] } } }).then((r) => JSON.stringify({ ok: r.ok, why: r.why, issues: r.report && r.report.issues.filter((i) => i.target === 'd1'), groups: r.scene && r.scene.groups.length }))`;
  await panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'baseline', selectors: ['#masthead', 'nav.guide', 'main'] } })`);
  const free = await panel.run(draft('nav.guide', 'nav', { width: '48px', height: '48px', bottom: '12px', left: '12px' }, 'bottom-left')).then(JSON.parse);
  const drawn = await page.run(`JSON.stringify({ content: getComputedStyle(document.querySelector('nav.guide'), '::after').content, pe: getComputedStyle(document.querySelector('nav.guide'), '::after').pointerEvents, bg: getComputedStyle(document.querySelector('nav.guide'), '::after').backgroundImage.slice(0, 24), w: getComputedStyle(document.querySelector('nav.guide'), '::after').width })`).then(JSON.parse);
  ok('an ornament in free space is drawn by the part\'s own pseudo-element, ignores the pointer, and passes the checks', free.ok && free.issues.length === 0 && free.groups > 5 && drawn.content === '""' && drawn.pe === 'none' && drawn.bg.startsWith('url("data:image/svg+xml') && drawn.w === '48px', { free, drawn });
  const over = await panel.run(draft('#masthead', 'header', { width: '220px', height: '56px', top: '0px', right: '0px' }, 'top-right')).then(JSON.parse);
  ok('…one drawn over the header\'s button is found by the check, with the safe fix of taking it off', over.ok && over.issues.some((i) => i.kind === 'overlap' && i.severity === 'high' && i.fix && i.fix.detach[0] === 'd1'), over);
  const clickThrough = await page.run(`(() => { const b = document.getElementById('count'); const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b; })()`);
  ok('…and even while it is drawn over the button, a click still reaches the button', clickThrough === true);
  await panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'end', session: 'probe' } })`);
  await sleep(600);
  ok('ending the draft takes the ornament off and shows the saved design', (await page.run(`getComputedStyle(document.getElementById('masthead'), '::after').content`)) === 'none' && (await page.run(`getComputedStyle(document.querySelector('main h2')).color`)) === 'rgb(61, 107, 39)');
  if (process.env.DEBUG) console.log(await panel.run("chrome.storage.local.get('site:127.0.0.1').then((s) => JSON.stringify(s['site:127.0.0.1'][0].edits.map((e) => [e.label, e.target, Object.keys(e.css)])))"), await page.run("JSON.stringify([...document.querySelectorAll('[data-ww-e]')].slice(0, 6).map((e) => e.tagName + ' ' + e.getAttribute('data-ww-e')))"), await page.run("(document.getElementById('ww-edits-style') || {}).textContent"));
  ok('nothing was added to the page\'s DOM, no script; the fixed header is still fixed; nothing scrolls sideways', after.added === 0 && after.scripts === 1 && after.headPos === 'fixed' && after.wide <= 0, after);

  // ---- the page still works
  const works = await page.run(`(async () => { const b = document.getElementById('count'); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); b.click(); const i = document.querySelector('input[name=search_query]'); i.focus(); i.value = 'typed here'; i.dispatchEvent(new Event('input', { bubbles: true })); const ir = i.getBoundingClientRect(); return JSON.stringify({ hit: hit === b, text: b.textContent, typed: i.value, focused: document.activeElement === i, inputHit: document.elementFromPoint(ir.left + 20, ir.top + ir.height / 2) === i }); })()`).then(JSON.parse);
  ok('the button under the ornament\'s header is still what a click reaches, and its handler fires', works.hit && works.text === 'Clicked 1', works);
  ok('the search field still takes focus and typing', works.typed === 'typed here' && works.focused && works.inputHit, works);

  // ---- the reviewer path took a screenshot only with consent, and the ledger holds numbers only
  const ledger = await panel.run(`chrome.storage.local.get('engineLedger').then((s) => JSON.stringify((s.engineLedger || []).at(-1) || null))`).then(JSON.parse);
  ok('the session is in the ledger: designer and reviewer requests, counts, no page content', !!ledger && ledger.outcome === 'done' && ledger.requests.some((r) => r.role === 'designer') && ledger.counters.executions === 1 && !JSON.stringify(ledger).includes('Video title') && !JSON.stringify(ledger).includes('meadow'), ledger && ledger.counters);
  ok('the mock reviewer was asked once at the final checkpoint (a real screenshot of the showing tab was taken)', !!ledger && ledger.counters.reviews === 1 && ledger.counters.screenshotsReviewer === 1, ledger && ledger.counters);

  // ---- reload: the saved design shows again with no model and no sandbox
  await page.cmd('Page.reload', {});
  await sleep(2500);
  const reloaded = await page.run(`JSON.stringify({ heading: getComputedStyle(document.querySelector('main h2')).color, marks: document.querySelectorAll('[data-ww-e]').length })`).then(JSON.parse);
  ok('after a reload the design is there again (applied from storage alone)', reloaded.heading === 'rgb(61, 107, 39)' && reloaded.marks > 0, reloaded);

  // ---- the sandbox, in the real sandbox page
  const job = (code) => `chrome.runtime.sendMessage({ type: 'ww:sandbox:design', ms: 2000, job: { code: ${JSON.stringify(code)}, scene: { groups: [] }, theme: {}, assets: [], draft: {}, nextAsset: 1, limits: { maxAssets: 3, maxSvgChars: 100000, maxOps: 100 } } }).then((r) => JSON.stringify(r))`;
  hits.length = 0;
  const reach = await panel.run(job(`const G = Function('return this')(); const tried = []; for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'setTimeout', 'postMessage', 'navigator', 'Worker', 'EventSource']) tried.push(name + ':' + typeof G[name]); let net = 'none'; try { G.fetch && G.fetch('${SITE}/leak-fetch'); } catch (e) { net = 'threw'; } try { G.importScripts && G.importScripts('${SITE}/leak.js'); } catch (e) { net = 'threw'; } return { tried, net, chrome: typeof G.chrome, doc: typeof G.document, loc: typeof G.location };`)).then(JSON.parse);
  const value = reach.ok ? JSON.parse(reach.value) : {};
  ok('in the real sandbox the code finds no network, storage, timer, messaging, page or extension API', reach.ok && value.tried.every((t) => t.endsWith(':undefined')) && value.chrome === 'undefined' && value.doc === 'undefined', reach.ok ? value : reach);
  const t0 = Date.now();
  const loop = await panel.run(job('for (;;) {}')).then(JSON.parse);
  ok('an endless loop is ended by the sandbox (the Worker is terminated), and says so', loop.ok === false && /stopped/.test(loop.error) && Date.now() - t0 < 6000, [loop, Date.now() - t0]);
  const again = await panel.run(job(`return 1 + 1;`)).then(JSON.parse);
  ok('…and the next run starts clean', again.ok && again.value === '2', again);
  const big = await panel.run(job(`const a = []; for (let i = 0; i < 40; i++) draft.css('x'.repeat(9000)); return 1;`)).then(JSON.parse);
  ok('an oversized result is refused inside the sandbox', big.ok === false && /too large/.test(big.error), big);
  await sleep(800);
  ok('nothing the sandbox ran reached the network', !hits.some((h) => h.includes('leak')), hits);

  // ---- Stop takes the draft off again
  await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-loop' }, reviewer: { provider: 'off', model: '' } } })`);
  const convo = await panel.run(`chrome.storage.local.get(null).then((all) => Object.keys(all).find((k) => k.startsWith('convo:')).slice(6))`);
  const stopped = panel.run(`chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: 'keep changing it', conversationId: '${convo}', requestId: 'e2e-2' }).then((r) => JSON.stringify({ ok: r.ok, cancelled: r.cancelled }))`);
  await sleep(2500);
  const mid = await page.run(`getComputedStyle(document.body).color`);
  await panel.run(`chrome.runtime.sendMessage({ type: 'ww:cancel', requestId: 'e2e-2' })`);
  const st = JSON.parse(await stopped);
  await sleep(1500);
  const end = await page.run(`JSON.stringify({ color: getComputedStyle(document.body).color, heading: getComputedStyle(document.querySelector('main h2')).color })`).then(JSON.parse);
  ok('Stop: the turn ends as stopped, the draft\'s changes go, the saved design shows as before', st.ok === false && st.cancelled === true && end.heading === 'rgb(61, 107, 39)' && end.color === 'rgb(34, 48, 28)', { st, mid, end });

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  await done(fails ? 1 : 0);
} catch (e) {
  console.log('FAIL the run broke off:', e && e.message);
  await done(1);
}
