import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { freshAccount, type Account } from './core/account';
import { usd } from './core/money';
import type { Store } from './core/store';

/** How long the switches and the day's total may be out of date (they are asked for on every request). */
const STALE_MS = 10_000;
/** Until config/ai says otherwise. */
const DEFAULT_DAILY_CAP = usd(25);

export function firestoreStore(db: Firestore): Store {
  const account = (uid: string) => db.collection('accounts').doc(uid);
  const day = (d: string) => db.collection('days').doc(d);
  const read = (data: unknown): Account => ({ ...freshAccount(), ...(data as Partial<Account> | undefined) });

  /** Someone on the waitlist: named after their address, so they are only on it once. */
  const waiting = (email: string) => db.collection('waitlist').doc(createHash('sha256').update(email).digest('hex'));

  function remembered<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
    let last: { key: string; at: number; value: Promise<T> } | null = null;
    return (key) => {
      if (!last || last.key !== key || Date.now() - last.at > STALE_MS) {
        const value = load(key);
        last = { key, at: Date.now(), value };
        value.catch(() => (last = null)); // a failure is not remembered
      }
      return last.value;
    };
  }

  /** First times that are known to be over. */
  const known = new Set<string>();

  const spentOn = remembered(async (d) => Number((await day(d).get()).get('spent') ?? 0));
  const limits = remembered(async () => {
    const c = (await db.collection('config').doc('ai').get()).data();
    return { on: c?.on !== false, dailyCap: typeof c?.dailyCapUsd === 'number' ? usd(c.dailyCapUsd) : DEFAULT_DAILY_CAP };
  });

  const door = remembered(async () => {
    const d = (await db.collection('config').doc('door').get()).data();
    // closed unless it says otherwise
    return { open: d?.open === true, emails: Array.isArray(d?.emails) ? d.emails.map((e) => String(e).trim().toLowerCase()) : [] };
  });

  return {
    change: (uid, change) =>
      db.runTransaction(async (t) => {
        const a = read((await t.get(account(uid))).data());
        const result = change(a);
        t.set(account(uid), a);
        return result;
      }),
    changeOnce: (eventId, uid, change) =>
      db.runTransaction(async (t) => {
        const event = db.collection('events').doc(eventId);
        const [seen, doc] = await Promise.all([t.get(event), t.get(account(uid))]);
        if (seen.exists) return false;
        const a = read(doc.data());
        change(a);
        t.set(account(uid), a);
        t.create(event, { uid, at: FieldValue.serverTimestamp() });
        return true;
      }),
    uidOf: async (customer) => (customer ? ((await db.collection('customers').doc(customer).get()).get('uid') ?? null) : null),
    customerOf: async (uid) => {
      const found = await db.collection('customers').where('uid', '==', uid).limit(1).get();
      return found.docs[0]?.id ?? null;
    },
    linkCustomer: async (uid, customer) => void (await db.collection('customers').doc(customer).set({ uid })),
    spentOn,
    addSpend: async (d, uid, what, cost, free) => {
      const more = FieldValue.increment(cost);
      await Promise.all([
        day(d).set({ spent: more, models: { [what]: more }, n: { aiRequests: FieldValue.increment(1) }, ...(free ? { freeSpent: more } : {}) }, { merge: true }),
        account(uid).collection('spending').add({ what, cost, at: FieldValue.serverTimestamp() }),
      ]);
    },
    note: async (d, what) => void (await day(d).set({ n: { [what]: FieldValue.increment(1) } }, { merge: true })),
    income: async (d, amount) => void (await day(d).set({ revenue: FieldValue.increment(amount) }, { merge: true })),
    first: async (uid, step, at) => {
      if (known.has(`${uid} ${step}`)) return false;
      const doc = db.collection('journeys').doc(uid);
      const isFirst = await db.runTransaction(async (t) => {
        if ((await t.get(doc)).get(step) !== undefined) return false;
        t.set(doc, { [step]: at }, { merge: true });
        return true;
      });
      if (known.size > 20_000) known.clear();
      known.add(`${uid} ${step}`);
      return isFirst;
    },
    // one entry for each hour someone keeps running into it
    hit: async (uid, limit, at) => void (await db.collection('hits').doc(`${uid}-${limit}-${Math.floor(at / 3_600_000)}`).set({ uid, limit, at, times: FieldValue.increment(1), gone: Timestamp.fromMillis(at + 90 * 86_400_000) }, { merge: true })),
    limits: () => limits('ai'),
    door: () => door('door'),
    addToWaitlist: async (email) => {
      return waiting(email).create({ email, at: FieldValue.serverTimestamp(), leave: randomUUID(), hello: 'pending', news: 'pending' }).then(
        () => true,
        (e: { code?: unknown }) => {
          if (e.code !== 6) throw e; // (6: it is there already)
          return false;
        },
      );
    },
    invited: async (email) => (await waiting(email.trim().toLowerCase()).get()).get('invitedAt') !== undefined,
    stopMail: async (key) => {
      const found = await db.collection('waitlist').where('leave', '==', key).limit(1).get();
      await found.docs[0]?.ref.update({ noMail: true, mail: 'off', hello: 'off' });
      return !found.empty;
    },
    count: (what, from, length) =>
      db.runTransaction(async (t) => {
        const doc = db.collection('counts').doc(`${what}-${from}`);
        const n = Number((await t.get(doc)).get('n') ?? 0) + 1;
        // `gone` lets Firestore delete it by itself (a TTL policy on counts.gone)
        t.set(doc, { n, gone: Timestamp.fromMillis(from + 2 * length) });
        return n;
      }),
  };
}
