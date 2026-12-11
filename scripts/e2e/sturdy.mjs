// A design that outlives the site's next build, in a real browser (docs/engine/STURDY.md). The fixture is a news page
// written the way a build tool writes one: class names and a colour variable that are hashes. A whole chat turn makes
// and saves a design on it; then the SAME address is served again with every hash changed (what a site's next release
// does), the page is reloaded, and what still applies is read off the real page.
//
// The designer is the test build's "mock-code": no AI, nothing leaves the machine.
//
// Build first:  WW_OUTDIR=dist-e2e WHIMSYWEB_E2E=1 node build.mjs
// Run:          node scripts/e2e/sturdy.mjs
import { launch, sleep } from './harness.mjs';

/** The page as one build writes it: `h` is that build's hash, `v` its name for the background variable. */
const NEWS = (h, v) => `<!doctype html><html><head><meta charset="utf-8"><title>Fixture News</title><style>
:root{--${v}:#fafafa;--ink:#111111}
body{margin:0;font-family:Arial,sans-serif;color:var(--ink)}
.sh${h}{background:var(--${v});min-height:100vh}
header.tp${h}{background:#fff;padding:14px 20px;border-bottom:1px solid #ddd}
.lay${h}{display:flex;gap:16px;padding:16px}
.rl${h}{width:220px;background:#ffffff;padding:12px;border-radius:6px}
.gr${h}{flex:1;background:#f3f3f3;padding:8px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.c${h}q{background:#fff;padding:12px;border-radius:4px}
.Story_title__${h}{font-size:16px;margin:0 0 8px}
.nl${h}{background:#fff3d6;padding:16px;margin:16px;border-radius:6px}
.pr${h}{background:#e6f0ff;padding:16px;margin:16px;border-radius:6px}
</style></head><body>
<div class="sh${h}">
  <header class="tp${h}"><strong>Fixture News</strong> <button id="menu" type="button">Menu 0</button></header>
  <div class="lay${h}">
    <div class="rl${h}"><p>Trending now</p><p>Second thing</p></div>
    <div class="gr${h}" data-testid="story-grid">${Array.from({ length: 6 }, (_x, i) => `<article class="c${h}q"><h3 class="Story_title__${h}">Story number ${i + 1}</h3><p>Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p></article>`).join('')}</div>
  </div>
  <div class="nl${h}" aria-label="Newsletter"><p>Get our newsletter every morning</p></div>
  <div class="pr${h}"><p>Subscribe for half price this month</p></div>
</div>
<script>let c=0;document.getElementById('menu').addEventListener('click',()=>{document.getElementById('menu').textContent='Menu '+(++c)});</script>
</body></html>`;

const pages = { '/': NEWS('x7q2k', 't3e41d7b17b187f69') };
const { SITE, page, panel, tabId, ok, done } = await launch({ pages, port: 9354 });

const HELP = `const g = (sel) => { const x = scene.groups.find((k) => k.selector === sel); if (!x) throw new Error('no group ' + sel + ' among: ' + scene.groups.map((k) => k.selector).join(' | ')); return x.id; };\n`;
let turnNo = 0;
async function turn(prompt, code, conversationId) {
  await panel.run(`chrome.storage.local.set({ 'e2e:code': ${JSON.stringify(HELP + code)}, 'e2e:result': '' })`);
  const text = await panel.run(`(async () => {
    const r = await chrome.runtime.sendMessage({ type: 'ww:generate', tabId: ${tabId}, prompt: ${JSON.stringify(prompt)}, scope: 'page', requestId: 'sturdy-${++turnNo}', level: 2${conversationId ? `, conversationId: '${conversationId}'` : ''} });
    await new Promise((res) => setTimeout(res, 400));
    const s = await chrome.storage.local.get(['e2e:result', 'site:127.0.0.1']);
    return JSON.stringify({ ok: r.ok, error: r.error, convo: r.conversation && r.conversation.id, edits: ((s['site:127.0.0.1'] || [])[0] || {}).edits || [], result: s['e2e:result'] });
  })()`);
  await sleep(900);
  return JSON.parse(text);
}
const read = (expression) => page.run(`JSON.stringify(${expression})`).then(JSON.parse);
/** What shows, read by what the parts ARE (their place in the page), never by a class name. */
const STATE = `(() => { const q = (s) => document.querySelector(s); const cs = (el) => getComputedStyle(el); const shell = document.body.firstElementChild; const lay = shell.children[1]; const rail = lay.children[0]; const grid = lay.children[1]; const news = shell.children[2]; const promo = shell.children[3]; return { shell: cs(shell).backgroundColor, rail: cs(rail).backgroundColor, cols: cs(grid).gridTemplateColumns.split(' ').length, card: cs(grid.children[0]).borderTopLeftRadius, title: cs(grid.querySelector('h3')).color, header: cs(q('header')).backgroundColor, news: cs(news).display, promo: cs(promo).display, marks: document.querySelectorAll('[data-ww-e]').length, wide: document.documentElement.scrollWidth - innerWidth }; })()`;
const fit = () => panel.run(`chrome.tabs.sendMessage(${tabId}, { type: 'ww:getState' }).then((s) => JSON.stringify(s.fit || null))`).then(JSON.parse);

