// A real Chrome, driven over its debugging port: open a page, add a theme's CSS the way the extension does, look, click, screenshot.
// No dependencies (Node 22+: fetch and WebSocket are built in).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A copy of the review window's signed-in profile (.cache/review-profile: cookies and local storage, caches left out),
 * for sites that show nothing useful signed out (Pinterest, Google Calendar). Close the review tool's Chrome first, or
 * its locked files are left out. Remove the folder when done.
 */
export function signedInProfile() {
  const src = path.join(import.meta.dirname, '.cache/review-profile');
  if (!fs.existsSync(src)) throw new Error('No signed-in profile: sign in once in the review tool\'s window (node review.mjs, Open live)');
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-signed-in-'));
  const skip = /Cache|GPUCache|Service Worker|blob_storage|ShaderCache|DawnCache|optimization_guide|Crashpad|component_crx_cache|extensions_crx_cache|Safe Browsing/i;
  const copy = (from, to) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (skip.test(e.name)) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      try {
        if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copy(a, b); } else fs.copyFileSync(a, b);
      } catch { /* a locked file: left out */ }
    }
  };
  copy(src, dst);
  for (const lock of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) fs.rmSync(path.join(dst, lock), { force: true });
  return dst;
}

/** Script run on a page before a theme goes on: marks its video players as the extension does (set by extension.mjs). */
let playerMarker = '';
export const setPlayerMarker = (js) => { playerMarker = js; };

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'];

// (CDP_PORT: a fixed port, for a check run beside another: two random ports can meet, and then one drives the other's Chrome)
export async function launch({ port = Number(process.env.CDP_PORT) || 9400 + Math.floor(Math.random() * 500), width = 1440, height = 900, headless = true, profile } = {}) {
  const exe = process.env.BROWSER || BROWSERS.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No browser found (set BROWSER)');
  const dir = profile ?? fs.mkdtempSync(path.join(os.tmpdir(), 'ww-themes-'));
  const args = [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--autoplay-policy=user-gesture-required', `--window-size=${width},${height}`, '--lang=en-US', '--disable-blink-features=AutomationControlled'];
  if (headless) args.push('--headless=new');
  // (CHROME_ARGS: more switches, e.g. "--enable-gpu --use-angle=d3d11" to draw with the graphics card as a person's Chrome
  // does: without one, animations the card would move are done by the page itself, and measure much dearer)
  if (process.env.CHROME_ARGS) args.push(...process.env.CHROME_ARGS.split(/\s+/).filter(Boolean));
  const child = spawn(exe, [...args, 'about:blank'], { stdio: 'ignore' });
  let list = [];
  for (let i = 0; i < 60 && !list.length; i++) {
    await sleep(250);
    list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
  }
  const target = list.find((t) => t.type === 'page');
  if (!target) throw new Error('The browser did not start');
  const page = await attach(target.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const close = async () => {
    try { page.ws.close(); } catch { /* gone */ }
    child.kill();
    await sleep(600);
    if (!profile) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the browser still holds a file */ }
  };
  return { page, close, width, height, port };
}

/** A new tab in a browser started by launch(), connected like its first page (the review tool opens one per theme). */
export async function openTab(port, url = 'about:blank') {
  const t = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURI(url)}`, { method: 'PUT' }).then((r) => r.json());
  const page = await attach(t.webSocketDebuggerUrl);
  page.targetId = t.id;
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  return page;
}

async function attach(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const waiting = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const [ok, no] = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? no(new Error(msg.error.message)) : ok(msg.result);
    } else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  const page = {
    ws, send, events,
    /** Runs an expression in the page and returns its (JSON) value. */
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async goto(url, wait = 6000) {
      await send('Page.navigate', { url });
      const until = Date.now() + 45_000;
      while (Date.now() < until) {
        await sleep(300);
        const ready = await page.eval('document.readyState').catch(() => '');
        if (ready === 'complete') break;
      }
      await sleep(wait);
    },
    scheme: (dark) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] }),
    size: (width, height, scale = 1) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }),
    /** The theme's CSS, as the last style sheet of the page (where the extension puts it). Calling again replaces it. */
    css: (css) => page.eval(`${playerMarker};(() => { let s = document.getElementById('ww-theme'); if (!s) { s = document.createElement('style'); s.id = 'ww-theme'; document.documentElement.appendChild(s); } s.textContent = ${JSON.stringify(css)}; return s.sheet.cssRules.length; })()`),
    noCss: () => page.eval(`document.getElementById('ww-theme')?.remove()`),
    async shot(file, { scale = 1, clip } = {}) {
      const params = { format: 'png', captureBeyondViewport: false };
      if (clip) params.clip = { ...clip, scale };
      else if (scale !== 1) {
        const { w, h } = await page.eval('({ w: innerWidth, h: innerHeight })');
        params.clip = { x: 0, y: 0, width: w, height: h, scale };
      }
      const { data } = await send('Page.captureScreenshot', params);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
    /** A real mouse click at the middle of the first element that matches (false when there is none in view). */
    async click(selector) {
      const box = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
      if (!box) return false;
      await page.clickAt(box.x, box.y);
      return true;
    },
    async clickAt(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    },
    hover: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    wheel: (dy, x = 700, y = 500) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy }),
    type: (text) => send('Input.insertText', { text }),
    key: async (key, code = key, vk = 0) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    },
  };
  return page;
}

/**
 * What is on top at a grid of points: used to prove a theme's decorations never take a click meant for the page.
 * Returns the points where the top element changed between two readings (before and after the theme).
 */
export const HIT_GRID = `(() => { const out = []; for (let y = 20; y < innerHeight; y += 40) for (let x = 20; x < innerWidth; x += 40) { const e = document.elementFromPoint(x, y); out.push(e ? (e.tagName + '.' + (typeof e.className === 'string' ? e.className : '')).slice(0, 80) : ''); } return out; })()`;
