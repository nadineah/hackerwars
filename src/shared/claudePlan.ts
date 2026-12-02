/**
 * The Claude box (docs/spec-claude-box.md): one request changes what is selected, adds new elements, or both. This
 * reads Claude's answer and checks it, turns it into what the page adds, builds decorations, and keeps the
 * conversation each selection has while Edit Mode is open.
 *
 * Pure functions, shared by the background (reading the answer), the side panel (applying it) and the tests.
 */
import { parseDeclarations, type MovePosition, type VisualEdit } from './edits';
import type { AddItem } from './editorProtocol';
import { AI_CONTEXT_KINDS, type AiChange, type AiContextKind } from './types';

/** Most elements one answer adds (a repeating one counts once, however many copies it shows). */
export const MAX_ADD_ELEMENTS = 12;
/** Most copies of one repeating element shown at a time. */
export const MAX_COPIES = 200;
/** Most pictures one answer makes. */
export const MAX_PICTURES = 4;
/** The safety ceiling for a drawn picture (Claude is asked to stay under about 30 KB). */
export const MAX_SVG_CHARS = 200_000;
/** From this many earlier messages on, the panel warns that each request sends a lot of earlier context. */
export const LONG_SESSION = 10;

export const ADD_KINDS = ['text', 'heading', 'button', 'divider', 'box', 'picture'] as const;
export type AddKind = (typeof ADD_KINDS)[number];
export type AddPosition = 'before' | 'after' | 'inside';
export type PictureShape = 'wide' | 'tall' | 'square';
export type PictureAs = 'background' | 'decoration' | 'image';
export type DecorationSpot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'before-words' | 'after-words';
const SPOTS: DecorationSpot[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'before-words', 'after-words'];
const MOVE_POSITIONS: MovePosition[] = ['before', 'after', 'first', 'last'];

/** A picture Claude drew, one it described for painting, or (once stored) its token. */
export type Picture = { id: string; svg: string } | { id: string; paint: { prompt: string; shape: PictureShape; transparent: boolean } } | { id: string; token: string };

/** One new element. `place`: "selected", an outline ref (r3), "free", or "each:selected" / "each:r3" (repeating). */
export interface NewElement {
  kind: AddKind;
  place: string;
  position: AddPosition;
  text: string;
  css: Record<string, string>;
  /** About every n-th of a repeating place (2–50); absent: every one. */
  every?: number;
  behavior?: Record<string, unknown>;
  /** The id of a picture in `pictures` it shows. */
  picture?: string;
}

/** A follow-up's change to an element this conversation added (by its name, a1, a2, …). */
export interface Update {
  name: string;
  css: Record<string, string>;
  text?: string;
  picture?: string;
}

/** What happens to the selection itself, besides style changes. */
export interface SelectionPlan {
  picture?: { id: string; as: PictureAs; spot: DecorationSpot; size: string };
  text?: string;
  move?: { to: string; position: MovePosition };
  behavior?: Record<string, unknown>;
  /** Take it away (only an element added with Whimsy Web). */
  remove?: boolean;
}

export interface ClaudePlan {
  /** What Claude asked to see first (then nothing else is used). */
  need: AiContextKind[];
  /** Style changes: to the selection, every one like it, the page, or a ref it was given. */
  changes: AiChange[];
  selection: SelectionPlan;
  elements: NewElement[];
  updates: Update[];
  /** Names (a1, …) of elements this conversation added, to take away. */
  remove: string[];
  /** Refs it was given (r3, e12) to take away: the panel removes only ones added with Whimsy Web. */
  removeRefs: string[];
  pictures: Picture[];
  limits: string;
  reply: string;
}

/** What the request may name: change targets and move refs it was given, places, and this conversation's names. */
export interface PlanScope {
  /** Targets besides "selection" (similar, page, r3, e12). */
  targets: string[];
  /** Something is selected; "selected" can be a place (one element, or all like it; not the page or a decoration). */
  hasSelection: boolean;
  canPlaceNext: boolean;
  /** This conversation's added elements still on the page. */
  names: string[];
  painting: boolean;
  /** The second call: no more asking. */
  final: boolean;
  /** A behaviour as plain values (the page checks it fully), or undefined. */
  behavior: (v: unknown) => Record<string, unknown> | undefined;
}

