// Loads the REAL content script (src/content/index.ts) in jsdom with a mocked chrome.storage.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><h1 id="h">Title</h1><p class="ad">ad</p></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
const w = dom.window as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'Text', 'MutationObserver', 'location', 'history', 'getComputedStyle']) g[k] = w[k];
g.window = w;

const mem: Record<string, any> = {};
mem.prefs = { contrastFix: true, borderFix: true };
let hidden = false;
Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => hidden });
const setHidden = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new w.Event('visibilitychange'));
};
w.Element.prototype.getBoundingClientRect = () => new w.DOMRect(0, 0, 120, 22);
const observed = new Map<Element, number>();
g.getComputedStyle = (el: Element, pseudo?: string) => {
  observed.set(el, (observed.get(el) ?? 0) + 1);
  return w.getComputedStyle(el, pseudo);
};
const listeners: ((c: any, area: string) => void)[] = [];
const changed = (c: any, area: string) => listeners.forEach((fn) => fn(c, area));
g.chrome = {
  runtime: { id: 'me', onMessage: { addListener() {} }, onConnect: { addListener() {} } },
  storage: {
    local: {
      get: async (k: any) => (k === null ? { ...mem } : { [k]: JSON.parse(JSON.stringify(mem[k] ?? null)) ?? undefined }),
    },
    onChanged: { addListener: (fn: any) => listeners.push(fn) },
  },
};

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const tick = () => new Promise((r) => setTimeout(r, 30));
async function until(check: () => boolean): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    if (check()) return true;
    await tick();
  }
  return false;
}
const styles = () => Array.from(document.querySelectorAll('style[data-whimsyweb]')).map((e) => ({ id: e.getAttribute('data-whimsyweb'), rank: e.getAttribute('data-ww-rank'), css: e.textContent }));
const set = async (key: string, val: any) => { mem[key] = val; changed({ [key]: {} }, 'local'); await tick(); };
const D = (id: string, host: string, scope: string, css: string, extra: any = {}): any => ({ id, host, scope, css, ops: [], name: id, prompt: '', enabled: true, createdAt: 1, updatedAt: 1, ...extra });

