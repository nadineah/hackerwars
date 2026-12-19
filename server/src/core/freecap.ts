import type { Micro } from './money';

/**
 * Free AI (the introductory credit) used by everyone together, admins left out: one ceiling for the day and one for the
 * week (UTC; a week begins on Monday). Kept in one record that only changes inside the store's transaction, so requests
 * arriving together can never go past a ceiling between them: each sets its worst case aside before it starts.
 */
export interface FreeUse {
  day: string;
  daySpent: Micro;
  week: string;
  weekSpent: Micro;
  /** Set aside for requests under way. */
  holds: Record<string, { amount: Micro; until: number }>;
}
export interface FreeCaps {
  day: Micro;
  week: Micro;
}
export type CapKind = 'day' | 'week';

export const freshFreeUse = (): FreeUse => ({ day: '', daySpent: 0, week: '', weekSpent: 0, holds: {} });

const DAY = 86_400_000;
/** A request that never reported back (the server stopped) is let go after this. */
const HOLD_MS = 15 * 60_000;

const dayStart = (now: number): number => now - (now % DAY);
/** The Monday the week began on (1970-01-01 was a Thursday). */
const weekStart = (now: number): number => {
  const days = Math.floor(now / DAY);
  return (days - ((days + 3) % 7)) * DAY;
};
const name = (at: number): string => new Date(at).toISOString().slice(0, 10);

/** When a ceiling that was reached starts afresh. */
export const resetsAt = (kind: CapKind, now: number): number => (kind === 'day' ? dayStart(now) + DAY : weekStart(now) + 7 * DAY);

/** A new day or week starts at nothing; requests that never reported back are let go. */
function turn(u: FreeUse, now: number): void {
  const day = name(dayStart(now));
  const week = name(weekStart(now));
  if (u.day !== day) Object.assign(u, { day, daySpent: 0 });
  if (u.week !== week) Object.assign(u, { week, weekSpent: 0 });
  for (const [id, h] of Object.entries(u.holds)) if (h.until <= now) delete u.holds[id];
}

const held = (u: FreeUse): Micro => Object.values(u.holds).reduce((n, h) => n + h.amount, 0);

/** What has been used today and this week, and what is set aside for requests under way. */
export function freeUsed(u: FreeUse, now: number): { day: Micro; week: Micro; held: Micro } {
  turn(u, now);
  return { day: u.daySpent, week: u.weekSpent, held: held(u) };
}

/** Which ceiling is reached (the week's first: it is the longer wait), or null. `more`: what a request would add. */
export function reached(u: FreeUse, caps: FreeCaps, now: number, more: Micro = 0): CapKind | null {
  turn(u, now);
  const under = held(u) + more;
  if (u.weekSpent + under > caps.week || u.weekSpent >= caps.week) return 'week';
  if (u.daySpent + under > caps.day || u.daySpent >= caps.day) return 'day';
  return null;
}

/** Sets a request's worst case aside, or says which ceiling that would pass. */
export function reserveFree(u: FreeUse, id: string, amount: Micro, now: number, caps: FreeCaps): 'ok' | CapKind {
  const stop = reached(u, caps, now, Math.max(0, amount));
  if (stop) return stop;
  u.holds[id] = { amount: Math.max(0, amount), until: now + HOLD_MS };
  return 'ok';
}

/** A request ended: what was set aside for it is let go, and what it really gave away is counted. */
export function settleFree(u: FreeUse, id: string | null, cost: Micro, now: number): void {
  turn(u, now);
  if (id) delete u.holds[id];
  u.daySpent += Math.max(0, cost);
  u.weekSpent += Math.max(0, cost);
}
