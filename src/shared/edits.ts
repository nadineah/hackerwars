import type { CssNode } from 'css-tree';
import generate from 'css-tree/generator';
import parse from 'css-tree/parser';
import walk from 'css-tree/walker';
import { isSafeSelector, sanitizeDeclarations } from './validate';
import { GOOGLE_FONTS, fontImportUrl } from './fonts';
import { cleanBehavior, type Behavior } from './behaviors';
import { ownRuleFor, withoutRuleProps } from './hoverLook';

/**
 * Visual-editor edits: the manual layer that sits above a design's AI-written CSS.
 *
 *   1. the original website
 *   2. the design's CSS and ops (written by the AI)
 *   3. these edits (made by hand in Edit Mode, or by "ask Claude about this element")
 *
 * An edit is a small set of CSS declarations for ONE element (or every element like it), plus optionally new text for
 * a plain text element. Elements are found again on every load by `EditTarget` (several selectors, strongest first,
 * checked against a fingerprint), never by a temporary marker, and an edit whose element cannot be found reliably is
 * simply not applied. Everything here is plain data validated on the way in (storage) and on the way out (the page).
 */

export type Origin = 'site' | 'webloom';

export interface EditTarget {
  /** CSS selectors that find the element again, strongest first. */
  selectors: string[];
  /** Lowercase tag name, to confirm a match. */
  tag: string;
  /** A little of its own text when it was edited, to confirm a match (not needed with a unique id). */
  text?: string;
  /** alt text, aria-label or picture file name, to confirm a match. */
  hint?: string;
  /** A decoration drawn by the design's CSS on this element. */
  pseudo?: '::before' | '::after';
  /** Apply to every element this selector matches ("this and the others like it"). */
  all?: string;
  /**
   * A hover overlay inside the element it covers (1 to 5 levels up): its hover look shows when that element is pointed
   * at (an overlay ignores the pointer, so it is never pointed at itself).
   */
  hoverUp?: number;
  /**
   * A small control or piece of text (a button, a chip, a link, a heading, a paragraph): how its words look is set on
   * it, and reaches the words inside it that the site styles themselves (a chip's label). Not for boxes and sections.
   */
  words?: true;
  /**
   * For a group (`all`) the design engine made: how to find it again when `all` stops matching (a site's next build
   * renames its machine-made classes), and how to tell that it now means something else.
   */
  again?: Again;
}

export interface Again {
  /** How many elements `all` matched when the edit was made. */
  n: number;
  /** Other selectors that matched the very same elements then, sturdiest first. */
  alts?: string[];
  /** The page's path then: only there does "found nothing" say the site changed. */
  at?: string;
}

/** Why a variable of the site's was set: what it coloured, on which part (to find its new name after a rename). */
export interface VarUse {
  use: 'background' | 'text';
  on: string;
  /** Other selectors that found that same part then (it may itself go by a machine-made name). */
  alts?: string[];
}

export interface VisualEdit {
  /** e + hex, used as the marker on the page (safe inside an attribute selector). */
  id: string;
  target: EditTarget;
  /** Human label for lists ("Image · Logo"). */
  label: string;
  origin: Origin;
  /** property -> value, without !important. */
  css: Record<string, string>;
  /** New text for a plain text element (one text node, no child elements). */
  text?: string;
  /**
   * An element added by hand, placed relative to the target element. The edit's css and text are the NEW element's;
   * the target only says where it goes.
   */
  insert?: Insert;
  /** While the pointer is over it, or over the link/button it is part of. */
  hover?: Record<string, string>;
  /** While it (or the control it is in) has keyboard focus, or a field in it is being typed in. */
  focus?: Record<string, string>;
  /** The shapes inside an SVG icon (fill/stroke are only set on shapes that paint them). */
  shapes?: Record<string, string>;
  /**
   * Variables of the site's own with machine-made names that `css` sets, each with what it coloured: when the site no
   * longer uses a name, the variable that colours that part now gets the value instead.
   */
  vars?: Record<string, VarUse>;
  /** A field's placeholder text. */
  placeholder?: Record<string, string>;
  /** A list's bullets or numbers (its own, and its items'). */
  marker?: Record<string, string>;
  /**
   * Moved in the layout: the element itself (the same node, so the site's scripts keep working with it) is placed
   * before/after another element, or first/last inside one. Its target finds it where it was before the move.
   */
  move?: { to: EditTarget; position: MovePosition };
  /** What it does when clicked, or shows by itself (docs/spec-behaviours.md): built in, only its settings are kept. */
  behavior?: Behavior;
  /**
   * CSS rules Claude wrote for it and what is inside it (docs/spec-claude-box.md): `&` is the element, so they reach
   * only it and its insides, in any state (hover, focus, the site's own selected marker) and its ::before / ::after.
   */
  rules?: ScopedRule[];
  /** Animations its rules use (by these names; on the page each has the edit's id in front). */
  keyframes?: ScopedKeyframes[];
  updatedAt: number;
  /** Who changed it last: Claude (from a chat reply); absent means the user, in the editor. */
  by?: 'claude';
  /**
   * Who set its text colour (color, -webkit-text-fill-color), kept apart from `by`: a colour picked by hand stays
   * protected from readability corrections when Claude later changes something else of the element.
   */
  colourBy?: 'claude';
}

/** An element's own edit, excluding shared and "all like this" edits that also mark it. */
export function individualEdit(edits: VisualEdit[], marks: string[], pseudo?: EditTarget['pseudo']): VisualEdit | undefined {
  return edits.find((e) => !e.target.all && e.target.pseudo === pseudo && marks.includes(e.id));
}

