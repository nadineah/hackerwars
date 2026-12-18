// The browser's own parts follow a design that turns the page dark (scheme.ts), and the site's logo is checked against
// what is behind it, drawn logos too (logo.ts). jsdom lays nothing out: elements say where they are.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/home', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'SVGElement', 'Text', 'NodeFilter', 'DOMRect', 'getComputedStyle', 'location', 'requestAnimationFrame', 'MutationObserver']) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.innerWidth = 1280;
g.innerHeight = 800;
g.chrome = { storage: { local: { get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { id: 'x' } };
const rectOf = (el: Element) => {
  const b = (el.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 100, 20);
};
dom.window.Element.prototype.getBoundingClientRect = function () {
  return rectOf(this);
};

import { clearScheme, syncScheme } from '../src/content/scheme';
import { checkLogo } from '../src/content/logo';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra)?.slice(0, 400));
  }
};
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
const said = () => document.getElementById('ww-scheme-style')?.textContent ?? '';

(async () => {
  // ---- a light site a design turned dark: the browser is told
  document.body.innerHTML = '<main><p>Some words to read</p><p>More words</p></main>';
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  syncScheme();
  await later(120);
  ok('a page that shows dark while the site says nothing is told dark', /color-scheme:dark/.test(said()), said());
  document.body.style.backgroundColor = 'rgb(250, 250, 245)';
  syncScheme();
  await later(120);
  ok('...and when it shows light again, nothing is said (the site draws light already)', said() === '', said());
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  syncScheme();
  await later(120);
  clearScheme();
  ok('with no design showing, the site’s own word stands', said() === '');

  // ---- a drawn logo whose letters are dark, on a ground a design made dark
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  document.body.innerHTML = '<header><a id="logo" aria-label="Site home" data-b="10,10,120,40"><svg data-b="10,10,120,40"><path style="fill: rgb(255, 0, 0)"></path><path style="fill: rgb(40, 40, 40)"></path><path style="fill: rgb(40, 40, 40)"></path><path style="fill: rgb(40, 40, 40)"></path></svg></a></header>';
  const dark = checkLogo();
  ok('dark letters of a drawn logo on a dark ground are a fault, named by the logo’s link', dark.checked === 1 && dark.faults.length === 1 && dark.faults[0].target === 'a#logo' && /dark/.test(dark.faults[0].details), dark);
  document.body.style.backgroundColor = 'rgb(255, 255, 255)';
  const light = checkLogo();
  ok('...and fine on a light one', light.checked === 1 && light.faults.length === 0, light);
  document.body.innerHTML = '<header><a class="brand" data-b="10,10,120,40"><svg data-b="10,10,120,40"><path style="fill: rgb(40, 40, 40)"></path><path style="fill: rgb(40, 40, 40)"></path></svg></a></header><main><svg data-b="10,300,24,24"><path style="fill: rgb(40, 40, 40)"></path><path style="fill: rgb(40, 40, 40)"></path></svg></main>';
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  const marked = checkLogo();
  ok('only a drawing the site marks as its logo is looked at (an icon further down is not)', marked.checked === 1 && marked.faults.length === 1, marked);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
