import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { freshAccount, type Account } from './core/account';
import { takeClaim, type Claim } from './core/claims';
import { freshFreeUse, type FreeUse } from './core/freecap';
import { PLAN, usd } from './core/money';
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
    const cap = (v: unknown, usual: number): number => (typeof v === 'number' && v >= 0 ? usd(v) : usual);
    return { on: c?.on !== false, dailyCap: cap(c?.dailyCapUsd, DEFAULT_DAILY_CAP), freeDay: cap(c?.freeDayCapUsd, PLAN.freeCaps.day), freeWeek: cap(c?.freeWeekCapUsd, PLAN.freeCaps.week) };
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
    // (one customer per account: a link to one Stripe no longer knows goes as the new one is made)
    linkCustomer: async (uid, customer) => {
      const old = await db.collection('customers').where('uid', '==', uid).get();
      const batch = db.batch();
      for (const d of old.docs) if (d.id !== customer) batch.delete(d.ref);
      batch.set(db.collection('customers').doc(customer), { uid });
      await batch.commit();
    },
    spentOn,
    addSpend: async (d, uid, what, cost, as) => {
      const more = FieldValue.increment(cost);
      await Promise.all([
        // (an admin's use is kept apart: not in the day's total, so never against a ceiling)
        day(d).set(as.admin ? { adminSpent: more, adminModels: { [what]: more }, n: { adminRequests: FieldValue.increment(1) } } : { spent: more, models: { [what]: more }, n: { aiRequests: FieldValue.increment(1) }, ...(as.free ? { freeSpent: FieldValue.increment(as.free) } : {}) }, { merge: true }),
        account(uid).collection('spending').add({ what, cost, at: FieldValue.serverTimestamp(), ...(as.admin ? { admin: true } : {}), ...(as.free ? { free: as.free } : {}) }),
      ]);
    },
    claim: (uid, key, now) =>
      db.runTransaction(async (t) => {
        const mine = await t.get(account(uid));
        const a = read(mine.data());
        // (looked at before, under this same address)
        if (a.claimed && a.claimKey === key) return;
        const doc = db.collection('claims').doc(key);
        const kept = (await t.get(doc)).data() as Claim | undefined;
        const claim = kept ? { uid: String(kept.uid ?? ''), intro: Number(kept.intro) || 0, themes: Number(kept.themes) || 0, at: Number(kept.at) || 0 } : null;
        const holderGone = !!claim?.uid && claim.uid !== uid && !(await t.get(account(claim.uid))).exists;
        const next = takeClaim(a, uid, claim, holderGone, now, key);
        t.set(account(uid), a);
        // (whole: a record with a holder has no day on which Firestore is to delete it)
        if (next) t.set(doc, next);
      }),
    // one record for everyone's free use: a transaction on it is what keeps requests arriving together under the ceilings
    freeUse: (change) =>
      db.runTransaction(async (t) => {
        const doc = db.collection('caps').doc('free');
        const u: FreeUse = { ...freshFreeUse(), ...((await t.get(doc)).data() as Partial<FreeUse> | undefined) };
        const before = JSON.stringify(u);
        const result = change(u);
        if (JSON.stringify(u) !== before) t.set(doc, u);
        return result;
      }),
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
