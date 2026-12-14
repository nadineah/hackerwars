// Theme review: every curated theme on one page, with a live view of each on its real website.
// A theme marked "New screenshot needed" (reshoot: true in review.json; Reload theme sets it) is re-shot later with
// `node shoot.mjs <id> --final`, after which the mark is cleared.
//   cd website-design-themes/_tools && node review.mjs        then open http://localhost:4800
// "Open live" opens the theme's website in its own Chrome window with the theme applied exactly as the extension
// applies it (bundle.mjs), and keeps it applied while you browse. "Reload theme" rebuilds it from the sources in
// collections/ and kits/, so a change shows in a second or two. Marks and notes are saved to ../review.json.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { PLAYER_MARKER } from './extension.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const REPO = path.join(ROOT, '..');
const PORT = Number(process.env.PORT || 4800);
const REVIEW_FILE = path.join(ROOT, 'review.json');
const THUMBS = path.join(here, '.cache/review-thumbs');
const PROFILE = path.join(here, '.cache/review-profile'); // kept between sessions, so a site signed in to once stays signed in
const sharp = createRequire(path.join(REPO, 'web/package.json'))('sharp');

// ------------------------------------------------------------------ the themes (as built into their folders)

const INTENSITY = { Subtle: 1, Themed: 2, Bold: 3, Ultra: 4 };
/** The themes in the library (../library.json); the rest are retired but can still be reviewed. */
const inLibrary = () => { try { const l = JSON.parse(fs.readFileSync(path.join(ROOT, 'library.json'), 'utf8')); return new Set(Object.entries(l).filter(([k]) => k !== 'about').flatMap(([, ids]) => ids)); } catch { return new Set(); } };
function loadThemes() {
  const out = [];
  for (const c of fs.readdirSync(ROOT)) {
    const cdir = path.join(ROOT, c);
    if (c.startsWith('_') || c.startsWith('.') || !fs.statSync(cdir).isDirectory()) continue;
    for (const t of fs.readdirSync(cdir)) {
      const file = path.join(cdir, t, 'theme.json');
      if (!fs.existsSync(file)) continue;
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      out.push({
        id: j.id, title: j.title, collection: j.collection, collectionSlug: j.collectionSlug, intensity: j.intensity, site: j.site,
        hostname: j.hostname, url: j.targetUrl, appearance: j.appearance, description: j.description, tags: j.tags,
        dir: path.join(cdir, t), inLibrary: inLibrary().has(j.id),
      });
    }
  }
  return out.sort((a, b) => a.collection.localeCompare(b.collection) || (INTENSITY[a.intensity] ?? 9) - (INTENSITY[b.intensity] ?? 9) || a.site.localeCompare(b.site));
}
let themes = loadThemes();
const byId = (id) => themes.find((t) => t.id === id);

// ------------------------------------------------------------------ marks and notes

const readReview = () => { try { return JSON.parse(fs.readFileSync(REVIEW_FILE, 'utf8')); } catch { return {}; } };
function saveReview(id, patch) {
  const all = readReview();
  const next = { ...(all[id] ?? {}), ...patch, at: new Date().toISOString() };
  if (!next.status && !next.note && !next.reshoot) delete all[id];
  else all[id] = next;
  // sorted, one theme per line block, so git diffs stay readable
  const sorted = Object.fromEntries(Object.keys(all).sort().map((k) => [k, all[k]]));
  fs.writeFileSync(REVIEW_FILE, JSON.stringify(sorted, null, 2) + '\n');
  return all[id] ?? null;
}

// ------------------------------------------------------------------ the live window

/** The theme's CSS, rebuilt from its sources, exactly as the extension would apply it. */
function bundleCss(id) {
  const out = path.join(os.tmpdir(), `ww-review-${process.pid}-${id}.css`);
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['bundle.mjs', id, out], { cwd: here, maxBuffer: 1 << 24 }, (err, stdout, stderr) => {
      const said = `${stdout}${stderr}`.trim();
      if (err || !fs.existsSync(out)) return reject(new Error(said || err?.message || 'The theme did not build'));
      if (/^INVALID/m.test(said)) return reject(new Error(said));
      const css = fs.readFileSync(out, 'utf8');
      fs.rmSync(out, { force: true });
      resolve(css);
    });
  });
}

/** Runs at the start of every page in the window: puts the theme on (only on its own website), and keeps it last. */
const injector = (css, hostname) => `(() => {
  const host = ${JSON.stringify(hostname.replace(/^www\./, ''))};
  if (location.hostname !== host && !location.hostname.endsWith('.' + host)) return;
  const css = ${JSON.stringify(css)};
  const put = () => {
    const root = document.documentElement;
    if (!root || !document.head) return false;
    // video players marked as the extension marks them: the theme's CSS keeps clear of the marks
    if (!window.__wwMarker) { ${PLAYER_MARKER}; }
    let s = document.getElementById('ww-theme');
    if (!s) { s = document.createElement('style'); s.id = 'ww-theme'; }
    if (s.textContent !== css) s.textContent = css;
    if (root.lastElementChild !== s) root.appendChild(s);
    return true;
  };
  // At the very start of a page its real <html> does not exist yet (anything added then is thrown away), so the theme
  // goes on as soon as the page has a head, and again once it has loaded, to stay the last style sheet.
  if (!put()) {
    const watch = new MutationObserver(() => { if (put()) watch.disconnect(); });
    watch.observe(document, { childList: true, subtree: true });
  }
  document.addEventListener('DOMContentLoaded', put);
  addEventListener('load', put);
})()`;

const live = { browser: null, id: null, css: '', scriptId: null, on: true, dark: false };

