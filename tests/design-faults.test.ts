// What a design changed by mistake (2026-12-22): rules a save added (shared/cssRules.ts), parts moved or laid out against
// another box (content/layout.ts), split controls pulled apart (joined.ts), the site's colours left (leftover.ts),
// containers whose layout matters to others (structural.ts). jsdom lays nothing out: elements say where they are, and
// a box's anchor is said by data-anchor (data-anchor-on: only while the design is on).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/doc', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'HTMLInputElement', 'HTMLStyleElement', 'DOMRect', 'getComputedStyle']) g[k] = (dom.window as any)[k];
g.innerWidth = 1200;
g.innerHeight = 800;
const designOn = () => [...document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb]')].some((s) => !s.disabled);
// where an element is: data-b, or data-b-on while the design is on
dom.window.Element.prototype.getBoundingClientRect = function () {
  const v = (designOn() && this.getAttribute('data-b-on')) || this.getAttribute('data-b') || '';
  const b = v.split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetParent', {
  configurable: true,
  get() {
    const id = (designOn() && this.getAttribute('data-anchor-on')) || this.getAttribute('data-anchor');
    return id ? document.getElementById(id) : document.body;
  },
});

import { newRules, rulesOf, selectorsOf, splitSelectors, structuralProps } from '../src/shared/cssRules';
import { layoutShifts } from '../src/content/layout';
import { splitControls } from '../src/content/joined';
import { siteColoursLeft } from '../src/content/leftover';
import { structuralRisks } from '../src/content/structural';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 600));
  }
};
const page = (site: string, design: string) => {
  document.head.innerHTML = '';
  document.body.innerHTML = `${site}<style data-whimsyweb="d1">${design}</style>`;
};

// ---- the rules a save added
const base = '#a{color:red}\n@media (min-width:600px){.b{margin:0}}';
ok('rules are read, those inside @media too', rulesOf(base).map((r) => r.selector).join('|') === '#a|.b');
ok('a save\'s new or changed rules are told apart from those it kept', newRules(base, '#a{color:red}.b{margin:0}#c,.d:hover{position:relative}').map((r) => r.selector).join('|') === '#c,.d:hover');
ok('selector lists are split at their own commas only', JSON.stringify(splitSelectors('a, b:is(.x,.y), [data-k="1,2"]')) === JSON.stringify(['a', 'b:is(.x,.y)', '[data-k="1,2"]']));
ok('...and gathered from rules', selectorsOf(rulesOf('a,b{x:1}b{y:2}')).join('|') === 'a|b');
ok('structural properties are found; those that change nothing are not', JSON.stringify(structuralProps('position:relative!important;z-index:10;color:red;overflow:visible;transform:none;filter:blur(2px)')) === JSON.stringify(['position', 'z-index', 'filter']));

// ---- a part laid out against another box (Docs: the side panel inside the header)
const DOCS = `<div id="chrome" data-b="0,0,1200,60"><div id="panel" style="position:absolute" data-b="1144,60,56,740" data-b-on="1144,60,56,56" data-anchor-on="chrome"></div></div><div id="page" data-b="200,80,800,700"></div>`;
page(DOCS, '#chrome{position:relative;z-index:10}');
const shifted = layoutShifts(null);
ok('a new design that made a box the anchor of a panel inside it: told, with the new anchor', shifted.length === 1 && shifted[0].startsWith('Layout moved by your rules: div#panel (56x740 at 1144,60 -> 56x56 at 1144,60: it is now laid out against div#chrome instead of body'), shifted);
page(DOCS.replace(' data-b-on="1144,60,56,56" data-anchor-on="chrome"', ''), '#chrome{background:tan}');
ok('a design that moved nothing: nothing to say', layoutShifts(null).length === 0, layoutShifts(null));
page(`<div id="nav" data-b="0,0,1200,60"></div><div id="main" data-b="0,60,1200,700" data-b-on="0,160,1200,700"></div>`, '#nav{height:160px}');
ok('a new design may move things (a redesign): a part only moved is not told', layoutShifts(null).length === 0, layoutShifts(null));

