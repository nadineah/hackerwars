// The Claude box (Edit Mode) and the chat read the same page: the box's "design" lookup finds the chat's design (its
// stylesheet on the page) and the element edits, and searching it finds a rule the chat wrote (jsdom).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="chips"><span class="chip">All</span></div></body></html>', { url: 'https://b.com/p', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLStyleElement', 'HTMLImageElement', 'SVGElement', 'Text', 'getComputedStyle', 'CSS', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight', 'devicePixelRatio']) if (!(k in g)) g[k] = (dom.window as any)[k];
g.window = dom.window;
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\$1') };
g.chrome = { storage: { local: { get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { sendMessage: async () => undefined, onMessage: { addListener: () => undefined } } };

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

(async () => {
  // the chat's design, applied on the page as the extension applies it
  const st = document.createElement('style');
  st.setAttribute('data-whimsyweb', 'd-chat');
  st.textContent = '#chips .chip { background: #ffd6e7; border-radius: 999px }\n#chips .chip:hover { background: #ffb3d1 }';
  document.head.append(st);
  const { pageLookup } = await import('../src/content/editor');
  const head = await pageLookup('design', {});
  ok('the box is told a design is applied', /Designs applied: d-chat/.test(head.text), head.text);
  const css = await pageLookup('design', { part: 'css' });
  ok('…and reads the chat\'s CSS', css.text.includes('#chips .chip:hover { background: #ffb3d1 }'), css.text);
  const found = await pageLookup('design', { search: 'chip:hover' });
  ok('…and finds the chat\'s rule by searching', found.text.includes('#ffb3d1') && !found.text.includes('border-radius: 999px'), found.text);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
