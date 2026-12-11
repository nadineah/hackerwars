// The engine's tools on real websites, with no AI: the test build's "mock-code" designer runs code this script writes.
// For each site: read the scene, make a style pass with one ornament, then use each layout tool on a part chosen from
// the scene, look at what the page really did, take it all off again and compare the page with how it started.
// A fresh, logged-out browser profile; nothing personal is sent; only public pages are loaded.
//
// It reports; it does not pass or fail on what a live site happens to do. Read the report (bench-out/sites-<name>.json).
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
// Run:          node scripts/e2e/sites.mjs <name>          (names: see SITES below; several may be given)
import fs from 'node:fs';
import { launch, sleep } from './harness.mjs';

const SITES = {
  wikipedia: 'https://en.wikipedia.org/wiki/Cat',
  github: 'https://github.com/microsoft/vscode',
  youtube: 'https://www.youtube.com/results?search_query=lofi+music',
  'youtube-watch': 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
  reddit: 'https://www.reddit.com/r/pics/',
  amazon: 'https://www.amazon.com/s?k=desk+lamp',
  news: 'https://www.bbc.com/news',
  // a second batch, built in other ways
  stackoverflow: 'https://stackoverflow.com/questions/tagged/javascript',
  mdn: 'https://developer.mozilla.org/en-US/docs/Web/CSS/grid',
  hackernews: 'https://news.ycombinator.com/',
  ebay: 'https://www.ebay.com/sch/i.html?_nkw=desk+lamp',
  etsy: 'https://www.etsy.com/search?q=desk+lamp',
  imdb: 'https://www.imdb.com/chart/top/',
  guardian: 'https://www.theguardian.com/international',
  npm: 'https://www.npmjs.com/package/react',
  oldreddit: 'https://old.reddit.com/r/pics/',
  twitch: 'https://www.twitch.tv/directory',
  duckduckgo: 'https://duckduckgo.com/?q=desk+lamp',
  substack: 'https://substack.com/browse',
  docs: 'https://react.dev/learn',
  craigslist: 'https://sfbay.craigslist.org/search/sss?query=lamp',
};
const wanted = process.argv.slice(2).filter((n) => SITES[n]);
if (!wanted.length) {
  console.log(`Usage: node scripts/e2e/sites.mjs <${Object.keys(SITES).join('|')}> [...]`);
  process.exit(2);
}

