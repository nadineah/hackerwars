// Edit Mode closing ends Whimsy Web's clicking and typing on the page (typing stops and is taken back, the frame and
// title mark go, a permission box still open closes), a menu that only gained aria-expanded on the click is closed
// again, and the resize handles keep the opposite edge in place (jsdom).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head><title>Shop</title></head><body><input id="q" type="search"><div id="cb" role="combobox">Sort</div><button id="menu" aria-expanded="false">More</button></body></html>', { url: 'https://b.com/p', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLStyleElement', 'HTMLImageElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLDetailsElement', 'SVGElement', 'Text', 'Event', 'MouseEvent', 'KeyboardEvent', 'InputEvent', 'FocusEvent', 'getComputedStyle', 'CSS', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'scrollX', 'scrollY', 'location']) if (!(k in g)) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.PointerEvent ??= (dom.window as any).PointerEvent ?? class extends (dom.window as any).MouseEvent {};
(dom.window as any).Element.prototype.scrollIntoView = () => undefined;
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
// the site is allowed (or not: the person is asked)
let act: Record<string, unknown> = { sites: ['b.com'] };
g.chrome = { storage: { local: { get: async () => ({ act }), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { sendMessage: async () => undefined, onMessage: { addListener: () => undefined } } };

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
const fakePort = () => ({ onMessage: { addListener: () => undefined }, onDisconnect: { addListener: () => undefined }, postMessage: () => undefined, disconnect: () => undefined }) as unknown as chrome.runtime.Port;

(async () => {
  const { pageLookup, resizeBox, startEditor, stopEditor } = await import('../src/content/editor');

  // a control without aria-expanded that gains it on the click (and has no aria-haspopup) is closed again
  const cb = document.getElementById('cb')!;
  cb.addEventListener('click', () => cb.setAttribute('aria-expanded', cb.getAttribute('aria-expanded') === 'true' ? 'false' : 'true'));
  const clicked = await pageLookup('interact', { action: 'click', selector: '#cb' });
  ok('the combobox is clicked open', cb.getAttribute('aria-expanded') === 'true', clicked.text);
  await pageLookup('interact', { action: 'leave' });
  ok('leaving closes it again', cb.getAttribute('aria-expanded') === 'false', cb.getAttribute('aria-expanded'));
  await pageLookup('interactDone', {});

  // Edit Mode closes while Whimsy Web is typing
  const q = document.getElementById('q') as HTMLInputElement;
  startEditor(fakePort());
  const typing = pageLookup('interact', { action: 'type', selector: '#q', text: 'a long search phrase' });
  await wait(90);
  ok('it is typing, with the tab marked', q.value.length > 0 && document.title.startsWith('✦ '), { v: q.value, t: document.title });
  stopEditor();
  ok('what it typed is taken back', q.value === '', q.value);
  ok('the tab title is as it was', document.title === 'Shop', document.title);
  const said = await typing;
  ok('the typing stops', q.value === '' && /Stopped/.test(said.text), { v: q.value, said: said.text });

  // a menu it opened goes back when Edit Mode closes
  const menu = document.getElementById('menu')!;
  menu.addEventListener('click', () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') === 'true' ? 'false' : 'true'));
  startEditor(fakePort());
  await pageLookup('interact', { action: 'click', selector: '#menu' });
  ok('the menu is open', menu.getAttribute('aria-expanded') === 'true');
  stopEditor();
  ok('closing Edit Mode closes it', menu.getAttribute('aria-expanded') === 'false', menu.getAttribute('aria-expanded'));

  // a permission box still open when Edit Mode closes: closed, and the old request cannot act on it
  act = {};
  startEditor(fakePort());
  const asking = pageLookup('interact', { action: 'click', selector: '#menu' });
  await wait(20);
  stopEditor();
  const answer = await Promise.race([asking, wait(500).then(() => ({ text: 'still open' }))]);
  ok('the permission box closes and nothing is clicked', /request ended/.test(answer.text) && menu.getAttribute('aria-expanded') === 'false', answer.text);
  ok('no Whimsy Web marks are left on the page', !document.querySelector('[data-ww-part="trying"]') && !document.querySelector('ww-editor'));

  // resizing: the edge opposite the handle stays where it was
  const box = { w: 100, h: 50, tx: 10, ty: 20 };
  const w = resizeBox('w', box, 150, 0);
  ok('a left handle dragged past the minimum: 8px wide, the right edge stays', w.w === 8 && w.tx + w.w === box.tx + box.w, w);
  const n = resizeBox('n', box, 0, -30);
  ok('a top handle: taller, the bottom edge stays', n.h === 80 && n.ty + n.h === box.ty + box.h, n);
  const nw = resizeBox('nw', box, 20, 5, 2);
  ok('a picture from its top-left corner keeps its proportions and its bottom-right corner', nw.w === 80 && nw.h === 40 && nw.tx + nw.w === 110 && nw.ty + nw.h === 70, nw);
  const se = resizeBox('se', box, 30, 10);
  ok('a bottom-right handle does not move it', se.w === 130 && se.h === 60 && se.tx === 10 && se.ty === 20, se);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
