/**
 * Business days, for the DMCA's counter-notice window (17 U.S.C. 512(g)(2)(C): a theme taken down after a notice is put
 * back "not less than 10, nor more than 14, business days following receipt" of a valid counter-notice, unless the
 * claimant says they have gone to court).
 *
 * A business day here is a weekday that is not a US federal holiday (5 U.S.C. 6103, with a Saturday holiday observed on
 * the Friday before and a Sunday one on the Monday after), counted in one time zone (DMCA_TIME_ZONE, default
 * America/New_York). The day the counter-notice arrives does not count. THIS READING IS TO BE CONFIRMED BY COUNSEL
 * (docs/owner-actions-dmca.md); the holiday list and the zone are the places to change it.
 */

export const DEFAULT_TIME_ZONE = 'America/New_York';

/** A calendar date, as yyyy-mm-dd. */
export type Ymd = string;

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number): Ymd => `${y}-${pad(m)}-${pad(d)}`;
/** Day of the week of a date (0 Sunday … 6 Saturday), independent of any time zone. */
const weekday = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
/** The nth weekday (0..6) of a month (n = -1: the last). */
function nthWeekday(y: number, m: number, day: number, n: number): Ymd {
  if (n > 0) {
    const first = weekday(y, m, 1);
    return ymd(y, m, 1 + ((day - first + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return ymd(y, m, last - ((weekday(y, m, last) - day + 7) % 7));
}
/** A fixed-date holiday, moved to Friday when it falls on a Saturday and to Monday on a Sunday. */
function observed(y: number, m: number, d: number): Ymd {
  const w = weekday(y, m, d);
  const t = new Date(Date.UTC(y, m - 1, d + (w === 6 ? -1 : w === 0 ? 1 : 0)));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** US federal holidays of a year, as observed (a New Year's Day on a Saturday is observed on 31 December before it). */
export function federalHolidays(y: number): Set<Ymd> {
  return new Set([
    observed(y, 1, 1), observed(y + 1, 1, 1), // (the next year's New Year's Day can be observed this year)
    nthWeekday(y, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(y, 2, 1, 3), // Washington's Birthday
    nthWeekday(y, 5, 1, -1), // Memorial Day
    observed(y, 6, 19), // Juneteenth
    observed(y, 7, 4), // Independence Day
    nthWeekday(y, 9, 1, 1), // Labor Day
    nthWeekday(y, 10, 1, 2), // Columbus Day
    observed(y, 11, 11), // Veterans Day
    nthWeekday(y, 11, 4, 4), // Thanksgiving Day
    observed(y, 12, 25), // Christmas Day
  ]);
}

/** The calendar date a moment falls on, in a time zone. */
export function dateIn(ms: number, timeZone = DEFAULT_TIME_ZONE): Ymd {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const parse = (d: Ymd) => d.split('-').map(Number) as [number, number, number];
const next = (d: Ymd): Ymd => {
  const [y, m, day] = parse(d);
  const t = new Date(Date.UTC(y, m - 1, day + 1));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};

export function isBusinessDay(d: Ymd): boolean {
  const [y, m, day] = parse(d);
  const w = weekday(y, m, day);
  return w !== 0 && w !== 6 && !federalHolidays(y).has(d);
}

/** The nth business day after a date (the date itself does not count). */
export function addBusinessDays(from: Ymd, n: number): Ymd {
  let d = from;
  for (let left = n; left > 0;) {
    d = next(d);
    if (isBusinessDay(d)) left--;
  }
  return d;
}

/** How far a time zone's clock is ahead of UTC at a moment (ms). */
function offsetAt(ms: number, timeZone: string): number {
  const shown = new Date(ms).toLocaleString('en-US', { timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const [, mm, dd, yy, hh, mi, ss] = /(\d+)\/(\d+)\/(\d+),\s*(\d+):(\d+):(\d+)/.exec(shown)!.map(Number);
  return Date.UTC(yy, mm - 1, dd, hh % 24, mi, ss) - Math.floor(ms / 1000) * 1000;
}

/** The moment a calendar date starts in a time zone (the first millisecond of that day there). */
export function startOfDay(d: Ymd, timeZone = DEFAULT_TIME_ZONE): number {
  const [y, m, day] = parse(d);
  const local = Date.UTC(y, m - 1, day);
  // the offset at midnight itself (it differs from the one at noon on the days clocks change): guess, then correct
  const guess = local - offsetAt(local, timeZone);
  return local - offsetAt(guess, timeZone);
}

export interface RestorationWindow {
  /** The business days counted from (the day the counter-notice was received, in the zone). */
  received: Ymd;
  /** The 10th and 14th business days after it. */
  tenth: Ymd;
  fourteenth: Ymd;
  /** Restore no earlier than the start of the day after the 10th business day, and by the end of the 14th. */
  earliest: number;
  latest: number;
}

/** When a theme may be put back after a valid counter-notice received at `receivedAt`. */
export function restorationWindow(receivedAt: number, timeZone = DEFAULT_TIME_ZONE): RestorationWindow {
  const received = dateIn(receivedAt, timeZone);
  const tenth = addBusinessDays(received, 10);
  const fourteenth = addBusinessDays(received, 14);
  return { received, tenth, fourteenth, earliest: startOfDay(next(tenth), timeZone), latest: startOfDay(next(fourteenth), timeZone) - 1 };
}

/**
 * A date and time typed in a form ("2026-12-14T09:30", from <input type="datetime-local">) as a moment, read in the DMCA
 * time zone (never the server's own). NaN when it is not one. In the hour clocks go back, the earlier of the two is used.
 */
export function fromLocal(value: string, timeZone = DEFAULT_TIME_ZONE): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) return NaN;
  const [, y, mo, d, h, mi] = m.map(Number);
  const local = Date.UTC(y, mo - 1, d, h, mi);
  const guess = local - offsetAt(local, timeZone);
  return local - offsetAt(guess, timeZone);
}
