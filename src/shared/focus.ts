/**
 * Focus tools: a pomodoro timer and how long you spend on each site today. Plain logic and checked settings only;
 * what is drawn lives in content/focusView.ts. Nothing here leaves the device: the time kept is per site name
 * (hostname) and day, in this browser's storage, and only when the person switched tracking on.
 */

/** The person's choices (once in Settings; no longer offered there: parkFocus). Kept apart from the main settings: content scripts read only this. */
export const FOCUS_KEY = 'ww-focus';
/** The floating widget's timer, shared by every tab (a timer started on one site keeps running on the next). */
export const FOCUS_STATE_KEY = 'ww-focus-state';
/** Seconds per site per day: { "2026-12-13": { "www.youtube.com": 1260, ... } }. */
export const TIME_KEY = 'ww-time';
/** Days of time kept (older days are dropped). */
export const TIME_DAYS = 14;

export type FocusLook = 'tomato' | 'teacup' | 'plant' | 'moon' | 'plain';
export const FOCUS_LOOKS: [FocusLook, string][] = [['tomato', 'Tomato'], ['teacup', 'Teacup'], ['plant', 'Little plant'], ['moon', 'Moon'], ['plain', 'Plain ring']];
export type Corner = 'br' | 'bl' | 'tr' | 'tl';

export interface PomoConfig {
  /** Minutes of focus, of a short rest, of the long rest after `rounds` focus sessions. */
  focus: number;
  rest: number;
  longRest: number;
  rounds: number;
}

export interface FocusSettings extends PomoConfig {
  /** The floating timer on every page. */
  widget: boolean;
  /** Count the minutes spent on every site (on this device only). No longer offered: see `sites`. */
  track: boolean;
  /** Sites where the person said yes to counting their time, when a design there asked ("time today"). */
  sites: string[];
  /** Sites where they said no thanks: the design does not ask again. */
  declined: string[];
  corner: Corner;
  look: FocusLook;
  /** A soft chime when a session ends. */
  chime: boolean;
}

/**
 * The floating timer and time per site are no longer offered in Settings (2026-12-19): one switched on before is
 * switched off when the extension updates, since nothing could turn it off any more. Designs that show a timer or
 * time today are not affected (they are part of a design, and go with it).
 */
export async function parkFocus(): Promise<void> {
  const got = await chrome.storage.local.get(FOCUS_KEY).catch(() => ({}) as Record<string, unknown>);
  const s = normalizeFocus(got[FOCUS_KEY]);
  if (s.widget || s.track) await chrome.storage.local.set({ [FOCUS_KEY]: { ...s, widget: false, track: false } });
}

export const DEFAULT_FOCUS: FocusSettings = { widget: false, track: false, sites: [], declined: [], corner: 'br', look: 'tomato', chime: true, focus: 25, rest: 5, longRest: 15, rounds: 4 };

const num = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
export const isLook = (v: unknown): v is FocusLook => FOCUS_LOOKS.some(([k]) => k === v);

export function normalizeFocus(raw: unknown): FocusSettings {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    widget: r.widget === true,
    track: r.track === true,
    sites: hostList(r.sites),
    declined: hostList(r.declined),
    corner: r.corner === 'bl' || r.corner === 'tr' || r.corner === 'tl' ? r.corner : 'br',
    look: isLook(r.look) ? r.look : DEFAULT_FOCUS.look,
    chime: r.chime !== false,
    ...pomoConfig(r),
  };
}

/** A list of site names (hosts), checked: at most 300. */
const hostList = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((h): h is string => typeof h === 'string' && /^[a-z0-9.-]{1,253}$/i.test(h)))].slice(0, 300) : []);

/** Whether time on `host` is counted: the person said yes there (or, from before, to every site). */
export const countsHere = (s: FocusSettings, host: string): boolean => s.track || s.sites.includes(host);

/**
 * The person's answer on a design that shows "time today": yes counts this site from now on; no stops (and, if it was
 * counted, forgets what was counted here) and the design does not ask again.
 */
export async function answerCounting(host: string, yes: boolean): Promise<void> {
  const got = await chrome.storage.local.get([FOCUS_KEY, TIME_KEY]);
  const s = normalizeFocus(got[FOCUS_KEY]);
  const sites = s.sites.filter((h) => h !== host);
  const declined = s.declined.filter((h) => h !== host);
  await chrome.storage.local.set({ [FOCUS_KEY]: { ...s, sites: yes ? [...sites, host] : sites, declined: yes ? declined : [...declined, host] } });
  if (!yes) {
    const times = cleanTimes(got[TIME_KEY]);
    for (const day of Object.keys(times)) delete times[day][host];
    await chrome.storage.local.set({ [TIME_KEY]: times });
  }
}

/** Minutes checked: focus 1–180, rests 1–60, rounds 1–12. */
export function pomoConfig(r: Record<string, unknown>): PomoConfig {
  return { focus: num(r.focus, 1, 180, 25), rest: num(r.rest, 1, 60, 5), longRest: num(r.longRest, 1, 60, 15), rounds: num(r.rounds, 1, 12, 4) };
}

