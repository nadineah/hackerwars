/**
 * The layout tools (docs/engine/LAYOUT.md): the only way the engine moves, sizes, reorders, hides or regroups the
 * site's own parts. Each tool is a small typed operation with a closed vocabulary; what it turns into is written here,
 * never by a model: either a handful of CSS declarations on the part, or the editor's own "move" (the same element,
 * placed elsewhere, put back when the move is taken away). Free-form layout CSS is refused everywhere else (scope.ts).
 *
 * A tool is checked three times: here (shape, values, what the request allows, what the part is), by the page's
 * checks once it is shown (did it take effect, is the part still there and in the window, can every control still be
 * reached, does the page scroll sideways), and by the batch rollback when those checks find the page broken. Nothing
 * is saved until the session ends; taking a tool's work off again is `reset` (or `show` for something hidden).
 */
import type { Capabilities, GroupKind, Limits, Problem, SceneGroup } from './types';
import { namesTarget } from './scope';

export const LAYOUT_TOOLS = ['move', 'reorder', 'resize', 'hide', 'show', 'arrange', 'item', 'space', 'pin', 'shift', 'ungroup', 'clip', 'wrap', 'reset'] as const;
export type LayoutTool = (typeof LAYOUT_TOOLS)[number];
export type MoveTo = 'before' | 'after' | 'first' | 'last';

/** A checked layout operation: only known fields, clean values, real targets. */
export type LayoutOp =
  | { do: 'move'; target: string; to: string; position: MoveTo }
  | { do: 'reorder'; target: string; position: 'first' | 'last' | number }
  | { do: 'resize'; target: string; css: Record<string, string> }
  | { do: 'hide' | 'show' | 'ungroup' | 'reset'; target: string }
  | { do: 'arrange' | 'item' | 'space' | 'pin' | 'shift' | 'clip' | 'wrap'; target: string; css: Record<string, string> };

/** Every property a layout tool can write: what `reset` takes off, and all that the draft's layout ever holds. */
export const LAYOUT_PROPS_WRITTEN = [
  'order', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'display', 'flex-direction', 'flex-wrap', 'grid-template-columns', 'gap', 'align-items', 'justify-content',
  'flex-grow', 'flex-shrink', 'flex-basis', 'grid-column', 'grid-row', 'align-self', 'justify-self', 'margin', 'padding', 'position', 'top', 'bottom', 'translate', 'rotate', 'scale',
  'overflow', 'overflow-x', 'overflow-y', 'white-space', 'text-wrap', '-webkit-line-clamp', '-webkit-box-orient',
] as const;

const TARGET = /^(page|g\d{1,4})$/;
const LEN = /^(-?)(\d{1,4}(?:\.\d{1,2})?)(px|%|vw|vh)$/;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * A length within bounds (a bare number is pixels); null: not one. Bounds are in pixels and hold for pixels only, so
 * where a bound matters (`px`: spacing, gaps, offsets) only pixels are taken; a size may also be a share of its
 * container or of the window (never more than all of it, and, where a least size is asked, not a sliver). Units that
 * depend on a font size (em, rem) are not taken: what they come to on a page cannot be known here.
 */
