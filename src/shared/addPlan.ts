/**
 * Add with Claude (docs/spec-add-with-claude.md): what Claude answers, checked. One request adds up to 12 elements,
 * each with its own place; a repeating one ("each:<ref>") counts once however many copies it shows. Pictures are
 * drawn (an SVG Claude writes) or painted (the image model), and shared by id between the elements that show them.
 *
 * Pure functions, so the background (which reads the answer) and the tests use the same rules.
 */
import { parseDeclarations, type VisualEdit } from './edits';
import type { AddItem } from './editorProtocol';

/** Most elements one answer may add (a repeating one counts once). */
export const MAX_ADD_ELEMENTS = 12;
/** Most copies of one repeating element shown at a time. */
export const MAX_COPIES = 200;
/** Most pictures one answer may make. */
export const MAX_ADD_PICTURES = 4;
/** The safety ceiling for a drawn picture (Claude is asked to stay under about 30 KB). */
export const MAX_SVG_CHARS = 200_000;

export const ADD_KINDS = ['text', 'heading', 'button', 'divider', 'box', 'picture'] as const;
export type AddKind = (typeof ADD_KINDS)[number];
export type AddPosition = 'before' | 'after' | 'inside';
export type PictureShape = 'wide' | 'tall' | 'square';

/** One element to add. `place`: a ref from the outline, "selected", "free", or "each:<ref>" (one next to each like it). */
export interface AddPlanElement {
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

/** A picture Claude drew, one it described for painting, or (once stored) its token. */
export type AddPicture = { id: string; svg: string } | { id: string; paint: { prompt: string; shape: PictureShape; transparent: boolean } } | { id: string; token: string };

/** A follow-up's change to an element added earlier this session (by its name, a1, a2, …). */
export interface AddChange {
  name: string;
  css: Record<string, string>;
  text?: string;
  picture?: string;
}

export interface AddPlan {
  elements: AddPlanElement[];
  /** Follow-ups: what changes about elements added earlier this session, and which of them go. */
  changes: AddChange[];
  remove: string[];
  pictures: AddPicture[];
  limits: string;
  reply: string;
}

const oneLine = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const PICTURE_ID = /^[a-z0-9-]{1,30}$/;

/** A place Claude may name: a ref it was shown, the selection (when there is one), floating, or each like a ref. */
function readPlace(v: unknown, hasSelection: boolean): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (/^r\d{1,3}$/.test(s) || (s === 'selected' && hasSelection) || s === 'free') return s;
  const each = /^each:(r\d{1,3}|selected)$/.exec(s);
  if (each && (each[1] !== 'selected' || hasSelection)) return s;
  return 'free';
}

/**
 * Claude's add_element answer as a plan: at most 12 elements and 4 pictures, places it was given, declarations
 * parsed (no url(): a picture comes only from `picture`), behaviours as plain values (checked fully on the page).
 * `painting`: the person turned Paint pictures on (else a description to paint is not used).
 */
