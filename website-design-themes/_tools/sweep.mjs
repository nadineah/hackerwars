// Interaction sweep: a theme on its live site, every view and state, every control hovered and every field focused, and
// after each step the page is checked for what looks wrong (sweep-check.js: unreadable text, boxes of the wrong kind
// for the theme, frames no theme reaches). The hover, clicks and keys are real input events sent through Chrome's
// debugging connection, so :hover styles, tooltips and menus appear as they do for a person.
// Signed-in sites (Google Calendar, Pinterest) use the hidden checks' own signed-in profile (inject.mjs, SWEEP_PROFILE).
// Nothing on the account is changed: menus, bubbles and fields are opened and closed with Escape, never saved.
//   node sweep.mjs <theme id part> [--schemes light,dark] [--hovers 45] [--views month,tasks]
//   -> ../audit/sweep/<theme id>/<scheme>/report.json and pictures of each new problem
import fs from 'node:fs';
import path from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { signedInSite, SWEEP_PROFILE, TEST_DOC, themeOnLoad } from './inject.mjs';
import { themeFolders } from './audit.mjs';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const SCHEMES_ARG = opt('--schemes', '');
const HOVERS = Number(opt('--hovers', 45));
const ONLY = opt('--views', '') ? opt('--views', '').split(',') : null;
const folders = themeFolders();
const id = [...folders.keys()].find((k) => k.includes(args[0]));
if (!id) throw new Error(`No theme matches ${args[0]}`);
const meta = JSON.parse(fs.readFileSync(path.join(folders.get(id), 'theme.json'), 'utf8'));
const light = meta.appearance !== 'dark';
// Google Calendar follows the account's own appearance setting, not the browser's, so one pass shows all there is
// and Spotify's web player is always dark
const SCHEMES = SCHEMES_ARG ? SCHEMES_ARG.split(',') : /calendar|docs/i.test(meta.site) ? ['account'] : /spotify/i.test(meta.site) ? ['dark'] : ['light', 'dark'];
const CHECK = fs.readFileSync(path.join(import.meta.dirname, 'sweep-check.js'), 'utf8').replaceAll('__WW_LIGHT__', String(light));