const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const PICTURE_ID = /^[a-z0-9-]{1,30}$/;
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Declarations without url(): a picture comes only from a picture Claude made. */
function styles(v: unknown): Record<string, string> {
  const { css } = parseDeclarations(typeof v === 'string' ? v : '');
  for (const [k, x] of Object.entries(css)) if (/url\(/i.test(x)) delete css[k];
  return css;
}

/** Drawn pictures (an SVG), or, with Paint pictures on, ones described for the image model; at most 4, ids unique. */
export function readPictures(raw: unknown, painting: boolean): Picture[] {
  const pictures: Picture[] = [];
  for (const p of (Array.isArray(raw) ? raw : []).slice(0, MAX_PICTURES)) {
    const x = obj(p) ?? {};
    const id = typeof x.id === 'string' && PICTURE_ID.test(x.id) ? x.id : '';
    if (!id || pictures.some((q) => q.id === id)) continue;
    const paint = obj(x.paint);
    if (painting && paint && typeof paint.prompt === 'string' && paint.prompt.trim()) {
      const shape = paint.shape === 'wide' || paint.shape === 'tall' ? paint.shape : 'square';
      pictures.push({ id, paint: { prompt: paint.prompt.trim().slice(0, 1000), shape, transparent: paint.transparent !== false } });
    } else if (typeof x.svg === 'string' && x.svg.length <= MAX_SVG_CHARS && /<svg[\s>]/i.test(x.svg)) pictures.push({ id, svg: x.svg });
  }
  return pictures;
}

/** A decoration's size: a length between 8 and 400 px (px, em or rem), else 48px. */
function cleanSize(v: unknown): string {
  const m = typeof v === 'string' ? /^(\d{1,3}(?:\.\d+)?)(px|em|rem)$/.exec(v.trim()) : null;
  if (!m) return '48px';
  const px = Number(m[1]) * (m[2] === 'px' ? 1 : 16);
  return px >= 8 && px <= 400 ? `${m[1]}${m[2]}` : '48px';
}

/** A place Claude may name: the selection (when it can hold one), an outline ref, floating, or each like one of those. */
function readPlace(v: unknown, s: PlanScope): string | null {
  const p = typeof v === 'string' ? v.trim() : '';
  const at = p.startsWith('each:') ? p.slice(5) : p;
  if (p === 'free') return p;
  if (at === 'selected') return s.canPlaceNext ? p : null;
  return /^r\d{1,3}$/.test(at) && s.targets.includes(at) ? p : null;
}

/** Claude's answer, checked: only what it was offered, within the limits. */
export function readPlan(raw: unknown, s: PlanScope): ClaudePlan {
  const out = obj(raw) ?? {};
  const allowed = new Set(['selection', ...s.targets]);
  const need = s.final || !s.hasSelection ? [] : (Array.isArray(out.need_context) ? out.need_context : []).filter((k): k is AiContextKind => (AI_CONTEXT_KINDS as string[]).includes(String(k)));

  const changes: AiChange[] = [];
  for (const c of (Array.isArray(out.changes) ? out.changes : []).slice(0, 24)) {
    const x = obj(c) ?? {};
    const target = String(x.target ?? '');
    if (!allowed.has(target) || (target === 'selection' && !s.hasSelection)) continue;
    const state = x.state === 'hover' || x.state === 'focus' ? x.state : 'normal';
    const { css } = parseDeclarations(typeof x.declarations === 'string' ? x.declarations : '');
    // url() only for what the context showed (ww-asset-art tokens, data:image): the page cleans it again
    if (!Object.keys(css).length && !(target === 'selection' && state === 'normal')) continue;
    changes.push({ target, state, css });
  }

  const pictures = readPictures(out.pictures, s.painting);
  const made = new Set(pictures.map((p) => p.id));

  // the selection itself
  const sel = obj(out.selection) ?? {};
  const selection: SelectionPlan = {};
  if (s.hasSelection) {
    const p = obj(sel.picture);
    if (p && typeof p.id === 'string' && made.has(p.id)) {
      const as: PictureAs = p.as === 'decoration' || p.as === 'image' ? p.as : 'background';
      selection.picture = { id: p.id, as, spot: SPOTS.includes(p.spot as DecorationSpot) ? (p.spot as DecorationSpot) : 'top-right', size: cleanSize(p.size) };
    }
    const text = oneLine(sel.text, 500);
    if (text) selection.text = text;
    const m = obj(sel.move);
    if (m && typeof m.to === 'string' && s.targets.includes(m.to) && /^[re]\d+$/.test(m.to) && MOVE_POSITIONS.includes(m.position as MovePosition)) selection.move = { to: m.to, position: m.position as MovePosition };
    const behavior = s.behavior(sel.behavior);
    if (behavior) selection.behavior = behavior;
    if (sel.remove === true) selection.remove = true;
  }

  // new elements
  const elements: NewElement[] = [];
  for (const e of (Array.isArray(out.elements) ? out.elements : []).slice(0, MAX_ADD_ELEMENTS)) {
    const x = obj(e) ?? {};
    const kind = (ADD_KINDS as readonly string[]).includes(String(x.kind)) ? (x.kind as AddKind) : 'text';
    const picture = typeof x.picture === 'string' && made.has(x.picture) ? x.picture : undefined;
    const place = readPlace(x.place, s);
    // a picture element shows its picture; one without, or without a place it was offered, is left out
    if ((kind === 'picture' && !picture) || !place) continue;
    const every = Number(x.every);
    const behavior = s.behavior(x.behavior);
    elements.push({
      kind,
      place,
      position: x.position === 'before' || x.position === 'inside' ? x.position : 'after',
      text: kind === 'picture' || kind === 'divider' ? '' : oneLine(x.text, 500),
      css: styles(x.declarations),
      ...(place.startsWith('each:') && Number.isInteger(every) && every >= 2 && every <= 50 ? { every } : {}),
      ...(behavior ? { behavior } : {}),
      ...(picture ? { picture } : {}),
    });
  }

  // follow-ups: only names of elements this conversation added (they were listed to Claude)
  const names = new Set(s.names);
  const asked = [...new Set((Array.isArray(out.remove) ? out.remove : []).filter((n): n is string => typeof n === 'string'))];
  const remove = asked.filter((n) => names.has(n));
  const removeRefs = asked.filter((r) => /^[re]\d+$/.test(r) && s.targets.includes(r));
  const updates: Update[] = [];
  for (const c of (Array.isArray(out.update) ? out.update : []).slice(0, MAX_ADD_ELEMENTS)) {
    const x = obj(c) ?? {};
    if (typeof x.name !== 'string' || !names.has(x.name) || remove.includes(x.name)) continue;
    const css = styles(x.declarations);
    const picture = typeof x.picture === 'string' && made.has(x.picture) ? x.picture : undefined;
    const text = typeof x.text === 'string' ? oneLine(x.text, 500) : undefined;
    if (Object.keys(css).length || text !== undefined || picture) updates.push({ name: x.name, css, ...(text !== undefined ? { text } : {}), ...(picture ? { picture } : {}) });
  }

  const shown = (id: string) => selection.picture?.id === id || elements.some((e) => e.picture === id) || updates.some((u) => u.picture === id);
  const plan: ClaudePlan = { need: [], changes, selection, elements, updates, remove, removeRefs, pictures: pictures.filter((p) => shown(p.id)), limits: oneLine(out.limits, 400), reply: oneLine(out.reply, 300) };
  // asking to see more first: nothing else is used (it answers again after the look)
  return need.length && !acts(plan) ? { ...plan, need } : plan;
}

/** Does the plan do anything? */
export function acts(p: ClaudePlan): boolean {
  const sel = p.selection;
  return !!(p.changes.length || p.elements.length || p.updates.length || p.remove.length || p.removeRefs.length || sel.picture || sel.text || sel.move || sel.behavior || sel.remove);
}

/** How a picture shows on an added element (its size comes from Claude's CSS). */
export function pictureCss(token: string): Record<string, string> {
  return { 'background-image': `url("${token}")`, 'background-size': 'contain', 'background-position': 'center', 'background-repeat': 'no-repeat' };
}

/**
 * The new elements as items the page adds: places become tree ids (`refs`: outline refs; `selectedId`: the selection),
 * repeating ones repeat, pictures show their stored token. Ones whose place or picture is missing are left out, and
 * counted.
 */
export function planItems(plan: ClaudePlan, ctx: { selectedId: string | null; refs: Record<string, string>; tokens: Record<string, string>; newId: () => string }): { items: AddItem[]; skipped: number } {
  const idOf = (ref: string) => (ref === 'selected' ? ctx.selectedId : ctx.refs[ref] ?? null);
  // a behaviour's parts of the page: refs (or the selection) become tree ids the page can find
  const part = (v: unknown) => (v === 'top' ? 'top' : typeof v === 'string' && idOf(v) ? { id: idOf(v)! } : null);
  const items: AddItem[] = [];
  let skipped = 0;
  for (const e of plan.elements) {
    const token = e.picture ? ctx.tokens[e.picture] : undefined;
    const repeats = e.place.startsWith('each:');
    const asked = repeats ? e.place.slice(5) : e.place;
    const id = asked === 'free' ? null : idOf(asked);
    if ((e.picture && !token) || (asked !== 'free' && !id)) {
      skipped++;
      continue;
    }
    const b = e.behavior;
    const behavior = b ? { ...b, ...(typeof b.to === 'string' ? { to: part(b.to) } : {}), ...('target' in b ? { target: part(b.target) } : {}) } : undefined;
    items.push({
      id: ctx.newId(),
      kind: e.kind === 'picture' ? 'image' : e.kind,
      position: e.position,
      css: token ? { ...e.css, ...pictureCss(token) } : e.css,
      text: e.text,
      at: id ? { id } : 'free',
      ...(behavior ? { behavior } : {}),
      ...(repeats && id ? { repeat: e.every ? { every: e.every } : {} } : {}),
    });
  }
  return { items, skipped };
}

/** The follow-up's updates and removals as edits to make (by edit id; a new picture becomes its styles). */
export function planUpdates(plan: ClaudePlan, names: Record<string, string>, tokens: Record<string, string>): { changes: { id: string; css: Record<string, string>; text?: string }[]; remove: string[] } {
  const changes = plan.updates.flatMap((c) => {
    const id = names[c.name];
    const token = c.picture ? tokens[c.picture] : undefined;
    const css = token ? { ...c.css, ...pictureCss(token) } : c.css;
    if (!id || (!Object.keys(css).length && c.text === undefined)) return [];
    return [{ id, css, ...(c.text !== undefined ? { text: c.text } : {}) }];
  });
  return { changes, remove: plan.remove.map((n) => names[n]).filter((id): id is string => !!id) };
}

// ---- decorations (a picture drawn by the selection's own ::before / ::after)

/**
 * A decoration's CSS, built here (never taken from Claude). In a corner it takes no room and ignores the pointer (the
 * element becomes a positioning box if it is not one); before or after its words it sits in the line.
 */
export function decorationCss(spot: DecorationSpot, size: string, token: string, elementStatic: boolean): { pseudo: Record<string, string>; element: Record<string, string> } {
  const picture = { content: '""', 'background-image': `url("${token}")`, 'background-size': 'contain', 'background-position': 'center', 'background-repeat': 'no-repeat', 'pointer-events': 'none' };
  if (spot === 'before-words' || spot === 'after-words') {
    const gap: Record<string, string> = spot === 'before-words' ? { 'margin-right': '0.35em' } : { 'margin-left': '0.35em' };
    return { pseudo: { ...picture, display: 'inline-block', width: size, height: size, 'vertical-align': 'middle', ...gap }, element: {} };
  }
  const [v, h] = spot.split('-');
  const inset = 'calc(-0.25 * ' + size + ')';
  return {
    pseudo: { ...picture, position: 'absolute', width: size, height: size, [v]: inset, [h]: inset, 'z-index': '2' },
    element: elementStatic ? { position: 'relative' } : {},
  };
}

/** Which of ::before / ::after a decoration goes on: its own side for before/after the words; a corner takes either. */
export function decorationPseudo(spot: DecorationSpot, free: ('::before' | '::after')[]): '::before' | '::after' | null {
  const want = spot === 'before-words' ? '::before' : '::after';
  if (free.includes(want)) return want;
  return spot === 'before-words' || spot === 'after-words' ? null : free[0] ?? null;
}

// ---- a conversation per selection (while Edit Mode is open on this page)

/**
 * One message: what was asked, the reply, what could not be done, and what it added (edit ids). And what it changed:
 * in words for Claude (`changed`), the elements by tree id (`touched`), and what it looked at around the selection
 * (`looked`): a follow-up shows Claude those again as they look now ("they still do not match").
 */
export interface ClaudeTurn {
  request: string;
  reply: string;
  limits: string;
  added: string[];
  changed?: string;
  touched?: string[];
  looked?: AiContextKind[];
}

/** What a conversation changed and looked at so far: the elements (tree ids) and the kinds of context, once each. */
export function followUpLook(turns: ClaudeTurn[]): { ids: string[]; kinds: AiContextKind[] } {
  return { ids: [...new Set(turns.flatMap((t) => t.touched ?? []))].slice(-24), kinds: [...new Set(turns.flatMap((t) => t.looked ?? []))] };
}

/** The key of a selection's conversation: the group ("all like this"), elements picked together, one, or the page. */
export function conversationKey(sel: { id: string; multi?: { group?: string; ids: string[] } } | null): string {
  if (!sel) return 'page';
  if (sel.multi?.group) return `group:${sel.multi.group}`;
  if (sel.multi) return `many:${[...sel.multi.ids].sort().join(',')}`;
  return sel.id;
}

/**
 * A conversation for Claude: each request and reply, and what it added that is still on the page, by a short name
 * (a1, a2, …) Claude can change or remove it by. Undone or deleted elements are left out.
 */
export function conversationText(turns: ClaudeTurn[], edits: VisualEdit[]): { text: string; names: Record<string, string> } {
  const names: Record<string, string> = {};
  let n = 0;
  const lines: string[] = [];
  turns.forEach((t, i) => {
    lines.push(`${i + 1}. User: ${t.request.replace(/\s+/g, ' ').slice(0, 300)}`, `   You: ${t.reply.replace(/\s+/g, ' ').slice(0, 300)}`);
    if (t.changed) lines.push(`   You changed: ${t.changed.slice(0, 1200)}`);
    if (t.limits) lines.push(`   Not done: ${t.limits.replace(/\s+/g, ' ').slice(0, 300)}`);
    for (const id of t.added) {
      const e = edits.find((x) => x.id === id && x.insert);
      if (!e?.insert) continue;
      const name = `a${++n}`;
      names[name] = id;
      lines.push(`   ${name}: ${describeAdded(e)}`);
    }
  });
  return { text: lines.join('\n'), names };
}

/** What Claude added this element for (in any conversation this session): that request and the reply. */
export function addedFor(editId: string | undefined, all: Record<string, ClaudeTurn[]>): string | undefined {
  if (!editId) return undefined;
  for (const turns of Object.values(all)) {
    const t = turns.find((x) => x.added.includes(editId));
    if (t) return `"${t.request.replace(/\s+/g, ' ').slice(0, 300)}" (you replied: "${t.reply.replace(/\s+/g, ' ').slice(0, 300)}")`;
  }
  return undefined;
}

/** An added element in a few words: its kind, words, where it repeats, its picture and a little of its look. */
function describeAdded(e: VisualEdit): string {
  const ins = e.insert!;
  const picture = /ww-asset-art:/.test(e.css['background-image'] ?? '');
  const look = Object.entries(e.css)
    .filter(([k]) => k !== 'background-image')
    .slice(0, 8)
    .map(([k, v]) => `${k}: ${v.slice(0, 40)}`)
    .join('; ');
  return [
    picture ? 'picture' : ins.kind,
    e.text ? `"${e.text.slice(0, 80)}"` : '',
    ins.each ? `repeats next to each like it${ins.every ? ` (every ${ins.every})` : ''}` : `${ins.position} its place`,
    look ? `look: ${look}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}
