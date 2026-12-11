// The layout tools (src/engine/layout.ts): every tool's own declarations, what a request allows, how they are kept in
// the draft, how they compile to the editor's edits (and pass the sanitizer everything stored goes through), how they
// are taken off again, and a whole session: applied, refused, rolled back, and saved once.
import { checkLayout, describe, isSpecific, LAYOUT_PROPS_WRITTEN, LAYOUT_TOOLS, length, toolCss, type LayoutContext, type LayoutOp } from '../src/engine/layout';
import { checkBatch, groupName, type CheckContext } from '../src/engine/ops';
import { applyBatch, compileDraft, draftSummary, editIdFor, emptyDraft, hasStructure, PAGE_REF, reconcile, refOf, settleEdits, structureSummary, type DraftState } from '../src/engine/draft';
import { capabilitiesFor, scopeLine } from '../src/engine/scope';
import { DEFAULT_CONFIG, DEFAULT_LIMITS, HARD, normalizeConfig } from '../src/engine/config';
import { compileEdits, validateEdits, type VisualEdit } from '../src/shared/edits';
import { runSession, type Host, type SessionInput } from '../src/engine/orchestrator';
import { scriptedDesigner } from '../src/engine/providers/mock';
import type { Designer, Turn } from '../src/engine/providers/types';
import { pictureWork } from '../src/content/picture';
import { sceneText, toolsFor, DOCS, SYSTEM } from '../src/engine/prompt';
import type { QualityInput } from '../src/content/quality';
import type { Capabilities, EngineConfig, Issue, QualityReport, Scene, SceneGroup } from '../src/engine/types';
import type { DesignJob } from '../src/engine/kit';
import { loadVm, runJob } from './support/vm';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700));
};

const caps = (prompt: string, level = 2) => capabilitiesFor({ prompt, level, refinement: false });
const group = (id: string, kind: SceneGroup['kind'], selector: string, more: Partial<SceneGroup> = {}): SceneGroup => ({ id, kind, tag: 'div', selector, count: 1, box: [0, 0, 200, 60], free: ['::after', '::before'], ...more });
const LIST: SceneGroup[] = [
  group('g1', 'header', '#masthead', { tag: 'header', within: 'g7' }),
  group('g2', 'sidebar', 'aside.guide', { tag: 'aside', within: 'g7', inFlow: 'row' }),
  group('g3', 'card', 'div.card', { count: 12, within: 'g6', inFlow: 'grid' }),
  group('g4', 'search', 'input[name="q"]', { tag: 'input', free: [], interactive: true, within: 'g1' }),
  group('g5', 'card', 'ytd-rich-shelf-renderer', { tag: 'ytd-rich-shelf-renderer', label: 'Shorts', within: 'g6', inFlow: 'block' }),
  group('g6', 'main', 'main', { tag: 'main', flow: 'grid', within: 'g7', inFlow: 'row' }),
  group('g7', 'surface', 'div#page', { flow: 'row' }),
  group('g8', 'text', 'main p', { tag: 'p', count: 9 }),
  group('g9', 'media', 'img.thumb', { tag: 'img', count: 12, media: true, free: [] }),
  group('g10', 'navigation', 'nav.top', { tag: 'nav', within: 'g1' }),
  group('g11', 'button', 'button.subscribe', { tag: 'button', interactive: true, within: 'g1' }),
  group('g12', 'surface', 'div.promo', { within: 'g6', inFlow: 'grid' }),
  group('g13', 'surface', 'section', { tag: 'section' }),
];
const groups = new Map(LIST.map((g) => [g.id, g]));
const lctx = (c: Capabilities, more: Partial<LayoutContext> = {}): LayoutContext => ({ caps: c, limits: DEFAULT_LIMITS, groups, nameOf: groupName, hidden: new Set(), moved: new Set(), laidOut: new Set(), ...more });
const bctx = (c: Capabilities, more: Partial<CheckContext> = {}): CheckContext => ({ caps: c, limits: DEFAULT_LIMITS, groups, assets: new Map(), decorations: new Set(), revision: 1, ...more });
const resolve = (t: string) => (t === 'page' ? PAGE_REF : groups.has(t) ? refOf(groups.get(t)!) : null);
const css = (tool: Parameters<typeof toolCss>[0], raw: Record<string, unknown>) => {
  const r = toolCss(tool, raw);
  return 'css' in r ? JSON.stringify(r.css) : `ERR ${r.error}`;
};
const bad = (tool: Parameters<typeof toolCss>[0], raw: Record<string, unknown>) => 'error' in toolCss(tool, raw);

