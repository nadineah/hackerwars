import type { Refusal } from './account';
import type { Micro } from './money';
import type { Store } from './store';

/**
 * The numbers on the admin dashboard. Two kinds are kept: how often things happened each day (nothing about who), and for
 * each account, when it first took each step towards subscribing, to see which steps lead there. An account's steps are
 * deleted with it. Counting never stops or fails what is being counted.
 */
export type Happening =
  | 'visitors' | 'views' | 'themeViews' | 'waitlist' | 'joined'
  | 'previews' | 'downloads' | 'shared' | 'refused' | 'reported'
  | 'aiRequests' | 'adminRequests' | 'subscribed' | 'renewed' | 'cancelled' | 'topups'
  | Limit;
/** Limits people run into: free AI used up, a plan's AI used up, the free themes used up, too fast, the day's ceiling, AI switched off, the ceiling on everyone's free AI, something that comes with paying. */
export type Limit = 'noPlan' | 'ranOut' | 'themeLimit' | 'tooMany' | 'busyToday' | 'aiOff' | 'freeCap' | 'plusOnly';
export type Step = 'joined' | 'previewed' | 'downloaded' | 'freeAi' | 'noPlan' | 'themeLimit' | 'paid';
/** The steps that may lead on to another (report). */
export const STEPS: Step[] = ['joined', 'previewed', 'freeAi', 'noPlan', 'themeLimit'];
export type Journey = Partial<Record<Step, number>>;

export interface Day {
  /** All AI people used (admins apart), and the part of it that was introductory AI we gave away. */
  spent?: Micro;
  freeSpent?: Micro;
  /** What admins used: never in `spent`, never against a ceiling; and what it went on, by model. */
  adminSpent?: Micro;
  adminModels?: Record<string, Micro>;
  /** What our own AI checks of shared themes cost. */
  checks?: Micro;
  revenue?: Micro;
  models?: Record<string, Micro>;
  n?: Partial<Record<Happening, number>>;
}

export const dayOf = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The days up to and including today, oldest first. */
export const lastDays = (count: number, now: number): string[] => Array.from({ length: count }, (_, i) => dayOf(now - (count - 1 - i) * 86_400_000));

export async function quietly(work: Promise<unknown>, warn: (message: string) => void = () => undefined): Promise<void> {
  await work.catch((e: unknown) => warn(`not counted: ${String(e)}`));
}

/** Someone was stopped by a limit. */
export async function wasStopped(store: Store, uid: string, code: Refusal, plus: boolean, now: number): Promise<void> {
  const limit: Limit | null = code === 'no_allowance' ? (plus ? 'ranOut' : 'noPlan') : code === 'theme_limit' ? (plus ? null : 'themeLimit') : code === 'too_many' ? 'tooMany' : code === 'free_cap_day' || code === 'free_cap_week' ? 'freeCap' : code === 'plus_only' ? 'plusOnly' : code === 'busy_today' ? 'busyToday' : code === 'ai_off' ? 'aiOff' : null;
  if (!limit) return;
  await Promise.all([store.note(dayOf(now), limit), store.hit(uid, limit, now), ...(limit === 'noPlan' || limit === 'themeLimit' ? [store.first(uid, limit, now)] : [])]);
}

export interface Conversion {
  of: number;
  became: number;
}

export interface Report {
  days: { day: string; spent: Micro; revenue: Micro; visitors: number; joined: number }[];
  spent: Micro;
  freeSpent: Micro;
  adminSpent: Micro;
  checks: Micro;
  revenue: Micro;
  models: [string, Micro][];
  adminModels: [string, Micro][];
  n: Partial<Record<Happening, number>>;
  /** Of the people who first did one thing in this time, how many did the other afterwards. */
  led: Record<'joinedPaid' | 'previewedDownloaded' | 'previewedPaid' | 'freeAiPaid' | 'noPlanPaid' | 'themeLimitPaid', Conversion>;
}

export function report(days: string[], data: Map<string, Day>, journeys: Journey[]): Report {
  const from = Date.parse(days[0]);
  const all = days.map((day) => ({ day, ...data.get(day) }));
  const sum = (f: (d: Day) => number | undefined): number => all.reduce((total, d) => total + (f(d) ?? 0), 0);
  const models = new Map<string, Micro>();
  const adminModels = new Map<string, Micro>();
  const n: Report['n'] = {};
  for (const d of all) {
    for (const [model, cost] of Object.entries(d.models ?? {})) models.set(model, (models.get(model) ?? 0) + cost);
    for (const [model, cost] of Object.entries(d.adminModels ?? {})) adminModels.set(model, (adminModels.get(model) ?? 0) + cost);
    for (const [what, times] of Object.entries(d.n ?? {}) as [Happening, number][]) n[what] = (n[what] ?? 0) + times;
  }
  const led = (step: Step, to: Step): Conversion => {
    // (someone who was there already was not led there)
    const people = journeys.filter((j) => (j[step] ?? 0) >= from && !((j[to] ?? Infinity) < j[step]!));
    return { of: people.length, became: people.filter((j) => j[to] !== undefined).length };
  };
  return {
    days: all.map((d) => ({ day: d.day, spent: d.spent ?? 0, revenue: d.revenue ?? 0, visitors: d.n?.visitors ?? 0, joined: d.n?.joined ?? 0 })),
    spent: sum((d) => d.spent),
    freeSpent: sum((d) => d.freeSpent),
    adminSpent: sum((d) => d.adminSpent),
    checks: sum((d) => d.checks),
    revenue: sum((d) => d.revenue),
    models: [...models].sort((a, b) => b[1] - a[1]),
    adminModels: [...adminModels].sort((a, b) => b[1] - a[1]),
    n,
    led: { joinedPaid: led('joined', 'paid'), previewedDownloaded: led('previewed', 'downloaded'), previewedPaid: led('previewed', 'paid'), freeAiPaid: led('freeAi', 'paid'), noPlanPaid: led('noPlan', 'paid'), themeLimitPaid: led('themeLimit', 'paid') },
  };
}
