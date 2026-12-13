/**
 * Behaviours (docs/spec-behaviours.md): what an element does, from a fixed list built into the extension. Claude (or
 * the person) only fills in settings, as plain values; this file checks them. Nothing here is ever code or HTML.
 */
import type { EditTarget } from './edits';
import { FOCUS_LOOKS, isLook, pomoConfig, type FocusLook } from './focus';

export type Behavior =
  | { type: 'link'; url: string; newTab: boolean }
  | { type: 'scroll_to'; to: EditTarget | 'top' }
  | { type: 'copy'; text: string; done: string }
  | { type: 'toggle'; target: EditTarget; startHidden: boolean; show: string; hide: string }
  | { type: 'dismiss'; remember: boolean }
  | { type: 'countdown'; at: number; ended: string }
  /** minutes: counting down from them; 0: a stopwatch counting up. */
  | { type: 'timer'; minutes: number; ended: string }
  /** timeZone: '' for the viewer's own. */
  | { type: 'clock'; timeZone: string; format: ClockFormat }
  | { type: 'greeting'; morning: string; afternoon: string; evening: string; night: string }
  /** Between two moments (from < to), or else a fixed value (0–100). */
  | { type: 'progress'; from: number; to: number; value: number }
  /** every: seconds between texts; 0: a new one each visit. */
  | { type: 'rotator'; items: string[]; every: number }
  | { type: 'scroll_progress' }
  | { type: 'counter'; label: string; step: number }
  | { type: 'checklist'; items: string[] }
  | { type: 'note'; text: string }
  /** Focus, rest, focus, … and a long rest after `rounds` (minutes); a little drawing fills as time passes. */
  | { type: 'pomodoro'; focus: number; rest: number; longRest: number; rounds: number; look: FocusLook; focusWords: string; restWords: string; chime: boolean }
  /** Time spent on this site today, and today's sites under a button (only when time tracking is switched on). */
  | { type: 'time_today'; top: number; words: string };

export type ClockFormat = 'time' | 'date' | 'both';
export type BehaviorType = Behavior['type'];

/** The site's own links, buttons and fields: a click inside a behaviour's element on one of these is theirs. */
/** Fields people type or pick in: a behaviour never goes on one (its click must reach the field). */
export const FIELDS = 'input,select,textarea,[contenteditable=""],[contenteditable="true"]';
export const INTERACTIVE = 'a[href],button,input,select,textarea,label,summary,[contenteditable=""],[contenteditable="true"],[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="tab"],[role="menuitem"]';
export const BEHAVIOR_TYPES: BehaviorType[] = ['link', 'scroll_to', 'copy', 'toggle', 'dismiss', 'countdown', 'timer', 'clock', 'greeting', 'progress', 'rotator', 'scroll_progress', 'counter', 'checklist', 'note', 'pomodoro', 'time_today'];

/** Ones that show something of their own (their content is theirs): only on an element Claude added. */
export const LIVE_TYPES: BehaviorType[] = ['countdown', 'timer', 'clock', 'greeting', 'progress', 'rotator', 'scroll_progress', 'counter', 'checklist', 'note', 'pomodoro', 'time_today'];

/** Ones with controls or a bar inside: they go in a box (never in a line of text or a button). */
export const BOX_TYPES: BehaviorType[] = ['timer', 'progress', 'scroll_progress', 'counter', 'checklist', 'note', 'pomodoro', 'time_today'];

/**
 * Where what behaviours keep on this device is stored (not part of the design): closed ones (`host|editId`), and what
 * counters, checklists and notes hold (`host|editId|type`). Removed once no design, version or undo has that element.
 */
export const CLOSED_KEY = 'ww-closed';
export const KEPT_KEY = 'ww-kept';
/** The edit id in a key of either (null: not one). */
export const keptEditId = (key: string): string | null => /^[^|]*\|(e[a-f0-9]{6,16})(\||$)/.exec(key)?.[1] ?? null;

/** Ones that keep something on this device (a count, ticks, a note): not part of the design. */
export const KEEPING_TYPES: BehaviorType[] = ['counter', 'checklist', 'note', 'pomodoro'];

