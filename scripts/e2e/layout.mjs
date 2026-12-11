// The layout tools in a real browser, on three fixture pages (a video homepage, an article, a shop listing). Each case
// is a whole chat turn through the built extension: the test's code runs in the real sandbox (QuickJS), its operations
// are checked, shown as a draft, measured by the page's own checks in real layout, and saved once. What only a real
// browser can show: that a part really ends up where the tool put it, that the page still works there, that a batch
// which breaks the page really leaves it untouched, and that one request is one save.
//
// The designer is the test build's "mock-code" (it runs the code this script hands it): no AI, nothing leaves the machine.
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
// Run:          node scripts/e2e/layout.mjs            (set BROWSER to a Chromium or Edge binary if it is not found)
import { launch, sleep } from './harness.mjs';

const para = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.';

// ---- fixture 1: a video homepage (fixed header, a sidebar and a main area side by side, a promo, a grid of cards)
const cards = Array.from({ length: 12 }, (_v, i) => `<div class="card"><div class="thumb"></div><h3>Video title number ${i + 1}</h3><span class="meta">${i + 3}K views</span></div>`).join('');
const VIDEO = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture Tube</title><style>
:root{--tube-base-background:#fafafa;--tube-text-primary:#111111;--tube-cardRadius:12px;--x9:#123456}
body{margin:0;font-family:Arial,sans-serif;background:var(--tube-base-background);color:var(--tube-text-primary)}
header#masthead{position:fixed;top:0;left:0;right:0;height:56px;background:#fff;display:flex;align-items:center;gap:16px;padding:0 16px;border-bottom:1px solid #ddd;z-index:5}
form[role=search]{display:flex;flex:1;max-width:520px;margin:0 auto}
input[name=search_query]{flex:1;height:36px;border:1px solid #ccc;border-radius:18px;padding:0 14px;font-size:15px}
#app{display:flex;margin-top:57px;background:var(--tube-base-background)}
nav.guide{width:220px;flex:none;background:#fff;padding:8px;box-sizing:border-box;min-height:700px}
a.guide-item{display:block;padding:10px 14px;border-radius:10px;color:#111;text-decoration:none}
main.content{flex:1;min-width:0;padding:20px;background:var(--tube-base-background)}
.promo{background:#ffe9b0;padding:16px;border-radius:12px;margin-bottom:16px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;background:#f3f3f3;padding:8px}
.card{background:#fff;border-radius:12px;padding:8px}
.thumb{height:110px;border-radius:10px;background:linear-gradient(135deg,#9ad,#cde)}
h3{font-size:15px;margin:8px 0 4px}.meta{font-size:12px;color:#666}
</style></head><body>
<header id="masthead"><a href="/" class="logo">FixtureTube</a><form role="search" onsubmit="return false"><input name="search_query" type="text" placeholder="Search"></form><button id="count" type="button">Clicked 0</button></header>
<div id="app"><nav class="guide"><a class="guide-item" href="#home">Home</a><a class="guide-item" href="#subs">Subscriptions</a><a class="guide-item" href="#lib">Library</a></nav>
<main class="content"><div class="promo">Try Premium today. <a href="#premium" class="promo-link">Learn more</a></div><h2>Trending</h2><div class="grid">${cards}</div></main></div>
<div class="holder" style="height:0;overflow:hidden"><aside class="floaty" style="position:fixed;right:12px;top:220px;width:64px;height:280px;background:#fff;border:1px solid #ddd"><span class="dot">Tips</span></aside></div>
<script>let n=0;document.getElementById('count').addEventListener('click',()=>{document.getElementById('count').textContent='Clicked '+(++n)});</script>
</body></html>`;

// ---- fixture 2: an article (plain block flow: a header, the article, related links, a newsletter box, a footer)
const ARTICLE = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture Paper</title><style>
body{margin:0;font-family:Georgia,serif;background:#fff;color:#222}
header.site-head{background:#f6f6f6;padding:14px 24px;border-bottom:1px solid #ddd}
a.brand{font-weight:700;font-size:20px;color:#222;text-decoration:none;margin-right:24px}
nav.top a{margin-right:14px;color:#345}
.wrap{background:#fff;padding:24px}
article.post{background:#fff;min-height:1900px}
article.post p{line-height:1.6;margin:0 0 16px}
aside.related{background:#f0f0f0;padding:16px;margin:16px 0}
.newsletter{background:#e7f0ff;padding:16px;margin:16px 0}
footer.site-foot{background:#eee;padding:24px}
</style></head><body>
<header class="site-head"><a class="brand" href="/article">Paper</a><nav class="top"><a href="#world">World</a><a href="#tech">Tech</a><a href="#arts">Arts</a></nav></header>
<div class="wrap"><article class="post"><h1>A long read about layout</h1>${Array.from({ length: 6 }, () => `<p>${para}</p>`).join('')}<a href="#more" class="more" id="more">Read more</a></article>
<aside class="related"><h3>Related</h3><a href="#r1" class="rel">Another story</a> <a href="#r2" class="rel">And one more</a></aside>
<div class="newsletter"><strong>Get the newsletter</strong> <button id="sub" type="button">Subscribe 0</button></div></div>
<footer class="site-foot"><a href="#about" class="about">About</a></footer>
<script>let s=0;document.getElementById('sub').addEventListener('click',()=>{document.getElementById('sub').textContent='Subscribe '+(++s)});</script>
</body></html>`;

// ---- fixture 3: a shop listing (a column of: two tiles in a wrapper, then a wrapper with a toolbar of chips and a grid of products)
const products = Array.from({ length: 8 }, (_v, i) => `<li class="product${i === 0 ? ' featured' : ''}"><div class="pic"></div><h3>A product with quite a long name that goes on and on and on for a good while, number ${i + 1}</h3>${i === 0 ? '<span class="badge">New</span>' : ''}<button class="add" type="button">Add</button></li>`).join('');
const SHOP = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture Shop</title><style>
body{margin:0;font-family:Arial,sans-serif;background:#fafafa;color:#111}
header#top{background:#fff;padding:12px 20px;border-bottom:1px solid #ddd;display:flex;justify-content:space-between}
.shop{display:flex;flex-direction:column;gap:12px;padding:16px;background:#fafafa}
.extras{background:#f7f2e8;padding:8px}
.tile{background:#fff;padding:12px;margin:4px 0;border-radius:8px}
.inner{background:#f5f5f5;padding:8px}
.toolbar{display:flex;gap:8px;background:#fff;padding:8px;border-radius:8px}
button.chip{border:1px solid #bbb;border-radius:16px;background:#fff;padding:6px 14px}
ul.products{list-style:none;margin:8px 0 0;padding:8px;display:grid;grid-template-columns:repeat(4,1fr);gap:20px;background:#f0f0f0}
li.product{background:#fff;border-radius:10px;padding:10px;min-width:0}
.pic{height:90px;border-radius:8px;background:linear-gradient(135deg,#fc9,#fed)}
li.product h3{font-size:14px;margin:8px 0}
span.badge{display:inline-block;background:#e33;color:#fff;border-radius:6px;padding:2px 8px;font-size:12px}
</style></head><body>
<header id="top"><strong>Fixture Shop</strong><button id="cart" type="button">Cart 0</button></header>
<div class="shop"><div class="extras"><div class="tile">Free delivery this week</div><div class="tile">Returns within 30 days</div></div>
<div class="inner"><div class="toolbar"><button class="chip" type="button">All</button><button class="chip" type="button">Shoes</button><button class="chip" type="button">Bags</button></div><ul class="products">${products}</ul></div></div>
<script>let c=0;document.querySelectorAll('button.add').forEach((b)=>b.addEventListener('click',()=>{document.getElementById('cart').textContent='Cart '+(++c)}));</script>
</body></html>`;

const { SITE, page, panel, tabId, ok, done } = await launch({ pages: { '/': VIDEO, '/article': ARTICLE, '/shop': SHOP } });

/** The start of every test's code: a group by its selector, by name (an error lists what the scene has). */
const HELP = `const g = (sel) => { const x = scene.groups.find((k) => k.selector === sel); if (!x) throw new Error('no group ' + sel + ' among: ' + scene.groups.map((k) => k.selector).join(' | ')); return x.id; };\n`;
let turnNo = 0;
/** One chat turn: the prompt decides what is allowed; the code is what the designer "writes". */
async function turn(prompt, code, conversationId) {
  await panel.run(`chrome.storage.local.set({ 'e2e:code': ${JSON.stringify(HELP + code)}, 'e2e:result': '' })`);
  const text = await panel.run(`(async () => {
    let writes = 0;
    const on = (ch) => { if (ch['site:127.0.0.1']) writes++; };
    chrome.storage.onChanged.addListener(on);
    const r = await chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: ${JSON.stringify(prompt)}, scope: 'page', requestId: 'layout-${++turnNo}', level: 2${conversationId ? `, conversationId: '${conversationId}'` : ''} });
    await new Promise((res) => setTimeout(res, 400));
    chrome.storage.onChanged.removeListener(on);
    const s = await chrome.storage.local.get(['e2e:result', 'engineLedger', 'site:127.0.0.1']);
    const kept = JSON.stringify((s['site:127.0.0.1'] || []).map((d) => [d.path, d.css, (d.edits || []).map((e) => ({ ...e, updatedAt: 0 }))]));
    const ledger = (s.engineLedger || []).at(-1) || {};
    const messages = r.conversation ? r.conversation.messages : [];
    return JSON.stringify({ ok: r.ok, error: r.error, convo: r.conversation && r.conversation.id, reply: messages.length ? messages.at(-1).text : '', messages: messages.length, snapshots: messages.filter((m) => m.snapshot).length, edits: (r.design && r.design.edits) || [], writes, kept, draft: (s['site:127.0.0.1'] || []).map((d) => d.engine ? { hidden: d.engine.draft.hidden.map((h) => h.selector), layout: (d.engine.draft.layout || []).map((l) => l.ref.selector), moves: (d.engine.draft.moves || []).map((m) => m.ref.selector), edits: (d.edits || []).length } : 'no engine state'), result: s['e2e:result'], counters: ledger.counters || {}, outcome: ledger.outcome });
  })()`);
  await sleep(900);
  if (process.env.DEBUG) console.log('   turn', turnNo, JSON.stringify(JSON.parse(text).draft), '|', JSON.parse(text).result.slice(0, 160).split('\n').join(' / '));
  return JSON.parse(text);
}
const read = (expression) => page.run(`JSON.stringify(${expression})`).then(JSON.parse);
const go = async (path) => {
  await page.cmd('Page.navigate', { url: `${SITE}${path}` });
  await sleep(2200);
};

try {
  await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'off', model: '' } } })`);

  // ================= fixture 1: the video homepage =================
  const VIDEO_STATE = `(() => { const q = (s) => document.querySelector(s); const r = (s) => { const b = q(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; const cards = [...document.querySelectorAll('.card')].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().top)); return { nav: r('nav.guide'), main: r('main.content'), navAfterMain: q('main.content').nextElementSibling === q('nav.guide'), navBeforeMain: q('nav.guide').nextElementSibling === q('main.content'), navs: document.querySelectorAll('nav.guide').length, cols: getComputedStyle(q('.grid')).gridTemplateColumns.split(' ').length, firstRow: cards.filter((t) => t === cards[0]).length, promo: getComputedStyle(q('.promo')).display, wide: document.documentElement.scrollWidth - innerWidth, moved: document.querySelectorAll('[data-ww-moved]').length, marks: document.querySelectorAll('[data-ww-e]').length, bg: getComputedStyle(document.body).backgroundColor, head: getComputedStyle(q('#masthead')).position }; })()`;
  const v0 = await read(VIDEO_STATE);
  ok('video page, before: sidebar left of the main area, four cards in a row, the promo showing', v0.navBeforeMain && v0.nav[0] < v0.main[0] && v0.cols === 4 && v0.firstRow === 4 && v0.promo === 'block' && v0.moved === 0 && v0.marks === 0, v0);

  // -- a request that does not ask for layout: the tools are refused, the look is applied
  const calm = await turn('a calm green meadow', `draft.style('page', { 'background-color': '#eef5e6' }); draft.hide(g('div.promo')); draft.move(g('nav.guide'), g('main.content'), 'after'); draft.resize(g('nav.guide'), { width: '120px' }); draft.style(g('nav.guide'), { width: '120px', display: 'none', 'background-color': '#dcebd0' });`);
  const v1 = await read(VIDEO_STATE);
  ok('a themed request: the look is on; nothing was moved, sized or hidden, by tool or by style', calm.ok && v1.navBeforeMain && v1.nav[2] === v0.nav[2] && v1.promo === 'block' && v1.moved === 0 && /did not ask for layout changes/.test(calm.result) && /did not ask for anything to be hidden/.test(calm.result) && /A style sets looks only/.test(calm.result) && calm.counters.layoutOps === 0 && !/Layout changes/.test(calm.reply), { v1, result: calm.result.slice(0, 500), reply: calm.reply });

  // -- the page background alone does not show (the app's own wrapper paints over it): the check says so, and names
  //    the way out; the site's own colour variable then recolours everything that uses it
  ok('the first turn was told its page background does not show, and which part covers it', /consistency medium [^\n]*: the page background you set does not show/.test(calm.result), calm.result.slice(0, 900));
  const vars = await turn('make it a soft green', `const t = (scene.tokens || []); const bg = t.find((k) => k.name === '--tube-base-background'); if (bg) draft.style('page', { [bg.name]: '#e3f0d8' }); return t.map((k) => k.name + '=' + k.value);`, calm.convo);
  const shown = await read(`({ app: getComputedStyle(document.querySelector('#app')).backgroundColor, main: getComputedStyle(document.querySelector('main.content')).backgroundColor })`);
  ok('the scene lists the site\'s colour variables that hold its main colours (not sizes, not unnamed odd ones)', /--tube-base-background=#fafafa/.test(vars.result) && /--tube-text-primary=#111111/.test(vars.result) && !/cardRadius|--x9/.test(vars.result), vars.result.slice(0, 400));
  ok('setting the site\'s own colour variable recolours every part that uses it; the check now names the one part left with a colour of its own', shown.app === 'rgb(227, 240, 216)' && shown.main === 'rgb(227, 240, 216)' && /consistency medium div\.grid: the page background you set does not show: this part paints #f3f3f3/.test(vars.result), { shown, result: vars.result.slice(0, 500) });

  // -- asked for: move, arrange, resize, hide in one turn
  const moved = await turn('Move the sidebar to the right of the main area, lay the cards out in three columns, make the sidebar narrower and hide the promo', `draft.move(g('nav.guide'), g('main.content'), 'after'); draft.arrange(g('div.grid'), { as: 'grid', columns: 3, gap: '24px' }); draft.resize(g('nav.guide'), { width: '160px' }); draft.hide(g('div.promo')); return scene.groups.filter((k) => k.within).length;`, calm.convo);
  const v2 = await read(VIDEO_STATE);
  ok('asked for: the sidebar ITSELF now sits right of the main area (one node, moved), 160px wide', moved.ok && v2.navAfterMain && v2.navs === 1 && v2.nav[0] > v2.main[0] && v2.nav[2] === 160 && v2.moved === 1, { v2, result: moved.result.slice(0, 600) });
  ok('…the cards are three to a row, the promo is gone, nothing scrolls sideways, the fixed header is still fixed', v2.cols === 3 && v2.firstRow === 3 && v2.promo === 'none' && v2.wide <= 0 && v2.head === 'fixed', v2);
  ok('…the page\'s checks ran on the real layout and found every tool in effect', /layout: moved g\d+ after g\d+; arranged g\d+ as a grid; resized g\d+; hid g\d+/.test(moved.result) && !/layout-failed|collapsed|offscreen|Rolled back/.test(moved.result) && moved.counters.layoutOps === 4 && moved.counters.batchesRolledBack === 0, moved.result.slice(0, 700));
  ok('…the person is told what changed in the structure', /Layout changes: I /.test(moved.reply) && /moved the navigation/.test(moved.reply) && /hid the/.test(moved.reply), moved.reply);
  ok('ONE save for the whole request, and one new version in the chat (operations, checks and fixes make none)', moved.writes === 1 && moved.messages === 6 && moved.snapshots === 3, { writes: moved.writes, messages: moved.messages, snapshots: moved.snapshots });
  ok('what was saved are editor edits: a move, and group edits with the tools\' declarations', moved.edits.some((e) => e.move && e.move.position === 'after' && e.target.selectors[0] === 'nav.guide') && moved.edits.some((e) => e.target.all === 'div.grid' && e.css.display === 'grid') && moved.edits.some((e) => e.target.all === 'div.promo' && e.css.display === 'none') && moved.edits.some((e) => e.target.all === 'nav.guide' && e.css.width === '160px'), moved.edits.map((e) => [e.target.all || e.target.selectors, e.css, e.move && e.move.position]));
  if (process.env.DEBUG) console.log('   saved after the layout turn', await panel.run(`chrome.storage.local.get('site:127.0.0.1').then((x) => JSON.stringify(x['site:127.0.0.1'].map((d) => ({ edits: d.edits, draft: d.engine && d.engine.draft }))))`));
  const works = await read(`(() => { const b = document.getElementById('count'); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); b.click(); const i = document.querySelector('input[name=search_query]'); i.focus(); i.value = 'typed'; const l = document.querySelector('a.guide-item'); const lr = l.getBoundingClientRect(); return { hit: hit === b, text: b.textContent, typed: i.value, focused: document.activeElement === i, link: document.elementFromPoint(lr.left + 10, lr.top + 10) === l }; })()`);
  ok('the page still works: the button takes its click, the search field takes typing, a link in the moved sidebar is reachable', works.hit && works.text === 'Clicked 1' && works.typed === 'typed' && works.focused && works.link, works);

  // -- reload: the layout is there again from storage alone
  await go('/');
  const v3 = await read(VIDEO_STATE);
  ok('after a reload the saved layout shows again (no model, no sandbox): moved, three columns, promo hidden', v3.navAfterMain && v3.cols === 3 && v3.promo === 'none' && v3.nav[2] === 160, v3);

  // -- a batch that breaks the page is rolled back whole
  const broke = await turn('Make the main area much wider', `draft.resize(g('main.content'), { minWidth: '3000px' }); draft.style('page', { 'background-color': '#112233' });`, calm.convo);
  const v4 = await read(VIDEO_STATE);
  ok('a resize that makes the page scroll sideways: found by the page\'s check, the whole batch rolled back, the page as before', /Rolled back/.test(broke.result) && /overflow high page/.test(broke.result) && broke.counters.batchesRolledBack === 1 && v4.wide <= 0 && v4.main[2] === v3.main[2] && v4.bg === v3.bg && v4.cols === 3, { result: broke.result.slice(0, 400), v4 });
  ok('…and the saved design is exactly what it was (the turn is only an answer in the chat)', broke.kept === moved.kept && broke.kept.length > 100);

  // -- a move the page cannot make is reported, not pretended
  const cannot = await turn('Move the main area into the cards grid', `draft.move(g('main.content'), g('div.grid'), 'first');`, calm.convo);
  const v4b = await read(VIDEO_STATE);
  ok('a move the page cannot make (into the part\'s own inside) is left undone and reported as failed by the page\'s check', /layout-failed medium main\.content: the move was not made/.test(cannot.result) && v4b.main[2] === v3.main[2] && v4b.moved === 1, { result: cannot.result.slice(0, 500), v4b });
  await turn('Put the main area back', `draft.resetLayout(g('main.content'));`, calm.convo);

  // -- taken off again by a later request
  const back = await turn('Put the layout back as it was', `for (const s of ['nav.guide', 'div.grid', 'div.promo']) draft.resetLayout(g(s));`, calm.convo);
  const v5 = await read(VIDEO_STATE);
  ok('reset: the hidden promo is still named in the scene (so it can be brought back); the sidebar is back where it came from, four columns, the promo shows, no move left', back.ok && v5.navBeforeMain && v5.nav[0] < v5.main[0] && v5.nav[2] === v0.nav[2] && v5.cols === 4 && v5.promo === 'block' && v5.moved === 0 && !back.edits.some((e) => e.move), { v5, result: back.result.slice(0, 500) });

  // -- a draft with a move, shown and then taken off without saving (what Stop does)
  const moveEdit = `{ id: 'e0000bb22', target: { selectors: ['div.promo'], tag: 'div' }, label: 'm', origin: 'site', css: {}, move: { to: { selectors: ['nav.guide'], tag: 'nav' }, position: 'last' }, updatedAt: 1, by: 'claude' }`;
  await panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'draft', session: 'probe', ttlMs: 20000, quality: { decorations: [], styled: [], layoutAllowed: true, contrastOn: false, layout: [{ selector: 'div.promo', tools: ['move'], move: { to: 'nav.guide', position: 'last' } }] }, design: { id: 'probe-design', host: '127.0.0.1', scope: 'page', path: '/', name: 'p', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: Date.now(), edits: [${moveEdit}] } } })`);
  const during = await read(`({ inNav: document.querySelector('nav.guide').lastElementChild === document.querySelector('.promo') })`);
  await panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:engine', call: { call: 'end', session: 'probe' } })`);
  await sleep(700);
  const afterEnd = await read(`({ home: document.querySelector('main.content').firstElementChild === document.querySelector('.promo'), moved: document.querySelectorAll('[data-ww-moved]').length })`);
  ok('a draft\'s move is real while it shows, and the element goes home when the draft ends unsaved', during.inNav && afterEnd.home && afterEnd.moved === 0, { during, afterEnd });

  // -- found on real sites: an ornament on a part that floats is not "cut off" by an ancestor that hides its overflow;
  //    and a picture added in the flow takes room without that being taken for a fault
  const orn = await turn('decorate the side panel with leaves', `const a = svg.create(60, 24); for (let i = 0; i < 4; i++) a.add(svg.oval(8 + i * 14, 12, 6, 3, '#5a8f3c', i * 30)); const id = assets.save(a, 'leaves'); draft.attach(id, g('aside.floaty'), 'bottom', { size: '20px' }); return 1;`, calm.convo);
  const ornShown = await read(`(() => { const el = document.querySelector('aside.floaty'); return [getComputedStyle(el, '::before').content, getComputedStyle(el, '::after').content]; })()`);
  ok('an ornament on a floating panel stays (its zero-height, overflow-hidden wrapper does not clip a fixed part)', /^applied/.test(orn.result) && !/took d\d+ off/.test(orn.result) && ornShown.some((c) => c === '""'), { result: orn.result.slice(0, 400), ornShown });
  const before = await read(`({ added: document.querySelectorAll('[data-ww-add]').length, gridTop: Math.round(document.querySelector('.grid').getBoundingClientRect().top) })`);
  const banner = await turn('add a banner picture of leaves above the cards', `draft.attach(assets.list()[0].id, g('div.grid'), 'inline-before', { size: '300px' });`, calm.convo);
  const after = await read(`({ added: document.querySelectorAll('[data-ww-add]').length, gridTop: Math.round(document.querySelector('.grid').getBoundingClientRect().top) })`);
  ok('a picture added in the flow is added, pushes the cards down, and is not rolled back for doing so', /^applied/.test(banner.result) && !/Rolled back/.test(banner.result) && after.added === before.added + 1 && after.gridTop > before.gridTop + 20 && /added a picture before/.test(banner.reply), { result: banner.result.slice(0, 400), before, after, reply: banner.reply });

  // ================= fixture 2: the article =================
  await go('/article');
  const ART_STATE = `(() => { const q = (s) => document.querySelector(s); const r = (s) => { const b = q(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; }; return { post: r('article.post'), wrap: r('.wrap'), related: getComputedStyle(q('aside.related')).display, news: r('.newsletter'), newsShown: getComputedStyle(q('.newsletter')).display, head: getComputedStyle(q('header.site-head')).position, headTop: Math.round(q('header.site-head').getBoundingClientRect().top), wrapDisplay: getComputedStyle(q('.wrap')).display, wide: document.documentElement.scrollWidth - innerWidth }; })()`;
  const a0 = await read(ART_STATE);
  const reading = await turn('Reading mode: hide the related links, make the article column narrower and centered, and pin the header to the top', `draft.hide(g('aside.related')); draft.resize(g('article.post'), { maxWidth: '640px' }); draft.space(g('article.post'), { margin: '0 auto' }); draft.pin(g('header.site-head'), 'top');`);
  const a1 = await read(ART_STATE);
  ok('article, reading mode: related links gone; the article column is 640px and centred in its container', reading.ok && a0.related === 'block' && a1.related === 'none' && a1.post[2] === 640 && Math.abs(a1.post[0] - a1.wrap[0] - (a1.wrap[2] - 640) / 2) <= 26 && a1.wide <= 0, { a0, a1, result: reading.result.slice(0, 500) });
  await page.run(`window.scrollTo(0, 700)`);
  await sleep(300);
  const pinned = await read(`({ top: Math.round(document.querySelector('header.site-head').getBoundingClientRect().top), y: Math.round(scrollY), pos: getComputedStyle(document.querySelector('header.site-head')).position })`);
  ok('…and the header really stays at the top while the page scrolls (it scrolled away before)', a0.head === 'static' && pinned.pos === 'sticky' && pinned.y >= 600 && pinned.top === 0, pinned);
  await page.run(`window.scrollTo(0, 0)`);
  await sleep(200);

  // -- order in plain flow: refused alone, fine once the container is arranged (in the same batch)
  const alone = await turn('Move the newsletter box above the article', `draft.reorder(g('div.newsletter'), 'first');`, reading.convo);
  const a2 = await read(ART_STATE);
  ok('reorder in plain block flow is refused with what to do instead; nothing changed', /plain block flow/.test(alone.result) && /arrange g\d+ as row, column or grid/.test(alone.result) && a2.news[1] > a2.post[1], alone.result.slice(0, 400));
  const ordered = await turn('Move the newsletter box above the article', `draft.arrange(g('div.wrap'), { as: 'column', gap: '16px' }); draft.reorder(g('div.newsletter'), 'first');`, reading.convo);
  const a3 = await read(ART_STATE);
  ok('…with its container arranged as a column, the newsletter box now comes first on the page (same DOM order)', ordered.ok && a3.wrapDisplay === 'flex' && a3.news[1] < a3.post[1] && a3.newsShown !== 'none', { a3, result: ordered.result.slice(0, 400) });
  const sub = await read(`(() => { const b = document.getElementById('sub'); const r = b.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); b.click(); const m = document.getElementById('more'); m.scrollIntoView({ block: 'center' }); const mr = m.getBoundingClientRect(); const reach = document.elementFromPoint(mr.left + 5, mr.top + mr.height / 2) === m; window.scrollTo(0, 0); return { hit: hit === b, text: b.textContent, more: reach }; })()`);
  ok('the article page still works: the Subscribe button takes its click, the link at the end of the article is reachable', sub.hit && sub.text === 'Subscribe 1' && sub.more, sub);

  // -- hiding what a page cannot do without is refused unless named
  const vital = await turn('Declutter this page', `draft.hide(g('nav.top')); draft.hide(g('div.newsletter'));`, reading.convo);
  const a4 = await read(`({ nav: getComputedStyle(document.querySelector('nav.top')).display, news: getComputedStyle(document.querySelector('.newsletter')).display, post: getComputedStyle(document.querySelector('article.post')).display })`);
  ok('"declutter": a box may go (also one the design had laid out before); the navigation is not hidden without being named', a4.nav !== 'none' && a4.news === 'none' && a4.post !== 'none' && /own words/.test(vital.result) && !/Rolled back/.test(vital.result), { a4, result: vital.result.slice(0, 500) });

  // ================= fixture 3: the shop =================
  await go('/shop');
  const SHOP_STATE = `(() => { const q = (s) => document.querySelector(s); const r = (s) => { const b = q(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; const cs = (s) => getComputedStyle(q(s)); return { cols: cs('ul.products').gridTemplateColumns.split(' ').length, gap: cs('ul.products').columnGap, featured: r('li.product.featured'), second: r('li.product:nth-child(2)'), list: r('ul.products'), toolbar: r('.toolbar'), extras: cs('.extras').display, tile: r('.tile'), shop: r('.shop'), badge: cs('span.badge').rotate, clamp: cs('ul.products h3').webkitLineClamp, title: r('li.product:nth-child(2) h3'), chips: cs('.toolbar').justifyContent, wide: document.documentElement.scrollWidth - innerWidth }; })()`;
  const s0 = await read(SHOP_STATE);
  const shop = await turn('Make the product grid two columns with the featured product spanning both, put the filter toolbar below the products, dissolve the box around the info tiles, tighten the gaps, and keep product titles to two lines', `
    draft.arrange(g('ul.products'), { as: 'grid', columns: 2, gap: '8px' });
    draft.item(g('li.product.featured'), { span: 'all' });
    draft.arrange(g('div.inner'), { as: 'column', gap: '12px' });
    draft.reorder(g('div.toolbar'), 'last');
    draft.arrange(g('div.toolbar'), { as: 'row', justify: 'center', gap: '8px' });
    draft.ungroup(g('div.extras'));
    draft.wrap(g('ul.products h3'), 'clamp', 2);
    draft.shift(g('span.badge'), { rotate: -6, dy: '-2px' });
    draft.space(g('ul.products'), { padding: '4px' });
    draft.clip(g('li.product'), 'hidden');`);
  const s1 = await read(SHOP_STATE);
  ok('shop: two columns with tight gaps; the featured product spans both', shop.ok && s0.cols === 4 && s1.cols === 2 && s1.gap === '8px' && s1.featured[2] > s1.second[2] * 1.9, { s0, s1, result: shop.result.slice(0, 700) });
  ok('…the toolbar now sits below the products, its chips centred (arrange + reorder + arrange)', s0.toolbar[1] < s0.list[1] && s1.toolbar[1] > s1.list[1] + s1.list[3] - 2 && s1.chips === 'center', s1);
  ok('…the box around the tiles is dissolved: its tiles are laid out by the column around them', s0.extras === 'block' && s1.extras === 'contents' && s1.tile[2] > s0.tile[2], { before: s0.tile, after: s1.tile });
  ok('…titles are kept to two lines, the badge is tilted, nothing scrolls sideways', s1.clamp === '2' && s1.title[3] < s0.title[3] + 1 && s1.title[3] <= 40 && s1.badge === '-6deg' && s1.wide <= 0, s1);
  ok('…ten operations, one save, no rollback, all in effect by the page\'s own checks', shop.counters.layoutOps === 10 && shop.writes === 1 && shop.counters.batchesRolledBack === 0 && !/layout-failed|collapsed|offscreen/.test(shop.result), { counters: shop.counters, writes: shop.writes, result: shop.result.slice(0, 600) });
  const cart = await read(`(() => { const adds = [...document.querySelectorAll('button.add')]; let reach = 0; for (const b of adds.slice(0, 3)) { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); if (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b) reach++; b.click(); } const chip = document.querySelector('button.chip'); chip.scrollIntoView({ block: 'center' }); const cr = chip.getBoundingClientRect(); return { reach, cart: document.getElementById('cart').textContent, chip: document.elementFromPoint(cr.left + 5, cr.top + 5) === chip }; })()`);
  ok('the shop still works: Add buttons take their clicks, the cart counts, the chips are reachable in their new place', cart.reach === 3 && cart.cart === 'Cart 3' && cart.chip, cart);

  // -- a part shifted out of the page: rolled back
  const gone = await turn('Shift the toolbar far off to the left', `draft.shift(g('div.toolbar'), { dx: '-2000px' });`, shop.convo);
  const s2 = await read(SHOP_STATE);
  ok('a shift that takes a part out of the page is found (offscreen) and rolled back; the toolbar is where it was', /Rolled back/.test(gone.result) && /offscreen high/.test(gone.result) && s2.toolbar[0] === s1.toolbar[0] && gone.kept === shop.kept, { result: gone.result.slice(0, 400), toolbar: s2.toolbar });

  // -- limits of the settings reach the sandbox: a run that allocates without end is stopped by the memory cap
  await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'off', model: '' }, limits: { sandboxMemoryMb: 16, sandboxMs: 6000 } } })`);
  const t0 = Date.now();
  const hog = await turn('a calm green meadow', `const keep = []; for (;;) keep.push({ a: keep.length, b: 'v' + keep.length });`, shop.convo);
  ok('code that allocates without end is stopped by the interpreter\'s memory cap (16 MB here), and the page is untouched', /16 MB of memory/.test(hog.result) && hog.kept === shop.kept && Date.now() - t0 < 12000, { result: hog.result.slice(0, 300), ms: Date.now() - t0 });
  const fine = await turn('a calm green meadow', `draft.style('page', { 'background-color': '#eef5e6' }); return 6 * 7;`, shop.convo);
  ok('…and the next run works', fine.ok && /returned: 42/.test(fine.result) && fine.writes === 1, fine.result.slice(0, 200));

  await done();
} catch (e) {
  console.log('FAIL the run broke off:', e && e.message);
  await done(1);
}