export type MovePosition = 'before' | 'after' | 'first' | 'last';
export const MOVE_POSITIONS: MovePosition[] = ['before', 'after', 'first', 'last'];
/** The extra style sets of an edit, besides its own css. */
export type Slot = 'hover' | 'focus' | 'shapes' | 'placeholder' | 'marker';
export const SLOTS: Slot[] = ['hover', 'focus', 'shapes', 'placeholder', 'marker'];
/** The attribute Edit Mode sets on the selected element to show its hover or focus look while the pointer is in the panel. */
export const STATE_ATTR = 'data-ww-state';
/** The attribute a moved element carries (its edit id), so it is found again where it now is. */
export const MOVE_ATTR = 'data-ww-moved';
/** Things people point at or tab to: a hover or focus look on something inside one shows when the whole control is pointed at. */
export const CONTROL_SELECTOR = 'a[href],button,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="option"],[role="checkbox"],[role="switch"],summary,label,[tabindex]:not([tabindex="-1"])';

type Slots = Partial<Record<Slot, Record<string, string>>>;
const hasContent = (e: { css: Record<string, string>; text?: string; insert?: unknown; move?: unknown; behavior?: unknown; rules?: ScopedRule[] } & Slots): boolean =>
  !!e.insert || !!e.move || !!e.behavior || !!e.rules?.length || e.text !== undefined || Object.keys(e.css).length > 0 || SLOTS.some((k) => Object.keys(e[k] ?? {}).length > 0);

/** A CSS rule for an element and what is inside it: `&` in the selector is the element itself. */
export interface ScopedRule {
  selector: string;
  css: Record<string, string>;
}
/** Most rules on one element. */
export const MAX_SCOPED_RULES = 200;
/** A stand-in for the element's marker, only to check that a selector parses. */
const SCOPE_PROBE = `[${'data-ww-e'}~="e000000"]`;

/** The selector's top-level parts (split at commas outside brackets, parentheses and strings). */
export function topLevelParts(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(s.slice(start));
  return parts.map((p) => p.trim());
}

/**
 * A selector Claude wrote for the selection, made safe to keep: each part names the element as `&` (a part without one
 * is inside it: `.chip` becomes `& .chip`), once, outside any :is()/:not()/:has(), and nothing after it may step out
 * to the element's siblings (`+`, `~`). So a rule reaches only the element and what is inside it (what comes before
 * `&` only narrows when: `.dark &`). Null when a part cannot be kept like that.
 */
export function scopedSelector(raw: string): string | null {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 300 || /[{};<\\]|\/\*/.test(s)) return null;
  const out: string[] = [];
  for (const part0 of topLevelParts(s)) {
    if (!part0) return null;
    const part = part0.includes('&') ? part0 : `& ${part0}`;
    // where `&` stands, outside brackets, parentheses and strings
    let depth = 0;
    let quote = '';
    let at = -1;
    for (let i = 0; i < part.length; i++) {
      const c = part[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === '&') {
        if (depth !== 0 || at !== -1) return null;
        at = i;
      }
      // after the element, only its insides: no sibling combinators
      else if ((c === '+' || c === '~') && depth === 0 && at !== -1) return null;
    }
    if (at === -1 || depth !== 0 || quote || part.split("&").length !== 2) return null;
    if (!isSafeSelector(part.split('&').join(SCOPE_PROBE), 400)) return null;
    out.push(part);
  }
  return out.length ? out.join(', ') : null;
}

/** An animation Claude made for an element's rules: its name (kept apart from the site's), and its frames. */
export interface ScopedKeyframes {
  name: string;
  /** Each step ("0%", "50%", "from, to") and its declarations. */
  frames: { at: string; css: Record<string, string> }[];
}
/** Most animations on one element. */
export const MAX_KEYFRAMES = 20;
const KEYFRAMES_NAME = /^[a-z][a-z0-9-]{0,30}$/;
const FRAME_AT = /^(?:from|to|\d{1,3}(?:\.\d+)?%)(?:\s*,\s*(?:from|to|\d{1,3}(?:\.\d+)?%))*$/;

/**
 * Animations from an answer or storage. Frames come as text ("0% { transform: rotate(0) } 50% { … }") or as kept
 * steps; each step's place is checked (from, to, percentages) and its declarations like any other.
 */
export function cleanKeyframes(raw: unknown): ScopedKeyframes[] {
  const out: ScopedKeyframes[] = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, MAX_KEYFRAMES)) {
    const x = r as { name?: unknown; frames?: unknown } | null;
    const name = x && typeof x.name === 'string' ? x.name.trim().toLowerCase() : '';
    if (!KEYFRAMES_NAME.test(name) || out.some((k) => k.name === name)) continue;
    const steps: { at: string; css: Record<string, string> }[] = [];
    const add = (at: string, css: unknown) => {
      const place = at.replace(/\s+/g, ' ').trim().toLowerCase();
      if (!FRAME_AT.test(place) || steps.length >= 20) return;
      const clean = typeof css === 'string' ? parseDeclarations(css).css : cleanCss(css);
      if (Object.keys(clean).length) steps.push({ at: place, css: clean });
    };
    if (typeof x!.frames === 'string') {
      for (const m of x!.frames.slice(0, 8000).matchAll(/([a-z0-9.%,\s]+)\{([^{}]*)\}/gi)) add(m[1], m[2]);
    } else if (Array.isArray(x!.frames)) {
      for (const f of x!.frames.slice(0, 20)) if (f && typeof f === 'object' && typeof (f as { at?: unknown }).at === 'string') add((f as { at: string }).at, (f as { css?: unknown }).css);
    }
    if (steps.length) out.push({ name, frames: steps });
  }
  return out;
}

/**
 * A rule for a state also shows while Edit Mode (or Claude, testing it) shows that state: the page marks what it
 * points at or focuses (data-ww-hover on it and around it, data-ww-focus), because a script cannot make :hover real.
 */
function withStateMarks(selector: string): string[] {
  const out = [selector];
  if (/:hover\b/.test(selector)) out.push(selector.replace(/:hover\b/g, '[data-ww-hover]'));
  if (/:focus(-visible|-within)?\b/.test(selector)) out.push(selector.replace(/:focus-within\b/g, '[data-ww-focus-within]').replace(/:focus(?:-visible)?\b/g, '[data-ww-focus]'));
  return out;
}

