// Regression tests for what the first Codex review found (docs/engine/REPORT.md): structural permissions bound to what
// was asked for, CSS variables, ornament rules, a session bound to its page, masking in frames and shadow roots, painted
// pictures in the budget, costs that are assumed rather than reported, and the server's Gemini settlement.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/watch?v=1', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'SVGElement', 'Text', 'NodeFilter', 'DOMRect', 'getComputedStyle', 'location', 'requestAnimationFrame', 'MutationObserver', 'DOMParser', 'XMLSerializer']) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.innerWidth = 1280;
g.innerHeight = 800;
g.scrollY = 0;
g.devicePixelRatio = 1;
g.CSS = { escape: (s: string) => s };
g.chrome = { storage: { local: { get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { id: 'x' } };
const rectOf = (el: Element) => {
  const b = (el.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
dom.window.Element.prototype.getBoundingClientRect = function () {
  return rectOf(this);
};

import { capabilitiesFor, classOf, namesTarget } from '../src/engine/scope';
import { checkBatch, type CheckContext } from '../src/engine/ops';
import { checkCss } from '../src/engine/cssPolicy';
import { DEFAULT_CONFIG, DEFAULT_LIMITS } from '../src/engine/config';
import { answerEngine } from '../src/content/engineCalls';
import { drafted, endDraft } from '../src/content/drafting';
import { runSession, SessionEnded, PAINT_WORST_USD, type Host } from '../src/engine/orchestrator';
import { scriptedDesigner } from '../src/engine/providers/mock';
import { totalsOf } from '../src/engine/ledger';
import { ProviderError, type Designer } from '../src/engine/providers/types';
import { gemini, type Ai, type Out } from '../server/src/core/ai';
import { memoryStore } from './server-memory';
import type { Capabilities, Scene, SceneGroup } from '../src/engine/types';
import type { DraftAnswer, MaskAnswer } from '../src/engine/pageCalls';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};
const caps = (prompt: string, level = 2, refinement = false) => capabilitiesFor({ prompt, level, refinement });
const group = (id: string, kind: SceneGroup['kind'], selector: string, more: Partial<SceneGroup> = {}): SceneGroup => ({ id, kind, tag: 'div', selector, count: 1, box: [0, 0, 200, 60], free: ['::after', '::before'], ...more });
const groups = new Map<string, SceneGroup>([
  ['g1', group('g1', 'sidebar', 'aside.guide', { tag: 'aside' })],
  ['g2', group('g2', 'card', 'ytd-rich-shelf-renderer', { tag: 'ytd-rich-shelf-renderer', label: 'Shorts' })],
  ['g3', group('g3', 'card', 'div.video-card', { count: 24 })],
  ['g4', group('g4', 'header', '#masthead', { tag: 'header' })],
  ['g5', group('g5', 'button', 'button.subscribe', { tag: 'button' })],
]);
const ctx = (c: Capabilities): CheckContext => ({ caps: c, limits: DEFAULT_LIMITS, groups, assets: new Map(), decorations: new Set(), revision: 1 });

(async () => {
  // ---- 1. structural permissions are for what was named, and a "don't" grants nothing
  {
    const hide = caps('Hide Shorts');
    ok('"hide Shorts" allows hiding (not layout), and says what was named', hide.hide && !hide.layout && hide.hideTargets?.join() === 'shorts', hide);
    const r = checkBatch({ layout: [{ do: 'hide', target: 'g2' }, { do: 'hide', target: 'g3' }, { do: 'hide', target: 'g5' }, { do: 'hide', target: 'g4' }, { do: 'resize', target: 'g3', width: '50%' }] }, ctx(hide));
    ok('…what it names guides, it does not fence: other parts can be hidden when the request needs it; a header only when the person named it; and hiding is not layout', r.batch.layout.map((o) => o.target).join() === 'g2,g3,g5' && r.problems.length === 2 && r.problems.every((p) => p.code === 'not_allowed') && /own words/.test(r.problems[0].why) && /did not ask for layout/.test(r.problems[1].why), r);
    const viaStyle = checkBatch({ styles: [{ target: 'g3', css: { display: 'none', opacity: '0' } }, { target: 'g2', css: { display: 'none', visibility: 'hidden' } }] }, ctx(hide));
    ok('…never by a style: hiding and layout values are refused there, whatever was asked', viaStyle.batch.styles.length === 0 && viaStyle.problems.every((p) => /layout tools/.test(p.why)), viaStyle);
    const css = checkCss('.video-card{visibility:hidden}[is-shorts]{visibility:hidden}ytd-rich-shelf-renderer[is-shorts]{opacity:0}#masthead{opacity:0}', hide).css;
    ok('…nor by custom CSS, however the selector is written', css === '', css);

    const move = caps('Move the sidebar to the right and make it narrower');
    ok('"move the sidebar" allows layout, and says what was named', move.layout && move.layoutTargets?.includes('sidebar') && !move.hide, move);
    const m = checkBatch({ styles: [{ target: 'g1', css: { float: 'right', width: '180px' } }], layout: [{ do: 'resize', target: 'g1', width: '180px' }, { do: 'resize', target: 'g3', width: '50%' }, { do: 'hide', target: 'g3' }] }, ctx(move));
    ok('…free-form layout CSS is refused even then; the resize tool does it, also on a part the request did not name; hiding was not asked for', m.batch.styles.length === 0 && m.batch.layout.map((o) => `${o.do} ${o.target}`).join() === 'resize g1,resize g3' && m.problems.length === 3, m);
    ok('…custom CSS the same', checkCss('aside.guide{order:2}.video-card{margin:40px}#secondary{width:300px}', move).css === '');
    ok('a part goes by other names on real sites (a sidebar may be an aside, a guide, a drawer)', namesTarget('navigation nav nav.guide', ['sidebar']) && namesTarget('other div div#secondary', ['recommendations']) && !namesTarget('card div div.video-card', ['sidebar']));
    const general = caps('A more compact layout with two columns');
    ok('a layout request that names nothing in particular is general', general.layout && !general.layoutTargets && checkBatch({ layout: [{ do: 'arrange', target: 'g3', as: 'grid', columns: 2 }] }, ctx(general)).batch.layout.length === 1, general);

    for (const said of ['Make it cozy but do not hide the navigation', "Forest theme, don't move anything", 'Pink theme. Never remove the sidebar.', 'Make it dark without hiding the comments', 'no need to rearrange the layout, just colours']) {
      const c = caps(said);
      ok(`what was said NOT to be done grants nothing: "${said}"`, !c.hide && !c.layout, c);
    }
    const mixed = caps("Hide the Shorts shelf but don't hide the sidebar");
    ok('a request and a "don\'t" in one sentence: only the request counts', mixed.hide && mixed.hideTargets?.includes('shorts') && !mixed.hideTargets.includes('sidebar'), mixed);
    const kept = checkBatch({ layout: [{ do: 'hide', target: 'g1' }, { do: 'hide', target: 'g2' }] }, ctx(mixed));
    ok('…and what the person said to leave alone is left alone, whatever else may be hidden', mixed.keep?.join() === 'sidebar' && kept.batch.layout.map((o) => o.target).join() === 'g2' && /left as it is/.test(kept.problems[0].why), [mixed, kept]);
  }

  // ---- 2. a site's own CSS variables are not a side door
  {
    ok('a variable holding a colour or a gradient is a look (a font list no longer: any value that is wrong where the variable is used changes that, see review 3)', classOf('--card-bg', '#102030') === 'style' && classOf('--accent', 'rgb(1 2 3 / 50%)') === 'style' && classOf('--hero', 'linear-gradient(#000, #111)') === 'style' && classOf('--font', '"Inter", sans-serif') === 'layout' && classOf('--ww-popup-bg', '#111') === 'style');
    ok('a variable holding a size, a keyword or a number could move or hide things: treated as that', classOf('--sidebar-width', '0px') === 'hide' && classOf('--sidebar-width', '72px') === 'layout' && classOf('--display', 'none') === 'hide' && classOf('--z', '9999') === 'layout' && classOf('--pe', 'auto') === 'layout' && classOf('--cols', '2') === 'layout');
    const forest = caps('enchanted forest', 3);
    const css = checkCss(':root{--sidebar-width:0px;--card-bg:#102030;--ww-popup-bg:#102030}.guide{--guide-display:none;--tint:#0a0}', forest).css;
    ok('custom CSS: colour variables stay; ones that could move or hide are taken out', css.includes('--card-bg:#102030') && css.includes('--ww-popup-bg') && css.includes('--tint:#0a0') && !css.includes('--sidebar-width') && !css.includes('--guide-display'), css);
    ok('…and the same in a style operation', JSON.stringify(checkBatch({ styles: [{ target: 'g1', css: { '--sidebar-width': '0', '--bg': '#123456' } }] }, ctx(forest)).batch.styles[0].css) === '{"--bg":"#123456"}');
  }

  // ---- 9. (round 1 made an exception for ornament-like ::before / ::after rules; round 2 removed it: see engine-review2)

  // ---- 10. a refinement that asks for decoration gets it
  {
    ok('"decorate it with ornaments" on an existing design allows decoration', caps('decorate it with ornaments', 2, true).decorate && caps('add some artwork to the header', 2, true).decorate && caps('more illustrations please', 2, true).decorate);
    ok('…a refinement that asks for none still gets none', !caps('make the headings bigger', 2, true).decorate && !caps('darker cards', 2, true).decorate);
  }

  // ---- 3. a session is bound to the document and address it began on
  {
    let synced = 0;
    const state = { original: false, contrastOn: true, synced: async () => void synced++ };
    document.body.innerHTML = '<header id="masthead" data-b="0,0,1280,56"><a href="/" data-b="10,10,80,30">Home</a></header><main data-b="0,56,1280,2000"><h2 data-b="20,80,300,30">Title</h2></main>';
    const scene = (await answerEngine({ call: 'scene' }, state)) as Scene;
    ok('the scene says which document it was read from, and at which address', typeof scene.doc === 'string' && scene.doc.length === 16 && scene.at === '/watch?v=1', [scene.doc, scene.at]);
    const bind = { doc: scene.doc!, at: scene.at! };
    const design: Design = { id: 'D1', host: 'site.test', name: 'Draft', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: Date.now() };
    const quality = { decorations: [], styled: [], layoutAllowed: false, contrastOn: true };
    ok('a call bound to this document is answered', ((await answerEngine({ call: 'ping', bind }, state)) as { ok: boolean }).ok && ((await answerEngine({ call: 'draft', design, session: 's1', ttlMs: 30_000, quality, bind }, state)) as DraftAnswer).ok && drafted()?.id === 'D1');
    // the site goes to another video without loading anew
    dom.reconfigure({ url: 'https://site.test/watch?v=2' });
    const moved = (await answerEngine({ call: 'draft', design, session: 's1', ttlMs: 30_000, quality, bind }, state)) as DraftAnswer;
    ok('after the address changed (same site, no reload), the session is told the page is gone and gets nothing', moved.ok === false && moved.gone === true && !moved.scene);
    ok('…and the draft it had there is taken off', drafted() === null);
    ok('…the scene, a screenshot mask and a ping are refused the same way', ((await answerEngine({ call: 'scene', bind }, state)) as { gone?: boolean }).gone === true && ((await answerEngine({ call: 'mask', on: true, bind }, state)) as { gone?: boolean }).gone === true && ((await answerEngine({ call: 'ping', bind }, state)) as { gone?: boolean }).gone === true);
    dom.reconfigure({ url: 'https://site.test/watch?v=1' });
    ok('a call bound to another load of the page (a reload) is refused', ((await answerEngine({ call: 'ping', bind: { doc: 'another-load-0001', at: '/watch?v=1' } }, state)) as { gone?: boolean }).gone === true);
    endDraft();

    // the orchestrator ends at once, with nothing to save
    const base: Scene = { revision: 1, host: 'site.test', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 2000, dpr: 1 }, tone: 'light', palette: [], groups: [group('', 'header', '#masthead', { tag: 'header' })], protected: [] };
    let previews = 0;
    const host: Host = {
      scene: async () => base,
      baseline: async () => undefined,
      preview: async () => {
        if (++previews >= 2) throw new SessionEnded('The page changed.');
        return { ok: true, scene: base, report: { revision: 2, checked: 1, passed: 1, fixed: 0, issues: [], untested: [], truncated: false } };
      },
      sandbox: async () => ({ ok: false, error: 'x' }),
      picture: async () => ({ ok: false }),
      storeArt: async () => 'ww-asset-art:000000000001',
      artSvg: async () => null,
      lookup: async () => '',
      screenshot: async () => ({ ok: false, why: 'x' }),
      groupsAt: async () => [],
      progress: () => undefined,
    };
    const d = scriptedDesigner((_r, step) => ({ calls: [['execute_design', { doing: 'x', ops: { styles: [{ target: 'g1', css: { color: `#00000${step}` } }] } }]] }));
    let ended: unknown;
    await runSession({ session: 's', prompt: 'a theme', history: [], images: [], host: 'site.test', path: '/', scope: 'site', level: 2, refinement: false, caps: caps('a theme'), config: { ...DEFAULT_CONFIG, enabled: true }, designer: d, model: 'mock-designer', paint: false, signal: new AbortController().signal }, host).catch((e) => (ended = e));
    ok('when the page is gone mid-session, the session ends at once (it is not handed to the model as a tool error)', ended instanceof SessionEnded && d.steps === 2);
  }

  // ---- 4. screenshots: fields in shadow roots and frames
  {
    const state = { original: false, contrastOn: true, synced: async () => undefined };
    document.body.innerHTML = '<div id="host" data-b="0,0,400,200"></div><input id="plain" data-b="0,300,200,30">';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<input id="inner" data-b="10,10,200,30"><div id="deep" data-b="0,60,300,60"></div>';
    const deep = shadow.getElementById('deep')!.attachShadow({ mode: 'open' });
    deep.innerHTML = '<textarea data-b="0,60,200,40"></textarea>';
    const m1 = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    ok('what is typed is blanked in the document and in every open shadow root, however deep', m1.sensitive === null && !!document.getElementById('ww-privacy-mask') && shadow.querySelectorAll('style').length === 1 && deep.querySelectorAll('style').length === 1);
    await answerEngine({ call: 'mask', on: false }, state);
    ok('…and every one of them is taken off again', !document.getElementById('ww-privacy-mask') && shadow.querySelectorAll('style').length === 0 && deep.querySelectorAll('style').length === 0);
    deep.innerHTML = '<input type="password" data-b="0,60,200,30">';
    ok('a password field inside a shadow root: no screenshot', /password/.test(((await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer).sensitive ?? ''));
    deep.innerHTML = '';

    // a frame from this same site is looked into; one from another site cannot be, so it is not drawn while the
    // screenshot is taken (first it was a reason to take none: real sites showed that this switched the reviewer off
    // wherever there is an advert)
    document.body.insertAdjacentHTML('beforeend', '<iframe id="same" data-b="0,400,400,200"></iframe>');
    const same = document.getElementById('same') as HTMLIFrameElement;
    same.contentDocument!.body.innerHTML = '<input id="framed">';
    const m2 = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    ok('a field in a frame from the same site is blanked too, and that frame stays drawn', m2.sensitive === null && same.contentDocument!.querySelectorAll('style').length === 1 && same.hasAttribute('data-ww-seen'), m2);
    await answerEngine({ call: 'mask', on: false }, state);
    same.contentDocument!.body.innerHTML = '<input autocomplete="cc-number">';
    (same.contentDocument!.querySelector('input') as any).getBoundingClientRect = () => new dom.window.DOMRect(0, 420, 200, 30);
    ok('a card field in a same-site frame: no screenshot', /card/.test(((await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer).sensitive ?? ''));
    same.remove();
    // (the page marked the frame as looked-through itself: that counts for nothing)
    document.body.insertAdjacentHTML('beforeend', '<iframe id="other" data-ww-seen="" data-b="0,400,400,200"></iframe><input id="typed" value="my words" data-b="0,620,200,30" style="color: black !important">');
    Object.defineProperty(document.getElementById('other'), 'contentDocument', { get: () => null });
    const m3 = (await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer;
    const maskCss = document.getElementById('ww-privacy-mask')?.textContent ?? '';
    ok('content from another site in a frame cannot be looked into: the frame is not drawn for the screenshot (every frame that was not looked through is hidden, also one that arrives late)', m3.sensitive === null && /iframe:not\(\[data-ww-seen="[0-9a-f]{16}"\]\),frame:not\(\[data-ww-seen="[0-9a-f]{16}"\]\),embed,object\{visibility:hidden!important\}/.test(maskCss) && !document.getElementById('other')!.hasAttribute('data-ww-seen'), [m3, maskCss.slice(-140)]);
    const other = document.getElementById('other') as HTMLElement;
    const typed = document.getElementById('typed') as HTMLInputElement;
    ok('…hidden on the frame itself too, and what is typed is blanked on the field itself: a rule of the page, however strong, cannot overrule either', other.style.getPropertyValue('visibility') === 'hidden' && other.style.getPropertyPriority('visibility') === 'important' && typed.style.getPropertyValue('-webkit-text-fill-color') === 'transparent' && typed.style.getPropertyPriority('color') === 'important' && typed.style.getPropertyValue('color') === 'transparent', [other.getAttribute('style'), typed.getAttribute('style')]);
    const asked = (token: unknown) => answerEngine({ call: 'masked', token } as any, state) as Promise<{ ok: boolean }>;
    ok('after the screenshot the page is asked again: all still blank, so the picture may be used; a wrong token gets no', (await asked(m3.token)).ok === true && (await asked('0000000000000000')).ok === false && (await asked(undefined)).ok === false);
    document.body.insertAdjacentHTML('beforeend', '<input id="late" value="typed late" data-b="0,660,200,30">');
    ok('a field that appeared while the screenshot was taken: the picture is thrown away', (await asked(m3.token)).ok === false);
    document.getElementById('late')!.remove();
    typed.style.setProperty('-webkit-text-fill-color', 'black', 'important');
    ok('a field the page made readable again meanwhile: thrown away', (await asked(m3.token)).ok === false);
    typed.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
    document.body.insertAdjacentHTML('beforeend', '<iframe id="late-frame" data-b="0,700,300,100"></iframe>');
    const lateFrame = (await asked(m3.token)).ok;
    document.getElementById('late-frame')!.setAttribute('data-ww-seen', m3.token!);
    ok('a frame that appeared meanwhile, or one that copied the mark of a looked-through frame: thrown away', lateFrame === false && (await asked(m3.token)).ok === false);
    document.getElementById('late-frame')!.remove();
    ok('…and with those gone it is fine again', (await asked(m3.token)).ok === true);
    await answerEngine({ call: 'mask', on: false }, state);
    ok('…and afterwards nothing of it is left on the page: the field has its own style back, the frame none', !document.getElementById('ww-privacy-mask') && !document.querySelector('[data-ww-seen]') && typed.style.getPropertyValue('color') === 'black' && typed.style.getPropertyPriority('color') === 'important' && !typed.style.getPropertyValue('-webkit-text-fill-color') && !other.hasAttribute('style'), [typed.getAttribute('style'), other.getAttribute('style')]);
    ok('a mask that was taken off (it wore off, or the screenshot took too long) vouches for nothing', (await asked(m3.token)).ok === false);
    typed.remove();
    document.getElementById('other')!.setAttribute('data-b', '0,400,60,10');
    ok('…a sliver of a frame (a tracking pixel) does not stop one', ((await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer).sensitive === null);
    await answerEngine({ call: 'mask', on: false }, state);
    document.getElementById('other')!.setAttribute('data-b', '0,2000,400,200');
    ok('…nor one that is not in the window', ((await answerEngine({ call: 'mask', on: true }, state)) as MaskAnswer).sensitive === null);
    await answerEngine({ call: 'mask', on: false }, state);
  }

  // ---- 6, 7, 12. painted pictures are in the budget; unknown costs are counted at their worst and shown
  {
    const base: Scene = { revision: 1, host: 'site.test', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 2000, dpr: 1 }, tone: 'light', palette: [], groups: [group('', 'header', '#masthead', { tag: 'header' })], protected: [] };
    let paints = 0;
    const host: Host = {
      scene: async () => base,
      baseline: async () => undefined,
      preview: async () => ({ ok: true, scene: base, report: { revision: 2, checked: 1, passed: 1, fixed: 0, issues: [], untested: [], truncated: false } }),
      sandbox: async () => ({ ok: false, error: 'x' }),
      picture: async () => ({ ok: false }),
      storeArt: async () => 'ww-asset-art:000000000001',
      artSvg: async () => null,
      lookup: async () => '',
      screenshot: async () => ({ ok: false, why: 'x' }),
      groupsAt: async () => [],
      paint: async () => ({ ok: true, token: `ww-asset-art:${String(++paints).padStart(12, '0')}`, w: 1024, h: 1024 }),
      progress: () => undefined,
    };
    const session = (designer: Designer, usd: number, model = 'mock-designer') => runSession({ session: 's', prompt: 'a painted theme', history: [], images: [], host: 'site.test', path: '/', scope: 'site', level: 2, refinement: false, caps: caps('a painted theme'), config: { ...DEFAULT_CONFIG, enabled: true, limits: { ...DEFAULT_LIMITS, maxSessionUsd: usd } }, designer, model, paint: true, signal: new AbortController().signal }, host);
    const painter = () => scriptedDesigner((_r, step) => (step < 6 ? { calls: [['paint_picture', { prompt: 'a fox' }]] } : { calls: [['finish', { reply: 'ok' }]] }));
    const rich = await session(painter(), 5);
    ok('painted pictures are counted in the session: a request each, at the most one costs', rich.ledger.requests.filter((r) => r.role === 'image').length === 3 && rich.ledger.requests.filter((r) => r.role === 'image').every((r) => r.usd === PAINT_WORST_USD && r.assumed === true) && paints === 3, rich.ledger.requests.filter((r) => r.role === 'image'));
    ok('…and at most three in one request, however often they are asked for', paints === 3);
    ok('…their cost is in the total, marked as uncertain', Math.abs(totalsOf(rich.ledger.requests).usd - 3 * PAINT_WORST_USD) < 1e-9 && totalsOf(rich.ledger.requests).uncertain === 3);
    paints = 0;
    const poor = await session(painter(), PAINT_WORST_USD * 1.25);
    ok('a budget with room for one painted picture gets one, not three', paints === 1, [paints, poor.outcome]);

    // a provider that reports no usage: the request is not free
    const silent: Designer = { provider: 'mock', turn: async (req) => ({ ...(await scriptedDesigner(() => ({ calls: [['finish', { reply: 'ok' }]] })).turn(req)), usage: { input: 0, cachedInput: null, cacheWrite: null, output: 0, thoughts: null, missing: true as const } }) };
    const s = await session(silent, 5, 'gemini-3.8-flash');
    ok('an answer that says nothing about its use is counted at the most it could have cost, and marked', s.ledger.requests[0].usage === null && s.ledger.requests[0].assumed === true && (s.ledger.requests[0].usd ?? 0) > 0 && totalsOf(s.ledger.requests).uncertain === 1, s.ledger.requests[0]);
    // a request that broke off: the same; one the provider refused outright: nothing
    let n = 0;
    const broken: Designer = { provider: 'mock', turn: async (req) => (++n === 1 ? Promise.reject(new ProviderError('connection lost', 'busy', 0)) : n === 2 ? Promise.reject(new ProviderError('slow down', 'rate', 429)) : scriptedDesigner(() => ({ calls: [['finish', { reply: 'ok' }]] })).turn(req)) };
    const b = await session(broken, 5, 'gemini-3.8-flash');
    ok('a request that broke off is shown at its worst case; one the provider refused is shown at nothing', b.ledger.requests[0].assumed === true && (b.ledger.requests[0].usd ?? 0) > 0 && b.ledger.requests[1].usd === null && b.ledger.requests[1].assumed === undefined, b.ledger.requests.map((r) => [r.status, r.usd, r.assumed]));
  }

  // ---- 8. the server: an answer from Google that cannot be read, or says nothing of its use, is not free
  {
    const request = { model: 'gemini-3.8-flash', body: { contents: [{ role: 'user', parts: [{ text: 'hello' }] }], generationConfig: { maxOutputTokens: 1000 } } };
    const out = (): Out & { status: number; text: string } => ({ status: 0, text: '', head(s) { this.status = s; }, write(c) { this.text += String(c); }, end() {} });
    const run = async (reply: () => Response) => {
      const store = memoryStore();
      await store.change('u1', (a) => void (a.topup = 1_000_000));
      const ai: Ai = { store, keys: { anthropic: 'a', openai: 'o', gemini: 'KEY' }, fetch: (async () => reply()) as unknown as typeof fetch, now: () => Date.UTC(2026, 11, 10), newId: () => `id${Math.random()}`, warn: () => undefined };
      const o = out();
      await gemini(ai, 'u1', request, o, new AbortController().signal).catch(() => undefined);
      return { spent: 1_000_000 - (await store.change('u1', (a) => a.topup)), o };
    };
    const good = await run(() => new Response(JSON.stringify({ candidates: [], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } })));
    const silent = await run(() => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] })));
    const garbled = await run(() => new Response('{"candidates": [', { status: 200 }));
    const refused = await run(() => new Response('{"error":{"message":"bad"}}', { status: 400 }));
    ok('an answer with its use reported is charged for that use', good.spent === Math.ceil(100 * 0.75 + 10 * 3.75), good.spent);
    ok('an answer that does not say what it used is charged at the most it could have cost', silent.spent > good.spent && silent.spent >= 1000 * 3.75, silent.spent);
    ok('an answer that broke off while it was read is charged the same way (Google made and billed the request)', garbled.spent === silent.spent, garbled.spent);
    ok('a request Google refused costs nothing', refused.spent === 0 && refused.o.status === 400);
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
