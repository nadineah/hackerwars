import { createHash } from 'node:crypto';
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
    addSpend: async (d, uid, what, cost) => {
      await Promise.all([
        day(d).set({ spent: FieldValue.increment(cost) }, { merge: true }),
        account(uid).collection('spending').add({ what, cost, at: FieldValue.serverTimestamp() }),
      ]);
    },
    limits: () => limits('ai'),
    door: () => door('door'),
    addToWaitlist: async (email) => {
      // named after the address, so it is only there once
      const doc = db.collection('waitlist').doc(createHash('sha256').update(email).digest('hex'));
      await doc.create({ email, at: FieldValue.serverTimestamp() }).catch((e: { code?: unknown }) => {
        if (e.code !== 6) throw e; // (6: it is there already)
      });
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