/** An animation's name on the page: the edit's id in front, so it never meets (or replaces) one of the site's. */
export const keyframesName = (editId: string, name: string): string => `ww-${editId}-${name}`;

/** Declarations naming the element's own animations (animation, animation-name) use their names on the page. */
function withAnimationNames(css: Record<string, string>, e: VisualEdit): Record<string, string> {
  if (!e.keyframes?.length || !('animation' in css || 'animation-name' in css)) return css;
  const names = new Set(e.keyframes.map((k) => k.name));
  const swap = (v: string) => v.replace(/[a-z][a-z0-9-]*/g, (w) => (names.has(w) ? keyframesName(e.id, w) : w));
  return { ...css, ...('animation' in css ? { animation: swap(css.animation) } : {}), ...('animation-name' in css ? { 'animation-name': swap(css['animation-name']) } : {}) };
}

/** The edits' animations, only for people who have not asked their system for less motion. */
function keyframesCss(edits: VisualEdit[]): string {
  const blocks = edits.flatMap((e) =>
    (e.keyframes ?? []).map((k) => `@keyframes ${keyframesName(e.id, k.name)}{${k.frames.map((f) => `${f.at}{${Object.entries(f.css).map(([p, v]) => `${p}:${v}`).join(';')}}`).join('')}}`),
  );
  return blocks.length ? `@media (prefers-reduced-motion: no-preference){${blocks.join('\n')}}` : '';
}

/** Rules from storage or an answer, kept only when they stay inside the element (above) and have declarations. */
export function cleanScopedRules(raw: unknown): ScopedRule[] {
  const out: ScopedRule[] = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, MAX_SCOPED_RULES)) {
    const x = r as Partial<ScopedRule> | null;
    const selector = x && typeof x.selector === 'string' ? scopedSelector(x.selector) : null;
    if (!selector) continue;
    const css = cleanCss(x!.css);
    if (Object.keys(css).length) out.push({ selector, css });
  }
  return out;
}


export type InsertKind = 'text' | 'heading' | 'button' | 'image' | 'divider' | 'box';
export type InsertPosition = 'before' | 'after' | 'inside';
/**
 * Where an added element goes: next to (or inside) its target, or, repeating, next to every element matching `each`
 * (the pattern "Select similar" uses, built by the extension), also ones the page loads later; `every`: about every
 * n-th of them. One edit however many copies show (docs/spec-claude-box.md).
 */
export interface Insert {
  kind: InsertKind;
  position: InsertPosition;
  each?: string;
  every?: number;
}
export const INSERT_KINDS: InsertKind[] = ['text', 'heading', 'button', 'image', 'divider', 'box'];
/** The tag each added kind is made of (a "button" is a styled span: a real link or button would do something). */
export const INSERT_TAG: Record<InsertKind, string> = { text: 'p', heading: 'h2', button: 'span', image: 'div', divider: 'hr', box: 'div' };
/** How a new element starts out: readable on any design (currentColor), easy to restyle. */
export const INSERT_DEFAULTS: Record<InsertKind, { text?: string; css: Record<string, string> }> = {
  text: { text: 'New text', css: { margin: '8px 0' } },
  heading: { text: 'New heading', css: { margin: '12px 0' } },
  button: { text: 'Button', css: { display: 'inline-block', padding: '10px 20px', border: '2px solid currentColor', 'border-radius': '999px', 'font-weight': '700', margin: '8px 0' } },
  image: { css: { display: 'block', width: '100%', height: '220px', 'background-size': 'cover', 'background-position': 'center', 'background-repeat': 'no-repeat', 'border-radius': '12px', margin: '12px 0' } },
  divider: { css: { border: 'none', 'border-top': '2px solid currentColor', opacity: '0.35', margin: '16px 0' } },
  box: { text: 'New box', css: { display: 'block', padding: '16px', 'border-radius': '12px', 'background-color': 'rgba(127, 127, 127, 0.14)', margin: '12px 0' } },
};
/** The attribute an added element carries (its edit id). */
export const ADD_ATTR = 'data-ww-add';
const hasText = (k: InsertKind) => k !== 'image' && k !== 'divider';

/**
 * A new element next to (or inside) `anchor`, with its starting look plus `css` (a picture for an image, say).
 * Returns the list with it added, and its id.
 */
export function addElement(edits: VisualEdit[], anchor: EditTarget, kind: InsertKind, position: InsertPosition, css: Record<string, string> = {}, text?: string, repeat?: Pick<Insert, 'each' | 'every'>, givenId?: string): { edits: VisualEdit[]; editId: string } {
  const d = INSERT_DEFAULTS[kind];
  const clean: Record<string, string> = {};
  for (const [p, v] of Object.entries({ ...d.css, ...css })) {
    const c = cleanValue(p, v);
    if (c !== null) clean[p] = c;
  }
  // an id chosen by the caller (the Claude box names what it added), unless it is malformed or taken
  const id = givenId && EDIT_ID.test(givenId) && !edits.some((e) => e.id === givenId) ? givenId : newEditId();
  const label = { text: 'Added text', heading: 'Added heading', button: 'Added button', image: 'Added image', divider: 'Added divider', box: 'Added box' }[kind];
  const target: EditTarget = { selectors: anchor.selectors, tag: anchor.tag, ...(anchor.text ? { text: anchor.text } : {}), ...(anchor.hint ? { hint: anchor.hint } : {}) };
  // its words: given ones (trimmed, at most 500 characters), else the kind's placeholder; kinds without words have none
  const words = hasText(kind) ? (typeof text === 'string' && text.trim() ? text.trim().slice(0, 500) : d.text) : undefined;
  const insert = cleanInsert({ kind, position, ...repeat })!;
  const e: VisualEdit = { id, target, label, origin: 'site', css: clean, ...(words ? { text: words } : {}), insert, updatedAt: Date.now() };
  return { edits: [...edits, e], editId: id };
}

