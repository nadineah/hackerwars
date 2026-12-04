import { BEHAVIOR_NAMES, BEHAVIOR_TYPES, type BehaviorType } from './behaviors';
import { EDIT_ATTR, INSERT_DEFAULTS, INSERT_KINDS, newEditId, upsertEdit, validateEdits, type EditTarget, type InsertKind, type Origin, type VisualEdit } from './edits';

/**
 * The chat's built-in behaviours (the same ones as the Claude box's: docs/spec-behaviours.md). The chat names an
 * element by selector and gives it a behaviour, or adds a new element there for it (live ones, like a clock, are always
 * on an added element). They become element edits like the box's: shown in Edit Mode, adjustable there, and seen and
 * changed by both. Never scripts: only the built-in behaviours and their checked settings.
 */

/** At most this many in one answer. */
const MAX_ITEMS = 12;
const POSITIONS = ['before', 'after', 'inside'] as const;

export interface ChatBehavior {
  /** The element: any selector on the page, or an element edit's own ([data-ww-e~="e…"]). */
  selector: string;
  /** A new element there that does it (live behaviours need one). */
  add?: { kind: InsertKind; position: (typeof POSITIONS)[number]; text?: string; css?: Record<string, string> };
  /** The behaviour and its settings (parts it names are selectors), or "none": take its behaviour off (remove: true). */
  behavior: Record<string, unknown> | 'none';
}

/** What the page says a selector finds: the element's target (as Edit Mode makes it), and how many it matches. */
export interface Found {
  target: EditTarget;
  label: string;
  origin: Origin;
  count: number;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** The chat's behaviours as it answered them, shape checked (the settings are checked when they become edits). */
export function readChatBehaviors(raw: unknown): ChatBehavior[] {
  const out: ChatBehavior[] = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, MAX_ITEMS)) {
    const x = obj(r);
    const selector = str(x?.selector, 300);
    if (!x || !selector) continue;
    const b = x.remove === true ? 'none' : obj(x.behavior);
    if (!b || (b !== 'none' && !BEHAVIOR_TYPES.includes(b.type as BehaviorType))) continue;
    const a = obj(x.add);
    const kind = a && INSERT_KINDS.includes(a.kind as InsertKind) && a.kind !== 'divider' && a.kind !== 'image' ? (a.kind as InsertKind) : undefined;
    const css = obj(a?.css);
    const position = POSITIONS.find((p) => p === a?.position) ?? 'after';
    const text = str(a?.text, 500);
    out.push({
      selector,
      behavior: b,
      ...(a && kind ? { add: { kind, position, ...(text ? { text } : {}), ...(css ? { css: Object.fromEntries(Object.entries(css).filter(([, v]) => typeof v === 'string')) as Record<string, string> } : {}) } } : {}),
    });
  }
  return out;
}

/** Every selector the page has to look up: the elements, and the parts behaviours name (what a toggle shows, …). */
export function selectorsOf(items: ChatBehavior[]): string[] {
  const all = new Set<string>();
  for (const i of items) {
    if (!EDIT_MARKER.test(i.selector)) all.add(i.selector);
    if (i.behavior === 'none') continue;
    for (const k of ['target', 'to'] as const) if (typeof i.behavior[k] === 'string' && i.behavior[k] !== 'top') all.add(i.behavior[k] as string);
  }
  return [...all];
}

const EDIT_MARKER = new RegExp(`^\\[${EDIT_ATTR}~=(["']?)(e[a-f0-9]{6,16})\\1\\]$`);

/**
 * The behaviours as element edits, on the edits as they are. Each one that could not be used is said, in a few words,
 * so the chat's reply never claims what did not happen.
 */
export function behaviorEdits(items: ChatBehavior[], found: Map<string, Found | null>, edits: VisualEdit[] = []): { edits: VisualEdit[]; problems: string[] } {
  let next = edits;
  const problems: string[] = [];
  // a part a behaviour names: one element, as Edit Mode would find it again
  const part = (sel: unknown): EditTarget | 'top' | null => {
    if (sel === 'top') return 'top';
    const f = typeof sel === 'string' ? found.get(sel) : null;
    return f && f.count === 1 ? f.target : null;
  };
  for (const item of items) {
    const name = item.behavior === 'none' ? 'behaviour' : BEHAVIOR_NAMES[item.behavior.type as BehaviorType] ?? 'behaviour';
    // its settings, with the parts it names made targets
    let behavior: Record<string, unknown> | null = null;
    if (item.behavior !== 'none') {
      behavior = { ...item.behavior };
      let missing = false;
      for (const k of ['target', 'to'] as const) {
        if (!(k in behavior)) continue;
        const t = part(behavior[k]);
        if (t) behavior[k] = t;
        else missing = true;
      }
      if (missing) {
        problems.push(`${name}: the part it should work on was not found (one element)`);
        continue;
      }
    }
    // an element edit the chat names by its own selector: changed in place
    const own = EDIT_MARKER.exec(item.selector)?.[2];
    if (own && !item.add) {
      const e = next.find((x) => x.id === own);
      if (!e) {
        problems.push(`${name}: that element edit no longer exists`);
        continue;
      }
      next = keepValid(next, upsertEdit(next, { editId: e.id, target: e.target, label: e.label, origin: e.origin }, {}, { by: 'claude', behavior: (behavior as never) ?? null }).edits, () => problems.push(`${name}: its settings could not be used`));
      continue;
    }
    const f = own ? undefined : found.get(item.selector);
    if (!f) {
      problems.push(`${name}: nothing on the page matches ${item.selector}`);
      continue;
    }
    if (item.add) {
      if (!behavior) continue;
      const kind = item.add.kind;
      const raw: VisualEdit = {
        id: newEditId(),
        target: f.target,
        label: `Added ${name}`.slice(0, 80),
        origin: 'site',
        css: { ...INSERT_DEFAULTS[kind].css, ...(item.add.css ?? {}) },
        text: item.add.text ?? INSERT_DEFAULTS[kind].text ?? '',
        // next to the one it names, or next to each when the selector finds several
        insert: { kind, position: item.add.position, ...(f.count > 1 ? { each: item.selector } : {}) },
        behavior: behavior as never,
        updatedAt: Date.now(),
        by: 'claude',
      };
      const [clean] = validateEdits([raw]);
      if (clean?.behavior) next = [...next, clean];
      else problems.push(`${name}: its settings could not be used`);
      continue;
    }
    if (f.count !== 1) {
      problems.push(`${name}: ${item.selector} finds ${f.count} elements; a behaviour goes on one`);
      continue;
    }
    // the element's edit, if it has one (the same target), else a new one
    const e = next.find((x) => !x.insert && JSON.stringify(x.target) === JSON.stringify(f.target));
    next = keepValid(next, upsertEdit(next, { editId: e?.id, target: f.target, label: e?.label ?? f.label, origin: e?.origin ?? f.origin }, {}, { by: 'claude', behavior: (behavior as never) ?? null }).edits, () => problems.push(`${name}: its settings could not be used (live ones need an added element)`));
  }
  return { edits: next, problems };
}

/** The changed edits once checked like any others; an edit whose behaviour did not pass is not taken. */
function keepValid(before: VisualEdit[], after: VisualEdit[], failed: () => void): VisualEdit[] {
  const clean = validateEdits(after);
  const lost = after.some((e) => e.behavior && !clean.find((c) => c.id === e.id)?.behavior);
  if (lost) {
    failed();
    return before;
  }
  return clean;
}
