// How much of the design's background picture shows, as told to the AI (src/content/pictureShows.ts).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="panel" class="wide"></div></body></html>', { pretendToBeVisual: true });
const g = globalThis as any;
const w = dom.window as any;
g.window = w;
g.document = w.document;
g.getComputedStyle = (el: Element, pseudo?: string) => (pseudo ? { backgroundImage: 'none' } : w.getComputedStyle(el));
const panel = w.document.getElementById('panel');
/** The panel covers the left part of the window, up to this x. */
let edge = 0;
w.document.elementsFromPoint = (x: number) => [...(x < edge ? [panel] : []), w.document.body, w.document.documentElement];

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra) ?? '');
};

(async () => {
  const { pictureShows } = await import('../src/content/pictureShows');
  ok('nothing is said without a picture', pictureShows() === '');
  w.document.body.style.backgroundImage = 'url("data:image/png;base64,AA")';
  ok('a picture nothing covers shows in full', /about 100% of/.test(pictureShows()), pictureShows());
  edge = w.innerWidth;
  panel.style.backgroundColor = 'rgba(251, 243, 223, 0.93)';
  ok('a big panel: what it hides, and that it is the panel', /about 7% of/.test(pictureShows()) && pictureShows().includes("div#panel.wide (over 100% of the window, 93% opaque)"), pictureShows());
  edge = w.innerWidth / 2;
  ok('a panel over half of it', /about 54% of/.test(pictureShows()), pictureShows());
  panel.style.backgroundColor = 'transparent';
  ok('see-through hides nothing', /about 100% of/.test(pictureShows()) && !/hidden by/.test(pictureShows()));
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