/** An added element's place, checked (a repeating pattern must be a safe selector; every: 2–50). Null: not usable. */
function cleanInsert(raw: unknown): Insert | null {
  const i = raw as Partial<Insert> | null;
  if (!i || typeof i !== 'object' || !INSERT_KINDS.includes(i.kind as InsertKind) || !['before', 'after', 'inside'].includes(i.position as string)) return null;
  const each = typeof i.each === 'string' && isSafeSelector(i.each) ? i.each : undefined;
  const every = each && Number.isInteger(i.every) && i.every! >= 2 && i.every! <= 50 ? i.every : undefined;
  return { kind: i.kind!, position: i.position!, ...(each ? { each } : {}), ...(every ? { every } : {}) };
}

/** Removes an added element, and anything that was added inside or next to it (they would have nowhere to go). */
export function removeAdded(edits: VisualEdit[], id: string): VisualEdit[] {
  const gone = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of edits) {
      if (gone.has(e.id)) continue;
      if (e.target.selectors.some((s) => [...gone].some((g) => s.includes(`[${ADD_ATTR}="${g}"]`)))) {
        gone.add(e.id);
        grew = true;
      }
    }
  }
  return edits.filter((e) => !gone.has(e.id));
}

export const MAX_EDITS = 400;
export const MAX_TARGET_SELECTOR = 600;
const MAX_PROPS = 40;
const EDIT_ID = /^e[a-f0-9]{6,16}$/;
/** A property name: lowercase, or a custom property, whose name keeps its case ("--bgColor-default" and "--bgcolor-default" are two variables). */
const PROP = /^(?:--[A-Za-z0-9_-]{1,60}|-?[a-z][a-z-]{0,40})$/;

export const newEditId = (): string => 'e' + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');

const plain = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').slice(0, max) : '';

/**
 * Parses `prop: value; prop: value` into pairs, one per declaration, with readable problems for the ones that fail
 * (used by Code mode to explain what is wrong, and to read the model's answer).
 */
export function parseDeclarations(text: string): { css: Record<string, string>; errors: string[] } {
  const css: Record<string, string> = {};
  const errors: string[] = [];
  const src = String(text ?? '').slice(0, 8000);
  if (/[{}]/.test(src)) errors.push('Write only declarations like “color: red;”, without selectors or braces.');
  let ast: CssNode;
  try {
    ast = parse(src.replace(/[{}]/g, ' '), { context: 'declarationList', parseValue: true, onParseError: (e: { message?: string }) => errors.push(`Could not read part of it (${String(e?.message ?? 'syntax error').slice(0, 60)}).`) });
  } catch {
    return { css, errors: ['That is not valid CSS.'] };
  }
  walk(ast, {
    visit: 'Declaration',
    enter(node: CssNode) {
      const d = node as CssNode & { type: 'Declaration'; property: string; value: CssNode };
      const prop = d.property.trim().toLowerCase();
      const value = generate(d.value).trim();
      if (!PROP.test(prop)) return void errors.push(`“${prop.slice(0, 40)}” is not a property name.`);
      if (!value) return void errors.push(`“${prop}” has no value.`);
      const clean = cleanValue(prop, value);
      if (clean === null) return void errors.push(`“${prop}: ${value.slice(0, 60)}” is not allowed (only embedded images and Google Fonts can be loaded).`);
      css[prop] = clean;
    },
  });
  return { css, errors };
}

/** Properties that may hold an embedded SVG picture, and how long one may be. */
const EMBED_PROP = /^(-webkit-)?mask-image$|^background-image$|^content$|^list-style-image$/;
export const MAX_EMBEDDED_SVG = 6000;

/** One declaration through the sanitizer; returns its normalized value, or null if it was removed. */
export function cleanValue(prop: string, value: string): string | null {
  // an icon's shape embedded as an SVG (a picked icon, a site's own icon made into a gradient's mask) is longer than
  // other values: those were dropped, so many icons could not be picked
  const max = EMBED_PROP.test(prop) && /^url\(\s*["']?data:image\/svg\+xml,/i.test(value.trim()) ? MAX_EMBEDDED_SVG : 400;
  if (!PROP.test(prop) || value.length > max) return null;
  const v = value.replace(/!\s*important\s*$/i, '').trim();
  if (!v || /[;{}]/.test(v)) return null;
  const out = sanitizeDeclarations(`${prop}:${v}`);
  const m = /^\s*([^:]+):([\s\S]*)$/.exec(out);
  if (!m || (prop.startsWith('--') ? m[1].trim() !== prop : m[1].trim().toLowerCase() !== prop)) return null;
  const clean = m[2].replace(/!important\s*$/i, '').replace(/;\s*$/, '').trim();
  return clean || null;
}

function cleanCss(raw: unknown): Record<string, string> {
  const css: Record<string, string> = {};
  for (const [p, v] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, MAX_PROPS)) {
    const prop = String(p).startsWith('--') ? String(p) : String(p).toLowerCase();
    const clean = typeof v === 'string' ? cleanValue(prop, v) : null;
    if (clean !== null) css[prop] = clean;
  }
  return css;
}

function cleanTarget(raw: unknown): EditTarget | null {
  const t = raw as Partial<EditTarget> | null;
  if (!t || typeof t !== 'object') return null;
  // visual-editor paths on deep pages can be longer than a model's selectors
  const selectors = (Array.isArray(t.selectors) ? t.selectors : []).filter((s): s is string => isSafeSelector(s, MAX_TARGET_SELECTOR)).slice(0, 5);
  const tag = plain(t.tag, 40).toLowerCase();
  const all = t.all !== undefined && isSafeSelector(t.all) ? t.all : undefined;
  // "*": any tag, only for a group on a rule's selector (a shared style may style several kinds of element)
  if (!/^[a-z][a-z0-9-]*$/.test(tag) && !(tag === '*' && all)) return null;
  if (!selectors.length && !all) return null;
  const pseudo = t.pseudo === '::before' || t.pseudo === '::after' ? t.pseudo : undefined;
  const text = plain(t.text, 80).trim() || undefined;
  const hint = plain(t.hint, 120).trim() || undefined;
  const hoverUp = Number.isInteger(t.hoverUp) && t.hoverUp! >= 1 && t.hoverUp! <= 5 ? t.hoverUp : undefined;
  const words = t.words === true && !pseudo;
  const again = all ? cleanAgain(t.again) : undefined;
  return { selectors, tag, ...(text ? { text } : {}), ...(hint ? { hint } : {}), ...(pseudo ? { pseudo } : {}), ...(all ? { all } : {}), ...(hoverUp ? { hoverUp } : {}), ...(words ? { words: true as const } : {}), ...(again ? { again } : {}) };
}

function cleanAgain(raw: unknown): Again | undefined {
  const a = raw as Partial<Again> | null;
  if (!a || typeof a !== 'object' || !Number.isInteger(a.n) || a.n! < 1 || a.n! > 100_000) return undefined;
  const alts = (Array.isArray(a.alts) ? a.alts : []).filter((x): x is string => isSafeSelector(x, MAX_TARGET_SELECTOR)).slice(0, 4);
  const at = typeof a.at === 'string' && /^\/[^\s"<>{}]{0,119}$/.test(a.at) ? a.at : undefined;
  return { n: a.n!, ...(alts.length ? { alts } : {}), ...(at ? { at } : {}) };
}

const VAR_NAME = /^--[A-Za-z0-9_-]{1,60}$/;
function cleanVars(raw: unknown, css: Record<string, string>): Record<string, VarUse> {
  const out: Record<string, VarUse> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, v] of Object.entries(raw as Record<string, Partial<VarUse> | null>).slice(0, 24)) {
    if (!VAR_NAME.test(name) || !(name in css) || !v || typeof v !== 'object') continue;
    if ((v.use !== 'background' && v.use !== 'text') || !isSafeSelector(v.on)) continue;
    const alts = (Array.isArray(v.alts) ? v.alts : []).filter((x): x is string => isSafeSelector(x, MAX_TARGET_SELECTOR)).slice(0, 3);
    out[name] = { use: v.use, on: v.on, ...(alts.length ? { alts } : {}) };
  }
  return out;
}

