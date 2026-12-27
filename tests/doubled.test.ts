// Text a design made show twice (src/content/doubled.ts). jsdom lays nothing out: elements say where they are.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/doc', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'DOMRect', 'getComputedStyle']) g[k] = (dom.window as any)[k];
g.innerWidth = 1200;
g.innerHeight = 800;
dom.window.Element.prototype.getBoundingClientRect = function () {
  const b = (this.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
// (no "what is at this point" here on purpose: the twin is found by where things lie, as a label that lets the pointer
// through, like Google Docs' title, is never "at" a point)

import { clearUnseenCopies, doubledText, keepUnseenCopies, unseenCopyOf } from '../src/content/doubled';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 400));
  }
};
const page = (field: string, label: string) => {
  document.body.innerHTML = `<div data-b="50,10,300,30"><div class="title-label" data-b="60,12,200,24" style="${label}"><span data-b="60,12,200,24">Untitled document</span></div><input class="title-input" data-b="60,12,200,24" style="${field}" value="Untitled document"></div><p data-b="60,100,200,24">Untitled document</p>`;
};

page('color: rgb(43, 51, 88)', 'color: rgb(43, 51, 88)');
const both = doubledText();
ok('a field with visible words over a label showing the same words is told, with both named', both.length === 1 && /^Text shown twice \(input\.title-input over span/.test(both[0]) && /Untitled document/.test(both[0]), both);
page('color: rgba(0, 0, 0, 0)', 'color: rgb(43, 51, 88)');
ok('with the field see-through (as the site has it), nothing is told', doubledText().length === 0, doubledText());
page('color: rgb(43, 51, 88)', 'color: rgb(43, 51, 88); visibility: hidden');
ok('nor with the label unseen', doubledText().length === 0, doubledText());
document.body.style.backgroundColor = 'rgb(252, 246, 230)';
page('color: rgb(248, 250, 253)', 'color: rgb(43, 51, 88)');
ok('a field in (nearly) the colour of what is behind it is unseen: nothing is told', doubledText().length === 0, doubledText());
ok('...and it is known as a copy the site keeps unseen (the readability fixes leave it alone)', unseenCopyOf(document.querySelector('.title-input')!)?.tagName === 'SPAN');
document.body.style.backgroundColor = '';
document.body.innerHTML = '<input data-b="60,12,200,24" style="color: rgb(0, 0, 0)" value="cats"><p data-b="60,100,200,24" style="color: rgb(0, 0, 0)">cats</p>';
ok('the same words elsewhere on the page are not a twin', doubledText().length === 0);

// the field's words shown, its twin made unseen, and the field's own font wider than the twin's: the words are cut off
page('color: rgb(43, 51, 88)', 'color: rgba(0, 0, 0, 0)');
const field = document.querySelector('.title-input')!;
// (the design is a style element; its wider face makes the words overflow only while it is on)
const design = document.createElement('style');
design.setAttribute('data-whimsyweb', 'd1');
document.body.append(design);
let tooWide = true;
Object.defineProperty(field, 'scrollWidth', { configurable: true, get: () => (tooWide && !(design as HTMLStyleElement).disabled ? 206 : 199) });
Object.defineProperty(field, 'clientWidth', { configurable: true, value: 199 });
const cut = doubledText();
ok('a field shown in place of its unseen twin, too narrow for its words, is told as cut off (not as shown twice)', cut.length === 1 && cut[0].startsWith('Text cut off (input.title-input') && /leave the font, size, weight and letter spacing of both as the site has them/.test(cut[0]), cut);
ok('...and the design is switched on again after looking', !(design as HTMLStyleElement).disabled);
tooWide = false;
ok('...and nothing when the words fit', doubledText().length === 0, doubledText());
Object.defineProperty(field, 'scrollWidth', { configurable: true, value: 206 });
ok('...nor when the site itself cuts them off (as it is without the design)', doubledText().length === 0, doubledText());

// a copy the site hides by its colour stays hidden under a design that recolours what is behind it (2026-12-26: the
// Google Docs title was doubled from a theme's first version on, with no rule of the theme on the field)
document.body.style.backgroundColor = '';
document.head.innerHTML = '<style>#bar { background-color: rgb(248, 250, 253); } .title-input { color: rgb(248, 250, 253); background-color: transparent; } .title-label { color: rgb(31, 31, 31); }</style>';
document.body.innerHTML = '<div id="bar" data-b="50,10,300,30"><div class="title-label" data-b="60,12,200,24"><span data-b="60,12,200,24">Garden Club</span></div><input class="title-input" data-b="60,12,200,24" value="Garden Club"></div><style data-whimsyweb="d1">#bar { background-color: rgb(26, 20, 44); } .title-label { color: rgb(239, 231, 216); }</style>';
ok('a design that only recoloured the bar makes the field\'s hidden copy show: told as doubled before the fix', doubledText().length === 1);
ok('...the copy is kept unseen by the extension itself (no rule of the AI\'s to take out), and nothing is told any more', keepUnseenCopies() === 1 && document.querySelector('.title-input')!.hasAttribute('data-ww-unseen') && /-webkit-text-fill-color:transparent/.test(document.getElementById('ww-unseen-style')?.textContent ?? '') && /:not\(:focus\)/.test(document.getElementById('ww-unseen-style')?.textContent ?? ''));
ok('...the design is on again after the measurement, and the fix goes when the design is off', !document.querySelector<HTMLStyleElement>('style[data-whimsyweb]')!.disabled && (clearUnseenCopies(), !document.querySelector('[data-ww-unseen]') && !document.getElementById('ww-unseen-style')));
document.head.innerHTML = '<style>#bar { background-color: rgb(248, 250, 253); } .title-input { color: rgb(31, 31, 31); background-color: transparent; } .title-label { color: rgb(31, 31, 31); visibility: hidden; }</style>';
document.body.innerHTML = '<div id="bar" data-b="50,10,300,30"><div class="title-label" data-b="60,12,200,24"><span data-b="60,12,200,24">Garden Club</span></div><input class="title-input" data-b="60,12,200,24" value="Garden Club"></div><style data-whimsyweb="d1">#bar { background-color: rgb(26, 20, 44); }</style>';
ok('a field whose words the site shows is never hidden', keepUnseenCopies() === 0 && !document.querySelector('[data-ww-unseen]'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
