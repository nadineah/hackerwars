import { PLAN, type Micro, type TopupSize } from './money';

/**
 * One person's account, and the only ways its balance changes. Every change runs inside the store's transaction, so
 * two requests at once can never spend the same money.
 */
export interface Account {
  plan: 'free' | 'plus';
  /** Stopped by us (a payment dispute, child safety): nothing can be spent, and they cannot sign in to the library. */
  frozen: boolean;
  /** Suspended by an admin: they may not share, and what they shared is hidden. Their plan and AI go on. */
  noSharing: boolean;
  /** What is left of this month's AI, until when. */
  monthly: { left: Micro; until: number };
  /** Bought on top; may go a little below zero (the last request cost more than was left), made up by the next payment. */
  topup: Micro;
  /** AI used since the month began, and ever. */
  used: { month: Micro; ever: Micro };
  /** Money set aside for requests under way. */
  holds: Record<string, { amount: Micro; until: number }>;
  /** Library themes taken: which, ever (getting one again is free), and how many new ones this month. */
  themes: { had: string[]; month: string; count: number };
  /** Requests begun in this minute. */
  rate: { minute: number; count: number };
}

export const freshAccount = (): Account => ({ plan: 'free', frozen: false, noSharing: false, monthly: { left: 0, until: 0 }, topup: 0, used: { month: 0, ever: 0 }, holds: {}, themes: { had: [], month: '', count: 0 }, rate: { minute: 0, count: 0 } });

/** Less than this left: a request is not started. */
const MIN_TO_START: Micro = 20_000;
const MAX_AT_ONCE = 4;
const MAX_PER_MINUTE = 40;
/** A request that never reported back (the server stopped) is let go after this. */
const HOLD_MS = 15 * 60_000;

/** Why a request cannot be made; the extension says it in its own words. */
export type Refusal = 'frozen' | 'no_allowance' | 'too_many' | 'ai_off' | 'busy_today' | 'theme_limit';
export class Refused extends Error {
  constructor(readonly code: Refusal) {
    super(code);
  }
}

const monthlyLeft = (a: Account, now: number): Micro => (now < a.monthly.until ? a.monthly.left : 0);
/** Has a plan (someone who cancelled keeps what they paid for until the month is over). */
export const hasPlan = (a: Account, now: number): boolean => a.plan === 'plus' || now < a.monthly.until;
export const balance = (a: Account, now: number): Micro => monthlyLeft(a, now) + a.topup;

function dropOldHolds(a: Account, now: number): void {
  for (const [id, h] of Object.entries(a.holds)) if (h.until <= now) delete a.holds[id];
}

/** Sets money aside for a request, or refuses it. */
export function hold(a: Account, id: string, worst: Micro, now: number): void {
  if (a.frozen) throw new Refused('frozen');
  dropOldHolds(a, now);
  const minute = Math.floor(now / 60_000);
  if (a.rate.minute !== minute) a.rate = { minute, count: 0 };
  const open = Object.values(a.holds);
  if (a.rate.count >= MAX_PER_MINUTE || open.length >= MAX_AT_ONCE) throw new Refused('too_many');
  const free = balance(a, now) - open.reduce((n, h) => n + h.amount, 0);
  if (free < MIN_TO_START) throw new Refused('no_allowance');
  a.rate.count++;
  a.holds[id] = { amount: Math.min(worst, free), until: now + HOLD_MS };
}

/** A request ended: what it really cost is taken, this month's AI first. A request is only ever paid for once. */
export function settle(a: Account, id: string, cost: Micro, now: number): boolean {
  if (!(id in a.holds)) return false;
  delete a.holds[id];
  const fromMonth = Math.min(Math.max(0, cost), Math.max(0, monthlyLeft(a, now)));
  a.monthly.left -= fromMonth;
  a.topup -= Math.max(0, cost) - fromMonth;
  a.used.month += Math.max(0, cost);
  a.used.ever += Math.max(0, cost);
  return true;
}

/** A month was paid for: its AI, less anything owed. */
export function startMonth(a: Account, until: number): void {
  // an old payment reported late never shortens or refills a newer month
  if (until <= a.monthly.until) return;
  const owed = Math.min(0, a.topup);
  a.plan = 'plus';
  a.used.month = 0;
  a.monthly = { left: PLAN.monthly + owed, until };
  a.topup -= owed;
}

/**
 * An admin's AI, without a plan or a top-up: `amount` each calendar month (UTC). A new month starts it afresh; within
 * one it is given once. Not a paid plan: `plan` stays as it is, so it is never counted as money owed to subscribers.
 */
export function adminMonth(a: Account, amount: Micro, now: number): void {
  if (now < a.monthly.until) return;
  const d = new Date(now);
  a.used.month = 0;
  a.monthly = { left: amount, until: Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) };
}

export const addTopup =(a: Account, size: TopupSize): void => void (a.topup += PLAN.topup[size]);
export const takeBackTopup = (a: Account, size: TopupSize): void => void (a.topup -= PLAN.topup[size]);
/** Takes a theme from the library, if this month's are not used up. */
export function takeTheme(a: Account, theme: string, now: number): void {
  if (a.frozen) throw new Refused('frozen');
  const t = a.themes;
  if (t.had.includes(theme)) return;
  const month = new Date(now).toISOString().slice(0, 7);
  if (t.month !== month) Object.assign(t, { month, count: 0 });
  if (t.count >= PLAN.themes[hasPlan(a, now) ? 'plus' : 'free']) throw new Refused('theme_limit');
  t.count++;
  t.had.push(theme);
}

/** The subscription ended: the month already paid for, and top-ups, stay usable. */
export const endPlan = (a: Account): void => void (a.plan = 'free');
