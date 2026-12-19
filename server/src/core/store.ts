import type { Account } from './account';
import type { Door } from './door';
import type { FreeUse } from './freecap';
import type { Micro } from './money';
import type { Happening, Limit, Step } from './stats';

/** Everything the server keeps. Firestore in production (../firestore.ts), memory in the tests. */
export interface Store {
  /** Reads an account (a new one if there is none), lets `change` alter it, and saves it: all or nothing. May run `change` again. */
  change<T>(uid: string, change: (a: Account) => T): Promise<T>;
  /** The same, once per payment event: false, and nothing changes, if that event was handled before. */
  changeOnce(eventId: string, uid: string, change: (a: Account) => void): Promise<boolean>;
  /** Which person a Stripe customer is, and the other way round. */
  uidOf(customer: string): Promise<string | null>;
  customerOf(uid: string): Promise<string | null>;
  linkCustomer(uid: string, customer: string): Promise<void>;
  /** What everyone's AI has cost on a day. */
  spentOn(day: string): Promise<Micro>;
  /**
   * A request's cost, counted. `free`: how much of it was introductory AI we gave away. `admin`: an admin's, which is
   * kept apart: not in the day's total (so never against a ceiling), in a total of its own.
   */
  addSpend(day: string, uid: string, what: string, cost: Micro, as: { free?: Micro; admin?: boolean }): Promise<void>;
  /**
   * An account used for the first time: its address's record of what is free (claims.ts, kept under `key`) is read and
   * applied to it, all or nothing. Nothing happens for an account that was through this before.
   */
  claim(uid: string, key: string, now: number): Promise<void>;
  /** Everyone's free use together (freecap.ts): read, changed by `change` and saved, all or nothing. May run `change` again. */
  freeUse<T>(change: (u: FreeUse) => T): Promise<T>;
  /** For the dashboard (stats.ts): something happened; money came in (or went back); an account's first time at something (false: not the first); a limit someone ran into. */
  note(day: string, what: Happening): Promise<void>;
  income(day: string, amount: Micro): Promise<void>;
  first(uid: string, step: Step, at: number): Promise<boolean>;
  hit(uid: string, limit: Limit, at: number): Promise<void>;
  /** The switches (config/ai): AI off, the most everyone together may spend in a day, and the most free use in a day and in a week. */
  limits(): Promise<{ on: boolean; dailyCap: Micro; freeDay: Micro; freeWeek: Micro }>;
  /** Whether it is open, and who is let in before then (config/door). */
  door(): Promise<Door>;
  /** False: it was on it already. */
  addToWaitlist(email: string): Promise<boolean>;
  /** Whether someone on the waitlist was invited in. */
  invited(email: string): Promise<boolean>;
  /** No more emails for whoever has this key (from one of them); false: nobody has. */
  stopMail(key: string): Promise<boolean>;
  /** Counts one more of something in a stretch of time; how many that makes. */
  count(what: string, from: number, length: number): Promise<number>;
}