/** The ones that can go on an element of the site: they act on a click and leave its content alone. */
export const SITE_TYPES: BehaviorType[] = BEHAVIOR_TYPES.filter((t) => !LIVE_TYPES.includes(t));

/** How each is named for people (the panel, notes, what Claude is shown). */
export const BEHAVIOR_NAMES: Record<BehaviorType, string> = {
  link: 'Link',
  scroll_to: 'Scroll to',
  copy: 'Copy',
  toggle: 'Show / hide',
  dismiss: 'Close',
  countdown: 'Countdown',
  timer: 'Timer',
  clock: 'Clock',
  greeting: 'Greeting',
  progress: 'Progress',
  rotator: 'Changing text',
  scroll_progress: 'Reading progress',
  counter: 'Counter',
  checklist: 'Checklist',
  note: 'Note',
  pomodoro: 'Focus timer',
  time_today: 'Time today',
};

const words = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** At most 20 short texts, none empty. */
const list = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.map((x) => words(x, max)).filter(Boolean).slice(0, 20) : []);

const num = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** A moment as a time (ms), from a time or an ISO date; 0 when not one. */
const moment = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** A web address a link may open: http or https only (never javascript:, data: or anything else). */
export function safeUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2000) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** A time zone the browser knows, as it names it; '' when not one. */
export function safeTimeZone(v: unknown): string {
  if (typeof v !== 'string' || !v || v.length > 60) return '';
  try {
    return new Intl.DateTimeFormat('en', { timeZone: v }).resolvedOptions().timeZone;
  } catch {
    return '';
  }
}

/**
 * Checks a behaviour (from storage, the panel or a model). `added`: it is on an element Claude added (live ones need
 * that). `cleanTarget`: how a part of the page it names is checked (the edits' own check). Null: not usable.
 */
export function cleanBehavior(raw: unknown, added: boolean, cleanTarget: (t: unknown) => EditTarget | null): Behavior | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const type = b.type as BehaviorType;
  if (!BEHAVIOR_TYPES.includes(type)) return null;
  if (LIVE_TYPES.includes(type) && !added) return null;
  const part = (t: unknown) => {
    const c = cleanTarget(t);
    return c && !c.pseudo && !c.all && c.selectors.length > 0 ? c : null;
  };
  switch (type) {
    case 'link': {
      const url = safeUrl(b.url);
      return url ? { type, url, newTab: b.newTab !== false } : null;
    }
    case 'scroll_to': {
      const to = b.to === 'top' ? 'top' : part(b.to);
      return to ? { type, to } : null;
    }
    case 'copy': {
      const text = words(b.text, 500);
      return text ? { type, text, done: words(b.done, 40) || 'Copied!' } : null;
    }
    case 'toggle': {
      const target = part(b.target);
      return target ? { type, target, startHidden: b.startHidden === true, show: words(b.show, 40) || 'Show', hide: words(b.hide, 40) || 'Hide' } : null;
    }
    case 'dismiss':
      return { type, remember: b.remember !== false };
    case 'countdown': {
      const at = moment(b.at);
      return at ? { type, at, ended: words(b.ended, 120) || 'It’s here!' } : null;
    }
    case 'timer':
      return { type, minutes: b.countUp === true ? 0 : Math.round(num(b.minutes, 0, 24 * 60, 0) * 100) / 100, ended: words(b.ended, 60) || 'Time’s up!' };
    case 'clock':
      return { type, timeZone: safeTimeZone(b.timeZone), format: b.format === 'date' || b.format === 'both' ? b.format : 'time' };
    case 'greeting': {
      const g = { morning: words(b.morning, 80), afternoon: words(b.afternoon, 80), evening: words(b.evening, 80), night: words(b.night, 80) };
      return g.morning || g.afternoon || g.evening || g.night ? { type, ...g } : null;
    }
    case 'progress': {
      const from = moment(b.from);
      const to = moment(b.to);
      return from && to > from ? { type, from, to, value: 0 } : { type, from: 0, to: 0, value: Math.round(num(b.value, 0, 100, 0)) };
    }
    case 'rotator': {
      const items = list(b.items, 200);
      const every = b.every === 'visit' ? 0 : num(b.every, 0, 3600, 0);
      return items.length ? { type, items, every: every && Math.max(3, Math.round(every)) } : null;
    }
    case 'scroll_progress':
      return { type };
    case 'counter':
      return { type, label: words(b.label, 60), step: Math.round(num(b.step, 1, 1000, 1)) };
    case 'checklist': {
      const items = list(b.items, 120);
      return items.length ? { type, items } : null;
    }
    case 'note':
      return { type, text: typeof b.text === 'string' ? b.text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').slice(0, 2000) : '' };
    case 'pomodoro':
      return { type, ...pomoConfig(b), look: isLook(b.look) ? b.look : 'tomato', focusWords: words(b.focusWords, 30) || 'Focus', restWords: words(b.restWords, 30) || 'Rest', chime: b.chime !== false };
    case 'time_today':
      return { type, top: Math.round(num(b.top, 1, 10, 5)), words: words(b.words, 40) || 'Here today' };
  }
  return null;
}

