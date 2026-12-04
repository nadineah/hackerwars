/**
 * Hover and focus looks next to the element's own look: which properties a state changes, keeping a hover effect
 * when the normal look is changed (a change made here is !important, so it would also cover the site's or the
 * design's hover value), switching a hover effect off, and the latest change winning between the panel's style sets
 * and the rules Claude wrote for the same state.
 */
import { fromHsl, parseColor, toHsl, type Rgba } from './contrast';
import type { ScopedRule } from './edits';

/** What the page measures in the normal look and in the hover look (computed values). */
export const LOOK_PROPS = ['background-color', 'background-image', 'color', 'border-top-color', 'box-shadow', 'opacity', 'transform', 'scale', 'translate', 'filter', 'text-decoration-line', 'outline-style', 'outline-color', 'outline-width'];

/** The element's computed values in its normal look and while pointed at (the site's, the design's and the edits'). */
export interface Looks {
  normal: Record<string, string>;
  hover: Record<string, string>;
}

/** A measured property as the edit sets it (the border's colour is measured on its top side). */
const editProp = (p: string) => (p === 'border-top-color' ? 'border-color' : p);
const measuredProp = (p: string) => (p === 'border-color' ? 'border-top-color' : p);

/** The properties whose value changes while it is pointed at, as an edit names them. */
export function hoverChanges(looks: Looks | undefined): string[] {
  if (!looks) return [];
  return LOOK_PROPS.filter((p) => looks.hover[p] !== undefined && looks.normal[p] !== undefined && looks.hover[p] !== looks.normal[p]).map(editProp);
}

// ------------------------------------------------------------------------------------------- colours

function parseAny(v: string): Rgba | null {
  const s = v.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(s);
  if (!hex) return parseColor(s);
  let h = hex[1];
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

const css = (c: Rgba) => {
  const r = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  const a = Math.round(Math.min(1, Math.max(0, c.a)) * 1000) / 1000;
  return a >= 1 ? `rgb(${r(c.r)}, ${r(c.g)}, ${r(c.b)})` : `rgba(${r(c.r)}, ${r(c.g)}, ${r(c.b)}, ${a})`;
};

/**
 * The hover colour for a new normal colour, made the way the old pair was: the same step lighter or darker (and the
 * same change in how see-through). A hover colour over nothing (a site's grey hover on a see-through chip) becomes a
 * small step from the new colour, lighter for a dark one and darker for a light one.
 */
export function shiftedHover(oldNormal: string, oldHover: string, now: string): string {
  const n = parseAny(oldNormal);
  const h = parseAny(oldHover);
  const c = parseAny(now);
  if (!h || !c) return oldHover;
  if (c.a < 0.05) return oldHover; // the new look draws nothing: the hover look as the site had it
  const [hue, sat, light] = toHsl(c);
  let step: number;
  let alpha = c.a;
  if (n && n.a >= 0.05 && h.a >= 0.05) {
    step = toHsl(h)[2] - toHsl(n)[2];
    alpha = Math.min(1, c.a * (h.a / n.a));
  } else step = light > 0.5 ? -0.08 : 0.08;
  // a step that would run past white or black goes the other way
  let l = light + step;
  if (l > 1 || l < 0) l = light - step;
  return css({ ...fromHsl(hue, sat, Math.min(1, Math.max(0, l))), a: alpha });
}

/** A hover opacity for a new normal one: the same proportion as before (0.6 going to 0.9 on hover: 0.4 goes to 0.6). */
function scaledOpacity(oldNormal: string, oldHover: string, now: string): string {
  const [n, h, c] = [oldNormal, oldHover, now].map(parseFloat);
  if (![n, h, c].every(Number.isFinite) || n <= 0) return oldHover;
  return String(Math.round(Math.min(1, Math.max(0, (c * h) / n)) * 1000) / 1000);
}

/** Colours that are worked out again from the new colour; the others keep the hover value the site had. */
const COLOUR = new Set(['background-color', 'color', 'border-color', 'outline-color']);
/** Properties a normal change takes over in every state (the ones a hover effect is usually made of). */
const KEPT = new Set(['background-color', 'color', 'border-color', 'box-shadow', 'opacity', 'outline-color', 'filter', 'transform', 'scale', 'translate']);

/**
 * Changing the normal look: for each property set whose hover value differed (and that has no hover value of the
 * edit's own yet), the hover value that keeps the effect. Empty: nothing to keep.
 */
export function keepHover(patch: Record<string, string | null>, looks: Looks | undefined, hoverSlot: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!looks) return out;
  for (const [p, v] of Object.entries(patch)) {
    if (v === null || v === '' || !KEPT.has(p)) continue;
    const m = measuredProp(p);
    if (hoverSlot?.[p] !== undefined) {
      // its hover value is its own already; one made to match the normal look (No hover effect) keeps matching it
      if (hoverSlot[p] === looks.normal[m]) out[p] = v;
      continue;
    }
    const before = looks.normal[m];
    const after = looks.hover[m];
    if (before === undefined || after === undefined || before === after) continue;
    const keep = COLOUR.has(p) ? shiftedHover(before, after, v) : p === 'opacity' ? scaledOpacity(before, after, v) : after;
    if (keep && keep.length <= 400) out[p] = keep;
  }
  return out;
}

/** "No hover effect": each property that changes when pointed at keeps its normal value then. */
export function noHoverPatch(looks: Looks | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!looks) return out;
  for (const p of LOOK_PROPS) {
    const n = looks.normal[p];
    if (n === undefined || looks.hover[p] === n || n.length > 400) continue;
    out[editProp(p)] = n;
  }
  return out;
}

// ------------------------------------------------------------------------------------------- Claude's rules for a state

type Look = 'normal' | 'hover' | 'focus';
const squash = (s: string) => s.replace(/\s+/g, '');
/** The rule selectors that style the element itself in a look (the same thing a panel style set does). */
const OWN: Record<Look, string[]> = { normal: ['&'], hover: ['&:hover'], focus: ['&:focus-visible', '&:focus'] };
/** Does a rule belong to a state at all (the element's or something inside it, in that state)? */
export const ruleInState = (selector: string, state: 'hover' | 'focus') => (state === 'hover' ? /:hover\b/ : /:focus/).test(selector);
/** Is this rule the element's own in that look (`&`, `&:hover`, `&:focus-visible`)? */
export const ownRuleFor = (selector: string): Look | null => {
  const s = squash(selector);
  for (const [k, list] of Object.entries(OWN) as [Look, string[]][]) if (list.includes(s)) return k;
  return null;
};

/**
 * The latest change wins: properties set now in a look are taken out of Claude's rule for the element in that same
 * look (an empty rule goes). Unchanged: the same array.
 */
export function withoutRuleProps(rules: ScopedRule[] | undefined, look: Look, props: string[]): ScopedRule[] | undefined {
  if (!rules?.length || !props.length) return rules;
  let changed = false;
  const out: ScopedRule[] = [];
  for (const r of rules) {
    if (ownRuleFor(r.selector) !== look || !props.some((p) => p in r.css)) {
      out.push(r);
      continue;
    }
    changed = true;
    const css = Object.fromEntries(Object.entries(r.css).filter(([p]) => !props.includes(p)));
    if (Object.keys(css).length) out.push({ ...r, css });
  }
  return changed ? out : rules;
}