async function window_() {
  if (live.browser && live.browser.page.ws.readyState === WebSocket.OPEN) return live.browser.page;
  // (REVIEW_HEADLESS=1 runs the window hidden, with its own throwaway profile: for testing this tool)
  const hidden = process.env.REVIEW_HEADLESS === '1';
  live.browser = await launch({ headless: hidden, profile: hidden ? undefined : PROFILE, width: 1440, height: 940 });
  // a real window: let it size its own page
  await live.browser.page.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  live.scriptId = null;
  return live.browser.page;
}

async function apply(page) {
  if (live.scriptId) await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: live.scriptId }).catch(() => {});
  live.scriptId = null;
  const t = byId(live.id);
  if (live.on && t) {
    live.scriptId = (await page.send('Page.addScriptToEvaluateOnNewDocument', { source: injector(live.css, t.hostname) })).identifier;
    await page.eval(injector(live.css, t.hostname)).catch(() => {});
  } else {
    await page.eval(`document.getElementById('ww-theme')?.remove()`).catch(() => {});
  }
}

async function openLive(id) {
  const t = byId(id);
  if (!t) throw new Error('No such theme');
  const css = await bundleCss(id);
  const page = await window_();
  Object.assign(live, { id, css, on: true, dark: t.appearance === 'dark' });
  await page.scheme(live.dark);
  await apply(page);
  await page.send('Page.navigate', { url: t.url });
  await page.send('Page.bringToFront').catch(() => {});
}

async function reloadLive() {
  if (!live.id) throw new Error('Open a theme first');
  live.css = await bundleCss(live.id);
  live.on = true;
  saveReview(live.id, { reshoot: true }); // rebuilt: its screenshots no longer match
  await apply(await window_());
}

const status = () => ({ id: live.id, on: live.on, dark: live.dark, open: !!live.browser && live.browser.page.ws.readyState === WebSocket.OPEN });

// ------------------------------------------------------------------ thumbnails and screenshots

async function thumb(t, which) {
  const src = path.join(t.dir, 'screenshots', `${which}.png`);
  const out = path.join(THUMBS, `${t.id}-${which}.webp`);
  if (!fs.existsSync(src)) return null;
  if (!fs.existsSync(out) || fs.statSync(out).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(THUMBS, { recursive: true });
    await sharp(src).resize({ width: 720 }).webp({ quality: 78 }).toFile(out);
  }
  return out;
}

// ------------------------------------------------------------------ the server

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const body = (req) => new Promise((ok) => { let s = ''; req.on('data', (d) => { s += d; }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } }); });
const sendFile = (res, file, type) => {
  res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=60' });
  fs.createReadStream(file).pipe(res);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (req.method === 'GET' && p === '/') return sendFile(res, path.join(here, 'review.html'), 'text/html; charset=utf-8');
    if (req.method === 'GET' && p === '/api/themes') {
      themes = loadThemes();
      return send(res, 200, { themes: themes.map(({ dir, ...t }) => t), review: readReview(), live: status() });
    }
    let m;
    if (req.method === 'GET' && (m = p.match(/^\/(thumb|shot)\/([a-z0-9-]+)\/(before|after)$/))) {
      const t = byId(m[2]);
      if (!t) return send(res, 404, { error: 'No such theme' });
      const file = m[1] === 'thumb' ? await thumb(t, m[3]) : path.join(t.dir, 'screenshots', `${m[3]}.png`);
      if (!file || !fs.existsSync(file)) return send(res, 404, { error: 'No screenshot' });
      return sendFile(res, file, m[1] === 'thumb' ? 'image/webp' : 'image/png');
    }
    if (req.method === 'POST' && p === '/api/review') {
      const { id, status: s, note, reshoot } = await body(req);
      if (!byId(id)) return send(res, 404, { error: 'No such theme' });
      const patch = {};
      if (s !== undefined) patch.status = ['good', 'work', 'drop'].includes(s) ? s : undefined;
      if (note !== undefined) patch.note = String(note).slice(0, 4000) || undefined;
      if (reshoot !== undefined) patch.reshoot = reshoot ? true : undefined;
      return send(res, 200, { review: saveReview(id, patch) });
    }
    if (req.method === 'POST' && p === '/api/open') { await openLive((await body(req)).id); return send(res, 200, { live: status() }); }
    if (req.method === 'POST' && p === '/api/reload') { await reloadLive(); return send(res, 200, { live: status() }); }
    if (req.method === 'POST' && p === '/api/toggle') {
      if (!live.id) throw new Error('Open a theme first');
      live.on = !live.on;
      await apply(await window_());
      return send(res, 200, { live: status() });
    }
    if (req.method === 'POST' && p === '/api/scheme') {
      if (!live.id) throw new Error('Open a theme first');
      live.dark = !live.dark;
      const page = await window_();
      await page.scheme(live.dark);
      return send(res, 200, { live: status() });
    }
    if (req.method === 'GET' && p === '/api/check') {
      // what the live window shows right now: its address, and whether the theme is on it (and last)
      const page = live.browser?.page;
      if (!page || page.ws.readyState !== WebSocket.OPEN) return send(res, 200, { open: false });
      return send(res, 200, await page.eval(`({ open: true, url: location.href, theme: !!document.getElementById('ww-theme'), last: document.documentElement.lastElementChild?.id === 'ww-theme', rules: document.getElementById('ww-theme')?.sheet?.cssRules.length ?? 0 })`));
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    return send(res, 500, { error: e.message.slice(0, 2000) });
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`Theme review: http://localhost:${PORT}  (${themes.length} themes; marks saved to website-design-themes/review.json)`));
const quit = async () => { await live.browser?.close().catch(() => {}); process.exit(0); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