/** A short description of a behaviour, for lists and for what Claude is shown about an element. */
export function describeBehavior(b: Behavior): string {
  switch (b.type) {
    case 'link':
      return `link to ${b.url}${b.newTab ? ' (new tab)' : ''}`;
    case 'scroll_to':
      return b.to === 'top' ? 'scrolls to the top' : `scrolls to ${b.to.text ?? b.to.tag}`;
    case 'copy':
      return `copies "${b.text.slice(0, 60)}"`;
    case 'toggle':
      return `shows/hides ${b.target.text ?? b.target.tag}`;
    case 'dismiss':
      return 'closes when clicked';
    case 'countdown':
      return `counts down to ${new Date(b.at).toISOString()}`;
    case 'timer':
      return b.minutes ? `a ${b.minutes} min timer` : 'a stopwatch';
    case 'clock':
      return `shows the ${b.format === 'both' ? 'date and time' : b.format}${b.timeZone ? ` in ${b.timeZone}` : ''}`;
    case 'greeting':
      return 'greets by the time of day';
    case 'progress':
      return b.to ? `progress from ${new Date(b.from).toISOString()} to ${new Date(b.to).toISOString()}` : `progress at ${b.value}%`;
    case 'rotator':
      return `changes between ${b.items.length} texts ${b.every ? `every ${b.every} s` : 'each visit'}`;
    case 'scroll_progress':
      return 'shows how far down the page you are';
    case 'counter':
      return `counts${b.label ? ` "${b.label}"` : ''} by ${b.step}`;
    case 'checklist':
      return `a checklist of ${b.items.length}`;
    case 'note':
      return 'a note to write in';
    case 'pomodoro':
      return `a focus timer (${b.rounds} × ${b.focus} min, ${b.rest} min rests, ${b.longRest} min long rest; ${b.look})`;
    case 'time_today':
      return `shows today’s time on this site and the top ${b.top} sites`;
  }
}

// ---- settings as fields (the Edit Bar's Behaviour pop-out and the side panel draw them from this)

export interface BehaviorField {
  key: string;
  label: string;
  /** part: a part of the page it names (shown, not edited); lines: one item a line; moment: a date and time. */
  kind: 'text' | 'long' | 'lines' | 'url' | 'bool' | 'number' | 'moment' | 'choice' | 'part';
  options?: [string, string][];
  min?: number;
  max?: number;
}

