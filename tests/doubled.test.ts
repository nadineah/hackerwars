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
// what lies at a point: every element whose box holds it, the last in the document first
(dom.window.document as any).elementsFromPoint = (x: number, y: number) => [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }).reverse();

import { doubledText, unseenCopyOf } from '../src/content/doubled';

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

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
