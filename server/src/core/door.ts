import type { Store } from './store';

/** Who may use Web Whimsy before it opens, and the waitlist for everyone else. */
export interface Door {
  open: boolean;
  /** Let in while it is closed (lower case). */
  emails: string[];
}

export const letIn = (door: Door, email: string): boolean => door.open || door.emails.includes(email.trim().toLowerCase());

const HOUR = 3_600_000;
const PER_VISITOR = 5;
const PER_DAY = 2000;

/** Puts an address on the waitlist (once). Nobody can tell from the answer whether it was on it already. */
export async function joinWaitlist(store: Store, raw: unknown, visitor: string, now: number): Promise<'ok' | 'bad' | 'too_many'> {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return 'bad';
  if ((await store.count(`waitlist-${visitor}`, now - (now % HOUR), HOUR)) > PER_VISITOR) return 'too_many';
  const day = 24 * HOUR;
  if ((await store.count('waitlist-all', now - (now % day), day)) > PER_DAY) return 'too_many';
  await store.addToWaitlist(email);
  return 'ok';
}