const { page, panel, tabId, done } = await launch({ pages: { '/': '<!doctype html><title>start</title><p>start</p>' }, port: Number(process.env.SITES_PORT) || 9349 });
await page.cmd('Runtime.enable');
await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'off', model: '' } } })`);

const HELP = `const g = (sel) => { const x = scene.groups.find((k) => k.selector === sel); if (!x) throw new Error('target not in the scene now: ' + sel); return x.id; };\n`;
let turnNo = 0;
async function turn(prompt, code, conversationId, calls = []) {
  await panel.run(`chrome.storage.local.set({ 'e2e:code': ${JSON.stringify(code ? HELP + code : '')}, 'e2e:calls': ${JSON.stringify(calls)}, 'e2e:result': '' })`);
  const t0 = Date.now();
  const text = await panel.run(`(async () => {
    const r = await chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: ${JSON.stringify(prompt)}, scope: 'page', requestId: 'sites-${++turnNo}', level: 2${conversationId ? `, conversationId: '${conversationId}'` : ''} }).catch((e) => ({ ok: false, error: String(e) }));
    await new Promise((res) => setTimeout(res, 300));
    const s = await chrome.storage.local.get(['e2e:result', 'engineLedger']);
    const ledger = (s.engineLedger || []).at(-1) || {};
    const messages = r && r.conversation ? r.conversation.messages : [];
    return JSON.stringify({ ok: !!(r && r.ok), error: r && r.error, convo: r && r.conversation && r.conversation.id, reply: messages.length ? messages.at(-1).text : '', result: s['e2e:result'] || '', counters: ledger.counters || {}, firstPreviewMs: ledger.firstPreviewMs });
  })()`);
  const out = JSON.parse(text);
  out.ms = Date.now() - t0;
  await sleep(700);
  return out;
}
/** A picture of the window as it is now, for a person (and for me) to look at: numbers do not say how a page looks. */
const shot = async (name, step) => {
  const r = await page.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 55 }).catch(() => null);
  const data = r && r.result && r.result.data;
  if (!data) return;
  fs.mkdirSync('bench-out/sites', { recursive: true });
  fs.writeFileSync(`bench-out/sites/${name}-${step}.jpg`, Buffer.from(data, 'base64'));
};
const read = (expression) => page.run(`JSON.stringify(${expression})`).then(JSON.parse);
const short = (s, n = 260) => String(s ?? '').split('\n').join(' / ').slice(0, n);

/** What the page shows for a selector now. */
const PROBE = `((sel) => { let els = []; try { els = [...document.querySelectorAll(sel)]; } catch (e) { return { n: -1 }; } const el = els[0]; if (!el) return { n: 0 }; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); const p = el.parentElement; return { n: els.length, box: [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)], display: cs.display, hiddenAll: els.every((e) => getComputedStyle(e).display === 'none'), position: cs.position, order: cs.order, overflow: cs.overflow, translate: cs.translate, gap: cs.columnGap, pad: cs.paddingTop, clamp: cs.webkitLineClamp, grow: cs.flexGrow, cols: cs.gridTemplateColumns.split(' ').length, dir: cs.flexDirection, moved: el.hasAttribute('data-ww-moved'), last: !!p && p.lastElementChild === el, index: p ? [...p.children].indexOf(el) : -1, parent: p ? p.tagName.toLowerCase() + (p.id ? '#' + p.id : '') : '' }; })`;
const probe = (sel) => read(`${PROBE}(${JSON.stringify(sel)})`);
/** The page as a whole, to compare before and after: where the listed parts are, what scrolls, what is marked. */
const fingerprint = (selectors) => read(`(() => { const out = {}; for (const sel of ${JSON.stringify(selectors)}) { let el = null; try { el = document.querySelector(sel); } catch (e) {} if (!el) { out[sel] = null; continue; } const r = el.getBoundingClientRect(); out[sel] = [Math.round(r.left), Math.round(r.width), Math.round(r.height), getComputedStyle(el).display]; } return { boxes: out, wide: document.documentElement.scrollWidth - innerWidth, marks: document.querySelectorAll('[data-ww-e]').length, moved: document.querySelectorAll('[data-ww-moved]').length, added: document.querySelectorAll('[data-ww-add]').length, bg: getComputedStyle(document.body).backgroundColor, controls: document.querySelectorAll('a[href],button,input').length }; })()`);
const drift = (a, b) => {
  const keys = Object.keys(a.boxes);
  const changed = keys.filter((k) => { const x = a.boxes[k]; const y = b.boxes[k]; if (!x || !y) return x !== y; return Math.abs(x[0] - y[0]) > 8 || Math.abs(x[1] - y[1]) > 8 || Math.abs(x[2] - y[2]) > 8 || x[3] !== y[3]; });
  return { of: keys.length, changed };
};

/** What a person would see: the colour really showing at the window's edges and middle, and the first styled heading's words. */
const showing = () => read(`(() => { const at = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(el.tagName)) return 'media'; const c = getComputedStyle(el).backgroundColor; if (c && !/, 0\\)$|transparent/.test(c)) return c; } return 'none'; }; return [at(8, innerHeight - 8), at(innerWidth / 2, innerHeight - 8), at(innerWidth - 30, innerHeight / 2), at(8, innerHeight / 2)]; })()`);
const specific = (g) => /[#.[]/.test(g.selector.split(/[ >+~]+/).pop() ?? '') || g.tag.includes('-');
const inWindow = (g) => g.box[1] < 900 && g.box[1] + g.box[3] > 0 && g.box[2] > 30 && g.box[3] > 16;

for (const name of wanted) {
  const report = { site: name, url: SITES[name], at: new Date().toISOString(), tools: {}, notes: [] };
  const say = (line) => console.log(`[${name}] ${line}`);
  try {
    page.errors.length = 0;
    await page.cmd('Page.navigate', { url: SITES[name] });
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      if ((await page.run('document.readyState').catch(() => '')) === 'complete') break;
    }
    await sleep(5000);
    const loc = await read(`({ href: location.href, host: location.hostname, title: document.title.slice(0, 60), elements: document.querySelectorAll('*').length, shadow: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot).length, frames: document.querySelectorAll('iframe').length })`);
    report.page = loc;
    report.errorsBefore = page.errors.length;
    say(`loaded ${loc.href} "${loc.title}" (${loc.elements} elements, ${loc.shadow} open shadow roots, ${loc.frames} frames; ${page.errors.length} errors of its own so far)`);

    // ---- the scene
    const sceneText = await panel.run(`(async () => { const t0 = performance.now(); const s = await chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'scene', max: 60 } }).catch((e) => ({ failed: String(e) })); return JSON.stringify({ ms: Math.round(performance.now() - t0), s }); })()`);
    const { ms: sceneMs, s: scene } = JSON.parse(sceneText);
    if (!scene || !Array.isArray(scene.groups)) {
      report.notes.push(`no scene: ${JSON.stringify(scene).slice(0, 200)}`);
      say(`NO SCENE: ${JSON.stringify(scene).slice(0, 200)}`);
      fs.mkdirSync('bench-out', { recursive: true });
      fs.writeFileSync(`bench-out/sites-${name}.json`, JSON.stringify(report, null, 2));
      continue;
    }
    const kinds = {};
    for (const g of scene.groups) kinds[g.kind] = (kinds[g.kind] ?? 0) + 1;
    // does every selector still find what the scene said it finds?
    const counts = await read(`(${JSON.stringify(scene.groups.map((g) => g.selector))}).map((s) => { try { return document.querySelectorAll(s).length; } catch (e) { return -1; } })`);
    const off = scene.groups.filter((g, i) => counts[i] !== g.count).map((g, i) => `${g.selector} (${g.count} -> ${counts[scene.groups.indexOf(g)]})`);
    report.scene = { ms: sceneMs, groups: scene.groups.length, truncated: !!scene.truncated, kinds, tone: scene.tone, fragile: scene.groups.filter((g) => g.fragile).length, unsure: scene.groups.filter((g) => (g.sure ?? 1) < 0.6).length, within: scene.groups.filter((g) => g.within).length, countChanged: off.slice(0, 8), list: scene.groups.map((g) => `${g.kind} ${g.selector} x${g.count} [${g.box.join(',')}]${g.within ? ` in:${g.within}` : ''}${g.inFlow ? `(${g.inFlow})` : ''}${g.flow ? ` lays:${g.flow}` : ''}${g.label ? ` "${g.label}"` : ''}`) };
    say(`scene in ${sceneMs} ms: ${scene.groups.length} groups${scene.truncated ? ' (more exist)' : ''}; kinds ${Object.entries(kinds).map(([k, n]) => `${k}:${n}`).join(' ')}; ${report.scene.unsure} unsure; ${report.scene.fragile} with machine-made names; ${off.length} selectors whose count changed within seconds`);

    await shot(name, '0-before');
    const selectors = scene.groups.slice(0, 30).map((g) => g.selector);
    const f0 = await fingerprint(selectors);
    await sleep(4000);
    const f0b = await fingerprint(selectors);
    report.ownDrift = drift(f0, f0b);
    say(`the page by itself, over 4 s: ${report.ownDrift.changed.length} of ${report.ownDrift.of} listed parts changed place or size`);

    // ---- a style pass with one ornament
    const style = await turn('a calm green meadow', `
      draft.theme({ concept: 'test meadow', palette: { bg: '#eef5e6', surface: '#ffffff', text: '#1d2a18', accent: '#3d6b27' } });
      draft.style('page', { 'background-color': '#eef5e6' });
      for (const k of scene.byKind('heading').slice(0, 3)) draft.style(k.id, { color: '#2f5a1c' });
      for (const k of scene.byKind('card').slice(0, 2)) draft.style(k.id, { 'border-radius': '14px' });
      for (const k of scene.byKind('button').slice(0, 2)) { draft.style(k.id, { 'border-radius': '10px' }); draft.hover(k.id, { 'background-color': '#dcebd0' }); }
      const head = scene.find('header') || scene.find('navigation') || scene.find('sidebar');
      const art = svg.create(120, 60); for (let i = 0; i < 8; i++) art.add(svg.oval(10 + i * 14, 30, 6, 3, '#5a8f3c', i * 20));
      const id = assets.save(art, 'leaves');
      if (head && head.free && head.free.length) draft.attach(id, head.id, 'bottom-left', { size: '60px' });
      return { groups: scene.groups.length, head: head ? head.selector : null };`);
    const seen = await showing();
    const greens = seen.filter((c) => c === 'rgb(238, 245, 230)').length;
    const told = (style.result.match(/consistency medium [^\n]*/g) ?? []).map((x) => short(x, 220));
    report.showing = { samples: seen, backgroundShowsAt: greens, told, tokens: (scene.tokens ?? []).slice(0, 12) };
    say(`what shows: the new background at ${greens} of 4 sample points${told.length ? `; the checks said: ${told.join(' | ')}` : greens < 2 ? '; AND THE CHECKS SAID NOTHING' : ''}; colour variables listed: ${(scene.tokens ?? []).length}, of them in use by the page's main parts: ${(scene.tokens ?? []).filter((t) => t.on).length}${(scene.tokens ?? []).length ? ` (${(scene.tokens ?? []).slice(0, 5).map((t) => `${t.name}=${t.value}${t.on ? `[${t.use} of ${t.on.join(',')}]` : ''}`).join(' ')} …)` : ''}`);
    if (greens < 3 && (scene.tokens ?? []).length) {
      // the way out the checks point to: the site's own variable that holds the page's main colour
      // (the ones the scene says give the page's big parts their background; else, by colour)
      const used = scene.tokens.filter((t) => t.use === 'background' && t.on && t.on.length).slice(0, 4).map((t) => t.name);
      const names = used.length ? used : scene.tokens.filter((t) => t.value === scene.palette[0]).slice(0, 4).map((t) => t.name);
      if (names.length) {
        const v = await turn('make the background a soft green', `draft.style('page', { ${names.map((n) => `${JSON.stringify(n)}: '#eef5e6'`).join(', ')} });`, style.convo);
        const after = await showing();
        report.showing.viaVariables = { names, samples: after, backgroundShowsAt: after.filter((c) => c === 'rgb(238, 245, 230)').length, result: short(v.result, 300) };
        say(`…setting the site's own variables ${names.join(', ')}: the new background now shows at ${report.showing.viaVariables.backgroundShowsAt} of 4 points`);
      }
    }
    await shot(name, '1-styled');
    const f1 = await fingerprint(selectors);
    const checks = /checks: (\d+) checked, (\d+) fine/.exec(style.result);
    report.style = { ok: style.ok, error: style.error, ms: style.ms, firstPreviewMs: style.firstPreviewMs, result: short(style.result, 1400), marks: f1.marks, bg: f1.bg, wide: f1.wide, shifted: drift(f0b, f1), checked: checks ? Number(checks[1]) : null, fine: checks ? Number(checks[2]) : null, counters: style.counters };
    say(`style pass: ${style.ok ? 'saved' : `FAILED (${short(style.error)})`} in ${style.ms} ms (first preview ${style.firstPreviewMs} ms); ${f1.marks} elements marked; sideways scroll ${f1.wide}; ${report.style.shifted.changed.length} parts moved; checks ${checks ? `${checks[1]} checked, ${checks[2]} fine` : 'none'}; rolled back ${style.counters.batchesRolledBack ?? 0}, auto-fixes ${style.counters.qaFixes ?? 0}`);
    if (!style.ok || !style.convo) {
      fs.mkdirSync('bench-out', { recursive: true });
      fs.writeFileSync(`bench-out/sites-${name}.json`, JSON.stringify(report, null, 2));
      continue;
    }
    const convo = style.convo;
    const convo0 = convo;

    // ---- the rest of the designer's tools: artwork in every kind of place, a picture changed after it was drawn, a
    //      picture added in the flow, custom CSS, the reading tools, the designer's own look, the reviewer
    {
      const boxes = scene.groups.filter((g) => g.count === 1 && ['surface', 'card', 'sidebar', 'footer', 'header', 'navigation'].includes(g.kind) && (g.free ?? []).length && inWindow(g) && !g.media);
      const [b1, b2, b3, b4] = [boxes[0], boxes[1] ?? boxes[0], boxes[2] ?? boxes[0], boxes[3] ?? boxes[1] ?? boxes[0]];
      report.more = {};
      const note = (key, line, data) => { report.more[key] = data; say(line); };
      if (b1) {
        const places = [['background', b1], ['overlay', b2], ['around', b3], ['top', b4], ['bottom-right', b1], ['left', b3], ['top-left', b4]];
        const art = await turn('decorate it with leaf artwork', `
          const mk = (w, h, about) => { const a = svg.create(w, h); for (let i = 0; i < 10; i++) a.part('leaf' + i, svg.oval(8 + i * (w / 11), h / 2, Math.min(8, w / 24), Math.min(4, h / 6), '#5a8f3c', i * 25)); return assets.save(a, about); };
          const strip = mk(240, 24, 'leaf strip'); const tile = mk(120, 120, 'leaf tile'); const frame = mk(300, 200, 'leaf frame');
          const tried = [];
          ${places.map(([pl, g]) => `try { draft.attach(${pl === 'background' || pl === 'overlay' ? 'tile' : pl === 'around' ? 'frame' : 'strip'}, g(${JSON.stringify(g.selector)}), ${JSON.stringify(pl)}, ${pl === 'overlay' ? '{ opacity: 0.15 }' : pl === 'background' ? '{ size: "120px", repeat: true, opacity: 1 }' : '{}'}); tried.push(${JSON.stringify(pl)}); } catch (e) { tried.push(${JSON.stringify(pl)} + ' FAILED ' + e.message); }`).join('\n          ')}
          draft.attach(tile, 'page', 'background', { size: '160px', repeat: true, fixed: true });
          return tried;`, convo0);
        const drawn = await read(`(${JSON.stringify(places.map(([pl, g]) => [pl, g.selector]))}).map(([pl, sel]) => { const el = document.querySelector(sel); if (!el) return [pl, sel, 'gone']; const b = getComputedStyle(el, '::before'), a = getComputedStyle(el, '::after'); return [pl, sel, pl === 'background' ? (/url\\(/.test(getComputedStyle(el).backgroundImage) ? 'shows' : 'NOT SHOWN') : ((b.content !== 'none' && /url\\(/.test(b.backgroundImage)) || (a.content !== 'none' && /url\\(/.test(a.backgroundImage)) ? 'shows' : 'not there')]; })`);
        const kept = (art.result.match(/(\d+) decorations? \(([^)]*)\)/) ?? [])[2] ?? '';
        const findings = (art.result.match(/q\d+ (clipping|overlap|obstruction|overflow|missing-target) \w+ [^\n]*/g) ?? []).map((x) => short(x, 160));
        note('artwork', `artwork in 8 places: ${/^applied/.test(art.result) ? 'applied' : `NOT applied (${short(art.result, 200)})`}; kept ${kept || 'none'}; engine took off by itself: ${art.counters.qaFixes ?? 0}; on the page: ${drawn.map((d) => `${d[0]} ${d[2]}`).join(', ')}${findings.length ? `; checks: ${findings.slice(0, 4).join(' | ')}` : ''}`, { result: short(art.result, 1600), drawn, counters: art.counters });
        await shot(name, '1b-artwork');

        const recol = await turn('make the leaves autumn red', `const ids = assets.list().map((a) => a.id); for (const id of ids) draft.editAsset(id, [{ do: 'recolor', from: '#5a8f3c', to: '#c0392b' }]); return ids;`, convo0);
        note('pictureEdit', `pictures changed after drawing: ${/picture edits?/.test(recol.result) ? (recol.result.match(/(\d+) picture edits?/) ?? [])[0] : `NOT done (${short(recol.result, 200)})`}`, { result: short(recol.result, 500) });

        const single = scene.groups.find((g) => g.count === 1 && ['heading', 'surface', 'card'].includes(g.kind) && inWindow(g) && specific(g));
        if (single) {
          const added0 = (await fingerprint([])).added;
          const inl = await turn('add a banner picture of leaves above this', `draft.attach(assets.list()[0].id, g(${JSON.stringify(single.selector)}), 'inline-before', { size: '240px' });`, convo0);
          const added1 = (await fingerprint([])).added;
          note('inline', `a picture added in the flow before ${single.selector}: ${/^applied/.test(inl.result) ? 'applied' : /Rolled back/.test(inl.result) ? 'ROLLED BACK' : `not applied (${short(inl.result, 160)})`}; added elements on the page: ${added0} -> ${added1}`, { result: short(inl.result, 500), added: [added0, added1] });
        }

        const h2s = await read(`[...document.querySelectorAll('h2')].filter((e) => e.getBoundingClientRect().width > 0).length`);
        const css = await turn('decorate it with leaf artwork', `draft.css('::selection{background:#cfe3c0} a:hover{text-decoration-color:#3d6b27} h2{display:none} *{filter:blur(2px)} body{pointer-events:none} @keyframes ww-t{to{width:0}} .x{background:url(https://example.com/p.png)}');`, convo0);
        const after = await read(`({ h2: [...document.querySelectorAll('h2')].filter((e) => e.getBoundingClientRect().width > 0).length, blur: getComputedStyle(document.body).filter, pe: getComputedStyle(document.body).pointerEvents })`);
        note('customCss', `custom CSS: ${/custom css/.test(css.result) ? 'the looks kept' : `nothing kept (${short(css.result, 120)})`}; refused ${(css.result.match(/not_allowed|unsafe_css/g) ?? []).length} unsafe or structural declarations; on the page: headings showing ${h2s} -> ${after.h2}, blur ${after.blur}, clicks ${after.pe}`, { result: short(css.result, 900), after });
      }

      const some = scene.groups.find((g) => ['header', 'main', 'surface', 'card'].includes(g.kind) && inWindow(g));
      const readCalls = [['inspect', { what: 'scene', near: 'g1' }], ['inspect', { what: 'outline', target: some ? some.selector : 'body' }], ['inspect', { what: 'styles', target: some ? some.selector : 'body' }], ['inspect', { what: 'design' }], ['docs', { topics: ['layout', 'placement'] }], ['look', { target: 'view' }]];
      const rd = await turn('what is on this page?', '', convo0, readCalls);
      const parts = rd.result.split(/\n### /);
      const sizes = readCalls.map(([n, i], k) => `${n}${i.what ? ':' + i.what : ''} ${k === 0 ? parts[0].length : (parts[k] ?? '').length} chars${/\(error\)/.test((parts[k] ?? '').split('\n')[0]) ? ' ERROR: ' + short((parts[k] ?? '').split('\n').slice(1).join(' '), 90) : ''}${/\[1 image\]/.test((parts[k] ?? '').split('\n')[0]) ? ' + a screenshot' : ''}`);
      note('reading', `reading tools: ${sizes.join('; ')}`, { parts: parts.map((x) => short(x, 500)), counters: rd.counters });

      // the reviewer (a mock one: what is tested is the screenshot, its gate and the hand-over, not anyone's judgement)
      await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'mock', model: 'mock-reviewer-issue' }, reviewConsent: true } })`);
      const rv = await turn('a calm green meadow', '', convo0, [['execute_design', { doing: 'Final touch', checkpoint: 'final', ops: { styles: [{ target: 'page', css: { color: '#1d2a18' } }] } }]]);
      await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'off', model: '' } } })`);
      const line = (rv.result.match(/reviewer[^\n]*(\n- [^\n]*)?/) ?? [''])[0];
      note('reviewer', `reviewer at the final checkpoint: ${rv.counters.reviews ? `asked once, with a screenshot (${short(line, 200)})` : `not asked: ${short(line, 220) || short(rv.result, 200)}`}`, { result: short(rv.result, 900), counters: rv.counters });
    }

    // (where the parts are now, with the styles and artwork on: what the layout tools' work is taken off back to)
    const fStyled = await fingerprint(selectors);

    // ---- targets for the layout tools, from the scene
    const G = scene.groups.filter((g) => !['navigation', 'search', 'input', 'header', 'main', 'page'].includes(g.kind));
    const one = G.filter((g) => g.count === 1 && specific(g) && inWindow(g));
    const boxy = (g) => ['surface', 'card', 'sidebar', 'footer', 'list', 'other', 'raised-surface'].includes(g.kind);
    const used = new Set();
    const pick = (list) => { const g = list.find((x) => !used.has(x.selector)); if (g) used.add(g.selector); return g; };
    const area = (g) => g.box[2] * g.box[3];
    const targets = {
      hide: pick(one.filter((g) => boxy(g) && !g.interactive && area(g) > 3000).sort((a, b) => area(a) - area(b))),
      resize: pick(one.filter((g) => boxy(g) && g.box[2] > 240).sort((a, b) => (b.kind === 'sidebar') - (a.kind === 'sidebar') || area(a) - area(b))),
      move: pick(one.filter((g) => boxy(g) && g.within && scene.groups.some((w) => w.selector === g.within && w.count === 1 && boxy(w)))),
      reorder: pick(one.filter((g) => g.within && /^(row|column|grid)$/.test(g.inFlow ?? ''))),
      arrange: pick(scene.groups.filter((g) => g.count === 1 && specific(g) && g.flow && boxy(g))),
      space: pick(one.filter((g) => boxy(g))),
      shift: pick(one.filter((g) => boxy(g) || g.kind === 'heading')),
      clip: pick(one.filter((g) => boxy(g))),
      ungroup: pick(one.filter((g) => g.kind === 'surface' && !g.interactive && !g.media)),
      wrap: pick(G.filter((g) => (g.kind === 'heading' || g.kind === 'text') && specific(g) && inWindow(g))),
      item: pick(G.filter((g) => specific(g) && /^(row|column)$/.test(g.inFlow ?? '') && inWindow(g))),
      pin: pick(scene.groups.filter((g) => g.kind === 'header' && g.count === 1 && !g.pinned)),
    };
    const PROMPT = 'Rearrange the layout: move, resize, reorder and hide parts as needed';
    const run = async (tool, code, verify) => {
      const t = targets[tool];
      if (!t) {
        report.tools[tool] = { skipped: 'no fitting part in the scene' };
        return say(`${tool}: skipped (no fitting part in the scene)`);
      }
      const before = await probe(t.selector);
      const errs = page.errors.length;
      const r = await turn(PROMPT, code(t), convo);
      const after = await probe(t.selector);
      await sleep(3500);
      const later = await probe(t.selector);
      const applied = /^applied/.test(r.result);
      const findings = (r.result.match(/q\d+ (layout-failed|collapsed|offscreen|obstruction|overflow) \w+ [^\n]*/g) ?? []).map((x) => short(x, 200));
      if (/Rolled back/.test(r.result)) report.notes.push(`${tool} on ${t.selector} rolled back: ${short(r.result, 500)}`);
      const took = applied ? verify(before, after, t) : false;
      const held = applied ? verify(before, later, t) : false;
      report.tools[tool] = { target: `${t.kind} ${t.selector}`, applied, rolledBack: /Rolled back/.test(r.result), refused: /refused|Nothing was applied|failed/.test(r.result) ? short(r.result, 300) : undefined, took, heldAfter3s: held, findings, before, after, later, newPageErrors: page.errors.slice(errs).slice(0, 3), ms: r.ms };
      say(`${tool} on ${t.kind} ${t.selector}: ${applied ? 'applied' : /Rolled back/.test(r.result) ? 'ROLLED BACK' : `not applied (${short(r.result, 160)})`}${applied ? `; in effect: ${took ? 'yes' : 'NO'}; still after 3 s: ${held ? 'yes' : 'NO'}` : ''}${findings.length ? `; checks: ${findings.join(' | ')}` : ''}${page.errors.length > errs ? `; ${page.errors.length - errs} new page errors: ${short(page.errors[errs], 140)}` : ''}`);
    };
    const sel = (t) => JSON.stringify(t.selector);
    await run('hide', (t) => `draft.hide(g(${sel(t)}));`, (_b, a) => a.n === 0 || a.hiddenAll === true);
    if (report.tools.hide?.applied) {
      const t = targets.hide;
      const r = await turn(PROMPT, `draft.show(g(${sel(t)}));`, convo);
      const a = await probe(t.selector);
      report.tools.show = { target: t.selector, applied: /^applied/.test(r.result), took: a.n > 0 && a.display !== 'none', result: short(r.result, 200) };
      say(`show on ${t.selector}: ${report.tools.show.applied ? 'applied' : `not applied (${short(r.result, 160)})`}; visible again: ${report.tools.show.took ? 'yes' : 'NO'}`);
    }
    await run('resize', (t) => `draft.resize(g(${sel(t)}), { maxWidth: '${Math.max(120, Math.round(t.box[2] * 0.7))}px' });`, (b, a) => !!a.box && a.box[2] < b.box[2] - 8);
    await run('move', (t) => `draft.move(g(${sel(t)}), g(${JSON.stringify(t.within)}), 'last');`, (_b, a) => a.moved === true && a.last === true);
    await run('reorder', (t) => `draft.reorder(g(${sel(t)}), 'last');`, (_b, a) => a.order === '9999');
    await run('arrange', (t) => (t.flow === 'grid' ? `draft.arrange(g(${sel(t)}), { as: 'grid', columns: 2, gap: '20px' });` : `draft.arrange(g(${sel(t)}), { as: 'row', wrap: true, gap: '20px' });`), (_b, a, t) => a.gap === '20px' && (t.flow === 'grid' ? a.cols === 2 : /flex/.test(a.display)));
    await run('space', (t) => `draft.space(g(${sel(t)}), { padding: '21px' });`, (_b, a) => a.pad === '21px');
    await run('shift', (t) => `draft.shift(g(${sel(t)}), { dy: '6px' });`, (_b, a) => /6px/.test(a.translate ?? ''));
    await run('clip', (t) => `draft.clip(g(${sel(t)}), 'hidden');`, (_b, a) => /hidden/.test(a.overflow ?? ''));
    await run('wrap', (t) => `draft.wrap(g(${sel(t)}), 'clamp', 2);`, (_b, a) => a.clamp === '2');
    await run('item', (t) => `draft.item(g(${sel(t)}), { grow: 1 });`, (_b, a) => a.grow === '1');
    await run('pin', (t) => `draft.pin(g(${sel(t)}), 'top');`, (_b, a) => a.position === 'sticky');
    await run('ungroup', (t) => `draft.ungroup(g(${sel(t)}));`, (_b, a) => a.display === 'contents');

    // ---- everything the layout tools did, taken off again
    const laid = Object.entries(targets).filter(([tool, t]) => t && report.tools[tool]?.applied).map(([, t]) => t.selector);
    await shot(name, '2-layout-tools');
    const f2 = await fingerprint(selectors);
    if (laid.length) {
      const r = await turn('Put the layout back as it was', `const seen = []; for (const s of ${JSON.stringify(laid)}) { const x = scene.groups.find((k) => k.selector === s); if (x) { draft.resetLayout(x.id); seen.push(s); } } return seen.length;`, convo);
      await sleep(1500);
      await shot(name, '3-layout-reset');
      const f3 = await fingerprint(selectors);
      const back = drift(fStyled, f3);
      report.reset = { asked: laid.length, result: short(r.result, 300), movedLeft: f3.moved, stillDifferent: back, layoutHadChanged: drift(fStyled, f2).changed.length };
      say(`reset of ${laid.length} parts: ${/^applied/.test(r.result) ? 'applied' : `NOT applied (${short(r.result, 200)})`}; moved elements left: ${f3.moved}; parts not back where the style pass left them: ${back.changed.length} of ${back.of} (the layout tools had changed ${report.reset.layoutHadChanged})${back.changed.length ? `: ${back.changed.slice(0, 5).join(', ')}` : ''}`);
    }

    // ---- what was saved: how many of its parts know another way to be found, should the site rename what they go by
    {
      const saved = JSON.parse(await panel.run(`chrome.storage.local.get(${JSON.stringify(`site:${loc.host}`)}).then((s) => JSON.stringify(((s[${JSON.stringify(`site:${loc.host}`)}] || [])[0] || {}).edits || []))`));
      const groups = saved.filter((e) => e.target.all && !e.target.pseudo);
      const place = (a) => / > /.test(a);
      report.ways = {
        groups: groups.length,
        counted: groups.filter((e) => e.target.again).length,
        named: groups.filter((e) => (e.target.again?.alts ?? []).some((a) => !place(a))).length,
        placedOnly: groups.filter((e) => (e.target.again?.alts ?? []).length && (e.target.again.alts ?? []).every(place)).length,
        none: groups.filter((e) => e.target.again && !(e.target.again.alts ?? []).length).length,
        vars: saved.filter((e) => e.vars).map((e) => Object.keys(e.vars)).flat(),
        sample: groups.slice(0, 12).map((e) => `${e.target.all} -> ${(e.target.again?.alts ?? []).join(' || ') || '(no other way)'}`),
      };
      say(`saved parts: ${report.ways.groups}; with another way by name ${report.ways.named}, only by place ${report.ways.placedOnly}, none ${report.ways.none}`);
    }

    // ---- the design gone: is the page as the site made it?
    await panel.run(`chrome.storage.local.remove(${JSON.stringify(`site:${loc.host}`)})`);
    await sleep(2500);
    await shot(name, '4-design-removed');
    const f4 = await fingerprint(selectors);
    const left = drift(f0b, f4);
    report.removed = { marks: f4.marks, moved: f4.moved, added: f4.added, bg: f4.bg, bgWas: f0.bg, wide: f4.wide, stillDifferent: left, controls: [f0.controls, f4.controls] };
    report.pageErrors = { before: report.errorsBefore, total: page.errors.length, domErrors: page.errors.filter((e) => /removeChild|insertBefore|NotFoundError|not a child/i.test(e)).slice(0, 5) };
    say(`design removed: ${f4.marks} marks, ${f4.moved} moved, ${f4.added} added elements left; background ${f4.bg === f0.bg ? 'as before' : `DIFFERENT (${f4.bg} vs ${f0.bg})`}; parts not where they started: ${left.changed.length} of ${left.of} (the page by itself changed ${report.ownDrift.changed.length})${left.changed.length ? `: ${left.changed.slice(0, 5).join(', ')}` : ''}`);
    say(`page errors: ${report.errorsBefore} before we did anything, ${page.errors.length} in all; of the kind a moved or removed node causes: ${report.pageErrors.domErrors.length}`);
  } catch (e) {
    report.notes.push(`the run broke off: ${e && e.message}`);
    say(`BROKE OFF: ${e && e.message}`);
  }
  fs.mkdirSync('bench-out', { recursive: true });
  fs.writeFileSync(`bench-out/sites-${name}.json`, JSON.stringify(report, null, 2));
}
await done(0);
