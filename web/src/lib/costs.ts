import { dayOf } from '../../../server/src/core/stats';
import type { Db } from './db';

/** Tells us when a day's AI spending passes half the daily limit, and when it reaches it. */
const LEVELS = [50, 100];
const DEFAULT_CAP = 25;

export async function tellOfCosts(db: Db, now: number, tell: (subject: string, text: string) => Promise<void>): Promise<void> {
  const day = dayOf(now);
  const spent = ((await db.get('days', day))?.spent ?? 0) / 1_000_000;
  const cap = (await db.get('config', 'ai'))?.dailyCapUsd ?? DEFAULT_CAP;
  const percent = cap > 0 ? (spent / cap) * 100 : 0;
  const level = LEVELS.filter((l) => percent >= l).pop() ?? 0;
  if (level <= ((await db.get('alerts', day))?.level ?? 0)) return;
  const amount = `$${spent.toFixed(2)} of $${cap.toFixed(2)}`;
  await tell(level >= 100 ? `URGENT: Web Whimsy’s AI has stopped for today (${amount})` : `Web Whimsy’s AI has spent ${amount} today`, level >= 100 ? `Today’s AI spending has reached your daily limit: ${amount}. The AI is off for everyone until midnight UTC. Raise the limit on the admin dashboard to turn it back on.` : `Today’s AI spending has passed half of your daily limit: ${amount}.`);
  await db.tx(async (t) => t.set('alerts', { id: day, level }));
}
