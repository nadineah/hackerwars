// The real extension in the signed-in test profile (website-design-themes/_tools/.cache/sweep-profile: the owner
// signed in to Google there once). For pages that show nothing signed out (Google Docs, Calendar). Branded Chrome no
// longer takes --load-extension, so the extension (dist-e2e) is loaded over the debugging pipe (Extensions.loadUnpacked,
// with --enable-unsafe-extension-debugging); everything else is driven over the debugging port, as in harness.mjs.
// One Chrome per profile at a time. Nothing of the account is printed by this file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
export const PROFILE = path.resolve('website-design-themes/_tools/.cache/sweep-profile');

/** A session with one target over its own web socket (as harness.mjs attaches). */
async function attachTo(port, find, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    const t = list.find(find);
    if (t) {
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((r) => (ws.onopen = r));
      let id = 0;
      const waiting = new Map();
      const listeners = [];
      ws.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.method) for (const l of listeners) l(d);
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
      return { id: t.id, url: t.url, run, cmd, on: (f) => listeners.push(f), close: () => ws.close() };
    }
    await sleep(500);
  }
  return null;
}

export async function launchSigned({ port = 9372, headless = true, width = 1440, height = 900, start = 'about:blank' } = {}) {
  // (WW_EXT_DIR: another build of the extension, to compare with, e.g. one made from an earlier commit)
  const EXT = path.resolve(process.env.WW_EXT_DIR || 'dist-e2e');
  if (!CHROME) throw new Error('Chrome was not found (set CHROME)');
  if (!fs.existsSync(path.join(EXT, 'manifest.json'))) throw new Error('dist-e2e is not built (WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs [--online])');
  if (!fs.existsSync(PROFILE)) throw new Error(`No signed-in profile at ${PROFILE}`);
  const args = [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${port}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', `--window-size=${width},${height}`];
  if (headless) args.push('--headless=new');
  const child = spawn(CHROME, [...args, start], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  // ---- the debugging pipe: JSON messages, each ended by a zero byte (only used to load the extension)
  let buf = Buffer.alloc(0);
  let pid = 0;
  const waiting = new Map();
  child.stdio[4].on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (let cut = buf.indexOf(0); cut >= 0; cut = buf.indexOf(0)) {
      const text = buf.subarray(0, cut).toString('utf8');
      buf = buf.subarray(cut + 1);
      try {
        const d = JSON.parse(text);
        if (d.id !== undefined) (waiting.get(d.id)?.(d), waiting.delete(d.id));
      } catch {
        /* not a message */
      }
    }
  });
  const pipe = (method, params = {}) => new Promise((res) => (waiting.set(++pid, res), child.stdio[3].write(`${JSON.stringify({ id: pid, method, params })}\0`)));
  const close = async () => {
    child.kill();
    await sleep(900);
  };
  try {
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      if (await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => false)) break;
    }
    // (the profile keeps the extension from the last run, and Chrome would go on running the worker script it kept
    // from then: it is taken out and put in again, so what runs is what is on disk now. Its stored designs go with it.)
    const before = await pipe('Extensions.loadUnpacked', { path: EXT });
    if (!before.result?.id) throw new Error(`The extension could not be loaded: ${JSON.stringify(before.error ?? before).slice(0, 300)}`);
    await pipe('Extensions.uninstall', { id: before.result.id });
    await sleep(1200);
    const loaded = await pipe('Extensions.loadUnpacked', { path: EXT });
    if (!loaded.result?.id) throw new Error(`The extension could not be loaded again: ${JSON.stringify(loaded.error ?? loaded).slice(0, 300)}`);
    const extension = loaded.result.id;
    const page = await attachTo(port, (t) => t.type === 'page' && !t.url.startsWith('chrome-extension://') && !t.url.startsWith('devtools://'));
    if (!page) throw new Error('No page to drive');
    await page.cmd('Page.enable');
    await page.cmd('Runtime.enable');
    await page.cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const findWorker = async (tries = 30) => {
      for (let i = 0; i < tries; i++) {
        const w = await attachTo(port, (t) => t.url === `chrome-extension://${extension}/background.js`, 1);
        if (w && (await w.run("typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.tabs").catch(() => false))) return w;
        w?.close();
        await sleep(500);
      }
      return null;
    };
    const base = `chrome-extension://${extension}/sidepanel.html`;
    const openPanel = async () => {
      for (let i = 0; i < 6; i++) {
        await page.cmd('Target.createTarget', { url: base, newWindow: true });
        const got = await attachTo(port, (t) => t.url === base, 8);
        if (got && (await got.run("typeof chrome !== 'undefined' && !!chrome.tabs").catch(() => false))) return got;
        got?.close();
        await sleep(800);
      }
      return null;
    };
    // the side panel as a page in a window of its own (allowed in the test build). It is then told which tab it
    // belongs to, so the page's tab stays the one in front of its own window and a screenshot of it can be taken as
    // for a real person.
    let panel = await openPanel();
    if (!panel) throw new Error('The extension page did not open');
    let tabId;
    for (let i = 0; i < 20 && !tabId; i++) {
      tabId = await panel.run(`chrome.tabs.query({}).then((ts) => (ts.find((t) => !(t.url || t.pendingUrl || '').startsWith('chrome-extension://')) || {}).id)`).catch(() => undefined);
      if (!tabId) await sleep(400);
    }
    if (!tabId) throw new Error('The page\'s tab was not found');
    const panelUrl = `${base}?tab=${tabId}`;
    await panel.cmd('Page.navigate', { url: panelUrl });
    await sleep(1500);
    panel.close();
    panel = await attachTo(port, (t) => t.url === panelUrl);
    if (!panel) throw new Error('The extension page did not open for its tab');
    await panel.cmd('Runtime.enable');
    await panel.cmd('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
    const worker = await findWorker(40);
    if (!worker) throw new Error('The extension did not start');
    return { page, panel, worker, extension, tabId, port, close, attach: (find, tries) => attachTo(port, find, tries) };
  } catch (e) {
    await close();
    throw e;
  }
}
