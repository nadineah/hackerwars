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
import { checkLogo, clearLogos, fixLogos } from '../src/content/logo';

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
  ok('a page that shows dark while the site says nothing is told dark', /html\{color-scheme:dark/.test(said()), said());
  ok('...and its frames keep the site’s own word, in a rule any other rule beats (2026-12-28: a white sheet hid the page under Docs’ Share dialog)', /:where\(iframe\)\{color-scheme:(normal|light)\}/.test(said()), said());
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

  // ---- put right by the page itself: the letters are made light, the coloured mark stays, nothing gets a backing
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  document.body.innerHTML = '<header><a id="logo" data-b="10,10,120,40"><svg data-b="10,10,120,40"><path id="mark" style="fill: rgb(255, 0, 0)"></path><path class="letter" style="fill: rgb(40, 40, 40)"></path><path class="letter" style="fill: rgb(40, 40, 40)"></path></svg></a></header>';
  fixLogos();
  const marks = [...document.querySelectorAll('.letter')].map((el) => el.getAttribute('data-ww-logo'));
  ok('the dark letters of a drawn logo on a dark bar are marked to be made light', marks.join() === 'light,light' && /data-ww-logo="light"\]\{fill:#f2f2f2/.test(document.getElementById('ww-logo-style')?.textContent ?? ''), marks);
  ok('...its coloured mark is not touched, and nothing is put behind the logo', !document.getElementById('mark')!.hasAttribute('data-ww-logo') && !document.getElementById('logo')!.getAttribute('style'));
  document.body.style.backgroundColor = 'rgb(255, 255, 255)';
  fixLogos();
  ok('on a light bar the same logo is left as it is', !document.querySelector('[data-ww-logo]') && !document.getElementById('ww-logo-style'));
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  fixLogos();
  clearLogos();
  ok('with no design showing, the logo is the site\u2019s own again', !document.querySelector('[data-ww-logo]') && !document.getElementById('ww-logo-style'));

  // ---- a logo the site does not name: the drawing in the header's link home
  document.body.style.backgroundColor = 'rgb(10, 20, 15)';
  document.body.innerHTML = '<header><a href="/" data-b="10,10,80,30"><svg data-b="10,10,80,30"><path id="only" style="fill: rgb(35, 31, 32)"></path></svg></a><a href="/" data-b="200,10,24,24"><svg data-b="200,10,24,24"><path id="icon" style="fill: rgb(35, 31, 32)"></path></svg></a></header>';
  fixLogos();
  ok('the drawing in the header’s link home is the logo, and is made light on a dark bar', document.getElementById('only')!.getAttribute('data-ww-logo') === 'light');
  ok('...a small icon in such a link is not taken for one', !document.getElementById('icon')!.hasAttribute('data-ww-logo'));
  clearLogos();

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
