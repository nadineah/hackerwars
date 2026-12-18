// Names that last (docs/engine/STURDY.md): telling machine-made class names from words, the sturdiest selector for a
// group, the other ways kept with a saved edit, and finding a group again after the site's next build renamed its
// classes (simulated here by rewriting the page with new hashes). jsdom lays nothing out: elements say where they are.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/home', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'SVGElement', 'Text', 'NodeFilter', 'DOMRect', 'getComputedStyle', 'location', 'requestAnimationFrame', 'MutationObserver']) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.innerWidth = 1280;
g.innerHeight = 800;
g.scrollY = 0;
g.devicePixelRatio = 1;
g.CSS = { escape: (s: string) => s.replace(/[^\w-]/g, '\\$&') };
g.chrome = { storage: { local: { get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { id: 'x' } };
const rectOf = (el: Element) => {
  const b = (el.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
dom.window.Element.prototype.getBoundingClientRect = function () {
  return rectOf(this);
};
(dom.window.Element.prototype as any).getClientRects = function () {
  return rectOf(this).width ? [rectOf(this)] : [];
};

import { groupWay } from '../src/content/scene';
import { classPartWay, hookWay, lastingClass, lastingClasses, lastingId, lastingSelector, looksHashed, partSelector, stablePart } from '../src/content/sturdy';
import { anchorsFor, otherWays } from '../src/content/anchors';
import { answerEngine } from '../src/content/engineCalls';
import { groupFits } from '../src/content/identity';
import { render, setAppliedEdits } from '../src/content/editLayer';
import { isSafeSelector } from '../src/shared/validate';
import { validateEdits, type VisualEdit } from '../src/shared/edits';
import { compileDraft, draftSelectors, emptyDraft, reconcile, withAnchors, type DraftState, type TargetRef } from '../src/engine/draft';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};
const el = (html: string): Element => {
  const t = document.createElement('div');
  t.innerHTML = html;
  return t.firstElementChild!;
};

// ------------------------------------------------------------------------------------------- names
ok('the lasting start of a CSS-modules class', stablePart('Header_title__a1b2c')?.start === 'Header_title__', stablePart('Header_title__a1b2c'));
ok('the lasting end of a styled class (tool word and hash in front)', stablePart('ssrcss-tq7xfh-PromoContent')?.end === '-PromoContent' && !stablePart('ssrcss-tq7xfh-PromoContent')?.start, stablePart('ssrcss-tq7xfh-PromoContent'));
ok('a component name before a styled-components hash', stablePart('ScCoreButton-sc-ocjdkq-0')?.start === 'ScCoreButton-', stablePart('ScCoreButton-sc-ocjdkq-0'));
ok('nothing lasts of a class that is all hash, and a class of words needs no help', stablePart('css-1q2w3e') === null && stablePart('dcr-1abcd2') === null && stablePart('bMdVsj') === null && stablePart('video-card') === null && stablePart('site-header-main') === null);
ok('a short hash after a component name is not written: the name is', lastingClass('contextRegion__Wb1-GR') === '[class*="contextRegion__"]' && lastingClass('prc-Button-IconButton-fyge7') === '[class*="-IconButton-"]' && lastingClass('prc-components-UnderlineItem-7fP-n') === '[class*="-UnderlineItem-"]' && lastingClass('menu__tab-button') === '.menu__tab-button' && lastingClass('bMdVsj') === null, [lastingClass('contextRegion__Wb1-GR'), lastingClass('prc-Button-IconButton-fyge7'), lastingClass('prc-components-UnderlineItem-7fP-n'), lastingClass('menu__tab-button'), lastingClass('s-btn__filled')]);
ok('...and so is a selector that carries one', lastingSelector('nav.contextRegion__Wb1-GR > a.video-card') === 'nav[class*="contextRegion__"] > a.video-card', lastingSelector('nav.contextRegion__Wb1-GR > a.video-card'));
ok('too little to go by is not a lasting part (a short word before a number)', stablePart('card-12345') === null && stablePart('nav-x1y2z3') === null);
ok('what the model is shown of an element: named classes as they are, a partly machine-made one by its lasting part, an all-hash one not at all', (() => {
  const el = document.createElement('div');
  el.className = 'video-card Header_title__a1b2c bMdVsj ww-own';
  el.id = 'main-list';
  const hashed = document.createElement('div');
  hashed.id = 'bMdVsj';
  return lastingClasses(el) === '.video-card[class*="Header_title__"]' && lastingId(el) === '#main-list' && lastingId(hashed) === '';
})(), (() => { const el = document.createElement('div'); el.className = 'video-card Header_title__a1b2c bMdVsj ww-own'; return lastingClasses(el); })());
ok('the selector for a lasting part matches whole class names only', (() => {
  const a = el('<div class="x Header_title__zzzzz"></div>');
  const b = el('<div class="SubHeader_title__zzzzz"></div>');
  const c = el('<div class="ssrcss-aaaaaa-Promo other"></div>');
  const d = el('<div class="ssrcss-aaaaaa-PromoContent"></div>');
  const start = `div${partSelector({ start: 'Header_title__' })}`;
  const end = `div${partSelector({ end: '-Promo' })}`;
  return a.matches(start) && !b.matches(start) && c.matches(end) && !d.matches(end) && isSafeSelector(start) && isSafeSelector(end);
})());
ok('a test hook the developers left is a way to find a part; a hook with a made-up value is not', hookWay(el('<div data-testid="video-card" class="bMdVsj"></div>')) === 'div[data-testid="video-card"]' && hookWay(el('<div data-testid="x7Kq2mZ9"></div>')) === null && hookWay(el('<div data-reactid="12"></div>')) === null);

{
  // shapes real sites showed in the fourth round, and ordinary names they must not catch
  const hashes = ['1wxfves', 'dcr-1xdhyk6', 'dcr-2o7q2g', 'dcr-10xs001', 'dcr-1qr4kco', 'dcr-1jo84yo', 'eBQIRH', 'UOknz', 'dyeGOh', 'jcYIUn'];
  const names = ['2columns', 'IDCard', 'getHTMLElement', 'navBar', 'col-md-12', 'h100', 'mb16', 'vector2022', 'UIkit', 'URLbar', 'HTMLView', 'pv3-ns', 'wt-grid__item-md-12', '3d-view', 'mw-heading2'];
  ok('more shapes of machine-made names: a number then letters that are no word, capitals in a row inside a short name', hashes.every(looksHashed) && !names.some(looksHashed), [hashes.filter((x) => !looksHashed(x)), names.filter(looksHashed)]);
}

// ------------------------------------------------------------------------------------------- the selector a group goes by
const way = (html: string) => groupWay(el(html));
ok('a class of words beside a hash: the words alone', way('<div class="card bMdVsj"></div>')?.selector === 'div.card' && !way('<div class="card bMdVsj"></div>')?.fragile, way('<div class="card bMdVsj"></div>'));
ok('only a hash, and a test hook: the hook, not fragile', way('<div class="bMdVsj" data-testid="story-card"></div>')?.selector === 'div[data-testid="story-card"]' && !way('<div class="bMdVsj" data-testid="story-card"></div>')?.fragile);
ok('a partly machine-made class: its lasting part, not fragile', way('<div class="Header_title__a1b2c"></div>')?.selector === 'div:is([class^="Header_title__"],[class*=" Header_title__"])' && !way('<div class="Header_title__a1b2c"></div>')?.fragile, way('<div class="Header_title__a1b2c"></div>'));
ok('nothing but a hash: the hash, and it is called fragile', way('<div class="bMdVsj"></div>')?.selector === 'div.bMdVsj' && way('<div class="bMdVsj"></div>')?.fragile === true && looksHashed('bMdVsj'));
ok('an id of words is still the first choice', way('<div id="masthead" class="bMdVsj"></div>')?.selector === '#masthead');
document.body.innerHTML = '<header class="bMdVsj" data-b="0,0,1280,60"></header><nav class="kQwPzx" aria-label="Primary"></nav><nav class="kQwPzx" aria-label="Footer links"></nav>';
ok('the only header of a page goes by its tag, whatever hash it carries', groupWay(document.querySelector('header')!)?.selector === 'header' && !groupWay(document.querySelector('header')!)?.fragile);
ok('one of several navigations with only a hash goes by its label', groupWay(document.querySelector('nav')!)?.selector === 'nav[aria-label="Primary"]', groupWay(document.querySelector('nav')!));

// ------------------------------------------------------------------------------------------- a site, and its next build
/** A page as a site's build writes it: `h` stands for the hashes of this build. */
const site = (h: string, cards = 3, extra = '') => `
<header class="top-${h}a" data-b="0,0,1280,60"><a href="/" class="lg${h}" data-b="10,10,80,40">Site</a></header>
<main id="content" data-b="0,60,1280,2000">
  <section class="wrap${h}" data-b="0,60,1280,900">
    <div class="rail${h}" data-b="0,60,300,900"><p data-b="10,70,200,20">Trending</p></div>
    <div class="grid${h}" data-b="300,60,980,900">
      ${Array.from({ length: cards }, (_v, i) => `<article class="c${h}${h}" data-testid="story" data-b="${310 + i * 320},70,300,300"><h3 class="Story_title__${h}" data-b="${320 + i * 320},80,200,24">Story ${i}</h3></article>`).join('')}
    </div>
    ${extra}
  </section>
</main>`;
document.body.innerHTML = site('x7q');

const w = otherWays('article.cx7qx7q')!;
ok('the other ways to find a group: how many there are, a way by name first, a way by place last', w.n === 3 && w.alts[0] === 'article[data-testid="story"]' && / > /.test(w.alts[w.alts.length - 1]) && w.alts.every((a) => document.querySelectorAll(a).length === 3), w);
ok('a way that would also find other elements is not kept', (() => {
  document.body.insertAdjacentHTML('beforeend', '<article data-testid="story" id="stray" data-b="0,0,10,10"></article>');
  const got = otherWays('article.cx7qx7q')!;
  document.getElementById('stray')!.remove();
  return !got.alts.includes('article[data-testid="story"]');
})());
ok('one element by place gets its position among its like', (() => {
  const got = otherWays('div.railx7q')!;
  return got.n === 1 && got.alts.some((a) => /^#content > section > div:nth-of-type\(1\)$/.test(a));
})(), otherWays('div.railx7q'));
ok('a selector that finds nothing has no other ways; a bad one neither', otherWays('div.nothing-here') === null && otherWays('div[') === null && !('div.nothing-here' in anchorsFor(['div.nothing-here', 'body']).ways));

const design = (edits: VisualEdit[]): Design => ({ id: 'd1', host: 'site.test', name: 'T', prompt: '', css: '', ops: [], enabled: true, edits, createdAt: 1, updatedAt: 1 }) as Design;
const marked = (sel: string): number => [...document.querySelectorAll(sel)].filter((e) => e.hasAttribute('data-ww-e')).length;
const groupEdit = (id: string, all: string, tag: string, css: Record<string, string>, again?: { n: number; alts?: string[]; at?: string }): VisualEdit => ({ id, target: { selectors: [], tag, all, ...(again ? { again } : {}) }, label: 'x', origin: 'site', css, updatedAt: 1, by: 'claude' });

async function main() {
  // the page answers the engine's call with the same
  const answer = (await answerEngine({ call: 'anchors', selectors: ['article.cx7qx7q', 'div.railx7q', 'div.gone'] }, { original: false, contrastOn: false, synced: async () => undefined })) as { at: string; ways: Record<string, { n: number; alts: string[] }> };
  ok('the page call "anchors": the path, and the ways of each selector that finds something', answer.at === '/home' && answer.ways['article.cx7qx7q'].n === 3 && !('div.gone' in answer.ways), answer);

  // the draft keeps them, compiles them into its edits, and reads its own saved edits back as its own
  const ref = (selector: string, tag: string, count: number): TargetRef => ({ selector, tag, kind: 'card', count, free: [] });
  let state: DraftState = { ...emptyDraft(), styles: [{ ref: ref('article.cx7qx7q', 'article', 3), normal: { 'border-radius': '12px' }, hover: {}, focus: {} }], hidden: [ref('div.railx7q', 'div', 1)], moves: [{ ref: ref('div.railx7q', 'div', 1), to: ref('div.gridx7q', 'div', 1), position: 'after' }] };
  ok('every selector the draft touches is asked about, also where a move goes', draftSelectors(state).includes('div.gridx7q') && draftSelectors(state).includes('article.cx7qx7q'));
  state = withAnchors(state, anchorsFor(draftSelectors(state)), []);
  const compiled = compileDraft(state, 5).edits;
  const cardEdit = compiled.find((e) => e.target.all === 'article.cx7qx7q')!;
  ok('a compiled group edit carries how many there were, the other ways and the path', cardEdit.target.again?.n === 3 && cardEdit.target.again.alts?.[0] === 'article[data-testid="story"]' && cardEdit.target.again.at === '/home', cardEdit.target);
  ok('what is stored comes back the same after the check everything stored goes through (keys in any order)', (() => {
    const stored = validateEdits(JSON.parse(JSON.stringify(compiled)).map((e: any) => ({ ...e, target: Object.fromEntries(Object.entries(e.target).reverse()) })));
    return reconcile(state, stored).state === state && reconcile(state, stored).foreign.length === 0;
  })());
  ok('the sanitizer drops what is not a way: a count that is no number, a selector that is no selector, a path with markup', (() => {
    const [bad] = validateEdits([groupEdit('e000001', 'div.a', 'div', { color: 'red' }, { n: 'many' as any })]);
    const [half] = validateEdits([groupEdit('e000002', 'div.a', 'div', { color: 'red' }, { n: 2, alts: ['div.b', 'div{}', 7 as any], at: '/x<script>' })]);
    return !bad.target.again && half.target.again?.n === 2 && JSON.stringify(half.target.again.alts) === '["div.b"]' && !half.target.again.at;
  })());

  // ---------------------------------------------------------------------------------------- the next build
  const again = cardEdit.target.again!;
  const railWays = anchorsFor(['div.railx7q']).ways['div.railx7q'];
  const edits = [
    groupEdit('e0000010', 'article.cx7qx7q', 'article', { 'border-radius': '12px' }, again),
    // a look on the rail: its only other way is by place
    groupEdit('e0000011', 'div.railx7q', 'div', { 'background-color': 'rgb(1, 2, 3)' }, { n: 1, alts: railWays.alts, at: '/home' }),
    // hiding the rail: the same ways, but hiding takes no way by place
    groupEdit('e0000012', 'div.railx7q', 'div', { display: 'none' }, { n: 1, alts: railWays.alts, at: '/home' }),
    // an edit made before any of this existed: found by its selector or not at all
    groupEdit('e0000013', 'div.gridx7q', 'div', { gap: '20px' }),
  ];
  setAppliedEdits([design(edits)]);
  ok('before the build: everything is found by the selector it goes by, nothing is reported', marked('article') === 3 && marked('div.railx7q') === 1 && marked('div.gridx7q') === 1 && !groupFits().refound.length && !groupFits().lost.length, groupFits());

  document.body.innerHTML = site('m4k');
  render(); // (on a real page the edit layer draws again whenever the page changes)
  const rail = document.querySelector('div.railm4k')!;
  ok('after the build renamed every hash: the cards are found by their test hook', marked('article') === 3 && groupFits().refound.includes('article.cx7qx7q'), [marked('article'), groupFits()]);
  ok('…the rail keeps its look (found by place), and is NOT hidden by a way that goes by place', (rail.getAttribute('data-ww-e') ?? '').split(' ').join() === 'e0000011', rail.getAttribute('data-ww-e'));
  ok('…an edit with no other ways is simply not applied', marked('div.gridm4k') === 0);

  // a way that now finds many times more than there were is not the same group
  document.body.innerHTML = site('m4k', 12);
  setAppliedEdits([design([groupEdit('e0000020', 'article.cx7qx7q', 'article', { order: '2' }, again), groupEdit('e0000021', 'article.cx7qx7q', 'article', { color: 'rgb(9, 9, 9)' }, { ...again, alts: ['article[data-testid="story"]'] })])]);
  ok('a list that grew is still the list for a look (3 then, 12 now), but not for a layout change (at most 8)', [...document.querySelectorAll('article')].every((a) => a.getAttribute('data-ww-e') === 'e0000021'), document.querySelector('article')?.getAttribute('data-ww-e'));

  // one part then, many now, under the SAME selector: it means something else
  document.body.innerHTML = site('x7q', 3, Array.from({ length: 9 }, () => '<div class="railx7q" data-b="0,0,50,50"></div>').join(''));
  setAppliedEdits([design([groupEdit('e0000030', 'div.railx7q', 'div', { display: 'none' }, { n: 1, at: '/home' }), groupEdit('e0000031', 'div.railx7q', 'div', { color: 'rgb(9, 9, 9)' }, { n: 1, at: '/home' })])]);
  ok('one part that became ten under its own selector: the look still applies, hiding does not, and it is reported', [...document.querySelectorAll('div.railx7q')].every((r) => r.getAttribute('data-ww-e') === 'e0000031') && groupFits().grown.includes('div.railx7q'), [document.querySelector('div.railx7q')?.getAttribute('data-ww-e'), groupFits()]);

  // (Codex, third review) the bound on growth: one part may become three (another page of the site may have more of it), not four
  document.body.innerHTML = site('x7q', 3, Array.from({ length: 2 }, () => '<div class="railx7q" data-b="0,0,50,50"></div>').join(''));
  setAppliedEdits([design([groupEdit('e000032', 'div.railx7q', 'div', { display: 'none' }, { n: 1, at: '/home' })])]);
  const three = marked('div.railx7q');
  document.body.innerHTML = site('x7q', 3, Array.from({ length: 3 }, () => '<div class="railx7q" data-b="0,0,50,50"></div>').join(''));
  render();
  ok('one part that became three is still hidden; one that became four is not', three === 3 && marked('div.railx7q') === 0 && groupFits().grown.includes('div.railx7q'), [three, marked('div.railx7q')]);

  // (Codex, third review) padding is the space tool's: an edit that only pads is a layout change, and takes no way by place
  document.body.innerHTML = site('m4k');
  setAppliedEdits([design([groupEdit('e000033', 'div.railx7q', 'div', { padding: '200px' }, { n: 1, alts: railWays.alts, at: '/home' })])]);
  ok('a padding-only edit does not follow its part by place after a rename', railWays.alts.length > 0 && railWays.alts.every((a) => / > /.test(a)) && marked('div.railm4k') === 0, [railWays.alts, marked('div.railm4k')]);

  // lost: only where the part was known to be
  Object.defineProperty(document, 'readyState', { get: () => 'complete', configurable: true });
  document.body.innerHTML = '<main id="content" data-b="0,0,10,10"></main>';
  setAppliedEdits([design([groupEdit('e0000040', 'div.railx7q', 'div', { color: 'rgb(9, 9, 9)' }, { n: 1, alts: ['div[data-testid="rail"]'], at: '/home' })])]);
  ok('found by no way on the page it was made on: reported as lost', groupFits().lost.includes('div.railx7q'), groupFits());
  setAppliedEdits([design([groupEdit('e0000041', 'div.railx7q', 'div', { color: 'rgb(9, 9, 9)' }, { n: 1, alts: ['div[data-testid="rail"]'], at: '/another/page' })])]);
  ok('…on another page that may simply not have the part: nothing is reported', !groupFits().lost.length && !groupFits().refound.length, groupFits());

  // one element (a move): the other ways by name go into its selectors, ways by place do not
  document.body.innerHTML = site('x7q').replace('class="railx7q"', 'class="railx7q" data-testid="rail"').replace('class="gridx7q"', 'class="gridx7q" data-testid="grid"');
  let moving: DraftState = { ...emptyDraft(), moves: [{ ref: ref('div.railx7q', 'div', 1), to: ref('div.gridx7q', 'div', 1), position: 'after' }] };
  moving = withAnchors(moving, anchorsFor(draftSelectors(moving)), []);
  const mv = compileDraft(moving, 5).edits.find((e) => e.move)!;
  ok('a move keeps the named ways for its one element, strongest first, and no way by place', JSON.stringify(mv.target.selectors) === '["div.railx7q","div[data-testid=\\"rail\\"]"]' && mv.move!.to.selectors.every((s) => !/ > /.test(s)), [mv.target.selectors, mv.move!.to.selectors]);
  document.body.innerHTML = site('m4k').replace('class="railm4k"', 'class="railm4k" data-testid="rail"').replace('class="gridm4k"', 'class="gridm4k" data-testid="grid"');
  setAppliedEdits([design([mv])]);
  await new Promise((r) => setTimeout(r, 0));
  ok('after the build: the moved rail is found by its hook and placed after the grid', document.querySelector('div.gridm4k')!.nextElementSibling === document.querySelector('div.railm4k'), document.querySelector('div.gridm4k')!.nextElementSibling?.className);

  // the variables a page style sets: what a machine-named one coloured is kept, a named one needs nothing
  let vars: DraftState = { ...emptyDraft(), styles: [{ ref: { selector: 'body', tag: 'body', kind: 'page', count: 1, free: [] }, normal: { '--t3e41d7b17b187f69': '#101010', '--page-bg': '#101010', color: '#eee' }, hover: {}, focus: {} }] };
  vars = withAnchors(vars, { at: '/home', ways: {} }, [{ name: '--t3e41d7b17b187f69', value: '#ffffff', use: 'background', on: ['#content'], fragile: true }, { name: '--page-bg', value: '#ffffff', use: 'background', on: ['#content'] }]);
  const body = compileDraft(vars, 5).edits[0];
  ok('a page style that sets a machine-named variable keeps what it coloured; the stored edit keeps it too', JSON.stringify(body.vars) === '{"--t3e41d7b17b187f69":{"use":"background","on":"#content"}}' && JSON.stringify(validateEdits([body])[0].vars) === JSON.stringify(body.vars), body);
  ok('…and it is dropped with the declaration, or on anything but the page', !validateEdits([{ ...body, css: { color: '#eee' } }])[0].vars && !validateEdits([{ ...groupEdit('e0000050', 'div.a', 'div', { '--x1a2b3c4d5e': 'red' }), vars: { '--x1a2b3c4d5e': { use: 'text', on: 'div.a' } } }])[0].vars);

  if (fails) {
    console.log(`\n${fails} failed`);
    process.exit(1);
  }
  console.log('\nall passed');
}
void main();