/** Validates untrusted edits (from storage, the panel or a model). Invalid edits or declarations are dropped. */
export function validateEdits(raw: unknown): VisualEdit[] {
  if (!Array.isArray(raw)) return [];
  const out: VisualEdit[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (out.length >= MAX_EDITS) break;
    const e = r as Partial<VisualEdit> | null;
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !EDIT_ID.test(e.id) || seen.has(e.id)) continue;
    const target = cleanTarget(e.target);
    if (!target) continue;
    const css = cleanCss(e.css);
    const slots: Slots = {};
    for (const k of SLOTS) {
      const c = cleanCss(e[k]);
      if (Object.keys(c).length) slots[k] = c;
    }
    const ins = e.insert && !target.pseudo && !target.all ? cleanInsert(e.insert) ?? undefined : undefined;
    if (e.insert && !ins) continue; // an added element that cannot be placed safely is dropped, never applied to the anchor
    const text = e.text !== undefined && !target.pseudo && !target.all && (!ins || hasText(ins.kind)) ? plain(e.text, 500) : undefined;
    const mv = e.move && typeof e.move === 'object' ? e.move : undefined;
    const to = mv ? cleanTarget(mv.to) : null;
    const move = mv && to && !to.all && !to.pseudo && to.selectors.length > 0 && MOVE_POSITIONS.includes(mv.position) && !ins && !target.all && !target.pseudo ? { to, position: mv.position } : undefined;
    // a behaviour on one element (never a decoration or "all like this"), checked like everything else
    const behavior = e.behavior && !target.pseudo && !target.all ? cleanBehavior(e.behavior, !!ins, cleanTarget) ?? undefined : undefined;
    const rules = !target.pseudo ? cleanScopedRules(e.rules) : [];
    const keyframes = !target.pseudo ? cleanKeyframes(e.keyframes) : [];
    if (!hasContent({ css, text, insert: ins, move, behavior, rules, ...slots })) continue;
    const vars = target.tag === 'body' && !target.pseudo ? cleanVars(e.vars, css) : {};
    seen.add(e.id);
    out.push({
      id: e.id,
      target,
      label: plain(e.label, 80) || target.tag,
      origin: e.origin === 'webloom' ? 'webloom' : 'site',
      css,
      ...(text !== undefined ? { text } : {}),
      ...(ins ? { insert: ins } : {}),
      ...slots,
      ...(move ? { move } : {}),
      ...(behavior ? { behavior } : {}),
      ...(rules.length ? { rules } : {}),
      ...(keyframes.length ? { keyframes } : {}),
      ...(Object.keys(vars).length ? { vars } : {}),
      updatedAt: Number.isFinite(e.updatedAt) ? Number(e.updatedAt) : Date.now(),
      ...(e.by === 'claude' ? { by: 'claude' as const } : {}),
      ...(e.colourBy === 'claude' ? { colourBy: 'claude' as const } : {}),
    });
  }
  return out;
}

/** Google Fonts the editor offers (see fonts.ts); using one in font-family makes the compiled stylesheet import it. */
export { GOOGLE_FONTS };

/** The attribute that marks elements an edit applies to (space-separated edit ids). */
export const EDIT_ATTR = 'data-ww-e';
/** Marks an element whose text colour was set by hand: readability corrections (for Claude's changes) leave it alone. */
export const HAND_COLOUR_ATTR = 'data-ww-ec';
/** The properties that set an element's text colour. */
export const COLOUR_PROPS = ['color', '-webkit-text-fill-color'];
/**
 * On elements with edits of their own, the text settings those set (space-separated, "color" for the colour): the
 * same setting on a control around them leaves them be.
 */
