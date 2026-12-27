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
import { clearSeeThrough, coveringBoxes, keepSeeThrough, namesById, paintedCovers, sameColourParts, seeThroughFix, selectorFor } from '../src/content/seeThrough';
import { revertBackgrounds } from '../src/shared/dropRules';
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
const rule = seeThroughFix('').rule;
ok('a new theme gets one rule, of no weight of its own, for the box it made solid by inheritance', /:where\(#logo\) \{ background-color: transparent !important; \}$/.test(rule), rule);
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
ok('a box the design paints itself is left as painted, and named to the AI', keepSeeThrough() === 0 && seeThroughFix('').rule === '' && /^See-through boxes of the site's that are solid now, over other parts: div#logo/.test(paintedCovers()[0] ?? ''), paintedCovers());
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

// see-through colours (2026-12-26, a night theme over a painted scene: bars at 90%, the same colour on the boxes in them)
const NIGHT = `<style>#tools { background-color: rgb(237, 242, 250); } #find { background-color: rgb(237, 242, 250); }</style><div id="chrome" data-b="0,0,1200,100"><div id="buttons" data-b="700,0,400,60"><div id="inner" data-b="700,0,200,60"></div></div><div id="tools" data-b="20,60,1000,40"><input id="find" data-b="26,66,44,28"><button id="undo" data-b="80,66,28,28">U</button></div></div><div class="ww-widget" data-b="20,700,190,52"><button data-b="30,710,60,30">Reset</button></div>`;
const night = (design: string) => {
  document.head.innerHTML = '';
  document.body.innerHTML = NIGHT + `<style data-whimsyweb="d1">body { background-image: url(scene.png); } ${design}</style>`;
};
night('#chrome, #buttons, #inner { background-color: rgba(26, 20, 44, 0.9); } #tools { background-color: rgba(38, 30, 62, 0.92); } #find { background-color: rgba(18, 13, 32, 0.45); } .ww-widget, .ww-widget button { background-color: rgb(61, 49, 96); }');
const nightLines = blendedParts();
const twice = nightLines.find((l) => /^The same see-through colour painted twice/.test(l)) ?? '';
ok('a see-through colour given again to the boxes inside a bar is named, every one (each adds a darker strip)', /div#buttons \(400x60, now rgba\(26, 20, 44, 0\.9\) on rgba\(26, 20, 44, 0\.9\)\)/.test(twice) && /div#inner/.test(twice) && !/div#chrome/.test(twice), nightLines);
ok('a field painted see-through in another shade than its toolbar is a patch too (it was not found while only solid colours counted)', nightLines.some((l) => /stand out now as patches: .*input#find \(44x28, now rgba\(18, 13, 32, 0\.45\) on rgba\(38, 30, 62, 0\.92\)\)/.test(l)), nightLines);
ok('what the design\'s own script added (a class beginning ww-) is not a part of the site: never named', !nightLines.some((l) => /ww-widget|Reset/.test(l)), nightLines);
night('#chrome { background-color: rgba(26, 20, 44, 0.9); } #tools { background-color: rgba(38, 30, 62, 0.92); } #find { background-color: transparent; }');
ok('the bar painted once, its boxes left see-through: nothing to say', blendedParts().length === 0, blendedParts());
night('#chrome, #buttons { background-color: rgba(26, 20, 44, 0.9); }');
ok('...and the boxes painted again are among the parts a new theme has its own background taken off (by id)', sameColourParts().some((e) => e.id === 'buttons') && seeThroughFix('#chrome, #buttons { background-color: rgba(26, 20, 44, 0.9); }').revert.map((r) => r.selector).join() === '#buttons', sameColourParts().map((e) => e.id));

// parts the site keeps see-through, painted in the very colour behind them (2026-12-23: the menu strip over the title)
const STRIP = `<style>#chrome { background-color: rgb(248, 250, 253); }</style>
<div id="chrome" data-b="0,0,1200,100"><div id="titlebox" data-b="50,10,200,30"></div><div id="bars" data-b="0,30,1200,40"><span id="menu" data-b="50,35,40,20">File</span></div><div id="sticky" style="position: sticky" data-b="0,70,1200,20"></div></div>
<div id="desk" data-b="0,100,1200,700"><div id="scene" data-b="250,100,700,700"></div><div id="card" data-b="300,150,600,500"></div><div id="note" data-b="20,150,200,100"></div></div>`;
const desk = (design: string) => {
  document.head.innerHTML = '';
  document.body.innerHTML = STRIP + `<style data-whimsyweb="d1">${design}</style>`;
};
desk('#chrome, #bars, #sticky { background-color: rgb(243, 234, 216); } #desk { background-color: rgb(250, 245, 235); } #scene { background-image: url(x.png); } #card, #note { background-color: rgb(250, 245, 235); }');
const sameNow = sameColourParts().map((e) => e.id);
ok('a strip the site keeps clear, painted in the very colour behind it, is cleared (it covers the title as it grows)', sameNow.includes('bars'), sameNow);
ok('...but not one things scroll under (sticky), nor a card in that colour with the theme\'s picture under it (a readable backing)', !sameNow.includes('sticky') && !sameNow.includes('card'), sameNow);
ok('...and one with nothing between it and that colour is cleared too', sameNow.includes('note'), sameNow);
// ...for which the theme's own resting background comes out, once, when it is first saved: nothing is forced on them
const theme = '#chrome, #bars, #sticky { background-color: rgb(243, 234, 216); color: rgb(80, 50, 30); } #bars:hover { background-color: rgb(200, 190, 170); } #desk { background-color: rgb(250, 245, 235); } #scene { background-image: url(x.png); } #card, #note { background-color: rgb(250, 245, 235); }';
desk(theme);
const fix = seeThroughFix(theme);
ok('the rules whose resting background comes out: those of the strip and the note, not of the header, a card or a hover look', fix.revert.map((r) => r.selector).sort().join() === '#bars,#note', fix.revert);
const reverted = revertBackgrounds(theme, fix.revert);
desk(reverted);
const bg = (id: string) => getComputedStyle(document.getElementById(id)!).backgroundColor;
ok('...with them out, the strip has the own background of the site again (clear), the header keeps that of the theme', ['rgba(0, 0, 0, 0)', 'transparent'].includes(bg('bars')) && bg('chrome') === 'rgb(243, 234, 216)' && bg('card') === 'rgb(250, 245, 235)', [bg('bars'), bg('chrome'), bg('card')]);
ok('...and everything else those rules set stays, the look when pointed at too', getComputedStyle(document.getElementById('bars')!).color === 'rgb(80, 50, 30)' && reverted.includes('#bars:hover{background-color:rgb(200, 190, 170)}'), reverted);
desk('#chrome { background-color: rgb(243, 234, 216); } .strip { background-color: rgb(243, 234, 216); }');
document.getElementById('bars')!.className = 'strip';
ok('a rule for a class is never reverted, only one naming a part by its id (a class finds parts added later too; Codex review)', seeThroughFix('#chrome { background-color: rgb(243, 234, 216); } .strip { background-color: rgb(243, 234, 216); }').revert.length === 0);
ok('the id must name the styled part itself: not an ancestor, nor one inside :not() (Codex review 2026-12-23)', namesById('#docs-bars') && namesById('div#bars.x') && namesById('#chrome > #bars') && !namesById('#toolbar .item') && !namesById('.item:not(#excluded)') && !namesById('.item[data-x="#a"]') && !namesById('#a ~ .b') && !namesById('.item:not(:is(.foo),#excluded)') && !namesById('.item:is(:not(#a))'));
desk('#chrome { background-color: rgb(243, 234, 216); } #menu { background-color: rgb(243, 234, 216); }');
document.getElementById('menu')!.setAttribute('role', 'button');
ok('a control is no exception (its looks when pointed at or chosen are never touched)', sameColourParts().some((e) => e.id === 'menu'));
desk('#chrome { background-color: rgb(243, 234, 216); } #bars { background-color: rgb(200, 180, 150); }');
ok('a part painted in a colour of its own is left as it is', !sameColourParts().some((e) => e.id === 'bars'));
desk('#chrome { background-color: rgb(243, 234, 216); } #menu { background-color: rgb(243, 234, 216); }');
ok('...and so is one the site paints itself (only parts it keeps see-through)', sameColourParts().every((e) => e.id !== 'chrome'));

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
