// Regression tests for what the second Codex review found (docs/engine/REPORT.md): permissions matched against each
// selector's own subject, animations held to the same rules, masking that refuses when it could not look everywhere,
// no ornament exception in custom CSS, route fragments, hiding only by a specific selector, the server's cost hold and
// settlement, and ledger writes that do not lose each other.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/app', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'SVGElement', 'Text', 'NodeFilter', 'DOMRect', 'getComputedStyle', 'location', 'requestAnimationFrame', 'MutationObserver']) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.innerWidth = 1280;
g.innerHeight = 800;
g.scrollY = 0;
g.devicePixelRatio = 1;
g.CSS = { escape: (s: string) => s };
const mem: Record<string, unknown> = {};
let slowSet = 0;
g.chrome = {
  storage: {
    local: {
      get: async (k: string) => ({ [k]: mem[k] === undefined ? undefined : JSON.parse(JSON.stringify(mem[k])) }),
      set: async (o: Record<string, unknown>) => {
        // (a write that takes a while: another one starting meanwhile must not be lost)
        await new Promise((r) => setTimeout(r, slowSet));
        Object.assign(mem, JSON.parse(JSON.stringify(o)));
      },
    },
    onChanged: { addListener: () => undefined },
  },
  runtime: { id: 'x' },
};
const rectOf = (el: Element) => {
  const b = (el.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
dom.window.Element.prototype.getBoundingClientRect = function () {
  return rectOf(this);
};

import { capabilitiesFor } from '../src/engine/scope';
import { checkBatch, groupName, type CheckContext } from '../src/engine/ops';
import { checkCss } from '../src/engine/cssPolicy';
import { DEFAULT_LIMITS } from '../src/engine/config';
import { answerEngine, pageAt } from '../src/content/engineCalls';
import { buildScene } from '../src/content/scene';
import { emptyCounters, LEDGER_KEY, saveLedger, type SessionLedger } from '../src/engine/ledger';
import { cleanGemini, cleanMessages, gemini, type Ai, type Out } from '../server/src/core/ai';
import { memoryStore } from './server-memory';
import type { Capabilities, SceneGroup } from '../src/engine/types';
import type { MaskAnswer } from '../src/engine/pageCalls';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const caps = (prompt: string, level = 2) => capabilitiesFor({ prompt, level, refinement: false });
const group = (id: string, kind: SceneGroup['kind'], selector: string, more: Partial<SceneGroup> = {}): SceneGroup => ({ id, kind, tag: 'div', selector, count: 1, box: [0, 0, 200, 60], free: ['::after', '::before'], ...more });

(async () => {
  // ---- 1. a permission for a named thing is matched against each selector's own subject
  {
    const hide = caps('Hide Shorts');
    const kept = (css: string) => checkCss(css, hide).css;
    ok('custom CSS cannot hide anything, however its selectors are written (round 2 found selector lists and :has() slipping past a name check; there is no name check to slip past any more)', kept('#shorts, #checkout { display: none; visibility: hidden }') === '' && kept('#shorts, [is-shorts] { visibility: hidden }') === '' && kept('body:has(#shorts) #checkout { visibility: hidden }') === '' && kept('#checkout:not(#shorts) { visibility: hidden }') === '' && kept(':where(#shorts) { opacity: 0 }') === '' && kept('ytd-reel-shelf-renderer { opacity: 0 }') === '');
    const move = caps('Move the sidebar to the right');
    ok('the same for layout', checkCss('aside.guide, #checkout { float: right }', move).css === '' && checkCss('#page aside.guide { float: right; width: 200px; margin-left: 40px }', move).css === '');

    // groups: an ancestor in the selector does not make a group the thing
    const groups = new Map<string, SceneGroup>([
      ['g1', group('g1', 'button', '#shorts-container button', { tag: 'button' })],
      ['g2', group('g2', 'card', 'ytd-reel-shelf-renderer', { tag: 'ytd-reel-shelf-renderer' })],
      ['g3', group('g3', 'link', 'nav a', { tag: 'a', label: 'Shorts' })],
      ['g4', group('g4', 'text', 'main p', { tag: 'p' })],
    ]);
    const ctx: CheckContext = { caps: hide, limits: DEFAULT_LIMITS, groups, assets: new Map(), decorations: new Set(), revision: 1 };
    ok('a group is called by its own tag, kind, label and the last part of its selector', groupName(groups.get('g1')!) === 'button button button ' && groupName(groups.get('g3')!).includes('Shorts'));
    const r = checkBatch({ hide: ['g1', 'g2', 'g3', 'g4'] }, ctx);
    ok('only the shelf is hidden: the others are found by a bare tag alone', r.batch.layout.map((o) => o.target).join() === 'g2', [r.batch.layout, r.problems.map((p) => p.why.slice(0, 50))]);
    ok('…and a group found only by a bare tag is never hidden by it (it may mean other things on other pages)', r.problems.some((p) => p.at.startsWith('layout[2]') && /only by its tag/.test(p.why)), r.problems);
  }

  // ---- 2. an animation's frames are held to the same rules
  {
    const forest = caps('enchanted forest', 3);
    const css = checkCss(`@keyframes vanish { to { visibility: hidden; opacity: 0; transform: translateX(-9999px); width: 0; display: none } }
@keyframes glow { from { box-shadow: 0 0 0 #0f0; color: #fff } to { box-shadow: 0 0 12px #0f0; opacity: 0.8 } }
@media (prefers-reduced-motion: no-preference) { @keyframes slide { 50% { margin-left: 400px; background-color: #123 } } }
#checkout { animation: vanish 1s forwards }
.card { animation: glow 3s infinite }`, forest).css;
    ok('frames may not hide, move or size anything, however the animation is used', !/visibility|translateX|width:0|display|margin-left/.test(css) && !/opacity:0[;}]/.test(css), css);
    ok('…an animation with nothing left is empty (it does nothing); looks may still be animated', css.includes('@keyframes vanish{}') && css.includes('box-shadow:0 0 12px #0f0') && css.includes('opacity:0.8') && css.includes('background-color:#123'), css);
    ok('…also when layout was asked for one named thing (frames are not bound to a selector)', !checkCss('@keyframes k { to { width: 0 } }', caps('Move the sidebar to the right')).css.includes('width'));
  }

  // ---- 4. no ornament exception in custom CSS: a ::before / ::after is the site's part like any other
  {
    const forest = caps('enchanted forest', 3);
    const css = checkCss(`.required::before { position: absolute; content: none; width: 0 }
.card::after { content: ""; position: absolute; inset: 0; width: 40px; height: 40px; background: #0a0; pointer-events: none; z-index: 2 }
.x::before { position: absolute; position: static; display: block; content: "SALE" }
.label::after { color: #0a0; background-color: #012 }`, forest).css;
    ok('a site\'s own pseudo-element cannot be emptied, moved or resized by dressing the rule up as an ornament', !css.includes('.required') && !/content|position|inset|width|z-index|pointer-events|display/.test(css), css);
    ok('…its look can still be changed', css.includes('.card::after{background:#0a0}') && css.includes('.label::after{color:#0a0;background-color:#012}'), css);
  }

  // ---- 3. masking refuses when it could not look everywhere
  {
    const state = { original: false, contrastOn: true, synced: async () => undefined };
    // frames four deep, each from the same site
    document.body.innerHTML = '<iframe id="f1" data-b="0,0,600,400"></iframe>';
    let doc = (document.getElementById('f1') as HTMLIFrameElement).contentDocument!;
    for (let i = 0; i < 3; i++) {
      doc.body.innerHTML = '<iframe></iframe>';
      doc = (doc.querySelector('iframe') as HTMLIFrameElement).contentDocument!;
    }
    doc.body.innerHTML = '<input type="password">';
    const deep = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    ok('frames nested deeper than is looked into: no screenshot (a field down there could not be seen or blanked)', /too large or too deeply nested/.test(deep.sensitive ?? '') && !document.getElementById('ww-privacy-mask'), deep);
    // more shadow roots than are walked
    document.body.innerHTML = Array.from({ length: 3020 }, (_v, i) => `<div class="h" id="h${i}"></div>`).join('');
    for (const h of document.querySelectorAll('.h')) h.attachShadow({ mode: 'open' }).innerHTML = '<span></span>';
    const many = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    ok('more shadow roots than are walked: no screenshot', /too large or too deeply nested/.test(many.sensitive ?? ''), many);
    document.body.innerHTML = '<div id="one"></div>';
    document.getElementById('one')!.attachShadow({ mode: 'open' }).innerHTML = '<input>';
    const fine = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    ok('a page looked at completely is photographed as before', fine.sensitive === null && !!document.getElementById('ww-privacy-mask'));
    await answerEngine({ call: 'mask', on: false }, state);
  }

  // ---- 5. a route in the fragment is part of the address
  {
    dom.reconfigure({ url: 'https://site.test/app#/inbox' });
    const inbox = pageAt();
    dom.reconfigure({ url: 'https://site.test/app#/settings/billing' });
    ok('a hash route is part of where the page is (a session does not follow it)', inbox === '/app#/inbox' && pageAt() === '/app#/settings/billing' && inbox !== pageAt());
    dom.reconfigure({ url: 'https://site.test/app#section-2' });
    const anchor = pageAt();
    dom.reconfigure({ url: 'https://site.test/app#!/video/3' });
    ok('…a fragment that only names a place on the page is not; a hashbang route is', anchor === '/app' && pageAt() === '/app#!/video/3');
    dom.reconfigure({ url: 'https://site.test/app' });
  }

  // ---- 8. a page with a great many distinct groups is looked up a bounded number of times
  {
    document.body.innerHTML = Array.from({ length: 900 }, (_v, i) => `<p class="para kind${i}" data-b="20,${40 + i * 30},600,24" style="font-size:14px">t</p>`).join('');
    const real = document.querySelectorAll.bind(document);
    let lookups = 0;
    (document as any).querySelectorAll = (s: string) => (lookups++, real(s));
    const scene = buildScene({ max: 60 });
    (document as any).querySelectorAll = real;
    ok('the scene of a page with hundreds of distinct selectors makes a bounded number of whole-page lookups, and says more exists', lookups <= 260 && scene.groups.length <= 60 && scene.truncated === true, [lookups, scene.groups.length]);
  }

  // ---- built-in review: the server's hold counts every string a provider reads, whatever it is called
  {
    const big = 'x'.repeat(400_000);
    const small = cleanGemini({ model: 'gemini-3.8-flash', body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { maxOutputTokens: 100 } } }).worst;
    const hidden = cleanGemini({ model: 'gemini-3.8-flash', body: { contents: [{ role: 'user', parts: [{ functionResponse: { name: 'x', response: { data: big } } }, { functionCall: { name: 'x', args: { data: big } } }] }], generationConfig: { maxOutputTokens: 100 } } }).worst;
    const picture = cleanGemini({ model: 'gemini-3.8-flash', body: { contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: big } }] }], generationConfig: { maxOutputTokens: 100 } } }).worst;
    ok('text in a field called "data" (a tool argument or result) is counted in the hold', hidden > small * 100 && hidden >= (800_000 / 2.5) * 0.75, [small, hidden]);
    ok('…only the bytes of a checked picture are counted as a picture', picture < hidden / 50, [picture, hidden]);
    const claude = (content: unknown[]) => cleanMessages({ model: 'claude-haiku-5-5', max_tokens: 100, messages: [{ role: 'user', content }] }).worst;
    ok('…the same on the Claude route', claude([{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: 'x' }], data: big }]) > claude([{ type: 'text', text: 'hi' }]) * 100 && claude([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: big } }]) < claude([{ type: 'text', text: big }]) / 50);
  }

  // ---- 7. an answer Google gave is paid for even when handing it over fails
  {
    const store = memoryStore();
    await store.change('u1', (a) => void (a.topup = 1_000_000));
    const ai: Ai = { store, keys: { anthropic: 'a', openai: 'o', gemini: 'KEY' }, fetch: (async () => new Response(JSON.stringify({ candidates: [], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 } }))) as unknown as typeof fetch, now: () => Date.UTC(2026, 11, 10), newId: () => `id${Math.random()}`, warn: () => undefined };
    const gone: Out = { head() {}, write() { throw new Error('the connection closed'); }, end() {} };
    await gemini(ai, 'u1', { model: 'gemini-3.8-flash', body: { contents: [{ role: 'user', parts: [{ text: 'hello' }] }], generationConfig: { maxOutputTokens: 500 } } }, gone, new AbortController().signal).catch(() => undefined);
    const spent = 1_000_000 - (await store.change('u1', (a) => a.topup));
    ok('the person went away as the answer was handed over: what Google reported is still charged', spent === Math.ceil(1000 * 0.75 + 200 * 3.75), spent);
  }

  // ---- 10. two sessions ending together both keep their record
  {
    const ledger = (session: string): SessionLedger => ({ session, startedAt: 1, endedAt: 2, outcome: 'done', pipeline: 'engine', designer: { provider: 'mock', model: 'm' }, reviewer: { provider: 'off', model: '' }, level: 1, firstPreviewMs: null, requests: [], counters: emptyCounters() });
    slowSet = 15;
    await Promise.all([saveLedger(ledger('a')), saveLedger(ledger('b')), saveLedger(ledger('c'))]);
    slowSet = 0;
    ok('ledger writes started together are all kept', (mem[LEDGER_KEY] as SessionLedger[]).map((l) => l.session).sort().join() === 'a,b,c', mem[LEDGER_KEY]);
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