export const OWN_TEXT_ATTR = 'data-ww-ot';
/** Words that keep their own look inside a control given one: links and headings in it. */
const KEEP_OWN = 'a[href],h1,h2,h3,h4,h5,h6';
/** Icons inside a control (an SVG, or an icon font whose name is its ligature: "home" must stay in its font). */
const ICONS = 'svg,svg *,i,[class*="icon" i],[class*="symbol" i],[aria-hidden="true"]';
/** How words look: set on a control, these reach the words inside it (each by its name; the colour as "color"). */
export const WORD_PROPS = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'text-transform', 'text-align', 'text-shadow'];
/** The text settings an edit sets (normal, hover or focus), by their names in WORD_PROPS. */
export function wordSettings(e: Pick<VisualEdit, 'css' | 'hover' | 'focus'>): string[] {
  const set = new Set([e.css, e.hover, e.focus].flatMap((c) => Object.keys(c ?? {})));
  if (set.has('-webkit-text-fill-color')) set.add('color');
  return WORD_PROPS.filter((p) => set.has(p));
}

/**
 * The stylesheet for a set of edits. Each rule targets the marker attribute three times so it beats the design's own
 * `!important` rules and the colour/readability corrections, which use two.
 */
export function compileEdits(edits: VisualEdit[]): string {
  const { rules, fonts } = editRules(edits);
  const imports = [...fonts].map((f) => `@import url("${fontImportUrl(f)}");`);
  const animations = keyframesCss(edits);
  return [...imports, ...rules.map((r) => `${r.selector}{${r.decls.map(([p, v]) => `${p}:${v} !important`).join(';')}}`), ...(animations ? [animations] : [])].join('\n');
}

/** One rule of the edits' stylesheet: its selector list and its declarations (all `!important`). */
export interface EditRule {
  selector: string;
  decls: [string, string][];
}

/**
 * The weight of three ids on every edit's selector (`:is()` counts its strongest choice; `*` is what matches), so an
 * edit wins over the site's and the designs' own !important rules, also ones that name an element by its id (a design
 * restyling YouTube's `#right-arrow::before` fade).
 */
export const EDIT_LIFT = ':is(#ww-lift#ww-lift#ww-lift,*)';

/**
 * A gradient border that follows rounded corners: border-image never does, so the gradient is drawn as the bottom
 * background layer (to the border's outer edge) under the element's fill (to the padding's edge), and the border itself
 * is see-through. It needs a fill that hides the gradient inside (a background colour, or a picture or gradient of
 * the edit's own); without one, or under a text gradient, the border-image stays (square corners).
 */
export function roundGradientBorder(css: Record<string, string>): Record<string, string> {
  const bi = css['border-image'];
  if (!bi || !bi.includes('gradient(') || css['background-clip'] || css['-webkit-text-fill-color']) return css;
  const grad = bi.slice(0, bi.lastIndexOf(')') + 1);
  const own = css['background-image'] && css['background-image'] !== 'none' ? css['background-image'] : '';
  const fill = css['background-color'];
  const solid = !!fill && !/^(transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\)|#0000(0000)?)$/i.test(fill.trim()) && !/,\s*0\s*\)$/.test(fill);
  if (!grad || (!own && !solid)) return css;
  // its own pictures and gradients on top, then its fill (so a picture's see-through parts show the fill, not the
  // border's gradient behind it)
  const inner = [...(own ? topLevelParts(own) : []), ...(solid ? [`linear-gradient(${fill}, ${fill})`] : [])];
  const boxes = [...inner.map(() => 'padding-box'), 'border-box'].join(', ');
  return { ...css, 'border-image': 'none', 'border-color': 'transparent', 'background-image': [...inner, grad].join(', '), 'background-origin': boxes, 'background-clip': boxes };
}