// ---- a split control
const SHARE = (left: string, right: string) => `<style>#s1,#s2{background:rgb(194,231,255)} #s1{border-radius:20px 0 0 20px} #s2{border-radius:0 20px 20px 0}</style><div id="share"><div id="s1" data-b="900,10,90,40"></div><div id="s2" data-b="990,10,40,40"></div></div>`;
page(SHARE('', ''), '#s1,#s2{background:rgb(95,125,94)!important;border-radius:999px!important}');
const split = splitControls();
ok('the two halves of a split button rounded where they meet: told, with both named', split.length === 1 && /^Split control pulled apart: div#s1 and div#s2 \(now rounded where they meet\)/.test(split[0]), split);
page(SHARE('', ''), '#s1,#s2{background:rgb(95,125,94)!important} #s1,#s2{border:1px solid rgb(76,102,75)!important}');
const bordered = splitControls();
ok('...each given a border where they meet: told', bordered.length === 1 && /now each with a border where they meet/.test(bordered[0]), bordered);
page(SHARE('', ''), '#s1,#s2{background:rgb(214,226,206)!important} #s2{border:1px solid rgb(156,181,145)!important}');
const boxed = splitControls();
ok('...one half outlined as a box of its own: told', boxed.length === 1 && /now one outlined as a box of its own/.test(boxed[0]), boxed);
page(SHARE('', ''), '#s1,#s2{background:rgb(95,125,94)!important} #s1{border-right:1px solid rgb(168,190,160)!important}');
ok('...a divider line between them is fine', splitControls().length === 0, splitControls());
page(SHARE('', ''), '#share{border-radius:999px;overflow:hidden} #s1,#s2{background:rgb(95,125,94)!important}');
ok('...recoloured on their container, as one: nothing to say', splitControls().length === 0, splitControls());
page('<style>#b1,#b2{background:rgb(240,244,249);border-radius:6px}</style><div><div id="b1" data-b="10,10,30,30"></div><div id="b2" data-b="40,10,30,30"></div></div>', '#b1,#b2{border-radius:999px!important}');
ok('two neighbouring buttons that were already round apart are no split control', splitControls().length === 0, splitControls());

// ---- the site's colours left
const TABS = `<style>#tab{background:rgb(211,227,253)} #mark{background:rgb(11,87,208)} #title{color:rgb(31,31,31)}</style><div id="tabs" data-b="10,100,400,300"><div id="tab" data-b="20,110,240,36"><span id="mark" data-b="30,118,20,20"></span>Tab 1</div><h1 id="title" data-b="20,160,240,30">Heading</h1></div>`;
page(TABS, '#tabs{background:rgb(243,234,216)} #title{color:rgb(47,36,25)}');
const left = siteColoursLeft();
ok('the site\'s blue left on a tab and its marker: told, with the colours and where', left.length === 1 && /^The site's own colours still show: /.test(left[0]) && /rgb\(211, 227, 253\) on div#tab \(background\)/.test(left[0]) && /rgb\(11, 87, 208\) on span#mark/.test(left[0]), left);
const inside = siteColoursLeft(['#tab']);
ok('...inside what the rules just changed, it is the fault line', inside.some((l) => /^Still the site's colour inside what you just changed: .*div#tab/.test(l)), inside);
page(TABS, '#tabs{background:rgb(243,234,216)} .accent{color:rgb(20,90,200)}');
ok('a blue the design uses itself is its own choice: not told', siteColoursLeft().length === 0, siteColoursLeft());
page(TABS.replace('<span id="mark"', '<span id="mark" class="logo"'), '#tabs{background:rgb(243,234,216)} #tab{background:rgb(214,226,206)!important}');
ok('a logo keeps its colours: not told', siteColoursLeft().length === 0, siteColoursLeft());
page(TABS, '#tabs{background:rgb(243,234,216)}');
ok('rules for the page, a large region or a decoration do not make everything in it "just changed"', ['body', '#tabs', '#tab::before'].every((s) => !siteColoursLeft([s]).some((l) => /^Still the site's colour inside/.test(l))), ['body', '#tabs', '#tab::before'].map((s) => siteColoursLeft([s])));
page(TABS.replace('rgb(11,87,208)', 'rgb(0,29,53)').replace('#tab{background:rgb(211,227,253)}', '#tab{background:rgb(240,240,240)}'), '#tabs{background:rgb(243,234,216)}');
ok('a near-black icon (ink, like a dark navy) is not a site colour', siteColoursLeft().length === 0, siteColoursLeft());
document.body.innerHTML = TABS;
ok('no design on the page: nothing to say', siteColoursLeft().length === 0);

// ---- containers whose layout matters to others
page(DOCS.replace(' data-b-on="1144,60,56,56" data-anchor-on="chrome"', ''), '');
const risky = structuralRisks(['#chrome', '#page:hover', '.nothing']);
ok('a header holding a panel laid out against the page is named, with that panel', risky.length === 2 && /^div#chrome \(1200x60; holds 1 positioned part laid out against the page, like div#panel 56x740\)/.test(risky[0]), risky);
ok('...a large region is named (a :hover selector is read without it)', structuralRisks(['#page:hover']).some((r) => /div#page \(800x700, a large region\)/.test(r)), structuralRisks(['#page:hover']));
ok('...a small box holding nothing positioned is not', structuralRisks(['#panel']).length === 0, structuralRisks(['#panel']));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