// the views of each site: a page, and optionally something to open on it: `open` = a selector, clicked on the first
// visible match (and `text`: only a match whose text contains it)
const CAL = 'https://calendar.google.com/calendar/u/0/r';
const DOCS_HOME = 'https://docs.google.com/document/u/0/';
const VIEWS = {
  // Google Docs: the test document (bench-out/flows/doc.txt) and Docs' home page; menus and panels opened on the document
  docs: [
    { name: 'document', url: TEST_DOC },
    { name: 'file-menu', url: TEST_DOC, open: '#docs-file-menu' },
    { name: 'format-menu', url: TEST_DOC, open: '#docs-format-menu' },
    { name: 'insert-menu', url: TEST_DOC, open: '#docs-insert-menu' },
    { name: 'font-list', url: TEST_DOC, open: '#docs-font-family' },
    { name: 'styles-list', url: TEST_DOC, open: '[aria-label="Styles"]' },
    { name: 'comments', url: TEST_DOC, open: '#docs-docos-commentsbutton' },
    { name: 'share', url: TEST_DOC, open: '#docs-titlebar-share-client-button [role="button"], [aria-label^="Share"]' },
    { name: 'home', url: DOCS_HOME },
  ],
  calendar: [
    { name: 'month', url: `${CAL}/month` },
    { name: 'week', url: `${CAL}/week` },
    { name: 'day', url: `${CAL}/day` },
    { name: 'year', url: `${CAL}/year` },
    { name: 'schedule', url: `${CAL}/agenda` },
    { name: 'tasks', url: `${CAL}/tasks` },
    { name: 'settings', url: `${CAL}/settings` },
    { name: 'search-open', url: `${CAL}/month`, open: 'header#gb button[aria-label="Search"]' },
    { name: 'create-menu', url: `${CAL}/month`, open: 'button', text: 'Create' },
    { name: 'view-menu', url: `${CAL}/month`, open: 'header#gb button[aria-haspopup="menu"], header#gb [role="button"][aria-haspopup]' },
    { name: 'event-bubble', url: `${CAL}/week`, open: '[data-eventchip]' },
    { name: 'mini-month', url: `${CAL}/month`, open: '[aria-label="Main drawer"]' },
  ],
  youtube: [
    { name: 'results', url: 'https://www.youtube.com/results?search_query=bamboo+forest+walk' },
    { name: 'home', url: 'https://www.youtube.com/' },
    { name: 'watch', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw' },
    { name: 'channel', url: 'https://www.youtube.com/@NASA' },
    { name: 'playlists', url: 'https://www.youtube.com/@NASA/playlists' },
    { name: 'shorts', url: 'https://www.youtube.com/shorts/' },
    { name: 'hashtag', url: 'https://www.youtube.com/hashtag/panda' },
    { name: 'side-menu', url: 'https://www.youtube.com/hashtag/panda', open: '#guide-button button, #guide-button' },
    { name: 'settings-menu', url: 'https://www.youtube.com/hashtag/panda', open: 'ytd-topbar-menu-button-renderer button, #buttons ytd-topbar-menu-button-renderer' },
    { name: 'search-open', url: 'https://www.youtube.com/hashtag/panda', open: 'input.ytSearchboxComponentInput, input#search' },
    { name: 'filters', url: 'https://www.youtube.com/results?search_query=tea+ceremony', open: 'ytd-search-header-renderer button, #filter-button button' },
  ],
  // signed out (the web player shows the same panels, cards and menus; the review window is the signed-in look)
  spotify: [
    { name: 'home', url: 'https://open.spotify.com/' },
    { name: 'search', url: 'https://open.spotify.com/search' },
    { name: 'results', url: 'https://open.spotify.com/search/lofi' },
    { name: 'playlist', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' },
    { name: 'album', url: 'https://open.spotify.com/album/1NAmidJlEaVgA3MpcPFYGq' },
    { name: 'artist', url: 'https://open.spotify.com/artist/06HL4z0CvFAxyc27GXpf02' },
    { name: 'search-open', url: 'https://open.spotify.com/', open: '[data-testid="search-input"]' },
    { name: 'track-menu', url: 'https://open.spotify.com/album/1NAmidJlEaVgA3MpcPFYGq', open: '[data-testid="tracklist-row"] button[aria-haspopup="menu"], [data-testid="more-button"]' },
  ],
  // signed out (Roblox's pages for visitors: charts, a game, the Marketplace, an item, search)
  roblox: [
    { name: 'charts', url: 'https://www.roblox.com/charts' },
    { name: 'game', url: 'https://www.roblox.com/games/115862955981341/Road-to-Area-51' },
    { name: 'game-store', url: 'https://www.roblox.com/games/115862955981341/Road-to-Area-51', open: '.rbx-tab, [role="tab"], #horizontal-tabs li', text: 'Store' },
    { name: 'game-servers', url: 'https://www.roblox.com/games/115862955981341/Road-to-Area-51', open: '.rbx-tab, [role="tab"], #horizontal-tabs li', text: 'Servers' },
    { name: 'marketplace', url: 'https://www.roblox.com/catalog' },
    { name: 'price-menu', url: 'https://www.roblox.com/catalog', open: 'button', text: 'Any Price' },
    { name: 'item', url: 'https://www.roblox.com/catalog/1365767/Valkyrie-Helm' },
    { name: 'search', url: 'https://www.roblox.com/discover/?Keyword=castle' },
    { name: 'search-open', url: 'https://www.roblox.com/charts', open: '#navbar-search-input' },
  ],
  // signed in (the hidden checks' own profile): pins are only hovered, and panels opened and closed; nothing is saved
  pinterest: [
    { name: 'home', url: 'https://www.pinterest.com/' },
    { name: 'search', url: 'https://www.pinterest.com/search/pins/?q=cherry%20blossom%20aesthetic' },
    { name: 'explore', url: 'https://www.pinterest.com/ideas/' },
    { name: 'pin', url: 'https://www.pinterest.com/search/pins/?q=cherry%20blossom%20aesthetic', open: '[data-test-id="pin"] a[href*="/pin/"]' },
    { name: 'search-open', url: 'https://www.pinterest.com/', open: 'input[name="searchBoxInput"]' },
    { name: 'notifications', url: 'https://www.pinterest.com/', open: '[aria-label="Notifications"], [aria-label="Updates"]' },
    { name: 'create', url: 'https://www.pinterest.com/', open: '#VerticalNavContent [aria-label="Create"], [aria-label="Create"]' },
    { name: 'account-menu', url: 'https://www.pinterest.com/', open: '[data-test-id="header-accounts-options-button"], [aria-label="Accounts and more options"], [aria-label="More options"]' },
  ],
  // signed out (Browse, a category, a channel and its videos, search; the side nav shows on all of them)
  twitch: [
    { name: 'browse', url: 'https://www.twitch.tv/directory' },
    { name: 'category', url: 'https://www.twitch.tv/directory/category/just-chatting' },
    { name: 'channel', url: 'https://www.twitch.tv/twitch' },
    { name: 'videos', url: 'https://www.twitch.tv/twitch/videos' },
    { name: 'search', url: 'https://www.twitch.tv/search?term=cozy' },
    { name: 'search-open', url: 'https://www.twitch.tv/directory', open: 'input[type="search"], [data-a-target="tw-input"]' },
    { name: 'user-menu', url: 'https://www.twitch.tv/directory', open: '[data-a-target="user-menu-toggle"]' },
    { name: 'sort-menu', url: 'https://www.twitch.tv/directory/category/just-chatting', open: '[data-a-target="browse-sort-menu"], button[aria-haspopup="listbox"]' },
  ],
};
const siteKey = Object.keys(VIEWS).find((k) => new RegExp(k, 'i').test(meta.site));
if (!siteKey) throw new Error(`No sweep views for ${meta.site} yet`);
const views = VIEWS[siteKey].filter((v) => !ONLY || ONLY.includes(v.name));

// the controls to hover on the page as it is now: visible, reachable at their middle, one per label
const CONTROLS = `(() => {
  const out = [], seen = new Set();
  for (const e of document.querySelectorAll('button,[role="button"],a[href],[role="tab"],[role="menuitem"],[role="option"],[role="link"],[aria-label],[data-tooltip],[data-tooltip-id]')) {
    const r = e.getBoundingClientRect();
    if (r.width < 10 || r.height < 10 || r.bottom < 0 || r.right < 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
    const x = Math.min(innerWidth - 2, Math.max(1, r.left + r.width / 2)), y = Math.min(innerHeight - 2, Math.max(1, r.top + r.height / 2));
    const top = document.elementFromPoint(x, y);
    if (!top || !(top === e || e.contains(top) || top.contains(e))) continue;
    if (e.closest('[data-eventchip]') && seen.has('event')) continue;
    const label = (e.getAttribute('aria-label') || e.getAttribute('data-tooltip') || e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    const k = e.closest('[data-eventchip]') ? 'event' : label || e.tagName + Math.round(x) + ',' + Math.round(y);
    if (seen.has(k)) continue;
    seen.add(k);
    // labelled icons first: those are the ones with tooltips
    out.push({ label: label || '(' + e.tagName.toLowerCase() + ')', x: Math.round(x), y: Math.round(y), icon: !(e.textContent || '').trim() });
  }
  return out.sort((a, b) => b.icon - a.icon);
})()`;
const FIELDS = `(() => [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable="true"],[role="combobox"]')].map((e) => {
  const r = e.getBoundingClientRect();
  if (r.width < 20 || r.height < 10 || r.bottom < 0 || r.top >= innerHeight || r.left >= innerWidth) return null;
  return { label: (e.getAttribute('aria-label') || e.placeholder || e.name || e.tagName).slice(0, 40), x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) };
}).filter(Boolean).slice(0, 6))()`;

const b = await launch({ headless: true, width: 1440, height: 900, profile: signedInSite(meta.site) ? SWEEP_PROFILE : undefined });
const { page } = b;
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: themeOnLoad(asExtension(meta.css)) });

