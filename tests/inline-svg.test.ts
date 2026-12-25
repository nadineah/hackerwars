// A drawn picture shown inline as real SVG: cleaned, its ids its own, its parts named for CSS, nothing leaking out.
import { JSDOM } from 'jsdom';
import { inlineSvg } from '../src/shared/inlineSvg';
import { sanitizeOps } from '../src/shared/validate';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const g = globalThis as any;
for (const k of ['DOMParser', 'XMLSerializer', 'Element']) g[k] = (dom.window as any)[k];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const ser = (el: Element) => new g.XMLSerializer().serializeToString(el) as string;

const scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" preserveAspectRatio="xMidYMid slice">
<style>rect{fill:red} body{display:none}</style>
<defs><linearGradient id="sky-paint"><stop offset="0" stop-color="#abc"/></linearGradient><symbol id="tree"><circle r="4"/></symbol></defs>
<rect id="sky" width="100" height="50" fill="url(#sky-paint)"/>
<g id="cloud"><circle cx="20" cy="10" r="5" fill="#fff"/><animate attributeName="opacity" values="1;.5;1" dur="4s" repeatCount="indefinite"/></g>
<use id="tree-1" href="#tree" x="50" y="40"/>
<script>alert(1)</script><circle cx="1" cy="1" r="1" onclick="alert(2)"/>
<a href="https://evil.example"><circle id="dot" cx="5" cy="5" r="1"/></a>
</svg>`;
const el = inlineSvg(scene, 'ww7')!;
const out = ser(el);
ok('it is shown', !!el && el.localName === 'svg');
ok('its ids get its own prefix', !!el.querySelector('#ww7_sky') && !!el.querySelector('#ww7_cloud') && !el.querySelector('#sky'));
ok('references follow the ids', el.querySelector('#ww7_sky')!.getAttribute('fill') === 'url(#ww7_sky_paint)' && el.querySelector('#ww7_tree_1')!.getAttribute('href') === '#ww7_tree', out.slice(0, 600));
ok('named parts carry data-part for CSS', el.querySelector('[data-part="cloud"]')?.id === 'ww7_cloud' && el.querySelector('[data-part="sky"]') !== null);
ok('definitions are not parts', el.querySelector('[data-part="sky-paint"]') === null && el.querySelector('[data-part="tree"]') === null);
ok('its own style sheets are gone (they would style the whole page)', !/<style/.test(out) && !/display:none/.test(out), out.slice(0, 300));
ok('scripts, handlers and outside links are gone', !/script|onclick|evil\.example/.test(out), out);
ok('its own animation stays', el.querySelector('animate') !== null);
ok('it fills its element, keeping how it fits', el.getAttribute('width') === '100%' && el.getAttribute('height') === '100%' && el.getAttribute('preserveAspectRatio') === 'xMidYMid slice');
// (as a CSS image a stored picture stretches to the size the CSS gives; inline it keeps its proportions, as contain does)
const plain = inlineSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 44" preserveAspectRatio="none"><rect width="180" height="44"/></svg>', 'ww9')!;
ok('a picture stored to stretch as a CSS image keeps its proportions inline', plain.getAttribute('width') === '100%' && !plain.hasAttribute('preserveAspectRatio'));
ok('it is hidden from screen readers and not focusable', el.getAttribute('aria-hidden') === 'true' && el.getAttribute('focusable') === 'false');
ok('two inline drawings never share ids', ser(inlineSvg(scene, 'ww8')!).includes('id="ww8_sky"'));
const sneaky = ser(inlineSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle id="own" r="2"/><use href="#site-logo"/><use href="#own"/><rect width="5" height="5" fill="url(#page-paint)"/><circle r="1"><animate attributeName="r" to="3" dur="1s" begin="page-button.click"/></circle></svg>', 'ww9')!);
ok('nothing in a drawing can reach the page’s own elements (use, url(#), an animation starting on them)', !sneaky.includes('site-logo') && !sneaky.includes('page-paint') && !sneaky.includes('page-button') && sneaky.includes('href="#ww9_own"'), sneaky);
// an animation that begins on a part's event names the part by its id: ids with hyphens and dots must still work
// (the browser reads a hyphen or a dot in such an id as a time offset or as the end of the id: 2026-12-24)
const timed = ser(inlineSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="sea-glass"><circle id="balloon.body" r="2" fill="#f00"><set attributeName="fill" to="#00f" begin="balloon.body.mouseover" end="balloon.body.mouseout"/><animate attributeName="r" to="3" dur="1s" begin="sea-glass.click; sea-glass.mouseover+0.5s"/></circle></g><circle id="sea_glass" r="1"/></svg>', 'ww5')!);
ok('ids with a hyphen or a dot get names of letters, digits and underscores, and the animations that begin on them follow', /begin="ww5_balloon_body\.mouseover"/.test(timed) && /end="ww5_balloon_body\.mouseout"/.test(timed) && /begin="ww5_sea_glass\.click; ww5_sea_glass\.mouseover\+0\.5s"/.test(timed) && /data-part="sea-glass"/.test(timed) && /data-part="balloon\.body"/.test(timed), timed);
ok('...and two ids that would get the same name stay two', (timed.match(/id="ww5_sea_glass(_2)?"/g) ?? []).length === 2 && /id="ww5_sea_glass_2"/.test(timed), timed);
ok('something that is not a drawing shows nothing', inlineSvg('<div>hi</div>', 'x') === null && inlineSvg('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'x') === null);

// the design's insert: only a stored picture's token, only in a div
const token = 'ww-asset-art:0123456789ab';
const ops = sanitizeOps([
  { op: 'insert', target: '.hero', position: 'afterbegin', tag: 'div', className: 'scene', svg: token },
  { op: 'insert', target: '.hero', position: 'afterbegin', tag: 'span', svg: token },
  { op: 'insert', target: '.hero', position: 'afterbegin', tag: 'div', svg: '<svg onload="x()"/>' },
  { op: 'insert', target: '.hero', position: 'afterbegin', tag: 'div', svg: 'data:image/svg+xml;base64,PHN2Zy8+' },
]);
ok('a div may show a stored drawing inline', ops.length === 1 && (ops[0] as any).svg === token && (ops[0] as any).className === 'scene', ops);

if (fails) process.exit(1);
