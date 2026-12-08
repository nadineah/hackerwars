import type { Account } from './account';
import type { Door } from './door';
import type { Micro } from './money';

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
  addSpend(day: string, uid: string, what: string, cost: Micro): Promise<void>;
  /** The switches (config/ai): AI off, and the most to spend in a day. */
  limits(): Promise<{ on: boolean; dailyCap: Micro }>;
  /** Whether it is open, and who is let in before then (config/door). */
  door(): Promise<Door>;
  addToWaitlist(email: string): Promise<void>;
  /** Counts one more of something in a stretch of time; how many that makes. */
  count(what: string, from: number, length: number): Promise<number>;
}