/** The edits' stylesheet as rules (so a live preview can change values in place) and the web fonts it needs. */
export function editRules(edits: VisualEdit[]): { rules: EditRule[]; fonts: Set<string> } {
  const fonts = new Set<string>();
  const rules: EditRule[] = [];
  const rule = (selectors: string[], css: Record<string, string> | undefined) => {
    const decls = Object.entries(css ?? {});
    for (const [p, v] of decls) if (p === 'font-family') for (const f of GOOGLE_FONTS) if (v.includes(f)) fonts.add(f);
    if (decls.length) rules.push({ selector: selectors.join(','), decls });
  };
  const ctl = `:is(${CONTROL_SELECTOR})`;
  const st = (s: string) => `[${STATE_ATTR}~="${s}"]`;
  for (const e of edits) {
    // a group's edit (all like this, a shared style) is one attribute weaker than one element's own: that one wins
    const m = e.target.all ? `[${EDIT_ATTR}~="${e.id}"][${EDIT_ATTR}]${EDIT_LIFT}` : `[${EDIT_ATTR}~="${e.id}"][${EDIT_ATTR}][${EDIT_ATTR}]${EDIT_LIFT}`;
    const p = e.target.pseudo ?? '';
    // Claude's rules for the element itself in a look (&, &:hover, &:focus-visible) come first: a change made in the
    // panel since then wins over them (a change Claude makes later takes the panel's value for it out)
    const own = !p ? (e.rules ?? []).filter((r) => ownRuleFor(r.selector)) : [];
    for (const r of own) rule(withStateMarks(r.selector.split('&').join(m)), withAnimationNames(r.css, e));
    // the page's own edit (not an element added inside the page, which names the body only as where it goes)
    const pageBg = e.target.tag === 'body' && !p && !e.target.all && !e.insert ? pageBackground(e.css) : null;
    if (pageBg) {
      // the page's background: drawn by <html>, which fills the whole window (the body may be shorter, and a design
      // often paints <html>); the body is see-through so nothing is drawn twice (a see-through colour, darker)
      rule([`html:has(> ${m})`], pageBg.html);
      rule([`${m}${p}`], pageBg.body);
    } else rule([`${m}${p}`], roundGradientBorder(e.css));
    // a control's words: text inside it that the site or a design styles itself (a chip's label) takes how the control's
    // words are set to look (also on hover and focus, by inheriting it); links and headings in it, icons, and words
    // given that setting themselves keep their own
    if (e.target.words && !p) {
      const keep = `${ICONS},${m} :is(${KEEP_OWN}),${m} :is(${KEEP_OWN}) *`;
      for (const prop of wordSettings(e)) {
        // under a text gradient, a design's own gradient on the words would cover it
        const decls: Record<string, string> =
          prop === 'color' ? { color: 'inherit', '-webkit-text-fill-color': 'inherit', ...(e.css['-webkit-text-fill-color'] === 'transparent' ? { 'background-image': 'none' } : {}) } : { [prop]: 'inherit' };
        rule([`${m} :not(${keep},[${OWN_TEXT_ATTR}~="${prop}"])`], decls);
      }
    }
    // its own hover, or the control it sits in being pointed at (a control's own look is not set off by an outer one);
    // the state attribute shows it while Edit Mode previews that look
    const owner = e.target.hoverUp ? [`:hover > ${'* > '.repeat(e.target.hoverUp - 1)}${m}${p}`] : [];
    rule([`${m}:hover${p}`, `${ctl}:hover ${m}:not(${ctl})${p}`, ...owner, `${m}${st('hover')}${p}`, `${st('hover')} ${m}${p}`], e.hover && roundGradientBorder(e.hover));
    rule([`${m}:focus-visible${p}`, `${m}:is(input,textarea,select):focus${p}`, `${m}:has(:is(input,textarea,select):focus)${p}`, `${ctl}:focus-visible ${m}:not(${ctl})${p}`, `${m}${st('focus')}${p}`, `${st('focus')} ${m}${p}`], e.focus && roundGradientBorder(e.focus));
    if (e.shapes) {
      const shapes = `${m} :is(path,circle,rect,ellipse,line,polyline,polygon,use,text,image)`;
      const { fill, stroke, ...rest } = e.shapes;
      rule([shapes], rest);
      if (fill) rule([`${shapes}:not([fill="none"])`], { fill });
      if (stroke) rule([`${shapes}:not([stroke="none"])`], { stroke });
    }
    // Claude's rules: `&` is the element (checked when they were made: they reach only it and what is inside it)
    if (!p) for (const r of e.rules ?? []) if (!own.includes(r)) rule(withStateMarks(r.selector.split('&').join(m)), withAnimationNames(r.css, e));
    rule([`${m}::placeholder`], e.placeholder);
    rule([`${m}::marker`, `${m} > li::marker`], e.marker);
  }
  return { rules, fonts };
}

/** An element left out of a group change (Shift-click while "All like this" is on): how to edit it, and its look now. */
export interface LeftOut {
  base: EditBase;
  /** Its current values (computed), for keeping a property the group did not set before. */
  now: Record<string, string>;
}

/** Who a group change reaches: the own edits of the elements it includes, and the elements left out. */
export interface GroupScope {
  included: string[];
  left: LeftOut[];
}

/**
 * The latest change wins for every element it included. A group's rule is weaker than an element's own (so a later
 * change to one element wins over the group), so a change to the group settles what it replaces:
 * - an included element's own value for each changed property is removed: the group's is the latest;
 * - a left-out element keeps what it shows now, with a value of its own ("kept when the others changed") for each
 *   changed property it does not have yet: the group's earlier value, else the value the page shows now.
 * These are ordinary element edits: the editor, versions and Claude see and change them like any other.
 * `preview` (a slider or colour being dragged): an included element's own value is set to the new one instead of being
 * removed. It looks the same, and keeps the fast live preview (which can change values, not take them away); the
 * change that is kept removes it.
 */
export function settleGroupChange(edits: VisualEdit[], before: VisualEdit | undefined, patch: Record<string, string | null>, slot: Slot | undefined, scope: GroupScope, opts: { preview?: boolean } = {}): VisualEdit[] {
  const props = Object.keys(patch).map((p) => p.toLowerCase());
  const setOf = (e: VisualEdit | undefined): Record<string, string> => (e ? (slot ? e[slot] : e.css) : undefined) ?? {};
  const how = slot ? { slot } : {};
  let next = edits;
  for (const id of scope.included) {
    const own = next.find((e) => e.id === id);
    const drop = props.filter((p) => p in setOf(own));
    const value = (p: string) => (opts.preview ? patch[p] ?? patch[p.toLowerCase()] ?? null : null);
    if (own && drop.length) next = upsertEdit(next, { editId: own.id, target: own.target, label: own.label, origin: own.origin }, Object.fromEntries(drop.map((p) => [p, value(p)])), how).edits;
  }
  for (const l of scope.left) {
    // by its id, or by its target (a change made again before the page sent the element's new edit id)
    const key = JSON.stringify(l.base.target);
    const own = next.find((e) => (l.base.editId ? e.id === l.base.editId : !e.target.all && JSON.stringify(e.target) === key));
    const pin: Record<string, string> = {};
    for (const p of props) {
      if (p in setOf(own)) continue; // its own value already wins over the group
      // a hover or focus look cannot be read off the page: only the group's earlier value can be kept
      const keep = setOf(before)[p] ?? (slot ? undefined : l.now[p]);
      if (keep) pin[p] = keep;
    }
    const label = own ? own.label : `${l.base.label} (kept when the others changed)`.slice(0, 80);
    if (Object.keys(pin).length) next = upsertEdit(next, { ...l.base, editId: own?.id, label }, pin, how).edits;
  }
  return next;
}

/**
 * A live preview step (a slider or colour being dragged), compared with the list it was made from. upsertEdit gives
 * a NEW edit a fresh id on every call, so `ids` (kept for the drag, by target) gives it the same id each step: the
 * page can then treat every step as the same change. `changed` is the edits that differ from `base` (new ones
 * included); null when an edit was removed, which only a full preview can show.
 */
