import { BEHAVIOR_FIELDS, BEHAVIOR_NAMES, BEHAVIOR_TYPES, LIVE_TYPES, describeBehavior, type BehaviorType } from './behaviors';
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
  /** Why it could not be read (it is then only reported, never applied). */
  problem?: string;
}

/** What the page says a selector finds: the element's target (as Edit Mode makes it), and how many it matches. */
export interface Found {
  target: EditTarget;
  label: string;
  origin: Origin;
  count: number;
  /** It is (inside) a field people type or pick in. */
  field?: boolean;
  /** It is (inside) one of the site's own links or buttons: it already goes somewhere when pressed. */
  goes?: boolean;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A nested value a model sent as JSON text instead of as itself (it happens with nested tool fields). */
const unwrap = (v: unknown): unknown => {
  if (typeof v !== 'string' || !/^\s*[[{]/.test(v)) return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};

/** Fields of an item that are never the behaviour's own settings. */
const ITEM_FIELDS = new Set(['selector', 'add', 'remove', 'behavior', 'behaviour']);
/** Where a behaviour may be written as words ("link", "link: https://…"); other text (an element's words) never is. */
const WORDS_KEYS = new Set(['behavior', 'behaviour', 'type', 'action', 'does', 'do']);
/** Never searched: an element's own words and styles. */
const NOT_IT = new Set(['selector', 'text', 'css', 'position', 'remove']);

/** A behaviour type as the model may write it ("scroll to", "Scroll-To", "timer"); '' when it is none. */
const typeName = (v: unknown): BehaviorType | '' => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  return BEHAVIOR_TYPES.includes(t as BehaviorType) ? (t as BehaviorType) : '';
};

/**
 * The behaviour an item gives, however the model wrote it: found by its type anywhere in the item (in "behavior",
 * inside "add", in a list, as JSON text, under another name like "action", with its settings beside it or in
 * "settings"), or written as words ("link: https://…"). What is found is checked like any behaviour afterwards.
 */
function behaviourOf(x: Record<string, unknown>): Record<string, unknown> | null {
  const seen = new Set<object>();
  const search = (raw: unknown, key: string, depth: number): Record<string, unknown> | null => {
    const v = unwrap(raw);
    if (depth > 5 || v === null || v === undefined || NOT_IT.has(key)) return null;
    if (typeof v === 'string') {
      if (!WORDS_KEYS.has(key)) return null;
      // its type first ("link", "Scroll to top", "timer: 5 minutes"), an address if it gives one
      const url = /https?:\/\/[^\s"']+/.exec(v)?.[0];
      const words = v.replace(/https?:\/\/\S+/, '').toLowerCase().match(/[a-z]+/g) ?? [];
      for (let n = Math.min(3, words.length); n > 0; n--) {
        const type = typeName(words.slice(0, n).join('_'));
        if (type) return { type, ...(url ? { url } : {}), ...(type === 'scroll_to' && words[n] === 'top' ? { to: 'top' } : {}) };
      }
      return null;
    }
    if (Array.isArray(v)) {
      for (const e of v) {
        const f = search(e, key, depth + 1);
        if (f) return f;
      }
      return null;
    }
    const o = obj(v);
    if (!o || seen.has(o)) return null;
    seen.add(o);
    // this object is one: its type under "type" or another name, its settings beside it (or in "settings")
    for (const k of ['type', 'behavior', 'behaviour', 'action', 'name', 'kind']) {
      const type = typeName(o[k]);
      if (!type) continue;
      const nested = obj(unwrap(o.settings ?? o.options ?? o.params)) ?? {};
      return { ...Object.fromEntries(Object.entries(o).filter(([f]) => !ITEM_FIELDS.has(f) && f !== k)), ...nested, type };
    }
    // else inside it, the behaviour's own fields first
    const keys = Object.keys(o).sort((a, b) => Number(!/^behaviou?r$/.test(a)) - Number(!/^behaviou?r$/.test(b)));
    for (const k of keys) {
      const f = search(o[k], k, depth + 1);
      if (f) return f;
    }
    return null;
  };
  return search(x, '', 0);
}

/**
 * The chat's behaviours as it answered them, shape checked (the settings are checked when they become edits). One
 * that cannot be read is kept with its problem, so it is said, never silently dropped.
 */
export function readChatBehaviors(raw: unknown): ChatBehavior[] {
  const out: ChatBehavior[] = [];
  const list = unwrap(raw);
  for (const r of (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS)) {
    const x = obj(unwrap(r));
    const selector = str(x?.selector, 300);
    const bad = (problem: string) => out.push({ selector: selector || '(none)', behavior: 'none', problem });
    if (!x || !selector) {
      bad('a behaviour without a selector for its element');
      continue;
    }
    const b = x.remove === true ? 'none' : behaviourOf(x);
    if (!b) {
      const sent = x.behavior ?? x.behaviour ?? obj(unwrap(x.add))?.behavior;
      const named = obj(unwrap(sent))?.type;
      if (typeof named === 'string') {
        bad(`"${named.slice(0, 30)}" is not one of the built-in behaviours`);
        continue;
      }
      bad(`no behaviour given for ${selector} (it sent: ${Object.keys(x).join(', ').slice(0, 120)}${sent !== undefined ? `; behavior was ${Array.isArray(sent) ? 'a list' : typeof sent} ${JSON.stringify(sent)?.slice(0, 160)}` : ''})`);
      continue;
    }
    if (b !== 'none' && !BEHAVIOR_TYPES.includes(b.type as BehaviorType)) {
      bad(`"${String(b.type).slice(0, 30)}" is not one of the built-in behaviours`);
      continue;
    }
    const a = obj(unwrap(x.add));
    // a kind that is not one of the added kinds still adds an element (a small text one), as the model meant
    const kind = !a ? undefined : INSERT_KINDS.includes(a.kind as InsertKind) && a.kind !== 'divider' && a.kind !== 'image' ? (a.kind as InsertKind) : 'text';
    const css = obj(unwrap(a?.css));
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
    if (i.problem) continue;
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
    if (item.problem) {
      problems.push(item.problem);
      continue;
    }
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
    if (f.field && (!item.add || item.add.position === 'inside')) {
      problems.push(`${name}: ${item.selector} is a field people type or pick in (its click must reach it); add an element before or after it for this instead`);
      continue;
    }
    // (the page never wires a link onto the site's own link or button: content/behaviors.ts. Said here, where it is asked for)
    if (f.goes && item.behavior !== 'none' && item.behavior.type === 'link' && !item.add) {
      problems.push(`${name}: ${item.selector} is one of the site's own links or buttons, and a built-in link is never put on those (it could send people somewhere they do not expect, with nothing shown to them first). To change where it goes, write a script (the JavaScript section), which the user sees and approves; if JavaScript is not allowed for this request, say that this needs Interactive Effects`);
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

/**
 * Every built-in behaviour with its settings, and the ones on the page now (by their element edit's selector, which
 * changes or removes them): what the chat's behavior tool answers when asked for the list.
 */
export function behaviourCatalogue(edits: VisualEdit[] = []): string {
  const all = BEHAVIOR_TYPES.map((t) => {
    const fields = (BEHAVIOR_FIELDS[t] ?? []).map((f) => `${f.key} (${f.kind === 'part' ? 'a selector' : f.kind === 'moment' ? 'ISO 8601 date and time with offset' : f.kind === 'choice' ? (f.options ?? []).map(([k]) => k).join(' | ') : f.kind === 'lines' ? 'list of strings' : f.kind})`);
    return `- ${t} (${BEHAVIOR_NAMES[t]})${LIVE_TYPES.includes(t) ? ', live: on an element you add' : ''}${fields.length ? `: ${fields.join(', ')}` : ''}`;
  });
  const now = edits.filter((e) => e.behavior).map((e) => `- [${EDIT_ATTR}~="${e.id}"] ${e.label}: it ${describeBehavior(e.behavior!)}`);
  return [
    'Built-in behaviours (give "type" and its settings in "behavior"; nothing else runs on the page):',
    ...all,
    'Live ones go on an element you add ("add": kind text, heading, button or box; position before, after or inside). On the site\'s own links and buttons a behaviour takes over what their click does, except link (never there); never on a field (add an element beside it).',
    now.length ? `On the page now (use the selector to change one, with remove: true to take it off):\n${now.join('\n')}` : 'None on the page yet.',
  ].join('\n');
}