export function length(v: unknown, o: { min?: number; max?: number; negative?: boolean; px?: boolean } = {}): string | null {
  const text = typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v * 100) / 100}px` : typeof v === 'string' ? v.trim().toLowerCase() : '';
  const m = LEN.exec(text);
  if (!m) return null;
  if (m[1] && !o.negative) return null;
  const n = parseFloat(m[2]) * (m[1] ? -1 : 1);
  const unit = m[3];
  if (unit !== 'px') {
    if (o.px || Math.abs(n) > 100) return null;
    if (!m[1] && (o.min ?? 0) > 0 && n < 10) return null;
    return `${n}${unit}`;
  }
  if (Math.abs(n) > (o.max ?? 5000)) return null;
  if (!m[1] && n < (o.min ?? 0)) return null;
  return `${n}px`;
}

const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v.trim().toLowerCase()) ? (v.trim().toLowerCase() as T) : null);
const int = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : null);

const ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', baseline: 'baseline' } as const;
const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between', around: 'space-around', evenly: 'space-evenly' } as const;
const SELF = { start: 'start', center: 'center', end: 'end', stretch: 'stretch' } as const;

/** Kinds that are never a container to lay out or to put things into. */
const LEAF = new Set<GroupKind>(['media', 'input', 'search', 'icon', 'divider', 'text', 'muted-text', 'heading', 'link', 'button', 'chip']);
/** Kinds hidden or moved only when the person's own words name them (a page without them may not be usable). */
const VITAL = new Set<GroupKind>(['navigation', 'search', 'input', 'header']);
/** Tools that can put a part out of reach without hiding it: on a field always, on a navigation or header too, only when it is named. */
const DISPLACING = new Set<string>(['move', 'ungroup', 'shift', 'clip', 'resize', 'wrap']);

export interface LayoutContext {
  caps: Capabilities;
  limits: Limits;
  groups: ReadonlyMap<string, SceneGroup>;
  /** What a group is called by itself (ops.ts groupName). */
  nameOf: (g: SceneGroup) => string;
  /** Selectors the draft hides now, and those it has moved. */
  hidden: ReadonlySet<string>;
  moved: ReadonlySet<string>;
  /** Selectors the draft has any layout on (for reset). */
  laidOut: ReadonlySet<string>;
}

/** A selector that says which elements it means by something of their own (an id, a class, an attribute, a custom tag). */
export const isSpecific = (g: SceneGroup): boolean => /[#.[]/.test(g.selector.split(/[ >+~]+/).pop() ?? '') || g.tag.includes('-');

const sides = (v: unknown, o: { auto?: boolean; max: number }): string | null => {
  const parts = typeof v === 'number' ? [v] : typeof v === 'string' ? v.trim().split(/\s+/) : [];
  if (!parts.length || parts.length > 4) return null;
  const out: string[] = [];
  for (const p of parts) {
    if (o.auto && p === 'auto') out.push('auto');
    else {
      const l = length(/^\d+(\.\d+)?$/.test(String(p)) ? Number(p) : p, { max: o.max, px: true });
      if (l === null) return null;
      out.push(l);
    }
  }
  return out.join(' ');
};

const SIZE_WORDS = ['auto', 'fit-content', 'min-content', 'max-content'] as const;

/**
 * The CSS a tool writes, from its (untrusted) settings. Returns the declarations, or why not. Every value is built
 * here from numbers and words that were checked: nothing a model wrote is passed through as CSS.
 */
export function toolCss(tool: LayoutTool, raw: Record<string, unknown>): { css: Record<string, string> } | { error: string } {
  const css: Record<string, string> = {};
  switch (tool) {
    case 'resize': {
      for (const [key, prop] of [['width', 'width'], ['height', 'height'], ['minWidth', 'min-width'], ['maxWidth', 'max-width'], ['minHeight', 'min-height'], ['maxHeight', 'max-height']] as const) {
        const v = raw[key] ?? raw[prop];
        if (v === undefined || v === null) continue;
        const isMax = prop.startsWith('max');
        const isMin = prop.startsWith('min');
        const word = oneOf(v, isMax ? (['none', ...SIZE_WORDS.slice(1)] as const) : SIZE_WORDS);
        // a size of next to nothing is hiding, which has a tool (and a permission) of its own
        const l = word ?? length(v, { min: isMin ? 0 : 24, max: 5000 });
        if (l === null) return { error: `${key} is a length from 24px or from 10% of its container or the window ("320px", "60%", "40vw"; not em or rem) or one of: ${isMax ? 'none' : 'auto'}, fit-content, min-content, max-content. To make something go away use hide.` };
        css[prop] = l;
      }
      if (!Object.keys(css).length) return { error: 'resize needs at least one of: width, height, minWidth, maxWidth, minHeight, maxHeight.' };
      return { css };
    }
    case 'arrange': {
      const as = oneOf(raw.as, ['row', 'column', 'grid', 'stack'] as const);
      if (!as) return { error: 'arrange needs as: "row", "column", "grid" or "stack" (one under another, the plain flow).' };
      if (as === 'stack') css.display = 'block';
      else if (as === 'grid') {
        css.display = 'grid';
        const cols = int(raw.columns, 1, 12);
        const min = raw.minColumn !== undefined ? length(raw.minColumn, { min: 60, max: 1200 }) : null;
        if (raw.columns !== undefined && cols === null) return { error: 'columns is a whole number from 1 to 12 (or give minColumn: "220px" for as many as fit).' };
        if (raw.minColumn !== undefined && min === null) return { error: 'minColumn is a length from 60px ("220px").' };
        css['grid-template-columns'] = min ? `repeat(auto-fill, minmax(${min}, 1fr))` : `repeat(${cols ?? 2}, minmax(0, 1fr))`;
      } else {
        css.display = 'flex';
        css['flex-direction'] = `${as}${raw.reverse === true ? '-reverse' : ''}`;
        if (raw.wrap !== undefined) css['flex-wrap'] = raw.wrap === true ? 'wrap' : 'nowrap';
      }
      if (raw.gap !== undefined) {
        const gap = length(raw.gap, { max: 200, px: true });
        if (gap === null) return { error: 'gap is a length in pixels up to 200px ("16px").' };
        if (as !== 'stack') css.gap = gap;
      }
      if (raw.align !== undefined && as !== 'stack') {
        const a = oneOf(raw.align, Object.keys(ALIGN) as (keyof typeof ALIGN)[]);
        if (!a) return { error: `align is one of: ${Object.keys(ALIGN).join(', ')}.` };
        css['align-items'] = as === 'grid' && a !== 'baseline' ? SELF[a as keyof typeof SELF] : ALIGN[a];
      }
      if (raw.justify !== undefined && as !== 'stack') {
        const j = oneOf(raw.justify, Object.keys(JUSTIFY) as (keyof typeof JUSTIFY)[]);
        if (!j) return { error: `justify is one of: ${Object.keys(JUSTIFY).join(', ')}.` };
        css['justify-content'] = JUSTIFY[j];
      }
      return { css };
    }
    case 'item': {
      if (raw.grow !== undefined) {
        const g = num(raw.grow, 0, 10);
        if (g === null) return { error: 'grow is a number from 0 to 10.' };
        css['flex-grow'] = String(g);
      }
      if (raw.shrink !== undefined) {
        const s = num(raw.shrink, 0, 10);
        if (s === null) return { error: 'shrink is a number from 0 to 10.' };
        css['flex-shrink'] = String(s);
      }
      if (raw.basis !== undefined) {
        const b = oneOf(raw.basis, ['auto'] as const) ?? length(raw.basis, { min: 24, max: 5000 });
        if (b === null) return { error: 'basis is "auto" or a length from 24px.' };
        css['flex-basis'] = b;
      }
      if (raw.span !== undefined) {
        const s = raw.span === 'all' ? 'all' : int(raw.span, 1, 12);
        if (s === null) return { error: 'span is a whole number of columns from 1 to 12, or "all".' };
        css['grid-column'] = s === 'all' ? '1 / -1' : `span ${s}`;
      }
      if (raw.rowSpan !== undefined) {
        const s = int(raw.rowSpan, 1, 12);
        if (s === null) return { error: 'rowSpan is a whole number from 1 to 12.' };
        css['grid-row'] = `span ${s}`;
      }
      if (raw.align !== undefined) {
        const a = oneOf(raw.align, Object.keys(SELF) as (keyof typeof SELF)[]);
        if (!a) return { error: `align is one of: ${Object.keys(SELF).join(', ')}.` };
        css['align-self'] = SELF[a];
      }
      if (raw.justify !== undefined) {
        const a = oneOf(raw.justify, Object.keys(SELF) as (keyof typeof SELF)[]);
        if (!a) return { error: `justify is one of: ${Object.keys(SELF).join(', ')}.` };
        css['justify-self'] = SELF[a];
      }
      if (!Object.keys(css).length) return { error: 'item needs at least one of: grow, shrink, basis, span, rowSpan, align, justify.' };
      return { css };
    }
    case 'space': {
      if (raw.margin !== undefined) {
        const m = sides(raw.margin, { auto: true, max: 400 });
        if (m === null) return { error: 'margin is one to four lengths in pixels up to 400px, or auto ("0 auto", "24px 0").' };
        css.margin = m;
      }
      if (raw.padding !== undefined) {
        const p = sides(raw.padding, { max: 400 });
        if (p === null) return { error: 'padding is one to four lengths in pixels up to 400px ("16px 24px").' };
        css.padding = p;
      }
      if (raw.gap !== undefined) {
        const g = length(raw.gap, { max: 200, px: true });
        if (g === null) return { error: 'gap is a length in pixels up to 200px.' };
        css.gap = g;
      }
      if (!Object.keys(css).length) return { error: 'space needs at least one of: margin, padding, gap.' };
      return { css };
    }
    case 'pin': {
      const edge = oneOf(raw.edge, ['top', 'bottom', 'none'] as const);
      if (!edge) return { error: 'pin needs edge: "top", "bottom" (it stays there while the page scrolls) or "none" (it scrolls with the page again).' };
      if (edge === 'none') return { css: { position: 'static' } };
      const off = raw.offset === undefined ? '0px' : length(raw.offset, { max: 600, px: true });
      if (off === null) return { error: 'offset is a length in pixels up to 600px (how far from that edge it stays).' };
      return { css: { position: 'sticky', [edge]: off } };
    }
    case 'shift': {
      const dx = raw.dx === undefined ? null : length(raw.dx, { negative: true, max: 2000 });
      const dy = raw.dy === undefined ? null : length(raw.dy, { negative: true, max: 2000 });
      if ((raw.dx !== undefined && dx === null) || (raw.dy !== undefined && dy === null)) return { error: 'dx and dy are lengths up to 2000px either way ("-12px", "5%").' };
      if (dx !== null || dy !== null) css.translate = `${dx ?? '0px'} ${dy ?? '0px'}`;
      if (raw.rotate !== undefined) {
        const r = num(raw.rotate, -180, 180);
        if (r === null) return { error: 'rotate is degrees from -180 to 180.' };
        css.rotate = `${r}deg`;
      }
      if (raw.scale !== undefined) {
        const s = num(raw.scale, 0.25, 3);
        if (s === null) return { error: 'scale is a number from 0.25 to 3.' };
        css.scale = String(s);
      }
      if (!Object.keys(css).length) return { error: 'shift needs at least one of: dx, dy, rotate, scale. (It moves how the part is drawn; the room it takes stays where it was.)' };
      return { css };
    }
    case 'clip': {
      const o = oneOf(raw.overflow, ['visible', 'hidden', 'auto', 'scroll'] as const);
      if (!o) return { error: 'clip needs overflow: "visible", "hidden", "auto" or "scroll" (and optionally axis: "x" or "y").' };
      const axis = raw.axis === undefined ? null : oneOf(raw.axis, ['x', 'y'] as const);
      if (raw.axis !== undefined && !axis) return { error: 'axis is "x" or "y".' };
      return { css: { [axis ? `overflow-${axis}` : 'overflow']: o } };
    }
    case 'wrap': {
      const t = oneOf(raw.text, ['wrap', 'nowrap', 'clamp', 'balance'] as const);
      if (!t) return { error: 'wrap needs text: "wrap", "nowrap", "balance", or "clamp" with lines: 1 to 10.' };
      if (t === 'wrap') return { css: { 'white-space': 'normal' } };
      if (t === 'nowrap') return { css: { 'white-space': 'nowrap' } };
      if (t === 'balance') return { css: { 'text-wrap': 'balance' } };
      const lines = int(raw.lines ?? 2, 1, 10);
      if (lines === null) return { error: 'lines is a whole number from 1 to 10.' };
      return { css: { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': String(lines), overflow: 'hidden' } };
    }
    default:
      return { error: 'Not a tool that sets values.' };
  }
}

/** `order` for a reorder: before or after everything that has none of its own, or the number given. */
export const orderOf = (position: 'first' | 'last' | number): string => (position === 'first' ? '-1' : position === 'last' ? '9999' : String(position));

/**
 * Checks the layout operations of a batch. One that fails is left out and named; the rest are kept. `legacyHide`: the
 * batch's older `hide: [...]` list, which is the hide tool by another spelling.
 */
export function checkLayout(raw: unknown, legacyHide: unknown, ctx: LayoutContext): { ops: LayoutOp[]; problems: Problem[] } {
  const problems: Problem[] = [];
  const ops: LayoutOp[] = [];
  const no = (code: Problem['code'], at: string, why: string) => void (problems.length < 20 && problems.push({ code, at, why: why.slice(0, 340) }));
  const list: unknown[] = [...(Array.isArray(raw) ? raw : []), ...(Array.isArray(legacyHide) ? legacyHide.map((t) => ({ do: 'hide', target: t })) : [])];
  if (list.length > ctx.limits.maxLayoutOps) no('limit', 'layout', `At most ${ctx.limits.maxLayoutOps} layout operations in a batch: the rest were left out.`);
  const { caps } = ctx;
  let moves = ctx.moved.size;
  const movedNow = new Set<string>();
  /** Containers this same batch arranges as a row, column or grid (an order inside them will mean something). */
  const arranged = new Set<string>();

  list.slice(0, ctx.limits.maxLayoutOps).forEach((r, i) => {
    const at = `layout[${i}]`;
    if (!isObject(r)) return no('bad_shape', at, 'A layout operation is {do, target, …}.');
    const tool = oneOf(r.do, LAYOUT_TOOLS);
    if (!tool) return no('bad_shape', at, `do is one of: ${LAYOUT_TOOLS.join(', ')}.`);
    const where = `${at} ${tool}`;
    if (typeof r.target !== 'string' || !TARGET.test(r.target)) return no('bad_shape', where, 'target is a group (g3).');
    if (r.target === 'page') return no('not_allowed', where, 'The page itself is not moved, sized or hidden: use a part of it (its main area, a section).');
    const g = ctx.groups.get(r.target);
    if (!g) return no('unknown_target', where, `There is no group ${r.target} on the page now (inspect scene).`);
    if (g.kind === 'page' && tool !== 'show' && tool !== 'reset') return no('not_allowed', where, 'That group is the page\'s own wrapper: it is not moved, sized or hidden as a whole. Use a part inside it.');
    const name = ctx.nameOf(g);

    // taking the design's own layout work off again is allowed whatever else the request allows: except when the
    // person said the structure is to stay as it is, or to leave this very part alone
    if ((tool === 'show' || tool === 'reset') && (caps.keepStructure || (caps.keep?.length && namesTarget(name, caps.keep)))) {
      return no('not_allowed', where, caps.keepStructure ? 'The person asked for the layout to stay as it is: that includes the layout changes this design made earlier.' : `The person asked for this to be left as it is (${caps.keep!.join(', ')}).`);
    }
    if (tool === 'show') {
      if (!ctx.hidden.has(g.selector)) return no('not_allowed', where, 'show brings back what this design hid: that group is not hidden by it.');
      return void ops.push({ do: 'show', target: r.target });
    }
    if (tool === 'reset') {
      if (!ctx.laidOut.has(g.selector) && !ctx.hidden.has(g.selector) && !ctx.moved.has(g.selector)) return no('not_allowed', where, 'reset takes this design\'s layout work off a group: it has none on that one.');
      return void ops.push({ do: 'reset', target: r.target });
    }

    // what the request allows
    const needs = tool === 'hide' ? 'hide' : 'layout';
    if (!caps[needs]) {
      return no('not_allowed', where, needs === 'hide'
        ? 'This request did not ask for anything to be hidden or removed, so nothing of the site\'s is. If the wish cannot be met without it, say so in your reply: the person can ask for it.'
        : 'This request did not ask for layout changes, so the site\'s parts stay where and as large as they are. Meet it with styles and decoration; if it cannot be met without a layout change, say so in your reply: the person can ask for it.');
    }
    // what the person said to leave alone stays as it is, whatever else was asked
    if (caps.keep?.length && namesTarget(name, caps.keep)) return no('not_allowed', where, `The person asked for this to be left as it is (${caps.keep.join(', ')}).`);
    const named = namesTarget(name, tool === 'hide' ? caps.hideTargets : caps.layoutTargets) && !!(tool === 'hide' ? caps.hideTargets : caps.layoutTargets)?.length;

    if (tool === 'hide') {
      if (g.kind === 'page' || g.kind === 'main') return no('not_allowed', where, 'The page\'s main area is never hidden as a whole: hide the particular part.');
      if (VITAL.has(g.kind) && !named) return no('not_allowed', where, `A ${g.kind} is hidden only when the person's own words ask for exactly that (a page without it may not be usable): hide the particular part that is in the way, or say in your reply why it would be needed.`);
      // a group found only by a bare tag under some part could come to mean other things on other pages
      if (!isSpecific(g)) return no('not_allowed', where, 'That group is found only by its tag, which may match other things elsewhere: hide a group with an id or class of its own.');
      if (ctx.hidden.size + ops.filter((o) => o.do === 'hide').length >= 20) return no('limit', where, 'A design hides at most 20 groups.');
      return void ops.push({ do: 'hide', target: r.target });
    }
    if (VITAL.has(g.kind) && (tool === 'move' || tool === 'ungroup') && !named && g.kind !== 'header') return no('not_allowed', where, `A ${g.kind} is moved only when the person's own words ask for that.`);
    // a field is not touched by any layout tool unless it is named; a navigation or header is not drawn elsewhere,
    // cut off or sized unless it is (each of those can put it out of reach as surely as hiding does)
    if (!named && ((g.kind === 'search' || g.kind === 'input') || (VITAL.has(g.kind) && DISPLACING.has(tool) && tool !== 'move' && tool !== 'ungroup'))) return no('not_allowed', where, `A ${g.kind} is changed with ${tool} only when the person's own words name it (a page without it in reach may not be usable).`);

    if (tool === 'move') {
      const position = oneOf(r.position ?? 'after', ['before', 'after', 'first', 'last'] as const);
      if (!position) return no('bad_shape', where, 'position is "before" or "after" (next to the group "to"), or "first" or "last" (inside it).');
      if (typeof r.to !== 'string' || !/^g\d{1,4}$/.test(r.to)) return no('bad_shape', where, 'to is the group it goes next to or into (g5).');
      const to = ctx.groups.get(r.to);
      if (!to) return no('unknown_target', where, `There is no group ${r.to} on the page now.`);
      if (to.selector === g.selector) return no('bad_shape', where, 'A part cannot be moved next to itself.');
      if (g.count !== 1 || to.count !== 1) return no('not_allowed', where, `move takes ONE element and ONE place: ${g.count !== 1 ? `${r.target} is ${g.count} elements` : `${r.to} is ${to.count} elements`}. For a repeated group use reorder, arrange on its container, or item.`);
      if ((position === 'first' || position === 'last') && LEAF.has(to.kind)) return no('not_allowed', where, `Nothing is moved into a ${to.kind}: move it before or after it, or into the part around it.`);
      if (caps.keep?.length && namesTarget(ctx.nameOf(to), caps.keep) && (position === 'first' || position === 'last')) return no('not_allowed', where, `The person asked for ${caps.keep.join(', ')} to be left as it is.`);
      if (!ctx.moved.has(g.selector) && !movedNow.has(g.selector) && moves >= ctx.limits.maxMoves) return no('limit', where, `A design moves at most ${ctx.limits.maxMoves} elements: arrange their container instead.`);
      if (!ctx.moved.has(g.selector) && !movedNow.has(g.selector)) moves++;
      movedNow.add(g.selector);
      return void ops.push({ do: 'move', target: r.target, to: r.to, position });
    }
    if (tool === 'reorder') {
      const position = r.position === 'first' || r.position === 'last' ? r.position : int(typeof r.position === 'string' && /^-?\d{1,2}$/.test(r.position.trim()) ? Number(r.position) : r.position, -50, 50);
      if (position === null) return no('bad_shape', where, 'position is "first", "last", or a whole number (lower comes earlier; parts without one count as 0).');
      // `order` only means something among the children of a row, a column or a grid
      if (g.inFlow && !/^(row|column|grid)$/.test(g.inFlow) && !(g.within && arranged.has(g.within))) return no('not_allowed', where, `Its container lays its parts out as plain ${g.inFlow} flow, where an order has no effect: first arrange the container (arrange ${g.within ?? 'its container'} as row, column or grid), or move it before/after a sibling.`);
      return void ops.push({ do: 'reorder', target: r.target, position });
    }
    if (tool === 'ungroup') {
      if (LEAF.has(g.kind) || g.interactive || g.media) return no('not_allowed', where, 'ungroup dissolves a plain wrapper so its parts join the layout around it: not a control, a field, text or a picture.');
      if (g.count > 6) return no('not_allowed', where, 'ungroup is for a wrapper or a few, not a repeated group.');
      return void ops.push({ do: 'ungroup', target: r.target });
    }
    if (tool === 'arrange' && (LEAF.has(g.kind) || g.media)) return no('not_allowed', where, `A ${g.kind} holds nothing to arrange: arrange the part that holds the things (see "in" in the scene, or inspect outline).`);
    if ((tool === 'shift' || tool === 'clip') && g.kind === 'main') return no('not_allowed', where, 'The main area is not shifted or clipped as a whole.');
    const made = toolCss(tool, r);
    if ('error' in made) return no('bad_shape', where, made.error);
    if (tool === 'arrange' && made.css.display !== 'block') arranged.add(r.target);
    ops.push({ do: tool, target: r.target, css: made.css } as LayoutOp);
  });
  return { ops, problems };
}

/** A layout operation in a few words, for the answer to the model and for the person. */
export function describe(op: LayoutOp, nameOf: (target: string) => string): string {
  const t = nameOf(op.target);
  switch (op.do) {
    case 'move':
      return `moved ${t} ${op.position === 'first' ? 'to the start of' : op.position === 'last' ? 'to the end of' : op.position} ${nameOf(op.to)}`;
    case 'reorder':
      return `put ${t} ${op.position === 'first' ? 'first' : op.position === 'last' ? 'last' : `at order ${op.position}`}`;
    case 'hide':
      return `hid ${t}`;
    case 'show':
      return `brought ${t} back`;
    case 'ungroup':
      return `dissolved the wrapper ${t}`;
    case 'reset':
      return `took the layout changes off ${t}`;
    case 'resize':
      return `resized ${t}`;
    case 'arrange':
      return `arranged ${t} as ${op.css.display === 'grid' ? 'a grid' : op.css.display === 'block' ? 'a stack' : `a ${op.css['flex-direction']?.replace('-reverse', '') ?? 'row'}`}`;
    case 'pin':
      return op.css.position === 'static' ? `unpinned ${t}` : `pinned ${t}`;
    default:
      return `${op.do} on ${t}`;
  }
}
