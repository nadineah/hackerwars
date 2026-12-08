import { dayOf, quietly, type Happening, type Step } from '../../../server/src/core/stats';
import type { Db } from './db';

/** What happens in the library, for the admin dashboard (server/src/core/stats.ts). */
export const note = (db: Db, what: Happening): Promise<void> => quietly(db.bump(dayOf(Date.now()), { n: { [what]: 1 } }), console.warn);

/** Whether this is an account's first time at something (it is asked and written down at once, so only one of two is). */
export async function first(db: Db, userId: string, step: Step): Promise<boolean> {
  let isFirst = false;
  await quietly(
    db.tx(async (t) => {
      const j = (await t.get('journeys', userId)) ?? { id: userId };
      isFirst = j[step] === undefined;
      if (isFirst) t.set('journeys', { ...j, [step]: Date.now() });
    }),
    console.warn,
  );
  return isFirst;
}

/** What a check by AI cost us. */
export const spentOnChecks = (db: Db, cost: number): Promise<void> => quietly(db.bump(dayOf(Date.now()), { checks: cost }), console.warn);