export function previewDelta(base: VisualEdit[], next: VisualEdit[], ids: Map<string, string>): { edits: VisualEdit[]; changed: VisualEdit[] | null } {
  const before = new Map(base.map((e) => [e.id, e]));
  const edits: VisualEdit[] = [];
  const changed: VisualEdit[] = [];
  let kept = 0;
  for (const e of next) {
    const old = before.get(e.id);
    if (old) {
      kept++;
      edits.push(e);
      if (old !== e) changed.push(e);
      continue;
    }
    const key = JSON.stringify(e.target);
    const id = ids.get(key) ?? e.id;
    ids.set(key, id);
    const same = id === e.id ? e : { ...e, id };
    edits.push(same);
    changed.push(same);
  }
  return { edits, changed: kept === base.length ? changed : null };
}

/** A page (body) edit's background, moved to <html>; the rest stays on the body, with its own background cleared. */
function pageBackground(css: Record<string, string>): { html: Record<string, string>; body: Record<string, string> } | null {
  const bg = Object.entries(css).filter(([k]) => k.startsWith('background'));
  if (!bg.length) return null;
  const body = Object.fromEntries(Object.entries(css).filter(([k]) => !k.startsWith('background')));
  return { html: Object.fromEntries(bg), body: { ...body, 'background-color': 'transparent', 'background-image': 'none' } };
}

/** The element a change is for: its existing edit (if any) and how to create one. */
export interface EditBase {
  editId?: string;
  target: EditTarget;
  label: string;
  origin: Origin;
}

/**
 * Applies a change to one element's edit and returns the new list. `patch` sets declarations (null removes one);
 * `text` sets (or with null removes) its text; `all` turns "this and the others like it" on (a selector) or off (null).
 * `by`: who made the change (none: the user). An edit left with nothing in it is removed.
 */
export function upsertEdit(
  edits: VisualEdit[],
  base: EditBase,
  patch: Record<string, string | null>,
  opts: { text?: string | null; all?: string | null; slot?: Slot; move?: VisualEdit['move'] | null; behavior?: Behavior | null; rules?: ScopedRule[] | null; keyframes?: ScopedKeyframes[] | null; by?: VisualEdit['by'] } = {},
): { edits: VisualEdit[]; editId: string | undefined } {
  const old = base.editId ? edits.find((e) => e.id === base.editId) : undefined;
  const slots: Slots = {};
  for (const k of SLOTS) if (old?.[k]) slots[k] = { ...old[k] };
  // the patch goes to the edit's own css, or to one of its style sets (hover, the icon's shapes, ...)
  const css: Record<string, string> = opts.slot ? { ...(slots[opts.slot] ?? {}) } : { ...(old?.css ?? {}) };
  for (const [p, v] of Object.entries(patch)) {
    const prop = p.toLowerCase();
    if (v === null || v === '') delete css[prop];
    else {
      const clean = cleanValue(prop, v);
      if (clean !== null) css[prop] = clean;
    }
  }
  if (opts.slot) {
    if (Object.keys(css).length) slots[opts.slot] = css;
    else delete slots[opts.slot];
  }
  const ownCss = opts.slot ? { ...(old?.css ?? {}) } : css;
  let move = old?.move;
  if (opts.move === null) move = undefined;
  else if (opts.move) move = opts.move;
  let behavior = old?.behavior;
  if (opts.behavior === null) behavior = undefined;
  else if (opts.behavior) behavior = opts.behavior;
  let rules = old?.rules;
  if (opts.rules === null) rules = undefined;
  else if (opts.rules) rules = cleanScopedRules(opts.rules);
  // the latest change wins: what is set now in a look is taken out of Claude's rule for the element in that look
  else if (!opts.slot || opts.slot === 'hover' || opts.slot === 'focus')
    rules = withoutRuleProps(
      rules,
      opts.slot ?? 'normal',
      Object.entries(patch).filter(([, v]) => v !== null && v !== '').map(([p]) => p.toLowerCase()),
    );
  if (!rules?.length) rules = undefined;
  let keyframes = old?.keyframes;
  if (opts.keyframes === null) keyframes = undefined;
  else if (opts.keyframes) keyframes = cleanKeyframes(opts.keyframes);
  if (!keyframes?.length) keyframes = undefined;
  let text = old?.text;
  if (opts.text === null) text = undefined;
  else if (typeof opts.text === 'string') text = opts.text.slice(0, 500);
  const target: EditTarget = { ...(old?.target ?? base.target) };
  // an overlay edit made before its owner was recorded learns it
  if (old && base.target.hoverUp && !target.hoverUp) target.hoverUp = base.target.hoverUp;
  // and one made before its words were followed learns that (a button edited earlier)
  if (old && base.target.words && !target.words && !target.pseudo) target.words = true;
  if (opts.all === null) delete target.all;
  else if (typeof opts.all === 'string' && isSafeSelector(opts.all)) target.all = opts.all;
  if (target.all || target.pseudo) {
    text = undefined;
    move = undefined;
    behavior = undefined;
  }
  if (target.pseudo) {
    rules = undefined;
    keyframes = undefined;
  }
  // who set its text colour: whoever changes it now, else whoever did before
  const colourBy = !opts.slot && COLOUR_PROPS.some((p) => p in patch) ? opts.by : old?.colourBy;
  const others = edits.filter((e) => e.id !== old?.id);
  if (!hasContent({ css: ownCss, text, insert: old?.insert, move, behavior, rules, ...slots })) return { edits: others, editId: undefined };
  const id = old?.id ?? newEditId();
  const next: VisualEdit = { id, target, label: old?.label ?? base.label.slice(0, 80), origin: base.origin, css: ownCss, ...(text !== undefined ? { text } : {}), ...(old?.insert ? { insert: old.insert } : {}), ...slots, ...(move ? { move } : {}), ...(behavior ? { behavior } : {}), ...(rules ? { rules } : {}), ...(keyframes ? { keyframes } : {}), updatedAt: Date.now(), ...(opts.by ? { by: opts.by } : {}), ...(colourBy ? { colourBy } : {}) };
  return { edits: old ? edits.map((e) => (e.id === id ? next : e)) : [...edits, next], editId: id };
}
