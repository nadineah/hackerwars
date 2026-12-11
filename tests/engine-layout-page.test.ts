// The layout tools on the page (jsdom): what the scene says about containers, the editor's own edit layer making and
// unmaking a move, the draft shown and taken off through the page's engine calls, and each of the page's checks for a
// layout tool. jsdom lays nothing out, so each test element says where it is (data-b).
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://site.test/home', pretendToBeVisual: true });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLImageElement', 'SVGElement', 'Text', 'NodeFilter', 'DOMRect', 'getComputedStyle', 'location', 'requestAnimationFrame', 'MutationObserver']) g[k] = (dom.window as any)[k];
g.window = dom.window;
g.innerWidth = 1280;
g.innerHeight = 800;
g.scrollY = 0;
g.devicePixelRatio = 1;
g.CSS = { escape: (s: string) => s.replace(/[^\w-]/g, '\\$&') };
g.chrome = { storage: { local: { get: async () => ({}), set: async () => undefined }, onChanged: { addListener: () => undefined } }, runtime: { id: 'x' } };
const rectOf = (el: Element) => {
  const b = (el.getAttribute('data-b') ?? '').split(',').map(Number);
  return b.length === 4 ? new dom.window.DOMRect(b[0], b[1], b[2], b[3]) : new dom.window.DOMRect(0, 0, 0, 0);
};
dom.window.Element.prototype.getBoundingClientRect = function () {
  return rectOf(this);
};
(dom.window.Element.prototype as any).getClientRects = function () {
  return rectOf(this).width ? [rectOf(this)] : [];
};
(document as any).elementFromPoint = (x: number, y: number) => {
  let hit: Element | null = null;
  for (const el of document.body.querySelectorAll('*')) {
    const r = rectOf(el);
    if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && (el as HTMLElement).style.pointerEvents !== 'none') hit = el;
  }
  return hit;
};
(document as any).elementsFromPoint = (x: number, y: number) => {
  const out: Element[] = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = rectOf(el);
    if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) out.unshift(el);
  }
  return [...out, document.body, document.documentElement];
};
Object.defineProperty(document.documentElement, 'scrollWidth', { get: () => Number(document.body.getAttribute('data-sw') ?? 1280), configurable: true });
Object.defineProperty(document.documentElement, 'scrollHeight', { get: () => 3000, configurable: true });

import { buildScene, flowOf } from '../src/content/scene';
import { captureBaseline, runQuality, type QualityInput } from '../src/content/quality';
import { withDraft } from '../src/content/drafting';
import { answerEngine } from '../src/content/engineCalls';
import { setAppliedEdits } from '../src/content/editLayer';
import { sceneText } from '../src/engine/prompt';
import { checkBatch, type CheckContext } from '../src/engine/ops';
import { applyBatch, compileDraft, emptyDraft, PAGE_REF, refOf, type DraftState } from '../src/engine/draft';
import { capabilitiesFor } from '../src/engine/scope';
import { DEFAULT_LIMITS } from '../src/engine/config';
import { MOVE_ATTR } from '../src/shared/edits';
import type { Design } from '../src/shared/types';
import type { DraftAnswer } from '../src/engine/pageCalls';
import type { Scene, SceneGroup } from '../src/engine/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};
const settle = () => new Promise((r) => setTimeout(r, 0));

const cards = Array.from({ length: 6 }, (_v, i) => `<div class="card" data-b="${280 + (i % 3) * 320},${220 + Math.floor(i / 3) * 240},300,220" style="background-color: rgb(255,255,255)"><h3 data-b="${290 + (i % 3) * 320},${230 + Math.floor(i / 3) * 240},260,20">Video ${i}</h3><a href="/v${i}" class="watch" data-b="${290 + (i % 3) * 320},${400 + Math.floor(i / 3) * 240},80,24">Watch</a></div>`).join('');
const PAGE = `
<header id="masthead" data-b="0,0,1280,56" style="background-color: rgb(255,255,255)"><a href="/" class="logo" data-b="16,12,90,32">Tube</a><button id="count" data-b="1180,8,80,40">Clicked 0</button></header>
<div id="page" data-b="0,56,1280,2000" style="display: flex; background-color: rgb(250,250,250)">
  <aside class="guide" data-b="0,56,240,744" style="background-color: rgb(255,255,255)"><a href="/home" class="guide-item" data-b="8,64,224,40">Home</a><a href="/subs" class="guide-item" data-b="8,104,224,40">Subscriptions</a></aside>
  <main class="content" data-b="240,56,1040,2000" style="display: grid; background-color: rgb(250,250,250)">
    <div class="promo" data-b="280,80,960,120" style="background-color: rgb(255,240,200)"><span class="promo-text" data-b="290,90,300,20">Try Premium</span></div>
    ${cards}
  </main>
</div>
<footer class="site-footer" data-b="0,2056,1280,120" style="background-color: rgb(240,240,240)"><a href="/about" class="about" data-b="16,2070,80,20">About</a></footer>`;

