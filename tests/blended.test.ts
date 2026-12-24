// Parts that blended in before a design and stand out now (src/content/blended.ts). jsdom lays nothing out: elements
// say where they are. The design is a <style data-whimsyweb>, switched off for a moment by the check.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/doc', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLStyleElement', 'CSSStyleRule', 'DOMRect', 'getComputedStyle']) g[k] = (dom.window as any)[k];
g.innerWidth = 1200;
g.innerHeight = 800;
dom.window.Element.prototype.getBoundingClientRect = function () {
  const b = (this.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};

import { blendedParts } from '../src/content/blended';
import { clearSeeThrough, coveringBoxes, keepSeeThrough, paintedCovers, seeThroughRule, selectorFor } from '../src/content/seeThrough';
import { closeUpTargets, clearCloseUps } from '../src/content/closeUps';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 500));
  }
};

// a header with a logo box laid over the title, a toolbar with a search field in the toolbar's own colour, and a button
const SITE = `<style>
  #bar { background-color: rgb(240, 244, 249); }
  #search { background-color: rgb(240, 244, 249); }
  #logo { position: absolute; background-color: inherit; }
</style>
<div id="head" data-b="0,0,1200,64"><div id="logo" data-b="0,0,64,64"></div><input id="title" value="Garden Club" style="background-color: transparent" data-b="54,8,200,28"></div>
<div id="bar" data-b="20,70,1000,40"><input id="search" data-b="26,76,44,28"><button id="bold" data-b="80,76,28,28">B</button></div>`;
const page = (design: string) => {
  document.head.innerHTML = '';
  document.body.innerHTML = SITE + `<style data-whimsyweb="d1">${design}</style>`;
};

page('#head { background-color: rgb(243, 234, 216); } #bar { background-color: rgb(230, 216, 190); } #search { background-color: rgb(243, 234, 216); }');
const lines = blendedParts();
ok('a field the design painted a colour other than its toolbar\'s is named as a patch', lines.some((l) => /stand out now as patches: .*input#search \(44x28, now rgb\(243, 234, 216\) on rgb\(230, 216, 190\)\)/.test(l)), lines);
// (the logo's box laid over the title: seeThrough.ts makes it see-through again, so it is no patch here)
ok('the logo\'s see-through box is left to seeThrough.ts, not named as a patch', !lines.some((l) => /div#logo/.test(l)), lines);
const covers = coveringBoxes();
ok('the logo\'s box, solid now (only inheriting the header\'s colour) over the title, is found, as not painted by the design', covers.length === 1 && covers[0].el.id === 'logo' && covers[0].over.some((o) => o.id === 'title') && !covers[0].targeted, covers.map((c) => [c.el.id, c.targeted]));
ok('...made see-through again, and not named to the AI', keepSeeThrough() === 1 && ['rgba(0, 0, 0, 0)', 'transparent'].includes(getComputedStyle(document.getElementById('logo')!).backgroundColor) && paintedCovers().length === 0, getComputedStyle(document.getElementById('logo')!).backgroundColor);
ok('...and found again while fixed (it stays fixed), then let go when the design is off', keepSeeThrough() === 1 && (clearSeeThrough(), !document.querySelector('[data-ww-clear]') && !document.getElementById('ww-clear-style')));
// a new theme keeps them with a rule of its own (worked out once, when it is first saved)
page('#head { background-color: rgb(243, 234, 216); } #bar { background-color: rgb(230, 216, 190); }');
const rule = seeThroughRule();
ok('a new theme gets one rule, of no weight of its own, for the box it made solid by inheritance', /:where\(#logo\) \{ background-color: transparent !important; background-image: none !important; \}$/.test(rule), rule);
page(`#head { background-color: rgb(243, 234, 216); } #bar { background-color: rgb(230, 216, 190); } ${rule}`);
ok('...and with that rule saved in the theme, the box is see-through and nothing is left to fix or say', coveringBoxes().length === 0 && paintedCovers().length === 0);
page('#head { background-color: rgb(243, 234, 216); }');
ok('a later change that makes the box solid again (no fix on page load for such a theme) is named to the AI', /^See-through boxes of the site's that are solid now, over other parts: div#logo/.test(paintedCovers()[0] ?? ''), paintedCovers());
keepSeeThrough();
ok('...but not a box the fix on page load (older themes) keeps see-through', paintedCovers().length === 0, paintedCovers());
clearSeeThrough();
document.body.innerHTML = '<div id="a"><p class="x">one</p><p class="x">two</p></div><span class="x">three</span>';
const two = document.querySelectorAll('p.x')[1];
ok('a selector for one element finds it and nothing else', document.querySelectorAll(selectorFor(two)).length === 1 && document.querySelectorAll(selectorFor(two))[0] === two, selectorFor(two));
page('#head { background-color: rgb(243, 234, 216); } #logo { background-color: rgb(95, 125, 94) !important; }');
ok('a box the design paints itself is left as painted, and named to the AI', keepSeeThrough() === 0 && seeThroughRule() === '' && /^See-through boxes of the site's that are solid now, over other parts: div#logo/.test(paintedCovers()[0] ?? ''), paintedCovers());
page('#head { background-color: rgb(243, 234, 216); } #bar { background-color: rgb(230, 216, 190); } #search { background-color: rgb(243, 234, 216); }');
ok('the button that kept blending in is not named', !lines.some((l) => /button#bold/.test(l)), lines);
ok('the design is switched on again after the check', !document.querySelector<HTMLStyleElement>('style[data-whimsyweb]')!.disabled);

page('#bar { background-color: rgb(230, 216, 190); }');
const left = blendedParts();
ok('a part the site painted in its toolbar\'s old colour, left when the toolbar was repainted, is named', left.some((l) => /input#search \(44x28, now rgb\(240, 244, 249\) on rgb\(230, 216, 190\)\)/.test(l)), left);

page('#bar { background-color: rgb(230, 216, 190); } #search { background-color: transparent; }');
ok('a toolbar repainted with its field made see-through: nothing to say', blendedParts().length === 0, blendedParts());

document.body.innerHTML = SITE;
ok('no design on the page: nothing to say', blendedParts().length === 0);

// what a follow-up's new rules style, marked for close-ups
document.body.innerHTML = `${SITE}<div id="menu" style="display:none"><a class="item" data-b="0,0,0,0">Open file</a></div><div id="huge" data-b="0,0,1200,800"></div>`;
document.getElementById('search')!.setAttribute('data-b', '0,0,0,0'); // (hidden by the rule below)
const marked = closeUpTargets([
  { selector: 'button#bold:hover', body: 'color: green' },
  { selector: '#search', body: 'display: none' },
  { selector: '#menu .item', body: 'color: green' },
  { selector: '#huge, #nothing', body: 'color: green' },
  { selector: 'input#title', body: 'color: green' },
]);
const at = (i: number) => document.querySelector(marked.targets[i]?.ref ?? 'x')?.id;
ok('a part hidden by a rule is looked at first, where it was (here its parent: no version before to measure)', at(0) === 'bar', marked);
ok('a hover rule is looked at pointed at', marked.targets[1]?.state === 'hover' && marked.targets[1].label === '“B”' && at(1) === 'bold', marked);
ok('a part not shown now (a closed menu) is named as not looked at; the whole window and missing parts are left out; three at most', marked.unseen.join() === '“Open file”' && marked.targets.length === 3 && at(2) === 'title', marked);
clearCloseUps();
ok('the marks are taken off again', !document.querySelector('[data-ww-verify]'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
