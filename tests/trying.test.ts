// Trying out a theme from the library, in the REAL content script: seen alone, and gone when the page is left.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><p>Hi</p></body></html>', { url: 'https://b.com/p', pretendToBeVisual: true });
const g = globalThis as any;
const w = dom.window as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'HTMLImageElement', 'Text', 'MutationObserver', 'location', 'history', 'getComputedStyle']) g[k] = w[k];
g.window = w;
const mem: Record<string, any> = { prefs: { contrastFix: false, borderFix: false } };
let hear: (msg: any, sender: any, answer: (r: any) => void) => void = () => undefined;
g.chrome = {
  runtime: { id: 'me', onMessage: { addListener: (fn: any) => (hear = fn) }, onConnect: { addListener() {} } },
  storage: { local: { get: async (k: any) => (Array.isArray(k) ? {} : { [k]: JSON.parse(JSON.stringify(mem[k] ?? null)) ?? undefined }) }, onChanged: { addListener() {} } },
};

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const settle = () => new Promise((r) => setTimeout(r, 60));
const css = () => [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
const bar = () => document.querySelectorAll('ww-act').length;
const design = (id: string, color: string, over: object = {}) => ({ id, host: 'b.com', scope: 'site', name: id, prompt: '', css: `p{color:${color}}`, ops: [], enabled: true, createdAt: 1, updatedAt: 1, ...over });
const community = { themeId: 't', versionId: 'v', version: 1, slug: 's', hash: 'h', creator: 'c', pathScope: { mode: 'all' }, displacedIds: [], origin: 'o', installedAt: 1 };
let n = 0;
const tryIt = async (over: object = {}, art: object = {}, id = `try${++n}`): Promise<any> => {
  let said: any;
  hear({ type: 'ww:try', design: design(id, '#010203', { community, ...over }), art, page: 'https://site.example/themes/s' }, { id: 'me' }, (r) => (said = r));
  await settle();
  return said;
};
const shows = () => css().includes('#010203');
const mine = () => css().includes('#090909');
/** The site changes its own address, as single-page sites do. */
const goes = async (to: string, byPerson: boolean) => {
  if (byPerson) document.dispatchEvent(new w.Event('click'));
  w.history.pushState({}, '', to);
  document.body.append(document.createElement('i'));
  await new Promise((r) => setTimeout(r, 900));
};

(async () => {
  mem['site:b.com'] = [design('mine', '#090909')];
  await import('../src/content/index');
  await settle();
  ok('(their own design is on)', mine() && bar() === 0);

  ok('a theme is shown by itself, with a bar saying so', (await tryIt()) === true && shows() && !mine() && bar() === 1, css());
  await goes('/p?tidied=1', false);
  ok('the site tidying up its address does not end it', shows() && bar() === 1);
  await goes('/other', true);
  ok('going to another page does, and their own design is back', !shows() && mine() && bar() === 0);

  await tryIt();
  w.dispatchEvent(new w.Event('popstate'));
  ok('(it is on again)', shows());
  w.history.back();
  await new Promise((r) => setTimeout(r, 900));
  ok('so does the Back button', !shows() && mine());

  await tryIt();
  w.dispatchEvent(new w.Event('pagehide'));
  ok('and leaving the site, even if the browser keeps the page', bar() === 0);
  await tryIt({}, {}, `try${n}`);
  ok('one that was ended stays ended', bar() === 0);

  ok('it is not shown on another website, or on a sign-in page', (await tryIt({ host: 'c.com' })) === false && (w.history.pushState({}, '', '/login'), await tryIt()) === false && bar() === 0);
  w.history.pushState({}, '', '/p');
  await tryIt({ css: 'p{color:#010203;background:url("ww-asset-art:0123456789ab")}' }, { 'ww-asset-art:0123456789ab': 'data:image/webp;base64,UklGRg==' });
  ok('its pictures come along', css().includes('data:image/webp;base64,UklGRg=='), css().slice(0, 200));
  hear({ type: 'ww:try', design: design('x', 'red', { community }), art: {}, page: '' }, { id: 'someone-else' }, () => ok('only the extension itself may ask', false));
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