const settle = async (quiet = 500, max = 10000) => {
  await page.eval(`window.__wwLast || (window.__wwLast = { t: performance.now() }, new MutationObserver(() => { window.__wwLast.t = performance.now(); }).observe(document, { subtree: true, childList: true, attributes: true }))`).catch(() => {});
  const until = Date.now() + max;
  while (Date.now() < until) {
    const s = await page.eval('performance.now() - window.__wwLast.t').catch(() => 0);
    if (s > quiet) return;
    await sleep(100);
  }
};
const away = () => page.hover(1438, 898);
// (headless Chrome has no running clock: fades and other transitions are finished first, or a tooltip is checked half faded in)
const check = () => page.eval(`document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }), ${CHECK}`);
/** Clicks the first visible match of `selector` (whose text contains `text`, when given); false when there is none. */
const open = async (selector, text) => {
  const at = await page.eval(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(selector)})) { if (${JSON.stringify(text ?? '')} && !e.textContent.includes(${JSON.stringify(text ?? '')})) continue; const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && r.top < innerHeight && r.bottom > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } return null; })()`);
  if (!at) return false;
  await page.clickAt(at.x, at.y);
  return true;
};

const all = {};
try {
  for (const scheme of SCHEMES) {
    const dir = path.join(import.meta.dirname, '../audit/sweep', id, scheme);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    if (scheme !== 'account') await page.scheme(scheme === 'dark');
    const report = { id, scheme, at: new Date().toISOString(), views: [] };
    let shot = 0;
    for (const v of views) {
      await page.goto(v.url, 3000);
      await settle();
      const state = await page.eval(`({ url: location.href, elements: document.getElementsByTagName('*').length, siteScheme: getComputedStyle(document.body).colorScheme, themed: !!document.getElementById('ww-theme') })`);
      if (signedInSite(meta.site) && state.elements < 500) throw new Error(`Signed out on ${v.name}: ${state.elements} elements. Sign in once in the sweep profile (see inject.mjs).`);
      if (v.open && !(await open(v.open, v.text))) state.missing = v.open;
      if (v.open) { await sleep(900); await settle(400, 4000); }
      await away(); await sleep(400);
      const rest = await check();
      const base = new Set(rest.map((f) => f.key));
      const view = { name: v.name, ...state, atRest: rest, steps: [] };
      const restShot = path.join(dir, `${v.name}.png`);
      await page.shot(restShot);
      const record = async (what, found) => {
        const fresh = found.filter((f) => !base.has(f.key));
        if (!fresh.length) return;
        const file = path.join(dir, `${v.name}-${String(++shot).padStart(3, '0')}.png`);
        await page.shot(file);
        for (const f of fresh) base.add(f.key);
        view.steps.push({ what, found: fresh, picture: path.basename(file) });
      };
      // hover every control (when a view was opened by a click, its menu or bubble may close on the way: fine, the rest is still checked)
      const controls = (await page.eval(CONTROLS)).slice(0, HOVERS);
      for (const c of controls) {
        await page.hover(c.x, c.y);
        await sleep(550);
        await record(`hover "${c.label}"`, await check());
      }
      await away();
      // focus each field (only on views that were not opened by a click, so a menu is not closed by it)
      if (!v.open) {
        for (const f of await page.eval(FIELDS)) {
          await page.clickAt(f.x, f.y);
          await sleep(800);
          await record(`focus "${f.label}"`, await check());
          await page.key('Escape', 'Escape', 27);
          await page.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()').catch(() => {});
          await sleep(300);
        }
      }
      view.hovered = controls.length;
      report.views.push(view);
      const n = view.atRest.length + view.steps.reduce((a, s) => a + s.found.length, 0);
      console.log(`${scheme.padEnd(5)} ${v.name.padEnd(13)} site scheme ${String(state.siteScheme).padEnd(6)} ${state.elements} el, ${controls.length} hovered${state.missing ? `, NOT FOUND ${state.missing}` : ''}: ${view.atRest.length} at rest, ${n - view.atRest.length} on interaction`);
    }
    fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    all[scheme] = report;
  }
} finally {
  await b.close();
}

// the problems, each once, with where it was first seen
for (const [scheme, report] of Object.entries(all)) {
  const once = new Map();
  for (const v of report.views) {
    for (const f of v.atRest) if (!once.has(f.key)) once.set(f.key, { ...f, seen: `${v.name}, at rest`, picture: `${v.name}.png` });
    for (const s of v.steps) for (const f of s.found) if (!once.has(f.key)) once.set(f.key, { ...f, seen: `${v.name}, ${s.what}`, picture: s.picture });
  }
  console.log(`\n${id}, ${scheme}: ${once.size} distinct problems`);
  for (const f of once.values()) {
    const what = f.kind === 'text' ? `text "${f.text}" ${f.ratio}:1 (needs ${f.need}) ${f.fg} on ${f.bg}` : f.kind === 'box' ? `box ${f.color} ${f.box.w}x${f.box.h}` : `frame ${f.src}`;
    console.log(`  [${f.kind}] ${what}\n      ${f.where ?? ''}  <- ${f.seen}  (${f.picture})`);
  }
}
