// The safety net reads a design's values with a trial stylesheet in place of its own. The trial must be gone afterwards:
// it once stayed on the page (Chrome's adoptedStyleSheets is a live list), so undo could not take Claude's changes away.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><h1>Hi</h1></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'Text', 'getComputedStyle']) g[k] = (dom.window as any)[k];
g.window = dom.window;

// Chrome's list: reading it always gives the SAME array object, and assigning replaces its contents
class FakeSheet {
  text = '';
  replaceSync(t: string) {
    this.text = t;
  }
}
g.CSSStyleSheet = FakeSheet;
const live: unknown[] = [];
Object.defineProperty(document, 'adoptedStyleSheets', {
  configurable: true,
  get: () => live,
  set: (v: unknown[]) => live.splice(0, live.length, ...v),
});

import { activate, withDesignCss } from '../src/content/apply';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const design = { id: 'd1', host: 'b.com', name: 'x', prompt: '', css: 'h1{color:red}', ops: [], enabled: true, createdAt: 1, updatedAt: 1 } as Design;
activate(design);
const own = (document.querySelector('style[data-whimsyweb="d1"]') as HTMLStyleElement).sheet!;
const theirs = new FakeSheet();
(document as any).adoptedStyleSheets = [theirs];

let during: unknown[] = [];
let ownOff = false;
const got = withDesignCss('d1', 'h1{color:blue}', () => {
  during = [...live];
  ownOff = own.disabled;
  return 'read';
});
ok('while reading: the trial sheet is in place and the design’s own is off', got === 'read' && during.length === 2 && (during[1] as FakeSheet).text.includes('blue') && ownOff);
ok('afterwards: the trial sheet is gone, the page’s own sheets stay', live.length === 1 && live[0] === theirs, live);
ok('…and the design’s own stylesheet is on again', own.disabled === false);

try {
  withDesignCss('d1', 'h1{color:green}', () => {
    throw new Error('boom');
  });
} catch {
  /* expected */
}
ok('a read that fails still leaves nothing behind', live.length === 1 && live[0] === theirs && own.disabled === false, live);
ok('a design not on this page: nothing is read or added', withDesignCss('nope', 'h1{}', () => 1) === null && live.length === 1);

// a design after it in the cascade (a page design over a site design) stays after the trial while values are read
const later = { ...design, id: 'd2', css: 'h1{color:green}' } as Design;
activate(later, 1);
const laterSheet = (document.querySelector('style[data-whimsyweb="d2"]') as HTMLStyleElement).sheet!;
let order: string[] = [];
let laterOff = false;
withDesignCss('d1', 'h1{color:blue}', () => {
  order = live.map((x) => (x === theirs ? 'theirs' : (x as FakeSheet).text.includes('green') ? 'later' : (x as FakeSheet).text.includes('blue') ? 'trial' : '?'));
  laterOff = laterSheet.disabled;
});
ok('the designs after it are read after the trial, as they come after the real one', order.join() === 'theirs,trial,later' && laterOff, order);
ok('…and are back as they were afterwards', live.length === 1 && live[0] === theirs && laterSheet.disabled === false && own.disabled === false, live);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