(async () => {
  await loadVm();

  // ---- every tool writes its own declarations, from checked settings only
  {
    ok('lengths: pixels from a number, the usual units, within bounds; nothing else is a length', length(12) === '12px' && length('60%') === '60%' && length('2.5rem') === null && length('2em') === null && length('40vw') === '40vw' && length('40vw', { px: true }) === null && length('5%', { min: 24 }) === null && length('-100vw', { negative: true }) === '-100vw' && length('-101vw', { negative: true }) === null && length('-8px') === null && length('-8px', { negative: true }) === '-8px' && length('120%') === null && length('99999px') === null && length('calc(100% - 4px)') === null && length('10px; position: fixed') === null && length('var(--x)') === null && length('1e9px') === null && length({}) === null);
    ok('resize: sizes and their limits', css('resize', { width: '320px', maxWidth: '90%', minHeight: 0 }) === '{"width":"320px","max-width":"90%","min-height":"0px"}' && css('resize', { height: 'auto', maxHeight: 'none', width: 'fit-content' }) === '{"width":"fit-content","height":"auto","max-height":"none"}');
    ok('…a size of next to nothing is refused (that is hiding), as is anything that is not a size', bad('resize', { width: '0px' }) && bad('resize', { height: 4 }) && bad('resize', { width: '100px; display: none' }) && bad('resize', { width: 'url(x)' }) && bad('resize', {}) && bad('resize', { width: 'none' }));
    ok('arrange: a row, a column, a grid, a stack', css('arrange', { as: 'row', gap: '16px', align: 'center', justify: 'between', wrap: true }) === '{"display":"flex","flex-direction":"row","flex-wrap":"wrap","gap":"16px","align-items":"center","justify-content":"space-between"}' && css('arrange', { as: 'column', reverse: true }) === '{"display":"flex","flex-direction":"column-reverse"}' && css('arrange', { as: 'grid', columns: 3, gap: 12 }) === '{"display":"grid","grid-template-columns":"repeat(3, minmax(0, 1fr))","gap":"12px"}' && css('arrange', { as: 'grid', minColumn: '220px' }) === '{"display":"grid","grid-template-columns":"repeat(auto-fill, minmax(220px, 1fr))"}' && css('arrange', { as: 'stack' }) === '{"display":"block"}');
    ok('…and what it refuses', bad('arrange', {}) && bad('arrange', { as: 'none' }) && bad('arrange', { as: 'grid', columns: 99 }) && bad('arrange', { as: 'grid', columns: '1fr 9999px' }) && bad('arrange', { as: 'row', gap: '999px' }) && bad('arrange', { as: 'row', align: 'weird' }) && bad('arrange', { as: 'grid', minColumn: '1px' }));
    ok('item: how a part sits in a row or grid', css('item', { grow: 1, shrink: 0, basis: '240px', align: 'end' }) === '{"flex-grow":"1","flex-shrink":"0","flex-basis":"240px","align-self":"end"}' && css('item', { span: 2, rowSpan: 3 }) === '{"grid-column":"span 2","grid-row":"span 3"}' && css('item', { span: 'all' }) === '{"grid-column":"1 / -1"}' && bad('item', {}) && bad('item', { span: 0 }) && bad('item', { grow: 99 }) && bad('item', { basis: '0px' }));
    ok('space: margins, padding, gap', css('space', { margin: '0 auto', padding: '16px 24px', gap: 8 }) === '{"margin":"0px auto","padding":"16px 24px","gap":"8px"}' && bad('space', { margin: '-9999px' }) && bad('space', { padding: 'auto' }) && bad('space', { margin: '1px 2px 3px 4px 5px' }) && bad('space', {}));
    ok('pin and unpin', css('pin', { edge: 'top' }) === '{"position":"sticky","top":"0px"}' && css('pin', { edge: 'bottom', offset: '12px' }) === '{"position":"sticky","bottom":"12px"}' && css('pin', { edge: 'none' }) === '{"position":"static"}' && bad('pin', { edge: 'fixed' }) && bad('pin', {}));
    ok('shift: drawn elsewhere, turned, scaled, within bounds', css('shift', { dx: '-12px', dy: 4 }) === '{"translate":"-12px 4px"}' && css('shift', { rotate: -3, scale: 1.05 }) === '{"rotate":"-3deg","scale":"1.05"}' && bad('shift', {}) && bad('shift', { scale: 0 }) && bad('shift', { dx: '-99999px' }) && bad('shift', { rotate: 9000 }));
    ok('clip and wrap', css('clip', { overflow: 'hidden' }) === '{"overflow":"hidden"}' && css('clip', { overflow: 'auto', axis: 'x' }) === '{"overflow-x":"auto"}' && bad('clip', { overflow: 'none' }) && css('wrap', { text: 'nowrap' }) === '{"white-space":"nowrap"}' && css('wrap', { text: 'balance' }) === '{"text-wrap":"balance"}' && css('wrap', { text: 'clamp', lines: 2 }) === '{"display":"-webkit-box","-webkit-box-orient":"vertical","-webkit-line-clamp":"2","overflow":"hidden"}' && bad('wrap', { text: 'clamp', lines: 99 }));
    const written = new Set<string>();
    for (const [tool, raw] of [['resize', { width: '100px', height: '100px', minWidth: 1, maxWidth: '100px', minHeight: 1, maxHeight: '100px' }], ['arrange', { as: 'row', gap: 1, align: 'start', justify: 'start', wrap: true }], ['arrange', { as: 'grid', columns: 2 }], ['item', { grow: 1, shrink: 1, basis: 'auto', span: 1, rowSpan: 1, align: 'start', justify: 'start' }], ['space', { margin: 1, padding: 1, gap: 1 }], ['pin', { edge: 'top' }], ['pin', { edge: 'bottom' }], ['shift', { dx: 1, rotate: 1, scale: 1 }], ['clip', { overflow: 'hidden' }], ['clip', { overflow: 'hidden', axis: 'x' }], ['clip', { overflow: 'hidden', axis: 'y' }], ['wrap', { text: 'wrap' }], ['wrap', { text: 'balance' }], ['wrap', { text: 'clamp' }]] as const) {
      const r = toolCss(tool, raw as Record<string, unknown>);
      if ('css' in r) for (const k of Object.keys(r.css)) written.add(k);
    }
    ok('the tools never write a property outside their stated list', [...written].every((k) => (LAYOUT_PROPS_WRITTEN as readonly string[]).includes(k)) && written.size >= 30, [...written].filter((k) => !(LAYOUT_PROPS_WRITTEN as readonly string[]).includes(k)));
  }

  // ---- what a request allows
  {
    const forest = caps('enchanted forest', 3);
    const all = LAYOUT_TOOLS.filter((t) => t !== 'show' && t !== 'reset').map((t) => ({ do: t, target: t === 'move' ? 'g5' : 'g7', to: 'g6', as: 'row', width: '300px', grow: 1, padding: '8px', edge: 'top', dx: '4px', overflow: 'hidden', text: 'nowrap', position: 'first' }));
    const none = checkLayout(all, [], lctx(forest));
    ok('a look that styling can give gets no layout tool at all, at the boldest intensity: every one is refused, with the way forward', none.ops.length === 0 && none.problems.length === all.length && none.problems.every((p) => p.code === 'not_allowed' && /say so in your reply/.test(p.why)), none);
    ok('…also through a batch, also by the older hide list, also inside styles', (() => { const r = checkBatch({ layout: all, hide: ['g5'], styles: [{ target: 'g7', css: { width: '10px', display: 'grid', color: '#123456' } }] }, bctx(forest)); return r.batch.layout.length === 0 && JSON.stringify(r.batch.styles[0].css) === '{"color":"#123456"}'; })());

    const move = caps('Move the sidebar to the right and make the cards a three column grid');
    const m = checkLayout([{ do: 'move', target: 'g2', to: 'g6', position: 'after' }, { do: 'arrange', target: 'g6', as: 'grid', columns: 3, gap: '16px' }, { do: 'resize', target: 'g2', width: '200px' }, { do: 'reorder', target: 'g2', position: 'last' }, { do: 'hide', target: 'g5' }], [], lctx(move));
    ok('layout asked for: move, arrange, resize, reorder apply; hide was not asked for', m.ops.map((o) => o.do).join() === 'move,arrange,resize,reorder' && m.problems.length === 1 && /did not ask for anything to be hidden/.test(m.problems[0].why), m);
    ok('…also on parts the request did not name (what it names is passed on as a guide)', checkLayout([{ do: 'resize', target: 'g12', width: '50%' }, { do: 'space', target: 'g1', padding: '4px' }], [], lctx(move)).ops.length === 2 && /the request names: sidebar/.test(scopeLine(move)));

    const shapes = checkLayout([{ do: 'resize', target: 'page', width: '900px' }, { do: 'resize', target: 'g99', width: '900px' }, { do: 'teleport', target: 'g2' }, 'hide g2', { do: 'resize', target: 'g2', width: '1px' }, { do: 'resize', target: '#masthead', width: '100px' }], [], lctx(move));
    ok('the page itself, an unknown group, an unknown tool, not an operation, a bad value, a selector for a target: each named with its code', shapes.ops.length === 0 && shapes.problems.map((p) => p.code).join() === 'not_allowed,unknown_target,bad_shape,bad_shape,bad_shape,bad_shape', shapes.problems);

    const mv = checkLayout([{ do: 'move', target: 'g3', to: 'g6', position: 'first' }, { do: 'move', target: 'g2', to: 'g3' }, { do: 'move', target: 'g2', to: 'g4', position: 'first' }, { do: 'move', target: 'g2', to: 'g2' }, { do: 'move', target: 'g2', to: 'g6', position: 'sideways' }, { do: 'move', target: 'g2', to: 'page' }, { do: 'move', target: 'g12', to: 'g1', position: 'last' }, { do: 'move', target: 'g12', to: 'g11', position: 'before' }], [], lctx(move));
    ok('move takes one element and one place; never into a field; never next to itself', mv.ops.length === 2 && mv.problems.length === 6 && /ONE element/.test(mv.problems[0].why) && /ONE element/.test(mv.problems[1].why) && /moved into a search/.test(mv.problems[2].why), mv);
    ok('…a design moves only a few elements (the same one again does not count twice)', (() => { const r = checkLayout([{ do: 'move', target: 'g12', to: 'g1', position: 'last' }, { do: 'move', target: 'g12', to: 'g7', position: 'first' }, { do: 'move', target: 'g2', to: 'g6' }], [], lctx(move, { limits: { ...DEFAULT_LIMITS, maxMoves: 2 }, moved: new Set(['div#x']) })); return r.ops.length === 2 && r.problems[0]?.code === 'limit'; })());
    ok('a navigation or a search is moved only when the person named it; a header may be', checkLayout([{ do: 'move', target: 'g10', to: 'g6', position: 'first' }], [], lctx(caps('make the cards a three column grid'))).ops.length === 0 && checkLayout([{ do: 'move', target: 'g10', to: 'g6', position: 'first' }], [], lctx(caps('move the navigation into the main area'))).ops.length === 1 && checkLayout([{ do: 'move', target: 'g1', to: 'g6', position: 'after' }], [], lctx(move)).ops.length === 1);

    const order = checkLayout([{ do: 'reorder', target: 'g3', position: 'first' }, { do: 'reorder', target: 'g12', position: '2' }, { do: 'reorder', target: 'g5', position: 'first' }, { do: 'reorder', target: 'g2', position: 'middle' }, { do: 'reorder', target: 'g13', position: -3 }], [], lctx(move));
    ok('reorder works where an order means something (a row, column or grid); in plain flow it is refused with what to do instead; unknown flow is tried (the page check tells)', order.ops.length === 3 && (order.ops[1] as { position: number }).position === 2 && /arrange g6 as row, column or grid/.test(order.problems[0].why) && order.problems[1].code === 'bad_shape', order);

    const inBatch = checkLayout([{ do: 'arrange', target: 'g6', as: 'column' }, { do: 'reorder', target: 'g5', position: 'first' }], [], lctx(move));
    ok('…a batch that first arranges the container may order its parts in the same go', inBatch.ops.length === 2 && inBatch.problems.length === 0, inBatch);

    const un = checkLayout([{ do: 'ungroup', target: 'g12' }, { do: 'ungroup', target: 'g11' }, { do: 'ungroup', target: 'g3' }, { do: 'ungroup', target: 'g8' }, { do: 'arrange', target: 'g9', as: 'row' }, { do: 'arrange', target: 'g4', as: 'row' }, { do: 'shift', target: 'g6', dx: '40px' }, { do: 'clip', target: 'g6', overflow: 'hidden' }, { do: 'resize', target: 'g6', maxWidth: '1100px' }], [], lctx(move));
    ok('ungroup is for a plain wrapper; pictures, fields and text hold nothing to arrange; the main area is sized but not shifted or clipped', un.ops.map((o) => `${o.do} ${o.target}`).join() === 'ungroup g12,resize g6' && un.problems.length === 7, un);
  }

  // ---- hiding
  {
    const hide = caps('Hide Shorts');
    const h = checkLayout([{ do: 'hide', target: 'g5' }, { do: 'hide', target: 'g12' }, { do: 'hide', target: 'g6' }, { do: 'hide', target: 'g10' }, { do: 'hide', target: 'g4' }, { do: 'hide', target: 'g1' }, { do: 'hide', target: 'g8' }, { do: 'hide', target: 'g13' }], ['g3'], lctx(hide));
    ok('hide: what was asked, and other parts when needed; never the main area; a navigation, search, field or header only when named; never a group found by a bare tag', h.ops.map((o) => o.target).join() === 'g5,g12,g3' && h.problems.length === 6 && /never hidden/.test(h.problems[0].why) && /own words/.test(h.problems[1].why) && /only by its tag/.test(h.problems[4].why), h);
    ok('…named: "hide the navigation" hides the navigation', checkLayout([{ do: 'hide', target: 'g10' }], [], lctx(caps('hide the navigation bar'))).ops.length === 1 && checkLayout([{ do: 'hide', target: 'g4' }], [], lctx(caps('remove the search box'))).ops.length === 1);
    ok('…a focus mode hides without naming anything, but still not the navigation or the search', (() => { const c = caps('focus mode, distraction-free'); const r = checkLayout([{ do: 'hide', target: 'g5' }, { do: 'hide', target: 'g2' }, { do: 'hide', target: 'g10' }], [], lctx(c)); return c.hide && r.ops.length === 2 && r.problems.length === 1; })());
    ok('…a design hides at most 20 groups', checkLayout([{ do: 'hide', target: 'g5' }], [], lctx(hide, { hidden: new Set(Array.from({ length: 20 }, (_v, i) => `.h${i}`)) })).problems[0]?.code === 'limit');
    ok('a batch holds only so many layout operations', (() => { const r = checkLayout(Array.from({ length: 40 }, () => ({ do: 'hide', target: 'g5' })), [], lctx(hide, { limits: { ...DEFAULT_LIMITS, maxLayoutOps: 5 } })); return r.problems[0].code === 'limit' && r.ops.length === 5; })());

    const kept = caps("Hide the Shorts shelf and tidy up, but don't touch the sidebar");
    const k = checkLayout([{ do: 'hide', target: 'g2' }, { do: 'hide', target: 'g5' }], [], lctx(kept));
    ok('what the person said to leave alone is left alone', kept.keep?.includes('sidebar') === true && k.ops.map((o) => o.target).join() === 'g5' && /left as it is/.test(k.problems[0].why), [kept, k]);
    ok('…also as the place something is moved into', checkLayout([{ do: 'move', target: 'g12', to: 'g2', position: 'first' }], [], lctx(caps("move the promo to the top, leave the sidebar alone"))).ops.length === 0);

    const undo = checkLayout([{ do: 'show', target: 'g5' }, { do: 'show', target: 'g3' }, { do: 'reset', target: 'g2' }, { do: 'reset', target: 'g12' }, { do: 'reset', target: 'g7' }], [], lctx(caps('make it pink'), { hidden: new Set(['ytd-rich-shelf-renderer']), laidOut: new Set(['aside.guide']), moved: new Set(['div.promo']) }));
    ok('show and reset take the design\'s own layout work off again: always allowed (also in a recolour), and only for what the design did', undo.ops.map((o) => `${o.do} ${o.target}`).join() === 'show g5,reset g2,reset g12' && undo.problems.length === 2, undo);
    ok('isSpecific', isSpecific(groups.get('g5')!) && isSpecific(groups.get('g2')!) && !isSpecific(groups.get('g8')!) && !isSpecific(groups.get('g13')!));
  }

  // ---- the draft: kept apart from styles, compiled to the editor's edits, taken off again
  const both = caps('Move the sidebar after the main area, make the cards a 3 column grid, and hide Shorts');
  const apply = (state: DraftState, layout: unknown[], c = both) => {
    const checked = checkBatch({ layout }, bctx(c, { hidden: new Set(state.hidden.map((h) => h.selector)), moved: new Set((state.moves ?? []).map((m) => m.ref.selector)), laidOut: new Set((state.layout ?? []).map((l) => l.ref.selector)) }));
    return { ...applyBatch(state, checked.batch, resolve, new Map()), refused: checked.problems };
  };
  {
    const s0 = emptyDraft();
    const a = apply(s0, [
      { do: 'move', target: 'g2', to: 'g6', position: 'after' },
      { do: 'arrange', target: 'g6', as: 'grid', columns: 3, gap: '16px' },
      { do: 'item', target: 'g12', span: 'all', align: 'center' },
      { do: 'resize', target: 'g2', width: '200px', maxHeight: '80vh' },
      { do: 'reorder', target: 'g3', position: 'first' },
      { do: 'space', target: 'g2', margin: '0 auto', padding: '8px' },
      { do: 'pin', target: 'g2', edge: 'top', offset: '64px' },
      { do: 'shift', target: 'g12', dy: '-4px', rotate: -1, scale: 1.02 },
      { do: 'clip', target: 'g2', overflow: 'auto', axis: 'y' },
      { do: 'wrap', target: 'g12', text: 'balance' },
      { do: 'ungroup', target: 'g7' },
      { do: 'hide', target: 'g5' },
    ]);
    const s1 = a.state;
    ok('one batch of every tool is kept in the draft: layout per part, one move, one hidden; the draft before is untouched (the rollback point)', a.refused.length === 0 && s1.layout!.length === 5 && s1.moves!.length === 1 && s1.hidden.length === 1 && s1.revision === 1 && !hasStructure(s0) && hasStructure(s1) && s0.layout!.length === 0, [a.refused, s1.layout]);
    ok('…a part\'s layout is the merge of its tools', JSON.stringify(s1.layout!.find((l) => l.ref.selector === 'aside.guide')!.css) === '{"width":"200px","max-height":"80vh","margin":"0px auto","padding":"8px","position":"sticky","top":"64px","overflow-y":"auto"}' && s1.layout!.find((l) => l.ref.selector === 'aside.guide')!.tools.join() === 'resize,space,pin,clip');
    const { edits } = compileDraft(s1, 5);
    const by = (sel: string) => edits.find((e) => e.target.all === sel);
    ok('it compiles to element edits: a group edit per part with the tools\' declarations', by('main')?.css.display === 'grid' && by('main')?.css['grid-template-columns'].replace(/\s/g, '') === 'repeat(3,minmax(0,1fr))' && by('div.card')?.css.order === '-1' && by('div#page')?.css.display === 'contents' && by('ytd-rich-shelf-renderer')?.css.display === 'none' && by('div.promo')?.css.translate === '0px -4px' && by('div.promo')?.css['grid-column'].replace(/\s/g, '') === '1/-1', edits.map((e) => [e.target.all ?? e.target.selectors, e.css]));
    const mv = edits.find((e) => e.move);
    ok('…and the move as the editor\'s own move of the one element', !!mv && mv.id === editIdFor('aside.guide|move') && mv.target.selectors.join() === 'aside.guide' && !mv.target.all && mv.move!.to.selectors.join() === 'main' && mv.move!.position === 'after' && mv.by === 'claude', mv);
    ok('…every edit survives the check everything stored goes through, with nothing dropped', validateEdits(JSON.parse(JSON.stringify(edits))).length === edits.length && JSON.stringify(validateEdits(JSON.parse(JSON.stringify(edits))).map((e) => e.css)) === JSON.stringify(edits.map((e) => e.css)));
    const sheet = compileEdits(edits);
    ok('…and the stylesheet the page gets holds every declaration (the sanitizer knows them all)', ['display: grid', 'grid-template-columns: repeat(3, minmax(0, 1fr))', 'gap: 16px', 'grid-column: 1 / -1', 'align-self: center', 'width: 200px', 'max-height: 80vh', 'order: -1', 'margin: 0px auto', 'position: sticky', 'top: 64px', 'translate: 0px -4px', 'rotate: -1deg', 'scale: 1.02', 'overflow-y: auto', 'text-wrap: balance', 'display: contents', 'display: none'].every((d) => sheet.replace(/\s|!important/g, '').includes(d.replace(/\s/g, ''))), sheet.slice(0, 1500));
    const more = compileEdits(compileDraft(apply(emptyDraft(), [{ do: 'arrange', target: 'g7', as: 'row', wrap: true, justify: 'between', align: 'center' }, { do: 'arrange', target: 'g6', as: 'grid', minColumn: '220px' }, { do: 'item', target: 'g12', grow: 1, shrink: 0, basis: '240px', rowSpan: 2, justify: 'end' }, { do: 'wrap', target: 'g12', text: 'clamp', lines: 3 }, { do: 'wrap', target: 'g2', text: 'nowrap' }, { do: 'pin', target: 'g1', edge: 'none' }, { do: 'resize', target: 'g2', minWidth: '120px', minHeight: '40px', maxWidth: 'none', height: 'fit-content' }]).state, 5).edits).replace(/\s|!important/g, '');
    ok('…the rest of the vocabulary too', ['flex-direction: row', 'flex-wrap: wrap', 'justify-content: space-between', 'align-items: center', 'repeat(auto-fill, minmax(220px, 1fr))', 'flex-grow: 1', 'flex-shrink: 0', 'flex-basis: 240px', 'grid-row: span 2', 'justify-self: end', '-webkit-line-clamp: 3', '-webkit-box-orient: vertical', 'white-space: nowrap', 'position: static', 'min-width: 120px', 'min-height: 40px', 'max-width: none', 'height: fit-content'].every((d) => more.includes(d.replace(/\s/g, ''))), more.slice(0, 1500));

    const summary = draftSummary(s1, (sel) => LIST.find((g) => g.selector === sel)?.id);
    ok('the draft says its structure to the model in a few lines', /hidden: g5/.test(summary) && /layout: .*g6\{display:grid/.test(summary) && /moved: g2 after g6/.test(summary), summary);
    ok('…and to the person in plain words', structureSummary(s1).join('; ') === 'hid the card; moved the sidebar; changed the layout of the main area; changed the layout of the surface; changed the layout of the sidebar; changed the layout of the cards', structureSummary(s1));

    // taken off again
    const b = apply(s1, [{ do: 'show', target: 'g5' }, { do: 'reset', target: 'g2' }, { do: 'reset', target: 'g7' }]);
    ok('show brings back what was hidden; reset takes a part\'s layout and its move off', b.refused.length === 0 && b.state.hidden.length === 0 && b.state.moves!.length === 0 && !b.state.layout!.some((l) => l.ref.selector === 'aside.guide' || l.ref.selector === 'div#page') && b.state.layout!.length === 3, [b.refused, b.state.layout]);
    const after = compileDraft(b.state, 5).edits;
    ok('…and the edits for them are gone (the page puts a moved element back when its move edit goes)', !after.some((e) => e.move) && !after.some((e) => e.target.all === 'aside.guide') && !after.some((e) => e.css.display === 'none'));
    const c = apply(b.state, [{ do: 'reset', target: 'g6' }, { do: 'reset', target: 'g3' }, { do: 'reset', target: 'g12' }]);
    ok('with everything reset the draft changes no structure and compiles to nothing', !hasStructure(c.state) && compileDraft(c.state, 5).edits.length === 0 && structureSummary(c.state).length === 0);

    // styles and layout on one part live side by side; a style cannot smuggle layout in, and layout wins where both speak
    const mixed = applyBatch(s1, checkBatch({ styles: [{ target: 'g2', css: { 'background-color': '#102030', width: '999px' } }] }, bctx(both)).batch, resolve, new Map()).state;
    const e2 = compileDraft(mixed, 5).edits.find((e) => e.target.all === 'aside.guide')!;
    ok('a part\'s look and its layout are one edit; the width is the tool\'s', e2.css['background-color'] === '#102030' && e2.css.width === '200px');

    // a hidden part's move is not made (it is not shown anyway)
    const hm = apply(s1, [{ do: 'hide', target: 'g2' }], caps('hide the sidebar and move it'));
    ok('a part that is hidden is not also moved about', !compileDraft(hm.state, 5).edits.some((e) => e.move));

    // drafts kept before the tools existed
    const old = { v: 1, revision: 3, styles: [], decorations: [], hidden: [refOf(groups.get('g5')!)], css: '', theme: {}, nextDecor: 1 } as DraftState;
    const o = apply(old, [{ do: 'show', target: 'g5' }, { do: 'resize', target: 'g2', width: '300px' }]);
    ok('a draft kept before the layout tools existed still works (and its hidden parts can be shown)', o.state.hidden.length === 0 && o.state.layout!.length === 1 && hasStructure(old) && compileDraft(old, 1).edits[0].css.display === 'none');

    // by hand wins
    const saved = compileDraft(s1, 5).edits;
    // (found in a real browser: its storage hands objects back with their keys sorted, at every depth)
    const sortKeys = (v: unknown): unknown => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])) : v);
    const stored = sortKeys(JSON.parse(JSON.stringify(saved))) as VisualEdit[];
    const again = reconcile(s1, stored);
    ok('edits read back from storage with their keys in another order are still the engine\'s own: the draft holds, nothing becomes "the person\'s"', JSON.stringify(stored) !== JSON.stringify(saved) && again.foreign.length === 0 && again.state === s1 && settleEdits(s1, stored, stored, new Set(stored.map((e) => e.id)), 9).state === s1, [again.foreign.length, again.state.layout?.length]);
    const byHand: VisualEdit[] = saved.filter((e) => !e.move).map((e) => (e.target.all === 'main' ? { ...e, css: { ...e.css, gap: '40px' }, by: undefined } : e));
    const rec = reconcile(s1, byHand);
    ok('a move undone by hand and a layout changed by hand are the person\'s: the draft lets go of those parts', !rec.state.moves!.length && !rec.state.layout!.some((l) => l.ref.selector === 'main' || l.ref.selector === 'aside.guide') && rec.state.layout!.some((l) => l.ref.selector === 'div.card') && rec.foreign.some((e) => e.target.all === 'main' && e.css.gap === '40px'), [rec.state.layout, rec.foreign.map((e) => e.target.all)]);
    const settled = settleEdits(s1, saved, byHand, new Set(saved.map((e) => e.id)), 9);
    ok('…also when the hand change came while the session ran', !settled.edits.some((e) => e.move) && settled.edits.find((e) => e.target.all === 'main')?.css.gap === '40px' && !settled.state.moves!.length);
  }

  // ---- the designer is told about the tools, briefly; the detail is on demand
  {
    const tools = toolsFor({ reviewer: false, paint: false });
    const schema = JSON.stringify(tools.find((t) => t.name === 'execute_design'));
    ok('the layout list is in the one tool\'s schema with every tool; the reference is a docs topic', LAYOUT_TOOLS.every((t) => schema.includes(`"${t}"`)) && SYSTEM.includes('Layout tools') && Object.hasOwn(DOCS, 'layout') && LAYOUT_TOOLS.every((t) => DOCS.layout.includes(t)));
    const text = sceneText({ revision: 1, host: 'x', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 2000, dpr: 1 }, tone: 'light', palette: [], groups: LIST, protected: [] });
    ok('the scene says what lies in what, and how containers lay their parts out', /g2 sidebar <aside>.* in:g7\(row\)/.test(text) && /g6 main <main>.* lays:grid/.test(text) && /g5 card .* in:g6(?!\()/.test(text), text);
    const cfg = normalizeConfig({ structure: 'open', limits: { maxLayoutOps: 9999, maxMoves: 9999, sandboxMemoryMb: 99999 } });
    ok('settings: the structure switch and the new limits, within their ceilings', cfg.structure === 'open' && normalizeConfig({ structure: 'anything' }).structure === 'asked' && DEFAULT_CONFIG.structure === 'asked' && cfg.limits.maxLayoutOps === HARD.maxLayoutOps && cfg.limits.maxMoves === HARD.maxMoves && cfg.limits.sandboxMemoryMb === HARD.sandboxMemoryMb && normalizeConfig({ limits: { sandboxMemoryMb: 1 } }).limits.sandboxMemoryMb === 8);
    ok('describe: a few words per operation', describe({ do: 'move', target: 'g2', to: 'g6', position: 'first' } as LayoutOp, (t) => t) === 'moved g2 to the start of g6' && describe({ do: 'hide', target: 'g5' }, (t) => t) === 'hid g5' && describe({ do: 'arrange', target: 'g6', css: { display: 'grid' } }, (t) => t) === 'arranged g6 as a grid');
  }

  // ---- a whole session
  const scene = (): Scene => ({ revision: 1, host: 'site.test', path: '/', viewport: { w: 1280, h: 800, scrollY: 0, pageH: 3000, dpr: 1 }, tone: 'light', palette: ['#ffffff'], groups: LIST.map((g) => ({ ...g, id: '', within: g.within ? groups.get(g.within)!.selector : undefined })), protected: [] });
  interface Page { host: Host; previews: { css: string; edits: VisualEdit[] }[]; quality: QualityInput[]; issues: Issue[][]; jobs: DesignJob[] }
  const page = (issues: Issue[][] = [[]]): Page => {
    const p = { previews: [], quality: [], issues, jobs: [] } as unknown as Page;
    let rev = 1;
    p.host = {
      scene: async () => ({ ...scene(), revision: rev }),
      baseline: async () => undefined,
      preview: async (design, quality) => {
        p.previews.push(design);
        p.quality.push(quality);
        const found = p.issues[Math.min(p.previews.length - 1, p.issues.length - 1)];
        const report: QualityReport = { revision: ++rev, checked: 30, passed: 30 - found.length, fixed: 0, issues: found, untested: ['other window widths (the layout was checked at this width only)'], truncated: false };
        return { ok: true, scene: { ...scene(), revision: rev }, report };
      },
      sandbox: async (job, ms, memoryMb) => (p.jobs.push(job), runJob(job, { ms, memoryBytes: (memoryMb ?? 64) * 1024 * 1024 })),
      picture: async (work) => pictureWork(work),
      storeArt: async () => 'ww-asset-art:000000000001',
      artSvg: async () => null,
      lookup: async () => '',
      screenshot: async () => ({ ok: false, why: 'none in this test' }),
      groupsAt: async () => [],
      progress: () => undefined,
    };
    return p;
  };
  const config = (more: Partial<EngineConfig> = {}): EngineConfig => ({ ...DEFAULT_CONFIG, enabled: true, ...more, limits: { ...DEFAULT_LIMITS } });
  const input = (prompt: string, designer: Designer, more: Partial<SessionInput> = {}): SessionInput => ({ session: 's1', prompt, history: [], images: [], host: 'site.test', path: '/', scope: 'site', level: 2, refinement: false, caps: capabilitiesFor({ prompt, level: 2, refinement: false }), config: config(), designer, model: 'mock-designer', paint: false, signal: new AbortController().signal, ...more });
  const userText = (t: Turn): string => (t.role === 'user' ? [...(t.results ?? []).map((r) => r.text), ...t.parts.map((x) => ('text' in x ? x.text : '[image]'))].join('\n') : '');
  const LAYOUT = [{ do: 'move', target: 'g2', to: 'g6', position: 'after' }, { do: 'arrange', target: 'g6', as: 'grid', columns: 3 }, { do: 'hide', target: 'g5' }];
  const two = (first: Record<string, unknown>, reply = 'Done.') => scriptedDesigner((_r, step) => (step === 0 ? { calls: [['execute_design', { doing: 'x', ...first }]] } : { calls: [['finish', { name: 'L', reply }]] }));

  {
    // asked for: applied, checked on the page, told to the model and to the person, saved once
    const p = page();
    const d = two({ ops: { layout: LAYOUT, styles: [{ target: 'g2', css: { 'background-color': '#102030' } }] } }, 'The sidebar now sits on the right.');
    const out = await runSession(input('Move the sidebar to the right of the main area, make the cards a 3 column grid and hide Shorts', d), p.host);
    const first = userText(d.seen[0].turns[0]);
    ok('the scope line lists the layout tools and what the request names, and says to change as little as meets it', /layout tools \(the request names: [a-z, ]*sidebar/.test(first) && /hide \(the request names: [a-z, ]*shorts\)/.test(first) && /as little of the structure as meets it/.test(first), first.slice(0, 500));
    const result = userText(d.seen[1].turns[2]);
    ok('the answer says what the tools did', /layout: moved g2 after g6; arranged g6 as a grid; hid g5/.test(result), result);
    ok('the page was shown the draft once for the batch, and its checks were given every tool\'s work', p.previews.length === 1 && p.quality[0].layoutAllowed === true && JSON.stringify(p.quality[0].layout) === JSON.stringify([{ selector: 'ytd-rich-shelf-renderer', tools: ['hide'], hidden: true }, { selector: 'main', tools: ['arrange'] }, { selector: 'aside.guide', tools: ['move'], move: { to: 'main', position: 'after' } }]), p.quality[0].layout);
    ok('what is saved at the end holds the layout as editor edits', out.changed && out.edits.some((e) => e.move?.position === 'after') && out.edits.some((e) => e.target.all === 'main' && e.css.display === 'grid') && out.edits.some((e) => e.css.display === 'none') && out.engine.draft.moves!.length === 1 && out.ledger.counters.layoutOps === 3);
    ok('the person is told what changed in the structure, whatever the model wrote', out.structure.join('; ') === 'hid the card; moved the sidebar; changed the layout of the main area' && out.reply === 'The sidebar now sits on the right. (Layout changes: I hid the card, moved the sidebar, changed the layout of the main area. Going back one version undoes them.)', [out.structure, out.reply]);
    ok('ONE result for the whole request: no version, no undo step and nothing stored per operation (the session returns once; the caller saves it once)', out.outcome === 'done' && out.engine.draft.revision === 1);

    // a later turn takes it off again: nothing structural is added, nothing is announced
    const p2 = page();
    const d2 = two({ ops: { layout: [{ do: 'show', target: 'g5' }, { do: 'reset', target: 'g2' }, { do: 'reset', target: 'g6' }] } }, 'Back as it was.');
    const out2 = await runSession(input('undo the layout changes, show everything again', d2, { refinement: true, base: { css: out.css, edits: out.edits, engine: out.engine }, caps: capabilitiesFor({ prompt: 'make it pink', level: 2, refinement: true }) }), p2.host);
    ok('…and the parts moving back are not taken for a fault (the checks are told the structure was changed on purpose)', p2.quality[0].layoutAllowed === true && (p2.quality[0].layout ?? []).length === 0);
    ok('a later request can take the layout work off again, even one that grants no layout itself', out2.changed && !out2.edits.some((e) => e.move || e.css.display === 'none' || e.css.display === 'grid') && out2.structure.length === 0 && out2.reply === 'Back as it was.' && out2.edits.some((e) => e.css['background-color'] === '#102030'), [out2.edits, out2.reply]);
  }
  {
    // not asked for: refused, and the model is told how to go on
    const p = page();
    const d = two({ ops: { layout: LAYOUT, styles: [{ target: 'g2', css: { 'background-color': '#0b3d0b', width: '400px', float: 'right' } }] } });
    const out = await runSession(input('An enchanted forest', d, { level: 3, caps: capabilitiesFor({ prompt: 'An enchanted forest', level: 3, refinement: false }) }), p.host);
    const result = userText(d.seen[1].turns[2]);
    ok('a themed request at the boldest intensity: the look is applied, every layout tool and free-form layout value refused', out.changed && out.structure.length === 0 && !out.edits.some((e) => e.move) && JSON.stringify(out.edits.map((e) => e.css)) === '[{"background-color":"#0b3d0b"}]' && out.ledger.counters.layoutOps === 0 && !/Layout changes/.test(out.reply), out.edits);
    ok('…and the model is told why, and to say so to the person', /did not ask for layout changes/.test(result) && /say so in your reply/.test(result) && /layout tools/.test(result), result);
    const first = userText(d.seen[0].turns[0]);
    ok('…the scope line said so from the start', /Not allowed \(operations that need them are refused\): add elements, layout tools, hide/.test(first), first.slice(0, 400));
    // the same request with the owner's switch set to "open"
    const p2 = page();
    const d2 = two({ ops: { layout: LAYOUT } });
    const out2 = await runSession(input('An enchanted forest', d2, { caps: capabilitiesFor({ prompt: 'An enchanted forest', level: 2, refinement: false, structure: 'open' }) }), p2.host);
    ok('with the owner\'s switch on "open" the designer may judge it needed', out2.structure.length === 3);
  }
  {
    // a live page changes by itself (found on eBay: a colour pass was taken back for a link its own late-loading
    // content had covered): the batch is taken off, the page looked at again, and a fault that is there without the
    // batch is the page's own
    const own: Issue = { id: 'q7', kind: 'obstruction', target: 'a:55', severity: 'high', confidence: 'medium', details: 'something now lies over it: a click no longer reaches it' };
    const po = page([[own], [own], [own]]);
    const dn = two({ ops: { styles: [{ target: 'g2', css: { 'background-color': '#102030' } }] } }, 'Done.');
    const oo = await runSession(input('a calm green meadow', dn), po.host);
    ok('a fault that is still there with the batch taken off is the page\'s own: the batch is put back, not rolled back, and the model is told', oo.changed && oo.ledger.counters.batchesRolledBack === 0 && po.previews.length === 3 && po.previews[1].edits.length === 0 && po.previews[2].edits.length === 1 && /the page changed by itself/.test(userText(dn.seen[1].turns[2])) && oo.edits.some((e) => e.css['background-color'] === '#102030'), [po.previews.length, userText(dn.seen[1].turns[2]).slice(0, 300)]);
    const pg = page([[own], []]);
    const og = await runSession(input('a calm green meadow', two({ ops: { styles: [{ target: 'g2', css: { 'background-color': '#102030' } }] } })), pg.host);
    ok('…one that goes away with the batch was the batch\'s doing: rolled back', !og.changed && og.ledger.counters.batchesRolledBack === 1);

    // (Codex, third review) the page's own fault is excused only while it lasts: once it is gone, the same fault
    // coming with a later batch is looked into afresh, and that batch goes back when it is its doing
    const pl = page([[own], [own], [own], [], [own], []]);
    const style = (colour: string) => ({ calls: [['execute_design', { doing: 'x', ops: { styles: [{ target: 'g2', css: { 'background-color': colour } }] } }]] as [string, Record<string, unknown>][] });
    const dl = scriptedDesigner((_r, step) => (step === 0 ? style('#102030') : step === 1 ? style('#203040') : step === 2 ? style('#304050') : { calls: [['finish', { name: 'L', reply: 'Done.' }]] }));
    const ol = await runSession(input('a calm green meadow', dl), pl.host);
    ok('a fault excused as the page\'s own, gone, and back with a later batch: that batch is rolled back (the excuse does not outlast the fault)', ol.ledger.counters.batchesRolledBack === 1 && ol.edits.some((e) => e.css['background-color'] === '#203040') && !ol.edits.some((e) => e.css['background-color'] === '#304050'), [ol.ledger.counters.batchesRolledBack, pl.previews.length, ol.edits.map((e) => e.css)]);

    // broken by a layout tool: the whole batch goes back, nothing of it is kept
    const collapsed: Issue = { id: 'q1', kind: 'collapsed', target: 'aside.guide', severity: 'high', confidence: 'high', details: 'it has no size now: nothing of it shows' };
    const p = page([[collapsed], []]);
    const d = two({ ops: { layout: LAYOUT, styles: [{ target: 'g2', css: { 'background-color': '#102030' } }] } }, 'I could not move it safely.');
    const out = await runSession(input('Move the sidebar after the main area and hide Shorts', d), p.host);
    const result = userText(d.seen[1].turns[2]);
    ok('a batch whose layout left a part with no size is rolled back whole, and the model is told which check found it', /Rolled back/.test(result) && /collapsed high aside\.guide/.test(result) && /without the layout operation/.test(result) && out.ledger.counters.batchesRolledBack === 1, result);
    ok('…the page was shown the draft as it was before, and nothing is saved of it', p.previews.length === 2 && p.previews[1].edits.length === 0 && !out.changed && out.edits.length === 0 && out.structure.length === 0 && out.reply === 'I could not move it safely.', [p.previews.length, out.reply]);
    for (const kind of ['offscreen', 'obstruction', 'overflow'] as const) {
      const q = page([[{ ...collapsed, kind }], []]);
      const o = await runSession(input('Move the sidebar after the main area and hide Shorts', two({ ops: { layout: LAYOUT } })), q.host);
      ok(`…the same for ${kind}`, !o.changed && o.ledger.counters.batchesRolledBack === 1);
    }
    // parts that shift because the design changed the structure are notes; a tool that had no effect is reported, not rolled back
    const q = page([[{ ...collapsed, kind: 'layout-shift', severity: 'low' }, { ...collapsed, kind: 'layout-failed', severity: 'medium', details: 'the move was not made' }]]);
    const d3 = two({ ops: { layout: LAYOUT } });
    const o = await runSession(input('Move the sidebar after the main area and hide Shorts', d3), q.host);
    ok('a tool that did not take effect is reported to the model, not rolled back', o.changed && /layout-failed medium aside\.guide: the move was not made/.test(userText(d3.seen[1].turns[2])) && /not looked at/.test(userText(d3.seen[1].turns[2])) === false);
  }
  {
    // undoing is never refused: against how the session found the page (the design applied), a part brought back can
    // look like something newly in the way
    const pu = page([[{ id: 'q9', kind: 'obstruction', target: 'a:19', severity: 'high', confidence: 'medium', details: 'something now lies over it: a click no longer reaches it' }]]);
    const du = two({ ops: { layout: [{ do: 'show', target: 'g5' }, { do: 'reset', target: 'g2' }] } }, 'Back.');
    const kept = (layout: unknown[]) => { const draft = applyBatch(emptyDraft(), checkBatch({ layout }, bctx(both)).batch, resolve, new Map()).state; return { css: '', edits: compileDraft(draft).edits, engine: { v: 1 as const, draft, assets: [], nextAsset: 1 } }; };
    const ou = await runSession(input('show everything again', du, { refinement: true, base: kept([{ do: 'hide', target: 'g5' }, { do: 'resize', target: 'g2', width: '200px' }]) }), pu.host);
    ok('a batch that only takes the design\'s own layout work off is never rolled back, whatever the checks then say (they are still told)', ou.ledger.counters.batchesRolledBack === 0 && ou.engine.draft.hidden.length === 0 && !(ou.engine.draft.layout ?? []).length && /obstruction high a:19/.test(userText(du.seen[1].turns[2])), userText(du.seen[1].turns[2]).slice(0, 300));
    const pm = page([[{ id: 'q9', kind: 'obstruction', target: 'a:19', severity: 'high', confidence: 'medium', details: 'x' }], []]);
    const om = await runSession(input('show Shorts again and make the sidebar wider', two({ ops: { layout: [{ do: 'show', target: 'g5' }, { do: 'resize', target: 'g2', width: '400px' }] } }), { refinement: true, base: kept([{ do: 'hide', target: 'g5' }]) }), pm.host);
    ok('…a batch that also changes something new still is', om.ledger.counters.batchesRolledBack === 1);

    // hiding a part the design has also laid out: only "hidden" is checked for it (it has no size to check)
    const ph = page();
    await runSession(input('Move the sidebar after the main area, make it narrower, then hide the sidebar', two({ ops: { layout: [{ do: 'resize', target: 'g2', width: '200px' }, { do: 'move', target: 'g2', to: 'g6' }, { do: 'hide', target: 'g2' }] } })), ph.host);
    ok('a part that is hidden is checked as hidden only, not for the size or the move it also has', JSON.stringify(ph.quality[0].layout) === '[{"selector":"aside.guide","tools":["hide"],"hidden":true}]', ph.quality[0].layout);
  }
  {
    // a design that hides something: on a later turn the page no longer lists it, and it is still named
    const p0 = page();
    const first = await runSession(input('Hide Shorts', two({ ops: { layout: [{ do: 'hide', target: 'g5' }] } })), p0.host);
    const p1 = page();
    const all = p1.host.scene;
    p1.host.scene = async (...a) => { const s = await all(...a); return s ? { ...s, groups: s.groups.filter((x) => x.selector !== 'ytd-rich-shelf-renderer') } : s; };
    const d = scriptedDesigner((req, step) => {
      const opening = userText(req.turns[0]);
      const gid = /(g\d+) card <ytd-rich-shelf-renderer> hidden by this design/.exec(opening)?.[1] ?? 'g999';
      return step === 0 ? { calls: [['execute_design', { doing: 'x', ops: { layout: [{ do: 'show', target: gid }] } }]] } : { calls: [['finish', { reply: opening.includes(`hidden: ${gid}`) ? 'Shown again.' : 'The draft did not name it.' }]] };
    });
    const out = await runSession(input('show the Shorts shelf again', d, { refinement: true, base: { css: first.css, edits: first.edits, engine: first.engine } }), p1.host);
    ok('what a design hides is no longer on the page for the scene to list: it stays named (in the scene and in the draft), so it can be shown again', out.changed && out.reply === 'Shown again.' && out.engine.draft.hidden.length === 0 && !out.edits.some((e) => e.css.display === 'none'), [out.reply, out.edits]);
  }
  {
    // from code, inside the interpreter
    const p = page();
    const d = two({ code: `const side = scene.find('sidebar'); const main = scene.find('main'); draft.move(side.id, main.id, 'after'); draft.arrange(main.id, { as: 'grid', columns: 3, gap: '16px' }); for (const g of scene.inside(main.id)) if (g.label === 'Shorts') draft.hide(g.id); draft.resize(side.id, { width: '200px' }); return scene.inside(main.id).map((g) => g.id + ':' + g.inFlow);` });
    const out = await runSession(input('Move the sidebar after the main area, a 3 column grid, hide Shorts', d), p.host);
    ok('the same tools from code: the scene\'s "inside" and flow facts are there, the operations come out as data', out.structure.length === 4 && /returned: \["g3:grid","g5:block","g12:grid"\]/.test(userText(d.seen[1].turns[2])) && JSON.stringify(p.quality[0].layout).includes('"size":{"w":200}'), [out.structure, userText(d.seen[1].turns[2]).slice(0, 300)]);
    ok('…and the scene the code saw names containers by their g-number', (p.jobs[0].scene as Scene).groups.find((g) => g.selector === 'aside.guide')?.within === 'g7');
  }

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