(async () => {
  await import('../src/content/index');
  await tick();
  ok('nothing applied initially', styles().length === 0);

  // a design left from the removed "all sites" (stored under "*") is never applied
  await set('site:*', [D('G', '*', 'global', 'h1{color:teal}')]);
  ok('an old all-sites design is not applied', !styles().some((s) => s.id === 'G'), styles());

  // layering order in the DOM: site (1) < page (2)
  await set('site:b.com', [
    D('P', 'b.com', 'page', 'h1{color:red}', { path: '/p' }),
    D('S', 'b.com', 'site', 'h1{color:blue}'),
  ]);
  const order = styles().map((s) => s.id);
  ok('stacking order bottom-to-top is site, page', order.join() === 'S,P', order);

  // a page design for a different page does not apply
  await set('site:b.com', [D('P2', 'b.com', 'page', 'h1{color:pink}', { path: '/other' }), D('S', 'b.com', 'site', 'h1{color:blue}')]);
  ok('page design for another path is not applied', !styles().some((s) => s.id === 'P2') && styles().some((s) => s.id === 'S'), styles().map((s) => s.id));

  // a site design that is switched off is removed
  await set('site:b.com', [D('S', 'b.com', 'site', 'h1{color:blue}', { enabled: false, updatedAt: 5 })]);
  ok('a design switched off is removed', !styles().some((s) => s.id === 'S'));

  const oldText = document.createElement('p');
  oldText.className = 'muted';
  oldText.textContent = 'Already on the page';
  document.body.append(oldText);
  document.body.style.backgroundColor = 'white';
  setHidden(true);
  observed.clear();
  await set('site:b.com', [D('R', 'b.com', 'site', '.muted{color:#aaa}', { updatedAt: 8 })]);
  ok('saved design CSS still mounts in a hidden tab', styles().some((s) => s.id === 'R'));
  await new Promise((resolve) => setTimeout(resolve, 400));
  ok('initial contrast work waits while the tab is hidden', !observed.has(oldText) && !oldText.hasAttribute('data-ww-fix'));
  setHidden(false);
  ok('the first full scan runs when the tab becomes visible', await until(() => oldText.hasAttribute('data-ww-fix')));
  const initialReads = observed.get(oldText);
  await new Promise((resolve) => setTimeout(resolve, 1600));
  ok('a settled page does not run a timer-driven second full scan', observed.get(oldText) === initialReads);

  setHidden(true);
  const newText = document.createElement('p');
  newText.className = 'muted';
  newText.textContent = 'Added while hidden';
  document.body.append(newText);
  await new Promise((resolve) => setTimeout(resolve, 400));
  ok('background mutations keep existing fixes and defer checks on new text', !observed.has(newText) && oldText.hasAttribute('data-ww-fix'));
  setHidden(false);
  ok('returning checks the new text without remeasuring the old text', await until(() => newText.hasAttribute('data-ww-fix')) && observed.get(oldText) === initialReads);
  const lateStylesheet = document.createElement('link');
  lateStylesheet.rel = 'stylesheet';
  document.head.append(lateStylesheet);
  lateStylesheet.dispatchEvent(new w.Event('load'));
  ok('a late page-wide stylesheet schedules a fresh full scan', await until(() => (observed.get(oldText) ?? 0) > (initialReads ?? 0)));

  // automatic corrections change text and lines, never a background (a saved one once spread over the whole of Twitch)
  await set('site:b.com', [D('N', 'b.com', 'site', 'body{background-color:#101828}.card{color:#eee}.double{border:2px solid #f0c060}', { updatedAt: 9 })]);
  const card = document.createElement('div');
  card.className = 'card double';
  card.style.backgroundColor = 'rgb(255, 255, 255)';
  card.innerHTML = '<div class="double"><span>Pale text on a white card</span></div>';
  document.body.append(card);
  const label = card.querySelector('span')!;
  ok('pale text on a white card is made readable', await until(() => label.hasAttribute('data-ww-fix')));
  ok('...and the card keeps its background', w.getComputedStyle(card).backgroundColor === 'rgb(255, 255, 255)');
  card.style.backgroundColor = 'rgb(0, 0, 0)';
  w.history.pushState({}, '', '/elsewhere');
  document.body.append(document.createElement('i'));
  ok('on another page, its text is measured again on what is behind it now', await until(() => !label.hasAttribute('data-ww-fix')));
  ok('a doubled border is drawn once', await until(() => card.firstElementChild!.hasAttribute('data-ww-nb')));
  card.style.backgroundColor = 'rgb(255, 255, 255)';
  card.click();
  ok('clicking something checks its text too', await until(() => label.hasAttribute('data-ww-fix')));
  w.history.pushState({}, '', '/p');
  document.body.append(document.createElement('i'));
  await new Promise((resolve) => setTimeout(resolve, 900));
  ok('checking again keeps the doubled border hidden', card.firstElementChild!.hasAttribute('data-ww-nb'));
  const ours = [...document.querySelectorAll('[id^="ww-"]')].map((e) => e.textContent).join('');
  ok('no automatic correction sets a background', !/background/.test(ours), ours);

  // the two settings are independent
  await set('prefs', { contrastFix: false, borderFix: true });
  await new Promise((resolve) => setTimeout(resolve, 900));
  const late = card.cloneNode(true) as Element;
  late.querySelectorAll('[data-ww-nb],[data-ww-fix]').forEach((e) => (e.removeAttribute('data-ww-nb'), e.removeAttribute('data-ww-fix')));
  document.body.append(late);
  ok('with text fixes off, a doubled border added later is still drawn once', await until(() => late.firstElementChild!.hasAttribute('data-ww-nb')));
  ok('...and text is left alone', !late.querySelector('[data-ww-fix]'));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