// ---- the pomodoro: focus, a short rest, focus, … and a long rest after the last round

export type Phase = 'focus' | 'rest' | 'long';
export interface PomoState {
  phase: Phase;
  /** Which focus session of the cycle this is (or follows), from 1. */
  round: number;
  /** Time run in this phase before `since`. */
  spent: number;
  /** When it was last started; null while paused. */
  since: number | null;
}

export const freshPomo = (): PomoState => ({ phase: 'focus', round: 1, spent: 0, since: null });

export const phaseMs = (c: PomoConfig, p: Phase): number => (p === 'focus' ? c.focus : p === 'rest' ? c.rest : c.longRest) * 60_000;

export function cleanPomo(raw: unknown): PomoState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const phase: Phase = r.phase === 'rest' || r.phase === 'long' ? r.phase : 'focus';
  const since = typeof r.since === 'number' && Number.isFinite(r.since) && r.since > 0 ? r.since : null;
  return { phase, round: num(r.round, 1, 12, 1), spent: num(r.spent, 0, 24 * 3_600_000, 0), since };
}

export const ran = (s: PomoState, now: number): number => s.spent + (s.since === null ? 0 : Math.max(0, now - s.since));
export const remaining = (c: PomoConfig, s: PomoState, now: number): number => Math.max(0, phaseMs(c, s.phase) - ran(s, now));
/** How far through this phase, 0–1. */
export const progress = (c: PomoConfig, s: PomoState, now: number): number => Math.min(1, ran(s, now) / phaseMs(c, s.phase));

/**
 * Brings the timer up to `now`. When focus ends, the rest starts by itself (from the moment focus ended); when a rest
 * ends, the next focus waits for a press (nobody is pulled back to work by a timer). Returns the phases that ended.
 */
export function catchUp(c: PomoConfig, s: PomoState, now: number): { state: PomoState; ended: Phase[] } {
  let st = { ...s };
  const ended: Phase[] = [];
  for (let i = 0; i < 4 && st.since !== null; i++) {
    const length = phaseMs(c, st.phase);
    const run = ran(st, now);
    if (run < length) break;
    const endedAt = st.since + (length - st.spent);
    ended.push(st.phase);
    if (st.phase === 'focus') st = { phase: st.round >= c.rounds ? 'long' : 'rest', round: st.round, spent: 0, since: endedAt };
    else st = { phase: 'focus', round: st.phase === 'long' ? 1 : Math.min(c.rounds, st.round + 1), spent: 0, since: null };
  }
  return { state: st, ended };
}

export const startPause = (s: PomoState, now: number): PomoState => (s.since === null ? { ...s, since: now } : { ...s, spent: ran(s, now), since: null });
/** Straight to the next phase, paused at its start (a focus skipped counts as done). */
export function skip(c: PomoConfig, s: PomoState): PomoState {
  if (s.phase === 'focus') return { phase: s.round >= c.rounds ? 'long' : 'rest', round: s.round, spent: 0, since: null };
  return { phase: 'focus', round: s.phase === 'long' ? 1 : Math.min(c.rounds, s.round + 1), spent: 0, since: null };
}
export const resetPhase = (s: PomoState): PomoState => ({ ...s, spent: 0, since: null });

// ---- time per site

/** Today in the person's own time, as "2026-12-13". */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export type TimeStore = Record<string, Record<string, number>>;

export function cleanTimes(raw: unknown): TimeStore {
  const out: TimeStore = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [day, sites] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !sites || typeof sites !== 'object') continue;
    const row: Record<string, number> = {};
    for (const [host, s] of Object.entries(sites as Record<string, unknown>)) if (typeof s === 'number' && s > 0 && Number.isFinite(s) && host.length <= 253) row[host] = Math.round(s);
    out[day] = row;
  }
  return out;
}

/** The store with `seconds` more on `host` for `day`; only the last TIME_DAYS days are kept. */
export function addTime(store: TimeStore, day: string, host: string, seconds: number): TimeStore {
  const next: TimeStore = { ...store, [day]: { ...(store[day] ?? {}), [host]: (store[day]?.[host] ?? 0) + Math.max(0, Math.round(seconds)) } };
  const days = Object.keys(next).sort();
  for (const d of days.slice(0, Math.max(0, days.length - TIME_DAYS))) delete next[d];
  return next;
}

/** The sites with the most time on `day`, most first. */
export const topSites = (store: TimeStore, day: string, n: number): [string, number][] =>
  Object.entries(store[day] ?? {}).sort((a, b) => b[1] - a[1]).slice(0, n);

/** A site's name for people: "youtube.com" for "www.youtube.com". */
export const siteName = (host: string): string => host.replace(/^www\d?\./, '');

/** "under a minute", "12 min", "1 h 5 min". */
export function minutesText(seconds: number): string {
  const m = Math.floor(seconds / 60);
  if (m < 1) return 'under a minute';
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