const named = (s: Scene): Scene => {
  const groups = s.groups.map((x, i) => ({ ...x, id: `g${i + 1}` }));
  const id = new Map(groups.map((x) => [x.selector, x.id]));
  return { ...s, groups: groups.map((x) => ({ ...x, within: x.within ? id.get(x.within) : undefined })) };
};
const by = (s: Scene, selector: string) => s.groups.find((x) => x.selector === selector)!;
const design = (edits: Design['edits'], updatedAt = Date.now()): Design => ({ id: 'D', host: 'site.test', scope: 'page', path: '/home', name: 'd', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt, edits } as Design);

(async () => {
  document.body.innerHTML = PAGE;
  const aside = document.querySelector('aside.guide')!;
  const main = document.querySelector('main')!;
  const promo = document.querySelector('div.promo')!;
  const pageEl = document.getElementById('page')!;

  // ---- the scene says what the layout tools need to know
  const raw = buildScene({ max: 60 });
  const scene = named(raw);
  {
    ok('each group names the listed group it lies in (by selector on the page; by g-number for the designer)', by(raw, 'aside.guide').within === '#page' && by(raw, 'div.card').within === 'main.content' && by(raw, 'main.content').within === '#page' && by(raw, 'div.promo').within === 'main.content' && by(raw, '#masthead').within === undefined && by(scene, 'aside.guide').within === by(scene, '#page').id, raw.groups.map((x) => [x.selector, x.within]));
    ok('…how its container lays it out, and how it lays out its own parts', by(raw, 'aside.guide').inFlow === 'row' && by(raw, 'div.card').inFlow === 'grid' && by(raw, 'main.content').flow === 'grid' && by(raw, '#page').flow === 'row' && by(raw, '#masthead').inFlow === 'block' && by(raw, 'aside.guide').flow === undefined, raw.groups.map((x) => [x.selector, x.inFlow, x.flow]));
    const text = sceneText(scene);
    ok('…and the designer reads it in the group\'s line', new RegExp(`sidebar <aside>.* in:${by(scene, '#page').id}\\(row\\)`).test(text) && /main <main>.* lays:grid/.test(text) && new RegExp(`card x6 <div>.* in:${by(scene, 'main.content').id}\\(grid\\)`).test(text), text);
    const cs = (display: string, flexDirection = '') => ({ display, flexDirection }) as CSSStyleDeclaration;
    ok('flow of a container: row, column, grid, block, inline', flowOf(cs('flex')) === 'row' && flowOf(cs('inline-flex', 'column-reverse')) === 'column' && flowOf(cs('grid')) === 'grid' && flowOf(cs('block')) === 'block' && flowOf(cs('inline-block')) === 'inline' && flowOf(cs('table')) === 'other');
  }

  // ---- from the tools to the page: the real checks, the real draft, the editor's real edit layer
  const groups = new Map(scene.groups.map((x) => [x.id, x]));
  const id = (selector: string) => by(scene, selector).id;
  const resolve = (t: string) => (t === 'page' ? PAGE_REF : groups.has(t) ? refOf(groups.get(t) as SceneGroup) : null);
  const caps = capabilitiesFor({ prompt: 'Move the sidebar after the main area, lay the cards out in two columns, and hide the promo', level: 2, refinement: false });
  const build = (state: DraftState, layout: unknown[]): DraftState => {
    const ctx: CheckContext = { caps, limits: DEFAULT_LIMITS, groups, assets: new Map(), decorations: new Set(), revision: scene.revision, hidden: new Set(state.hidden.map((h) => h.selector)), moved: new Set((state.moves ?? []).map((m) => m.ref.selector)), laidOut: new Set((state.layout ?? []).map((l) => l.ref.selector)) };
    const checked = checkBatch({ layout }, ctx);
    if (checked.problems.length) throw new Error(JSON.stringify(checked.problems));
    return applyBatch(state, checked.batch, resolve, new Map()).state;
  };
  const qualityOf = (s: DraftState): QualityInput => ({ decorations: [], styled: [], layoutAllowed: true, contrastOn: false, layout: [...s.hidden.map((h) => ({ selector: h.selector, tools: ['hide'], hidden: true })), ...(s.layout ?? []).map((l) => ({ selector: l.ref.selector, tools: l.tools, ...(/px$/.test(l.css.width ?? '') ? { size: { w: parseFloat(l.css.width) } } : {}) })), ...(s.moves ?? []).map((m) => ({ selector: m.ref.selector, tools: ['move'], move: { to: m.to.selector, position: m.position } }))] });

  // the page as the content script keeps it: what shows is the saved designs, with a draft in place of its saved self
  let saved: Design[] = [];
  const state = { original: false, contrastOn: false, synced: async () => void setAppliedEdits(withDraft(saved)) };
  await answerEngine({ call: 'baseline', selectors: ['aside.guide', 'main.content', 'div.promo', '#masthead', '#page', 'div.card'] }, state);

  const s1 = build(emptyDraft(), [{ do: 'move', target: id('aside.guide'), to: id('main.content'), position: 'after' }, { do: 'arrange', target: id('main.content'), as: 'grid', columns: 2, gap: '16px' }, { do: 'hide', target: id('div.promo') }, { do: 'resize', target: id('aside.guide'), width: '240px' }]);
  const compiled = compileDraft(s1);
  {
    ok('before: the sidebar comes before the main area', aside.nextElementSibling === main && !aside.hasAttribute(MOVE_ATTR));
    const a = (await answerEngine({ call: 'draft', session: 's1', ttlMs: 20_000, design: design(compiled.edits), quality: qualityOf(s1) }, state)) as DraftAnswer;
    ok('the draft is shown through the editor\'s own edit layer: the sidebar ITSELF now sits after the main area (the same node), marked as moved', a.ok && main.nextElementSibling === aside && aside.parentElement === pageEl && aside.getAttribute(MOVE_ATTR) === compiled.edits.find((e) => e.move)!.id && document.querySelectorAll('aside.guide').length === 1, [a.why, aside.previousElementSibling?.tagName]);
    ok('…the parts the tools styled carry their edit\'s mark (their declarations are in the edit layer\'s stylesheet)', main.hasAttribute('data-ww-e') && promo.hasAttribute('data-ww-e') && /display:\s*none/.test(document.getElementById('ww-edits-style')?.textContent ?? '') && /grid-template-columns:\s*repeat\(2/.test(document.getElementById('ww-edits-style')?.textContent ?? ''), document.getElementById('ww-edits-style')?.textContent?.slice(0, 600));
    // jsdom applies no stylesheet to layout: say what the page would now measure
    (promo as HTMLElement).style.display = 'none';
    const report = runQuality(qualityOf(s1), captureBaseline([]));
    ok('the page\'s checks pass every tool: the move is in place, the promo no longer shows, the sidebar has the size asked for', !report.issues.some((i) => ['layout-failed', 'collapsed', 'offscreen', 'obstruction', 'overflow'].includes(i.kind)) && report.untested.some((u) => /other window widths/.test(u)), report.issues);
    ok('…and the answer to the draft carried the scene and the checks', !!a.scene && !!a.report);

    // taken off again: the session is stopped (or the batch rolled back)
    await answerEngine({ call: 'end', session: 's1' }, state);
    await settle();
    (promo as HTMLElement).style.display = '';
    ok('ending the draft puts the sidebar back where it came from and takes every mark off: the page is as the site made it', aside.nextElementSibling === main && pageEl.firstElementChild === aside && !aside.hasAttribute(MOVE_ATTR) && !main.hasAttribute('data-ww-e') && !promo.hasAttribute('data-ww-e'), [aside.nextElementSibling?.tagName, main.getAttribute('data-ww-e')]);

    // saved (the one commit at the end of a session), then undone by a later reset
    saved = [design(compiled.edits, 10)];
    await state.synced();
    ok('the saved design shows the same way, from storage alone', main.nextElementSibling === aside && aside.hasAttribute(MOVE_ATTR));
    const s2 = build(s1, [{ do: 'reset', target: id('aside.guide') }, { do: 'show', target: id('div.promo') }]);
    saved = [design(compileDraft(s2).edits, 20)];
    await state.synced();
    ok('reset: the move edit is gone from the design, and the element goes home', aside.nextElementSibling === main && !aside.hasAttribute(MOVE_ATTR) && !compileDraft(s2).edits.some((e) => e.move || e.css.display === 'none') && main.hasAttribute('data-ww-e'));
    saved = [];
    await state.synced();
  }

  // ---- move: first and last inside a container, and what cannot be done
  {
    const inside = build(emptyDraft(), [{ do: 'move', target: id('div.promo'), to: id('aside.guide'), position: 'last' }]);
    saved = [design(compileDraft(inside).edits, 30)];
    await state.synced();
    ok('move "last": the promo is now the sidebar\'s last child', aside.lastElementChild === promo && promo.hasAttribute(MOVE_ATTR));
    const first = build(emptyDraft(), [{ do: 'move', target: id('div.promo'), to: id('#page'), position: 'first' }]);
    saved = [design(compileDraft(first).edits, 40)];
    await state.synced();
    ok('…replaced by a move "first" into the page wrapper: it goes there (one move per element)', pageEl.firstElementChild === promo && compileDraft(first).edits.filter((e) => e.move).length === 1);
    saved = [];
    await state.synced();
    ok('…and home again when the design is gone', main.firstElementChild === promo && !promo.hasAttribute(MOVE_ATTR));

    // into its own inside: the edit layer does not make such a move, and the check says so
    const bad = { ...emptyDraft(), moves: [{ ref: refOf(by(scene, '#page')), to: refOf(by(scene, 'main.content')), position: 'first' as const }] };
    saved = [design(compileDraft(bad).edits, 50)];
    await state.synced();
    const report = runQuality(qualityOf(bad), captureBaseline([]));
    ok('a move the page cannot make (into the part itself) is left undone, and the check reports it as failed with what to do', main.parentElement === pageEl && !pageEl.hasAttribute(MOVE_ATTR) && report.issues.some((i) => i.kind === 'layout-failed' && i.target === '#page' && /move was not made/.test(i.details) && /reorder it or arrange/.test(i.suggestion ?? '')), report.issues);
    saved = [];
    await state.synced();
  }

  // ---- each check, with the page saying what it measures
  {
    const base = captureBaseline(['aside.guide', 'main.content', 'div.promo']);
    const q = (layout: QualityInput['layout']): QualityInput => ({ decorations: [], styled: [], layoutAllowed: true, contrastOn: false, layout });
    const kinds = (layout: QualityInput['layout']) => runQuality(q(layout), base).issues.map((i) => `${i.kind}:${i.severity}:${i.target}`);

    ok('hide that did not take (the site shows it all the same) is reported', kinds([{ selector: 'div.promo', tools: ['hide'], hidden: true }]).includes('layout-failed:medium:div.promo'));
    (promo as HTMLElement).style.display = 'none';
    ok('…and passes when it took', !kinds([{ selector: 'div.promo', tools: ['hide'], hidden: true }]).some((k) => k.startsWith('layout-failed')));
    (promo as HTMLElement).style.display = '';

    const was = aside.getAttribute('data-b')!;
    aside.setAttribute('data-b', '0,56,0,0');
    ok('a part a tool left with no size: collapsed, high (the batch is rolled back)', kinds([{ selector: 'aside.guide', tools: ['resize'] }]).includes('collapsed:high:aside.guide'));
    aside.setAttribute('data-b', '-600,56,240,744');
    ok('a part shifted out of the page: offscreen, high', kinds([{ selector: 'aside.guide', tools: ['shift'] }]).includes('offscreen:high:aside.guide'));
    aside.setAttribute('data-b', '0,56,240,744');
    ok('a size that was asked for and not given is reported with both numbers (low: the container decides)', (() => { const r = runQuality(q([{ selector: 'aside.guide', tools: ['resize'], size: { w: 400 } }]), base).issues.find((i) => i.kind === 'layout-failed'); return !!r && r.severity === 'low' && /400px wide; it is 240x744/.test(r.details); })());
    ok('…and passes when it is about right', !kinds([{ selector: 'aside.guide', tools: ['resize'], size: { w: 236 } }]).some((k) => k.startsWith('layout-failed')));
    aside.setAttribute('data-b', was);

    (pageEl as HTMLElement).style.display = 'contents';
    pageEl.setAttribute('data-b', '0,0,0,0');
    ok('a dissolved wrapper has no box of its own: that is not "collapsed"', !kinds([{ selector: '#page', tools: ['ungroup'] }]).some((k) => k.startsWith('collapsed')));
    (pageEl as HTMLElement).style.display = 'flex';
    pageEl.setAttribute('data-b', '0,56,1280,2000');

    ok('a part that is not on this page is said so, low', kinds([{ selector: 'div.not-here', tools: ['resize'] }]).includes('missing-target:low:div.not-here'));

    // the page as a whole
    const links = [...document.querySelectorAll<HTMLElement>('a,button')];
    ok('the fixture has controls in the window to lose', base.reachable.length >= 6, base.reachable);
    for (const l of links.slice(2)) l.style.pointerEvents = 'none';
    for (const l of links.slice(2)) l.setAttribute('data-keep', l.getAttribute('data-b')!), l.setAttribute('data-b', '0,0,0,0');
    ok('most of the window\'s controls gone after a layout change: said, medium (a focus mode may mean it)', kinds([{ selector: 'main.content', tools: ['arrange'] }]).some((k) => k === 'collapsed:medium:page'), kinds([{ selector: 'main.content', tools: ['arrange'] }]));
    for (const l of links.slice(0, 2)) l.setAttribute('data-keep', l.getAttribute('data-b')!), l.setAttribute('data-b', '0,0,0,0');
    ok('…none left at all: high (rolled back)', kinds([{ selector: 'main.content', tools: ['arrange'] }]).includes('collapsed:high:page'));
    for (const l of links) l.setAttribute('data-b', l.getAttribute('data-keep')!), (l.style.pointerEvents = '');
    ok('…and with no layout tools in the design none of this is looked at', runQuality({ decorations: [], styled: [], layoutAllowed: false, contrastOn: false }, base).issues.every((i) => !['collapsed', 'offscreen', 'layout-failed'].includes(i.kind)));

    // a control covered after a move, and a page that scrolls sideways after a resize: the existing checks
    const cover = document.createElement('div');
    cover.setAttribute('data-b', '1170,0,110,56');
    document.body.append(cover);
    ok('a control something now lies over: obstruction, high', runQuality(q([{ selector: 'main.content', tools: ['shift'] }]), base).issues.some((i) => i.kind === 'obstruction' && i.severity === 'high'));
    cover.remove();

    // (Codex, review 3) a control that is no longer there to be reached at all, and members of a group that collapsed
    {
      const count = document.getElementById('count')!;
      const where = count.getAttribute('data-b')!;
      const gone = (layout: QualityInput['layout']) => runQuality(q(layout), base).issues.filter((i) => i.kind === 'obstruction' && /\(gone\)/.test(i.target));
      count.setAttribute('data-b', '0,0,0,0');
      ok('a control that could be reached and now has no size is found, though it is no longer among the controls in the window', gone([{ selector: 'main.content', tools: ['clip'] }]).length === 1 && gone([{ selector: 'main.content', tools: ['clip'] }])[0].severity === 'high', runQuality(q([{ selector: 'main.content', tools: ['clip'] }]), base).issues);
      ok('…not when it lies inside a part the design hides on purpose, and not for a design that changes no structure', gone([{ selector: '#masthead', tools: ['hide'], hidden: true }]).length === 0 && gone([]).length === 0);
      count.setAttribute('data-b', '1180,5000,80,40');
      ok('…and one that only moved down the page is still reached by scrolling: no fault', gone([{ selector: 'main.content', tools: ['clip'] }]).length === 0);
      count.setAttribute('data-b', where);

      const baseCards = captureBaseline(['div.card']);
      const second = document.querySelectorAll('div.card')[1];
      const was = second.getAttribute('data-b')!;
      second.setAttribute('data-b', '0,0,0,0');
      const found = runQuality(q([{ selector: 'div.card', tools: ['item'] }]), baseCards).issues.find((i) => i.kind === 'collapsed');
      ok('a member of a group that collapsed is found, though the first member is fine', !!found && found.severity === 'high' && /1 of its 6/.test(found.details), found);
      second.setAttribute('data-b', was);
      ok('…and with all of them showing there is nothing to report', !runQuality(q([{ selector: 'div.card', tools: ['item'] }]), baseCards).issues.some((i) => i.kind === 'collapsed'));
    }
    document.body.setAttribute('data-sw', '1900');
    ok('a page that now scrolls sideways: overflow, high', runQuality(q([{ selector: 'main.content', tools: ['resize'] }]), base).issues.some((i) => i.kind === 'overflow' && i.severity === 'high'));
    document.body.removeAttribute('data-sw');
    const shifted = main.getAttribute('data-b')!;
    main.setAttribute('data-b', '0,56,1040,2000');
    const shift = (layoutAllowed: boolean) => runQuality({ decorations: [], styled: [], layoutAllowed, contrastOn: false }, base).issues.find((i) => i.kind === 'layout-shift');
    ok('parts that moved: a fault when the design changes no structure, a note when it does', shift(false)?.severity === 'high' && shift(true)?.severity === 'low');
    main.setAttribute('data-b', shifted);
  }

  // ---- found on real sites (GitHub, YouTube, BBC News, Wikipedia)
  {
    // a site keeps a hidden twin of a part first in the document: it says nothing about the layout
    document.body.innerHTML = `<div id="shell" data-b="0,0,1280,3000" style="background-color: rgb(250,250,250)"><h2 class="title sr" data-b="0,0,0,0">Hidden twin</h2><h2 class="title" data-b="40,100,400,30">Shown title</h2><span class="ghost" data-b="0,0,0,0" style="background-color: rgb(1,1,1)">never shown</span>
      <div class="bar" data-b="0,200,1280,60" style="display: flex; background-color: rgb(255,255,255)"><a href="/a" id="la" data-b="10,210,80,30">A</a><a href="/b" id="lb" data-b="100,210,80,30">B</a><a href="/c" id="lc" data-b="190,210,80,30">C</a><a href="/d" id="ld" data-b="280,210,80,30">D</a></div>
      <div class="bMdVsj" data-b="40,300,400,100" style="background-color: rgb(240,240,240)"><p class="note" data-b="50,310,300,20">hashed box</p></div>
      <div id="_r_o_" class="panel" data-b="40,420,400,100" style="background-color: rgb(230,230,230)"><p class="note2" data-b="50,430,300,20">per-load id</p></div>
      <div class="prc-Heading-Heading-MtWFE" data-b="40,540,400,60" style="background-color: rgb(220,220,220)"><p class="note3" data-b="50,550,300,20">css module</p></div></div>`;
    document.body.className = 'logged-out env';
    (document.body as HTMLElement).style.backgroundColor = 'rgb(255,255,255)';
    document.body.setAttribute('data-b', '0,0,1280,3000');
    const s = buildScene({ max: 60 });
    const sel = s.groups.map((x) => x.selector);
    ok('the page\'s own <body> is the target "page", never a group', !sel.some((x) => /^body/.test(x)), sel);
    ok('a wrapper that fills the window is the page in all but name: listed as kind page', s.groups.find((x) => x.selector === '#shell')?.kind === 'page', s.groups.map((x) => [x.selector, x.kind]));
    ok('an id a framework makes up on every load is not used to find a part again', !sel.includes('#_r_o_') && sel.includes('div.panel'), sel);
    ok('a selector with a machine-made name is listed, and marked fragile; ordinary names are not', s.groups.find((x) => x.selector === 'div.bMdVsj')?.fragile === true && s.groups.find((x) => x.selector === 'div.prc-Heading-Heading-MtWFE')?.fragile === true && !s.groups.find((x) => x.selector === 'div.panel')?.fragile && !s.groups.find((x) => x.selector === 'div.bar')?.fragile, s.groups.map((x) => [x.selector, x.fragile]));
    const { looksHashed } = await import('../src/content/scene');
    ok('machine-made names are told from words by their shape', ['bMdVsj', 'hZiVmC', 'cMzsxD', 'ccrEsB', 'hJHbvk', 'GrFgy', 'hUnMtK', 'prc-Heading-Heading-MtWFE', 'prc-TopicTag-TopicTag-LS-jX', 'dcr-1wdn8wq', 'dcr-3z2xmj', 'dcr-1acu569', 'T265XEcezvjUhK71U8pN', 'QsyijBlqupsaY11GFhnp', 'HU2Plb1V6TtqnqQC_1GE', 'Layout-sc-1xcs6mc-0', 'lokfxK'].every(looksHashed) && !['TextInput-wrapper', 'ytChipShapeChip', 'vector-toc-pinnable-header', 'HeaderMktg', 'bgColor-muted', 'navBar', 'd-flex', 'card', 'IDCard', 'guide-item', 'mw-heading2', 'col-md-12', 'h100', 'pv3-ns', 'vector2022', 'wt-grid__item-md-12', 'mb16', 's-topbar', 'ytSearchboxComponentInputBox', 'ytLockupMetadataViewModelHeadingReset', 'getHTMLElement'].some(looksHashed), ['bMdVsj', 'hZiVmC', 'cMzsxD', 'ccrEsB', 'hJHbvk', 'GrFgy', 'hUnMtK', 'prc-Heading-Heading-MtWFE', 'prc-TopicTag-TopicTag-LS-jX', 'TextInput-wrapper', 'ytChipShapeChip', 'vector-toc-pinnable-header', 'HeaderMktg', 'bgColor-muted', 'navBar', 'd-flex', 'card', 'IDCard', 'guide-item'].map((x) => [x, looksHashed(x)]));
    ok('the designer reads "fragile" in the group\'s line', /bMdVsj|surface <div>.* fragile/.test(sceneText(named(s))) && / fragile/.test(sceneText(named(s))));

    const state2 = { original: false, contrastOn: false, synced: async () => undefined };
    await answerEngine({ call: 'baseline', selectors: ['div.bar'] }, state2);
    const q = (layout: QualityInput['layout']): QualityInput => ({ decorations: [], styled: [], layoutAllowed: true, contrastOn: false, layout });
    const design0 = design([]);
    const a = (await answerEngine({ call: 'draft', session: 's9', ttlMs: 20_000, design: design0, quality: q([{ selector: 'h2.title', tools: ['wrap'] }, { selector: 'span.ghost', tools: ['item'] }]) }, state2)) as DraftAnswer;
    ok('a part whose first match is a hidden twin is measured by the one that shows; a part that never showed is not "collapsed" or "off the page"', a.ok && !a.report!.issues.some((i) => ['collapsed', 'offscreen'].includes(i.kind)), a.report?.issues);
    // …but one that showed when the tool was first used on it, and does not any more, is
    document.querySelector('h2.title:not(.sr)')!.setAttribute('data-b', '0,0,0,0');
    const b = (await answerEngine({ call: 'draft', session: 's9', ttlMs: 20_000, design: design0, quality: q([{ selector: 'h2.title', tools: ['wrap'] }]) }, state2)) as DraftAnswer;
    ok('…one that showed before the tool touched it and has no size now, is (its place was noted before the draft was shown)', b.report!.issues.some((i) => i.kind === 'collapsed' && i.target === 'h2.title'), b.report?.issues);
    document.querySelector('h2.title:not(.sr)')!.setAttribute('data-b', '40,100,400,30');

    // controls change their place in the list when the layout does: a control is known by itself, not by its number
    const lb = document.getElementById('lb')!;
    const cover = document.createElement('div');
    cover.setAttribute('data-b', '0,0,0,0');
    document.getElementById('shell')!.append(cover);
    // link B was covered from the start (the site's own doing): not in the baseline's reachable controls
    cover.setAttribute('data-b', '95,205,90,40');
    const base2 = captureBaseline(['div.bar']);
    // a reorder puts B where C was counted before: by number, "a:3" was reachable and now is not
    lb.parentElement!.insertBefore(document.getElementById('lc')!, lb);
    document.getElementById('lc')!.setAttribute('data-b', '10,260,80,30');
    const after = runQuality(q([{ selector: 'div.bar', tools: ['arrange'] }]), base2);
    ok('a control the site itself had covered is not blamed on the design when a layout change renumbers the controls', !after.issues.some((i) => i.kind === 'obstruction'), after.issues);
    cover.setAttribute('data-b', '5,255,90,40');
    ok('…and one that could be reached and now cannot, is, wherever it now stands in the list', runQuality(q([{ selector: 'div.bar', tools: ['arrange'] }]), base2).issues.some((i) => i.kind === 'obstruction'));
    await answerEngine({ call: 'end', session: 's9' }, state2);

    // a site's own floating bar lies over whatever is beneath it: a link shifted under it is not "covered by the design"
    cover.setAttribute('data-b', '0,0,0,0');
    const banner = document.createElement('div');
    banner.style.position = 'fixed';
    banner.setAttribute('data-b', '0,700,1280,80');
    document.getElementById('shell')!.append(banner);
    const base4 = captureBaseline(['div.bar']);
    document.getElementById('ld')!.setAttribute('data-b', '280,710,80,30');
    ok('a link that a layout change shifted under the site\'s own floating bar is not reported as covered (it is reached by scrolling)', !runQuality(q([{ selector: 'div.bar', tools: ['space'] }]), base4).issues.some((i) => i.kind === 'obstruction'), runQuality(q([{ selector: 'div.bar', tools: ['space'] }]), base4).issues);
    banner.setAttribute('data-ww-e', 'e1');
    document.body.setAttribute('data-ww-e', 'e2');
    ok('…also when the bar, or the page around it, merely carries a colour of the design', !runQuality(q([{ selector: 'div.bar', tools: ['space'] }]), base4).issues.some((i) => i.kind === 'obstruction'));
    banner.className = 'pinned';
    ok('…when what floats over it is the design\'s own doing (a part its pin tool made float), it is', runQuality(q([{ selector: 'div.bar', tools: ['space'] }, { selector: 'div.pinned', tools: ['pin'] }]), base4).issues.some((i) => i.kind === 'obstruction'));
    document.body.removeAttribute('data-ww-e');
    banner.remove();
  }

  // ---- found by LOOKING at real sites (YouTube, Wikipedia): work that was applied and that nobody can see
  {
    document.body.innerHTML = `<div id="app" data-b="0,0,1280,3000" style="background-color: rgb(255,255,255)">
      <h3 class="vtitle" data-b="40,100,600,30" style="color: rgb(47,90,28)"><a href="/w" class="tlink" data-b="40,100,600,30" style="color: rgb(15,15,15)"><span class="words" data-b="40,100,300,30" style="color: rgb(15,15,15)">A video title</span></a></h3>
      <h3 class="plain" data-b="40,200,600,30" style="color: rgb(47,90,28)">Plain heading</h3>
      <div class="small" data-b="40,300,200,80" style="background-color: rgb(255,255,255)">a small white box</div></div>`;
    document.body.setAttribute('data-b', '0,0,1280,3000');
    (document.body as HTMLElement).style.backgroundColor = 'rgb(238,245,230)';
    const base3 = captureBaseline([]);
    const q = (more: Partial<QualityInput>): QualityInput => ({ decorations: [], styled: [], layoutAllowed: false, contrastOn: false, ...more });
    const covered = runQuality(q({ pageBackground: true }), base3).issues.find((i) => i.kind === 'consistency');
    ok('a page background that a wrapper paints over is reported, naming the wrapper and its colour', !!covered && covered.target === '#app' && /does not show/.test(covered.details) && /#ffffff/.test(covered.details) && /style its group/.test(covered.suggestion ?? ''), runQuality(q({ pageBackground: true }), base3).issues);
    ok('…not when the design set no page background', !runQuality(q({}), base3).issues.some((i) => /does not show/.test(i.details)));
    (document.getElementById('app') as HTMLElement).style.backgroundColor = 'rgb(238,245,230)';
    ok('…and not once the wrapper has the same colour (a small box of another colour is content, not a cover)', !runQuality(q({ pageBackground: true }), base3).issues.some((i) => /does not show/.test(i.details)));
    const reach = runQuality(q({ coloured: ['h3.vtitle', 'h3.plain'] }), base3).issues.filter((i) => /does not reach/.test(i.details));
    ok('a text colour that stops at a link inside the part is reported, naming the link; one that reaches its words is not', reach.length === 1 && reach[0].target === 'h3.vtitle' && /a\.tlink/.test(reach[0].details) && /style the link/.test(reach[0].suggestion ?? ''), reach);
  }
  {
    const { validateEdits, compileEdits } = await import('../src/shared/edits');
    const { checkBatch: check } = await import('../src/engine/ops');
    const { capabilitiesFor: capsFor } = await import('../src/engine/scope');
    const { DEFAULT_LIMITS: L } = await import('../src/engine/config');
    const r = check({ styles: [{ target: 'page', css: { '--bgColor-default': '#eef5e6', '--yt-spec-base-background': '#eef5e6', '--sidebarWidth': '0px', '--fontStack-sansSerif': '"Inter", sans-serif' } }] }, { caps: capsFor({ prompt: 'a calm green meadow', level: 2, refinement: false }), limits: L, groups: new Map(), assets: new Map(), decorations: new Set(), revision: 1 });
    ok('a site\'s colour variable keeps the case of its name (--bgColor-default is not --bgcolor-default); one that holds a size or a font list is refused (review 3: only a colour, as a whole)', Object.keys(r.batch.styles[0].css).join() === '--bgColor-default,--yt-spec-base-background' && r.batch.styles[0].css['--bgColor-default'] === '#eef5e6' && r.problems.length === 2 && /sidebarWidth/.test(r.problems[0].at), [r.batch.styles, r.problems]);
    const kept = validateEdits([{ id: 'e00000001', target: { selectors: ['body'], tag: 'body' }, label: 'Page', origin: 'site', css: { '--bgColor-default': '#eef5e6', 'Background-Color': '#fff' }, updatedAt: 1 }]);
    ok('…through the check everything stored goes through, and into the stylesheet', kept[0].css['--bgColor-default'] === '#eef5e6' && kept[0].css['background-color'] === '#fff' && compileEdits(kept).includes('--bgColor-default:#eef5e6'), [kept[0].css, compileEdits(kept)]);
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
