// A design's script as it is given to Chrome (src/shared/script.ts wrapped): where it starts and where it does not
// (the same pages as its design's look: an installed theme never on a sign-in, security or payment page, nor outside
// the pages it declares), that it starts once, and that the stop event takes it away. Run in a pretend page (jsdom).
import { JSDOM } from 'jsdom';
import { approve, running, scriptHash, scriptState, stopEvent, withCode, wrapped } from '../src/shared/script';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const CODE = "document.documentElement.setAttribute('data-ran', String(Number(document.documentElement.getAttribute('data-ran') || 0) + 1));\nwhimsy.onStop(() => document.documentElement.setAttribute('data-stopped', '1'));";
const base = { id: 'aaaaaaaa-0000-4000-8000-000000000001', host: 'shop.example', name: 'x', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: 1 } as unknown as Design;
/** Runs the wrapped script on a pretend page at `path`; says how often the script itself started. */
const ranAt = (d: Design, path: string, times = 1): { ran: number; win: JSDOM['window'] } => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: `https://shop.example${path}`, runScripts: 'outside-only' });
  for (let i = 0; i < times; i++) dom.window.eval(wrapped(d, CODE, 'h1'));
  return { ran: Number(dom.window.document.documentElement.getAttribute('data-ran') || 0), win: dom.window };
};

(async () => {
  // ---- one's own designs
  const site = { ...base, scope: 'site' } as Design;
  const page = { ...base, scope: 'page', path: '/cart' } as Design;
  ok('one\'s own whole-site design: its script starts on every page of the site', ranAt(site, '/').ran === 1 && ranAt(site, '/anything/at/all').ran === 1);
  ok('one\'s own page-only design: only on its page (a trailing slash or a query is the same page)', ranAt(page, '/cart').ran === 1 && ranAt(page, '/cart/').ran === 1 && ranAt(page, '/cart?x=1').ran === 1 && ranAt(page, '/cart/items').ran === 0 && ranAt(page, '/').ran === 0);

  // ---- installed themes: the pages they declare, never a sign-in, security or payment page
  const shared = (pathScope: unknown) => ({ ...base, scope: 'site', community: { themeId: 't', versionId: 'v', version: 1, slug: 's', hash: 'h', creator: 'c', pathScope, displacedIds: [], origin: 'https://webwhimsy.com', installedAt: 1 } }) as unknown as Design;
  const all = shared({ mode: 'all' });
  ok('an installed theme for the whole site: everywhere but sign-in, security and payment pages', ranAt(all, '/').ran === 1 && ranAt(all, '/wiki/Candle').ran === 1 && ['/login', '/account/security', '/checkout/step-2', '/en/Sign-In', '/users/password/reset', '/billing'].every((p) => ranAt(all, p).ran === 0), ['/login', '/account/security', '/checkout/step-2', '/en/Sign-In', '/users/password/reset', '/billing'].map((p) => ranAt(all, p).ran));
  const prefix = shared({ mode: 'prefix', paths: ['/wiki'] });
  ok('...for some pages and below: there, and nowhere else', ranAt(prefix, '/wiki').ran === 1 && ranAt(prefix, '/wiki/Candle').ran === 1 && ranAt(prefix, '/wikipedia').ran === 0 && ranAt(prefix, '/').ran === 0 && ranAt(prefix, '/wiki/login').ran === 0);
  const exact = shared({ mode: 'exact', paths: ['/feed/'] });
  ok('...for exact pages: only those', ranAt(exact, '/feed').ran === 1 && ranAt(exact, '/feed/new').ran === 0);

  // ---- once, and stopped
  const twice = ranAt(site, '/', 2);
  ok('started twice on one page, it runs once', twice.ran === 1);
  twice.win.document.dispatchEvent(new twice.win.Event(stopEvent(site.id)));
  ok('the stop event runs what it registered for stopping, and takes its mark away', twice.win.document.documentElement.getAttribute('data-stopped') === '1' && !Object.keys(twice.win.document.documentElement.dataset).some((k) => k.startsWith('wwScript')));
  twice.win.eval(wrapped(site, CODE, 'h1'));
  ok('after a stop it can be started again', Number(twice.win.document.documentElement.getAttribute('data-ran')) === 2);

  // ---- approval follows the exact text, and where it runs
  const h = await scriptHash('a');
  ok('the fingerprint is of the exact text, and of where it runs', h.length === 64 && h !== (await scriptHash('a ')) && h !== (await scriptHash('a', true)));
  const s0 = withCode(undefined, 'a', 'does a')!;
  const d0 = { ...site, script: s0 } as Design;
  ok('a new script waits; nothing of it runs', (await scriptState(d0)) === 'waiting' && (await running(d0)) === null);
  const d1 = { ...site, script: approve(s0, h) } as Design;
  ok('approved: it runs', (await scriptState(d1)) === 'on' && (await running(d1))?.hash === h);
  const d2 = { ...site, script: withCode(d1.script, 'b', 'does b')! } as Design;
  ok('changed: it waits again, and the earlier approval is kept for going back', (await scriptState(d2)) === 'waiting' && (await running(d2)) === null && d2.script!.approved!.includes(h));
  ok('...so the earlier text runs again without asking', (await scriptState({ ...site, script: withCode(d2.script, 'a', 'does a')! } as Design)) === 'on');
  ok('the same text asked to run inside the site\'s own code is another approval', (await scriptState({ ...site, script: withCode(d1.script, 'a', 'does a', true)! } as Design)) === 'waiting');
  ok('switched off, or its design off: nothing runs', (await running({ ...d1, script: { ...d1.script!, off: true } } as Design)) === null && (await running({ ...d1, enabled: false } as Design)) === null && (await scriptState({ ...d1, script: { ...d1.script!, off: true } } as Design)) === 'off');
  ok('an empty text is no script', withCode(d1.script, '   ', 'x') === undefined);

  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
