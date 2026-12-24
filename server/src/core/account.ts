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
  /**
   * What is left of the AI everyone gets once without paying (money.ts PLAN.intro). Used when nothing paid for is left;
   * it waits, untouched, while everyone's free use together is at its ceiling (freecap.ts).
   */
  intro: Micro;
  /** Money set aside for requests under way. `free`: out of the introductory AI. */
  holds: Record<string, { amount: Micro; until: number; free?: boolean }>;
  /**
   * Library themes taken: which, ever (getting one again is free); which of those are accessibility themes (`open`:
   * never counted); and how many new decorative ones this month. `sorted`: `open` is known for everything in `had` (an
   * account from before the free tier has themes in `had` that were never sorted: sortThemes).
   */
  themes: { had: string[]; open?: string[]; sorted?: boolean; /** Decorative themes an earlier account of the same person had taken (claims.ts). */ before?: number; month: string; count: number };
  /** Its address's record of what is free was looked at (claims.ts): done once, the first time the account is used. */
  claimed?: boolean;
  /** The mark of the address it was last looked at under (an address that changes is looked at again). */
  claimKey?: string;
  /** Requests begun in this minute. */
  rate: { minute: number; count: number };
  /**
   * What Stripe last said of the plan's future: `ends`, cancelled (it stops then); `paused`, no payments until `resumes`
   * (null: until resumed). `at`: when Stripe said it, so that a late message never undoes a newer one.
   */
  sub?: { ends: number | null; paused: { resumes: number | null } | null; /** The last renewal's payment failed (Stripe retries it). */ unpaid?: boolean; at: number };
}

export const freshAccount = (): Account => ({ plan: 'free', frozen: false, noSharing: false, monthly: { left: 0, until: 0 }, topup: 0, intro: PLAN.intro, used: { month: 0, ever: 0 }, holds: {}, themes: { had: [], sorted: true, month: '', count: 0 }, rate: { minute: 0, count: 0 } });

/** Less than this left: a request is not started. */
const MIN_TO_START: Micro = 20_000;
/**
 * Requests one account may have running at once (owner, 2026-12-24): more for an account that pays, whose Ultra design
 * has six pictures made together beside its own request. This guards how much is asked of us at once; what an
 * account can spend is guarded by the money set aside for each request (hold).
 */
const MAX_AT_ONCE = { free: 4, paying: 8 };
const MAX_PER_MINUTE = 40;
/** A request that never reported back (the server stopped) is let go after this. */
const HOLD_MS = 15 * 60_000;

/** Why a request cannot be made; the extension says it in its own words. */
export type Refusal = 'frozen' | 'no_allowance' | 'wait' | 'too_many' | 'ai_off' | 'busy_today' | 'theme_limit' | 'free_cap_day' | 'free_cap_week' | 'plus_only';
export class Refused extends Error {
  /** `resets`: when what stopped it starts afresh (a ceiling on free use). */
  constructor(readonly code: Refusal, readonly resets?: number) {
    super(code);
  }
}

const monthlyLeft = (a: Account, now: number): Micro => (now < a.monthly.until ? a.monthly.left : 0);
/** Has a plan (someone who cancelled keeps what they paid for until the month is over). */
/** A month paid for and not over; or a plan between its months (the next payment is on its way), unless it is paused. */
export const hasPlan = (a: Account, now: number): boolean => (a.plan === 'plus' && !a.sub?.paused && !a.sub?.unpaid) || now < a.monthly.until;
/** What was paid for and is left (below zero: owed). */
export const paidLeft = (a: Account, now: number): Micro => monthlyLeft(a, now) + a.topup;
export const introLeft = (a: Account): Micro => Math.max(0, a.intro ?? 0);
export const balance = (a: Account, now: number): Micro => paidLeft(a, now) + introLeft(a);
/**
 * Pays: has a plan (or the month still running after cancelling), or AI bought on top that is not used up. What comes
 * with paying (the fuller intensity levels, the thinking settings, themes without the lifetime limit) goes by this.
 */
export const paying = (a: Account, now: number): boolean => hasPlan(a, now) || a.topup > 0;

function dropOldHolds(a: Account, now: number): void {
  for (const [id, h] of Object.entries(a.holds)) if (h.until <= now) delete a.holds[id];
}

/**
 * Sets money aside for a request, or refuses it. What was paid for is used first; with none of it left, the
 * introductory AI (`free`: such a request also has to fit under everyone's ceilings, freecap.ts).
 */
export function hold(a: Account, id: string, worst: Micro, now: number, known: Micro = 0, plus = paying(a, now)): { free: boolean } {
  if (a.frozen) throw new Refused('frozen');
  dropOldHolds(a, now);
  const minute = Math.floor(now / 60_000);
  if (a.rate.minute !== minute) a.rate = { minute, count: 0 };
  const open = Object.values(a.holds);
  if (a.rate.count >= MAX_PER_MINUTE || open.length >= (plus ? MAX_AT_ONCE.paying : MAX_AT_ONCE.free)) throw new Refused('too_many');
  const aside = (free: boolean): Micro => open.reduce((n, h) => n + (!!h.free === free ? h.amount : 0), 0);
  const paid = paidLeft(a, now) - aside(false);
  const free = paid < MIN_TO_START;
  const left = free ? introLeft(a) - aside(true) : paid;
  // Not enough left only because it is set aside for requests still running (each sets its worst case aside, and
  // takes far less): 'wait', and the extension asks again when one has ended. Truly used up: 'no_allowance'.
  const enoughOnceTheyEnd = open.length > 0 && (paidLeft(a, now) >= MIN_TO_START || (introLeft(a) >= MIN_TO_START && known <= introLeft(a)));
  const short = (): Refused => new Refused(enoughOnceTheyEnd ? 'wait' : 'no_allowance');
  if (left < MIN_TO_START) throw short();
  // The introductory AI is given, not owed back: what a request is known to cost before it starts (`known`: what it
  // sends, or a picture's price) must be covered. Only what it writes back, which nobody knows yet, may go over.
  if (free && known > left) throw short();
  a.rate.count++;
  a.holds[id] = { amount: Math.min(worst, left), until: now + HOLD_MS, ...(free ? { free: true } : {}) };
  return { free };
}