try {
  await panel.run(`chrome.storage.local.set({ engine: { enabled: true, designer: { provider: 'mock', model: 'mock-code' }, reviewer: { provider: 'off', model: '' } } })`);
  const before = await read(STATE);

  const made = await turn('Dusk blue, please. Hide the newsletter box and the subscribe promo, and put the stories in two columns', `
    const bg = (scene.tokens || []).find((k) => k.use === 'background' && k.fragile);
    draft.style('page', { [bg ? bg.name : '--none']: '#1d2433' });
    draft.style(g('header'), { 'background-color': '#2a3350' });
    // (a gold dark enough to read on the cards: a colour that cannot be read is corrected by the readability fix, also when the AI chose it)
    draft.style(g('h3:is([class^="Story_title__"],[class*=" Story_title__"])'), { color: '#7a5c00' });
    draft.style(g('article.cx7q2kq'), { 'border-radius': '14px' });
    draft.style(g('div.rlx7q2k'), { 'background-color': '#2a3350' });
    draft.arrange(g('div[data-testid="story-grid"]'), { as: 'grid', columns: 2 });
    draft.hide(g('div.nlx7q2k'));
    draft.hide(g('div.prx7q2k'));
    return scene.groups.map((k) => k.selector + (k.fragile ? ' FRAGILE' : '')).join(' | ') + ' ## ' + (scene.tokens || []).map((k) => k.name + (k.fragile ? ' FRAGILE' : '')).join(' ');`);
  const s1 = await read(STATE);
  ok('the scene picks the sturdiest name there is: the only header by its tag, the grid by its test hook, a title by the lasting part of its class; what is only a hash is called fragile, and so is the hashed variable',
    /(^|\| )header( \||$)/.test(made.result.split(' ## ')[0]) && /div\[data-testid="story-grid"\]( \|| ##)/.test(made.result) && /Story_title__"\]\)( \|| ##)/.test(made.result) && /div\.rlx7q2k FRAGILE/.test(made.result) && /article\.cx7q2kq FRAGILE/.test(made.result) && /--t3e41d7b17b187f69 FRAGILE/.test(made.result), made.result.slice(0, 900));
  ok('the design is on: dusk background through the site\'s variable, the rail and titles restyled, two columns, both boxes hidden', made.ok && s1.shell === 'rgb(29, 36, 51)' && s1.rail === 'rgb(42, 51, 80)' && s1.title === 'rgb(122, 92, 0)' && s1.card === '14px' && s1.cols === 2 && before.cols === 3 && s1.news === 'none' && s1.promo === 'none', { s1, result: made.result.slice(-500) });
  const stored = made.edits;
  const byAll = (sel) => stored.find((e) => e.target.all === sel && !e.target.pseudo);
  ok('what is saved knows other ways to find each part: the newsletter by its label, the rail and the promo only by place; the page style knows what its variable coloured',
    byAll('div.nlx7q2k')?.target.again?.alts?.[0] === 'div[aria-label="Newsletter"]' && byAll('div.rlx7q2k')?.target.again?.n === 1 && byAll('div.rlx7q2k').target.again.alts.every((a) => / > /.test(a)) && byAll('article.cx7q2kq')?.target.again?.n === 6 && stored.find((e) => e.target.tag === 'body')?.vars?.['--t3e41d7b17b187f69']?.use === 'background',
    stored.map((e) => [e.target.all ?? e.target.selectors, e.target.again, e.vars]));
  ok('nothing is reported while the site is as it was', (await fit()) === null, await fit());

  // ---- the site's next build: the same address, every hash and the variable's name changed
  pages['/'] = NEWS('m4kz9', 't9c02aa51e6d3f04b');
  await page.cmd('Page.navigate', { url: `${SITE}/` });
  await sleep(6500); // (the renamed variable is looked for once the page has loaded and the browser is idle)
  const s2 = await read(STATE);
  ok('after the build, with no one doing anything: names that last still apply (header by tag, titles by the lasting part, grid by its hook)', s2.header === 'rgb(42, 51, 80)' && s2.title === 'rgb(122, 92, 0)' && s2.cols === 2, s2);
  ok('…parts that went by a hash are found another way: the cards and the rail by place (a look), the newsletter by its label (hidden again)', s2.card === '14px' && s2.rail === 'rgb(42, 51, 80)' && s2.news === 'none', s2);
  ok('…the promo, which could only be found by place, is NOT hidden: an edit that hides takes no way that could mean another part', s2.promo === 'block', s2);
  ok('…the background still shows: the variable that colours the page now has the design\'s value', s2.shell === 'rgb(29, 36, 51)', s2);
  const f2 = await fit();
  ok('…and the page says so: three parts found another way, one not found', f2 && f2.refound === 3 && f2.lost === 1 && f2.grown === 0, f2);
  const works = await read(`(() => { document.getElementById('menu').click(); return { menu: document.getElementById('menu').textContent, wide: document.documentElement.scrollWidth - innerWidth }; })()`);
  ok('the page works and nothing scrolls sideways; the site threw no errors', works.menu === 'Menu 1' && works.wide <= 0 && page.errors.length === 0, { works, errors: page.errors });

  // ---- a follow-up on the new build: the engine still knows its own work, and saving notes the names as they are now
  const more = await turn('Rounder story cards', `draft.style(g('article.cm4kz9q'), { 'border-radius': '22px' }); return 'ok';`, made.convo);
  const s3 = await read(STATE);
  ok('a follow-up turn on the new build works on top of the kept design', more.ok && s3.card === '22px' && s3.title === 'rgb(122, 92, 0)' && s3.news === 'none' && s3.shell === 'rgb(29, 36, 51)', { s3, error: more.error, result: more.result.slice(0, 300) });

  await done();
} catch (e) {
  console.log('FAIL the run broke off:', e && e.message);
  await done(1);
}
