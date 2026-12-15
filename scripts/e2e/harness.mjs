// What the engine's browser tests share: a local server for fixture pages, a real Chromium or Edge with the test build
// of the extension loaded, and a way to run expressions in the page, the extension's worker and its panel page.
// No AI is called and nothing leaves the machine.
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts everything. `pages`: path -> HTML. Returns the handles, or exits with code 2 and a BLOCKED line when the
 * machine cannot run the test (no browser, no build, a browser that refuses unpacked extensions).
 */
export async function launch({ pages, port = 9348, start = '/' }) {
  const EXT = path.resolve('dist-e2e');
  const BROWSER = process.env.BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
  if (!BROWSER || !fs.existsSync(path.join(EXT, 'manifest.json'))) {
    console.log(`BLOCKED: ${!BROWSER ? 'no browser found (set BROWSER)' : 'dist-e2e is not built (WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs)'}`);
    process.exit(2);
  }
  let fails = 0;
  const ok = (name, cond, extra) => {
    if (!cond) fails++;
    console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 900));
  };
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    const html = pages[req.url.split('?')[0]];
    res.writeHead(html ? 200 : 404, { 'content-type': 'text/html' });
    res.end(html ?? 'not found');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const SITE = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-engine-e2e-'));
  const browser = spawn(BROWSER, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, `--load-extension=${EXT}`, '--no-first-run', '--no-default-browser-check', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-size=1320,900', '--mute-audio', ...(process.env.E2E_HEADLESS === '1' ? ['--headless=new'] : []), `${SITE}${start}`], { stdio: 'ignore' });
  const done = async (code) => {
    browser.kill();
    server.close();
    await sleep(500);
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
    } catch {
      /* the browser still holds a file: the temporary folder is left for the system to clear */
    }
    process.exit(code ?? (fails ? 1 : 0));
  };

  /** A session with one target: evaluate an expression in it. */
  async function attach(find, tries = 40) {
    for (let i = 0; i < tries; i++) {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
      const t = list.find(find);
      if (t) {
        const ws = new WebSocket(t.webSocketDebuggerUrl);
        await new Promise((r) => (ws.onopen = r));
        let id = 0;
        const waiting = new Map();
        /** Errors the page itself threw, as they come (for telling whether something we did broke the site's own code). */
        const errors = [];
        /** Whoever wants the target's events as they come (the live runs read the worker's network this way). */
        const listeners = [];
        ws.onmessage = (m) => {
          const d = JSON.parse(m.data);
          if (d.method) for (const l of listeners) l(d);
          if (d.method === 'Runtime.exceptionThrown') errors.push(String(d.params?.exceptionDetails?.exception?.description ?? d.params?.exceptionDetails?.text ?? '').slice(0, 300));
          if (d.id === undefined) return;
          waiting.get(d.id)?.(d);
          waiting.delete(d.id);
        };
        const cmd = (method, params = {}) => new Promise((res) => (waiting.set(++id, res), ws.send(JSON.stringify({ id, method, params }))));
        const run = async (expression) => {
          const d = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? 'evaluate failed');
          return d.result?.result?.value;
        };
        return { url: t.url, run, cmd, errors, on: (f) => listeners.push(f) };
      }
      await sleep(500);
    }
    return null;
  }

  const page = await attach((t) => t.type === 'page' && t.url.startsWith(SITE));
  // (the browser has extensions of its own: ours is the one whose manifest says so)
  let worker = null;
  for (let i = 0; i < 30 && !worker; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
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
  const extension = new URL(worker.url).host;
  // the side panel opened as a tab (allowed in the test build): the engine is driven as the panel drives it
  await page.cmd('Target.createTarget', { url: `chrome-extension://${extension}/sidepanel.html` });
  const panel = await attach((t) => t.url === `chrome-extension://${extension}/sidepanel.html`);
  if (!panel) {
    console.log('BLOCKED: the extension page did not open.');
    await done(2);
  }
  await sleep(1500);
  const where = await panel.run(`location.href + " | chrome.storage: " + typeof (globalThis.chrome && chrome.storage) + " | " + document.title`);
  if (!/chrome.storage: object/.test(where)) {
    console.log(`BLOCKED: the extension page has no extension APIs (${where}).`);
    await done(2);
  }
  const tabId = await panel.run(`chrome.tabs.query({ url: '${SITE}/*' }).then((t) => t[0].id)`);
  await panel.run(`chrome.tabs.update(${tabId}, { active: true })`);
  await sleep(500);
  return { SITE, page, panel, worker, tabId, hits, ok, done, failed: () => fails };
}