/** A request that was not begun after all: what was set aside for it is free again. */
export const release = (a: Account, id: string): void => void delete a.holds[id];

/**
 * A request ended: what it really cost is taken. A request is only ever paid for once (false: it was already).
 * A paid one: this month's AI, then what was bought on top, and what is still missing is owed (made up by the next
 * payment); it never touches the introductory AI, which is only spent by requests that were set aside under the
 * ceilings on free use (freecap.ts). A free one: the introductory AI, then anything paid for, then owed. `given`: how
 * much of it we gave away (introductory AI, and what a request on it cost beyond it).
 */
export function settle(a: Account, id: string, cost: Micro, now: number): false | { given: Micro } {
  const h = a.holds[id];
  if (!h) return false;
  delete a.holds[id];
  let rest = Math.max(0, cost);
  let given = 0;
  const fromPaid = (): void => {
    const fromMonth = Math.min(rest, Math.max(0, monthlyLeft(a, now)));
    a.monthly.left -= fromMonth;
    const fromTopup = Math.min(rest - fromMonth, Math.max(0, a.topup));
    a.topup -= fromTopup;
    rest -= fromMonth + fromTopup;
  };
  const fromIntro = (): void => {
    const took = Math.min(rest, introLeft(a));
    a.intro = introLeft(a) - took;
    given += took;
    rest -= took;
  };
  for (const take of h.free ? [fromIntro, fromPaid] : [fromPaid]) take();
  // (the last request cost more than there was: made up by the next payment)
  a.topup -= rest;
  if (h.free) given += rest;
  a.used.month += Math.max(0, cost);
  a.used.ever += Math.max(0, cost);
  return { given };
}

/** A month was paid for: its AI, less anything owed. */
export function startMonth(a: Account, until: number): void {
  // an old payment reported late never shortens or refills a newer month
  if (until <= a.monthly.until) return;
  const owed = Math.min(0, a.topup);
  // a renewal starts the count afresh; the first month of a plan keeps what was used before it, on the free credits
  // (that was this month too, and what is left of them is still in what they have)
  if (a.plan === 'plus' || a.monthly.until > 0) a.used.month = 0;
  a.plan = 'plus';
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
/**
 * An account from before the free tier: which of the themes it has are accessibility themes was never written down,
 * and they would all count as decorative. `isOpen` says it for each (the caller looks them up), once.
 */
export function sortThemes(a: Account, isOpen: (theme: string) => boolean): void {
  const t = a.themes;
  t.open = [...new Set([...(t.open ?? []), ...t.had.filter(isOpen)])].filter((id) => t.had.includes(id));
  t.sorted = true;
}

/** Decorative themes taken, ever (accessibility themes are not counted). */
export const decorativeHad = (a: Account): number => a.themes.had.length - (a.themes.open?.length ?? 0) + (a.themes.before ?? 0);
/** How many more decorative themes someone who does not pay may take (null: no such limit). */
export const themesLeft = (a: Account, now: number, admin = false): number | null => (admin || paying(a, now) ? null : Math.max(0, PLAN.themes.free - decorativeHad(a)));

/**
 * Takes a theme from the library, or refuses. One had before is free to get again, always. An accessibility theme
 * (`open`) is never counted and never refused. A decorative one: without paying, only so many ever; paying, a monthly
 * number that is only there to stop copying the lot; an admin, any.
 */
export function takeTheme(a: Account, theme: string, now: number, kind: { open?: boolean; admin?: boolean } = {}): void {
  if (a.frozen) throw new Refused('frozen');
  const t = a.themes;
  if (t.had.includes(theme)) {
    // (one taken before themes were sorted: now it is known to be an accessibility theme)
    if (kind.open && !t.open?.includes(theme)) t.open = [...(t.open ?? []), theme];
    return;
  }
  if (kind.open) {
    t.had.push(theme);
    t.open = [...(t.open ?? []), theme];
    return;
  }
  if (!kind.admin) {
    if (!paying(a, now)) {
      if (decorativeHad(a) >= PLAN.themes.free) throw new Refused('theme_limit');
    } else {
      const month = new Date(now).toISOString().slice(0, 7);
      if (t.month !== month) Object.assign(t, { month, count: 0 });
      if (t.count >= PLAN.themes.plus) throw new Refused('theme_limit');
      t.count++;
    }
  }
  t.had.push(theme);
}

/** The subscription ended: the month already paid for, and top-ups, stay usable. */
export const endPlan = (a: Account): void => {
  a.plan = 'free';
  delete a.sub;
};

/** Stripe said what is to become of the plan (cancelled, paused, or neither any more), at `at`. */
export function planChanged(a: Account, said: { ends: number | null; paused: { resumes: number | null } | null; unpaid?: boolean }, at: number): void {
  if (a.sub && at < a.sub.at) return;
  a.sub = { ...said, at };
}