const THEN_SAYS: BehaviorField = { key: 'ended', label: 'Then says', kind: 'text' };
export const BEHAVIOR_FIELDS: Record<BehaviorType, BehaviorField[]> = {
  link: [
    { key: 'url', label: 'Address', kind: 'url' },
    { key: 'newTab', label: 'Opens in a new tab', kind: 'bool' },
  ],
  scroll_to: [{ key: 'to', label: 'Scrolls to', kind: 'part' }],
  copy: [
    { key: 'text', label: 'Copies', kind: 'long' },
    { key: 'done', label: 'Then says', kind: 'text' },
  ],
  toggle: [
    { key: 'target', label: 'Shows and hides', kind: 'part' },
    { key: 'startHidden', label: 'Hidden at first', kind: 'bool' },
    { key: 'show', label: 'Words to show it', kind: 'text' },
    { key: 'hide', label: 'Words to hide it', kind: 'text' },
  ],
  dismiss: [{ key: 'remember', label: 'Stays closed on this device', kind: 'bool' }],
  countdown: [{ key: 'at', label: 'Until', kind: 'moment' }, THEN_SAYS],
  timer: [{ key: 'minutes', label: 'Minutes (0: stopwatch)', kind: 'number', min: 0, max: 1440 }, THEN_SAYS],
  clock: [
    { key: 'format', label: 'Shows', kind: 'choice', options: [['time', 'Time'], ['date', 'Date'], ['both', 'Both']] },
    { key: 'timeZone', label: 'Time zone (empty: the viewer’s)', kind: 'text' },
  ],
  greeting: [
    { key: 'morning', label: 'Morning', kind: 'text' },
    { key: 'afternoon', label: 'Afternoon', kind: 'text' },
    { key: 'evening', label: 'Evening', kind: 'text' },
    { key: 'night', label: 'Night', kind: 'text' },
  ],
  progress: [
    { key: 'from', label: 'From', kind: 'moment' },
    { key: 'to', label: 'To', kind: 'moment' },
    { key: 'value', label: 'Or a value (%)', kind: 'number', min: 0, max: 100 },
  ],
  rotator: [
    { key: 'items', label: 'Texts, one a line', kind: 'lines' },
    { key: 'every', label: 'Seconds between (0: each visit)', kind: 'number', min: 0, max: 3600 },
  ],
  scroll_progress: [],
  counter: [
    { key: 'label', label: 'Counts', kind: 'text' },
    { key: 'step', label: 'Step', kind: 'number', min: 1, max: 1000 },
  ],
  checklist: [{ key: 'items', label: 'Items, one a line', kind: 'lines' }],
  note: [{ key: 'text', label: 'Starts with', kind: 'long' }],
  pomodoro: [
    { key: 'focus', label: 'Focus minutes', kind: 'number', min: 1, max: 180 },
    { key: 'rest', label: 'Rest minutes', kind: 'number', min: 1, max: 60 },
    { key: 'longRest', label: 'Long rest minutes', kind: 'number', min: 1, max: 60 },
    { key: 'rounds', label: 'Rounds before the long rest', kind: 'number', min: 1, max: 12 },
    { key: 'look', label: 'Looks like', kind: 'choice', options: FOCUS_LOOKS },
    { key: 'focusWords', label: 'Focus is called', kind: 'text' },
    { key: 'restWords', label: 'Rest is called', kind: 'text' },
    { key: 'chime', label: 'A soft chime at the end', kind: 'bool' },
  ],
  time_today: [
    { key: 'words', label: 'Words before the time', kind: 'text' },
    { key: 'top', label: 'Sites in the list', kind: 'number', min: 1, max: 10 },
  ],
};

/** "2027-05-03T09:00" in the person's own time, for a date-and-time field. */
const localInput = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** A setting as its field shows it. */
export function fieldValue(b: Behavior, f: BehaviorField): string | boolean {
  const v = (b as unknown as Record<string, unknown>)[f.key];
  switch (f.kind) {
    case 'bool':
      return v === true;
    case 'lines':
      return Array.isArray(v) ? v.join('\n') : '';
    case 'moment':
      return typeof v === 'number' && v > 0 ? localInput(v) : '';
    case 'part':
      return v === 'top' ? 'The top of the page' : v && typeof v === 'object' ? ((v as EditTarget).text ?? (v as EditTarget).tag) : '';
    case 'number':
      // a progress between dates has no value of its own
      return b.type === 'progress' && b.to && f.key === 'value' ? '' : typeof v === 'number' ? String(v) : '';
    default:
      return typeof v === 'string' ? v : '';
  }
}

/** The behaviour with one setting changed as its field gives it (checked again with cleanBehavior before use). */
export function withField(b: Behavior, f: BehaviorField, input: string | boolean): Record<string, unknown> {
  const s = String(input);
  const value = f.kind === 'bool' ? input === true : f.kind === 'lines' ? s.split('\n') : f.kind === 'moment' ? (s ? new Date(s).getTime() || 0 : 0) : f.kind === 'number' ? Number(s) : s;
  const next: Record<string, unknown> = { ...b, [f.key]: value };
  // a value for progress takes the place of its dates
  if (b.type === 'progress' && f.key === 'value') Object.assign(next, { from: 0, to: 0 });
  return next;
}