export function readAddPlan(raw: unknown, opts: { hasSelection: boolean; painting: boolean; behavior: (v: unknown) => Record<string, unknown> | undefined; names?: string[] }): AddPlan {
  const out = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pictures: AddPicture[] = [];
  for (const p of (Array.isArray(out.pictures) ? out.pictures : []).slice(0, MAX_ADD_PICTURES)) {
    const x = (p ?? {}) as Record<string, unknown>;
    const id = typeof x.id === 'string' && PICTURE_ID.test(x.id) ? x.id : '';
    if (!id || pictures.some((q) => q.id === id)) continue;
    const paint = (x.paint ?? null) as Record<string, unknown> | null;
    if (opts.painting && paint && typeof paint.prompt === 'string' && paint.prompt.trim()) {
      const shape = paint.shape === 'wide' || paint.shape === 'tall' ? paint.shape : 'square';
      pictures.push({ id, paint: { prompt: paint.prompt.trim().slice(0, 1000), shape, transparent: paint.transparent !== false } });
    } else if (typeof x.svg === 'string' && x.svg.length <= MAX_SVG_CHARS && /<svg[\s>]/i.test(x.svg)) pictures.push({ id, svg: x.svg });
  }
  const known = new Set(pictures.map((p) => p.id));
  const elements: AddPlanElement[] = [];
  for (const e of (Array.isArray(out.elements) ? out.elements : []).slice(0, MAX_ADD_ELEMENTS)) {
    const x = (e ?? {}) as Record<string, unknown>;
    const kind = (ADD_KINDS as readonly string[]).includes(String(x.kind)) ? (x.kind as AddKind) : 'text';
    const picture = typeof x.picture === 'string' && known.has(x.picture) ? x.picture : undefined;
    // a picture element shows its picture; one whose picture could not be made is left out
    if (kind === 'picture' && !picture) continue;
    const { css } = parseDeclarations(typeof x.declarations === 'string' ? x.declarations : '');
    for (const [k, v] of Object.entries(css)) if (/url\(/i.test(v)) delete css[k];
    const place = readPlace(x.place, opts.hasSelection);
    const every = Number(x.every);
    const behavior = opts.behavior(x.behavior);
    elements.push({
      kind,
      place,
      position: x.position === 'before' || x.position === 'inside' ? x.position : 'after',
      text: kind === 'picture' || kind === 'divider' ? '' : oneLine(x.text, 500),
      css,
      ...(place.startsWith('each:') && Number.isInteger(every) && every >= 2 && every <= 50 ? { every } : {}),
      ...(behavior ? { behavior } : {}),
      ...(picture ? { picture } : {}),
    });
  }
  // follow-ups: only names of elements added earlier this session (they were listed to Claude)
  const names = new Set(opts.names ?? []);
  const remove = [...new Set((Array.isArray(out.remove) ? out.remove : []).filter((n): n is string => typeof n === 'string' && names.has(n)))];
  const changes: AddChange[] = [];
  for (const c of (Array.isArray(out.changes) ? out.changes : []).slice(0, MAX_ADD_ELEMENTS)) {
    const x = (c ?? {}) as Record<string, unknown>;
    if (typeof x.name !== 'string' || !names.has(x.name) || remove.includes(x.name)) continue;
    const { css } = parseDeclarations(typeof x.declarations === 'string' ? x.declarations : '');
    for (const [k, v] of Object.entries(css)) if (/url\(/i.test(v)) delete css[k];
    const picture = typeof x.picture === 'string' && known.has(x.picture) ? x.picture : undefined;
    const text = typeof x.text === 'string' ? oneLine(x.text, 500) : undefined;
    if (Object.keys(css).length || text !== undefined || picture) changes.push({ name: x.name, css, ...(text !== undefined ? { text } : {}), ...(picture ? { picture } : {}) });
  }
  const shown = (id: string) => elements.some((e) => e.picture === id) || changes.some((c) => c.picture === id);
  return { elements, changes, remove, pictures: pictures.filter((p) => shown(p.id)), limits: oneLine(out.limits, 400), reply: oneLine(out.reply, 300) };
}

/** How a picture shows on the element that carries it (its size comes from Claude's CSS). */
export function pictureCss(token: string): Record<string, string> {
  return { 'background-image': `url("${token}")`, 'background-size': 'contain', 'background-position': 'center', 'background-repeat': 'no-repeat' };
}

/** Where the person said it goes (the Where dropdown): Claude decides, floating, next to the selection, or next to each like it. */
export type AddWhere = 'auto' | 'free' | AddPosition | 'each';

/** What Claude is told about a Where the person chose (none for "Where it fits"). */
export function placementFor(where: AddWhere): string | undefined {
  if (where === 'auto') return undefined;
  if (where === 'free') return 'free: floating on top of the page where the user is looking';
  if (where === 'each') return 'each:selected: next to each element like the selected one, repeating';
  return `${where} the selected element`;
}

/**
 * The plan as items the page adds (one change). Where the person chose a place, it is kept; the request can still
 * make it repeat ("each:"). Under "Where it fits" Claude's places are used: outline refs (as tree ids), the selection,
 * floating, or each like one of those. `tokens`: stored pictures by id. Elements whose place or picture is missing are
 * left out, and counted.
 */
export function planItems(plan: AddPlan, ctx: { where: AddWhere; selectedId: string | null; refs: Record<string, string>; tokens: Record<string, string>; newId: () => string }): { items: AddItem[]; skipped: number } {
  const idOf = (ref: string) => (ref === 'selected' ? ctx.selectedId : ctx.refs[ref] ?? null);
  // a behaviour's parts of the page: refs (or the selection) become tree ids the page can find
  const part = (v: unknown) => (v === 'top' ? 'top' : typeof v === 'string' && idOf(v) ? { id: idOf(v)! } : null);
  const items: AddItem[] = [];
  let skipped = 0;
  for (const e of plan.elements) {
    const token = e.picture ? ctx.tokens[e.picture] : undefined;
    if (e.picture && !token) {
      skipped++;
      continue;
    }
    const asked = e.place.startsWith('each:') ? e.place.slice(5) : e.place;
    const repeats = e.place.startsWith('each:') || ctx.where === 'each';
    let at: AddItem['at'];
    let position = e.position;
    if (ctx.where === 'free') at = 'free';
    else if (ctx.where !== 'auto') {
      // the person's place, kept (Claude may only choose inside each one for "next to each one like it")
      if (!ctx.selectedId) return { items: [], skipped: plan.elements.length };
      at = { id: ctx.selectedId };
      position = ctx.where === 'each' ? (e.position === 'inside' ? 'inside' : 'after') : ctx.where;
    } else if (asked === 'free') at = 'free';
    else {
      const id = idOf(asked);
      if (!id) {
        skipped++;
        continue;
      }
      at = { id };
    }
    const b = e.behavior;
    const behavior = b ? { ...b, ...(typeof b.to === 'string' ? { to: part(b.to) } : {}), ...('target' in b ? { target: part(b.target) } : {}) } : undefined;
    items.push({
      id: ctx.newId(),
      kind: e.kind === 'picture' ? 'image' : e.kind,
      position,
      css: token ? { ...e.css, ...pictureCss(token) } : e.css,
      text: e.text,
      at,
      ...(behavior ? { behavior } : {}),
      ...(repeats && at !== 'free' ? { repeat: e.every ? { every: e.every } : {} } : {}),
    });
  }
  return { items, skipped };
}

/** One message of this session's Add with Claude conversation: what was asked, answered, and added (edit ids). */
export interface AddTurn {
  request: string;
  reply: string;
  added: string[];
}

/** From this many earlier messages on, the panel warns that each request sends a lot of earlier context. */
export const LONG_SESSION = 10;

/**
 * This session's earlier messages for Claude: each request and reply, and what it added that is still on the page,
 * by a short name (a1, a2, …) Claude can change or remove it by. Undone or deleted elements are left out.
 */
export function sessionSummary(turns: AddTurn[], edits: VisualEdit[]): { text: string; names: Record<string, string> } {
  const names: Record<string, string> = {};
  let n = 0;
  const lines: string[] = [];
  turns.forEach((t, i) => {
    lines.push(`${i + 1}. User: ${t.request.replace(/\s+/g, ' ').slice(0, 300)}`, `   You: ${t.reply.replace(/\s+/g, ' ').slice(0, 300)}`);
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

/** The follow-up's changes as edits to make: the element's id, its new styles (a new picture included) and words. */
export function planChanges(plan: AddPlan, names: Record<string, string>, tokens: Record<string, string>): { changes: { id: string; css: Record<string, string>; text?: string }[]; remove: string[] } {
  const changes = plan.changes.flatMap((c) => {
    const id = names[c.name];
    const token = c.picture ? tokens[c.picture] : undefined;
    if (!id || (c.picture && !token && !Object.keys(c.css).length && c.text === undefined)) return [];
    return [{ id, css: token ? { ...c.css, ...pictureCss(token) } : c.css, ...(c.text !== undefined ? { text: c.text } : {}) }];
  });
  return { changes, remove: plan.remove.map((n) => names[n]).filter((id): id is string => !!id) };
}
