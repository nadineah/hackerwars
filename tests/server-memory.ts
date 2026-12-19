// A Store kept in memory, for tests of the server's gateway (the parts of it a paid request touches).
import { freshAccount, type Account } from '../server/src/core/account';
import { freshFreeUse } from '../server/src/core/freecap';
import { usd } from '../server/src/core/money';
import type { Store } from '../server/src/core/store';

/** `intro`: the introductory AI a new account has (none, unless a test is about it: the gateway's tests are about paid requests). */
export function memoryStore(intro = 0): Store {
  const accounts = new Map<string, Account>();
  const days: Record<string, number> = {};
  const firsts = new Set<string>();
  const free = freshFreeUse();
  const get = (uid: string) => structuredClone(accounts.get(uid) ?? { ...freshAccount(), intro });
  const store: Partial<Store> = {
    change: async (uid, fn) => {
      const a = get(uid);
      const r = fn(a);
      accounts.set(uid, a);
      return r;
    },
    spentOn: async (d) => days[d] ?? 0,
    addSpend: async (d, _u, _w, cost) => void (days[d] = (days[d] ?? 0) + cost),
    note: async () => undefined,
    first: async (uid, step) => !firsts.has(`${uid} ${step}`) && !!firsts.add(`${uid} ${step}`),
    hit: async () => undefined,
    limits: async () => ({ on: true, dailyCap: usd(25), freeDay: usd(15), freeWeek: usd(75) }),
    freeUse: async (fn) => fn(free),
    claim: async () => undefined,
  };
  return store as Store;
}
