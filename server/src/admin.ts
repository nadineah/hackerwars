import { randomUUID } from 'node:crypto';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { AggregateField, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { balance, freshAccount, type Account } from './core/account';
import { contactFrom } from './core/contact';
import { freeUsed } from './core/freecap';
import { PLAN } from './core/money';
import { cleanSettings } from './core/settings';
import { lastDays, report, STEPS, type Day, type Journey } from './core/stats';
import type { Store } from './core/store';

/** The admin dashboard's side of the server. Everything an admin changes is written down (adminLog). */
export function adminDesk(db: Firestore, store: Store) {
  const config = (name: string) => db.collection('config').doc(name);
  const log = (who: string, what: string) => db.collection('adminLog').add({ who, what: what.slice(0, 500), at: FieldValue.serverTimestamp() });

  const admins = async (): Promise<string[]> => {
    const list: unknown = (await config('admins').get()).get('emails');
    return Array.isArray(list) ? list.map((e) => String(e).trim().toLowerCase()) : [];
  };

  async function person(u: UserRecord) {
    const a: Account = { ...freshAccount(), ...((await db.collection('accounts').doc(u.uid).get()).data() as Partial<Account> | undefined) };
    return { uid: u.uid, email: u.email ?? '', plan: a.plan, left: balance(a, Date.now()), suspended: a.frozen || a.noSharing, joined: u.metadata.creationTime };
  }

  return {
    isAdmin: async (email: string) => (await admins()).includes(email.trim().toLowerCase()),

    async overview() {
      const [door, ai, spent, waiting, latest, entries, invited, unsent, desk] = await Promise.all([
        config('door').get(),
        config('ai').get(),
        store.spentOn(new Date().toISOString().slice(0, 10)),
        db.collection('waitlist').count().get(),
        db.collection('waitlist').orderBy('at', 'desc').limit(100).get(),
        db.collection('adminLog').orderBy('at', 'desc').limit(30).get(),
        db.collection('waitlist').where('invitedAt', '>', 0).count().get(),
        db.collection('waitlist').where('mail', '==', 'pending').count().get(),
        config('desk').get(),
      ]);
      return {
        open: door.get('open') === true,
        emails: (door.get('emails') as string[] | undefined) ?? [],
        aiOn: ai.get('on') !== false,
        dailyCapUsd: (ai.get('dailyCapUsd') as number | undefined) ?? 25,
        // free (introductory) AI by everyone together: its ceilings, and what is used of them (with what is set aside for requests under way)
        freeDayCapUsd: (ai.get('freeDayCapUsd') as number | undefined) ?? PLAN.freeCaps.day / 1_000_000,
        freeWeekCapUsd: (ai.get('freeWeekCapUsd') as number | undefined) ?? PLAN.freeCaps.week / 1_000_000,
        freeUse: await store.freeUse((u) => freeUsed(u, Date.now())),
        adminToday: Number((await db.collection('days').doc(new Date().toISOString().slice(0, 10)).get()).get('adminSpent') ?? 0),
        admins: await admins(),
        contact: contactFrom((await config('contact').get()).data()),
        spentToday: spent,
        waitlist: { invited: invited.data().count, unsent: unsent.data().count, count: waiting.data().count, seen: Number(desk.get('waitlistSeen') ?? 0), latest: latest.docs.map((d) => ({ email: String(d.get('email')), at: d.createTime.toMillis() })) },
        log: entries.docs.map((d) => ({ who: String(d.get('who')), what: String(d.get('what')), at: d.createTime.toMillis() })),
      };
    },

    /** The numbers, for the last so many days (core/stats.ts). */
    async stats(count: number) {
      const now = Date.now();
      const days = lastDays(count === 7 || count === 90 ? count : 30, now);
      const from = Date.parse(days[0]);
      const [dayDocs, journeys, ever, topups, subscribers, spenders, hits, themes, reports, incidents] = await Promise.all([
        db.getAll(...days.map((d) => db.collection('days').doc(d))),
        // everyone who took a step in this time
        Promise.all(STEPS.map((step) => db.collection('journeys').where(step, '>=', from).get())),
        db.collection('days').aggregate({ spent: AggregateField.sum('spent') }).get(),
        db.collection('accounts').aggregate({ left: AggregateField.sum('topup') }).get(),
        db.collection('accounts').where('plan', '==', 'plus').select('monthly').get(),
        db.collection('accounts').orderBy('used.ever', 'desc').limit(100).get(),
        db.collection('hits').orderBy('at', 'desc').limit(30).get(),
        db.collection('themes').where('status', '==', 'published').count().get(),
        db.collection('reports').where('status', '==', 'open').count().get(),
        db.collection('incidents').where('open', '==', true).count().get(),
      ]);
      const uids = [...new Set([...spenders.docs.map((d) => d.id), ...hits.docs.map((d) => String(d.get('uid')))])];
      const emails = new Map<string, string>();
      for (let i = 0; i < uids.length; i += 100) {
        const { users } = await getAuth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
        for (const u of users) emails.set(u.uid, u.email ?? u.uid);
      }
      const who = (uid: string): string => emails.get(uid) ?? '(deleted account)';
      const monthly = subscribers.docs.map((d) => d.get('monthly') as Account['monthly'] | undefined);
      const adminEmails = await admins();
      return {
        ...report(days, new Map(dayDocs.map((d) => [d.id, (d.data() ?? {}) as Day])), [...new Map(journeys.flatMap((found) => found.docs.map((d) => [d.id, d.data() as Journey]))).values()]),
        spentEver: ever.data().spent,
        owed: topups.data().left + monthly.reduce((sum, m) => sum + (m && now < m.until ? m.left : 0), 0),
        subscribers: subscribers.size,
        themes: themes.data().count,
        openReports: reports.data().count,
        incidents: incidents.data().count,
        accounts: spenders.docs
          .map((d) => ({ uid: d.id, a: { ...freshAccount(), ...(d.data() as Partial<Account>) } }))
          .filter(({ a }) => a.used.ever > 0)
          .map(({ uid, a }) => ({ email: who(uid), admin: adminEmails.includes(who(uid).toLowerCase()), plan: a.plan, suspended: a.frozen || a.noSharing, month: a.used.month, ever: a.used.ever, left: Math.max(0, balance(a, now)) })),
        hits: hits.docs.map((d) => ({ email: who(String(d.get('uid'))), limit: String(d.get('limit')), at: Number(d.get('at')), times: Number(d.get('times')) })),
      };
    },

    /** Invites the next so many on the waitlist: they can sign in at once, and are emailed (web/src/lib/invites.ts). */
    async invite(me: string, raw: unknown): Promise<number> {
      const count = Math.min(500, Math.max(0, Math.floor(Number(raw)) || 0));
      let invited = 0;
      let after: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      while (invited < count) {
        const q = db.collection('waitlist').orderBy('at').limit(500);
        const page: FirebaseFirestore.QuerySnapshot = await (after ? q.startAfter(after) : q).get();
        if (page.empty) break;
        after = page.docs[page.docs.length - 1];
        const next = page.docs.filter((d) => d.get('invitedAt') === undefined).slice(0, count - invited);
        const batch = db.batch();
        for (const d of next) batch.update(d.ref, { invitedAt: Date.now(), mail: d.get('noMail') ? 'off' : 'pending', leave: (d.get('leave') as string | undefined) ?? randomUUID(), tries: 0 });
        await batch.commit();
        invited += next.length;
      }
      if (invited) await log(me, `Invited ${invited} from the waitlist`);
      return invited;
    },

    /** Writes down something an admin did. */
    note: (who: string, what: string) => log(who, what),

    /** Whoever joined the waitlist until then is no longer new; '' or why not. */
    async sawWaitlist(until: unknown): Promise<string> {
      if (typeof until !== 'number' || !(until > 0)) return 'That was not understood.';
      await config('desk').set({ waitlistSeen: until }, { merge: true });
      return '';
    },

    /** Changes the switches; '' or why not. */
    async change(me: string, raw: unknown): Promise<string> {
      const c = cleanSettings(raw, me);
      if (typeof c === 'string') return c;
      const door = { ...(c.open !== undefined ? { open: c.open } : {}), ...(c.emails ? { emails: c.emails } : {}) };
      const ai = { ...(c.aiOn !== undefined ? { on: c.aiOn } : {}), ...(c.dailyCapUsd !== undefined ? { dailyCapUsd: c.dailyCapUsd } : {}), ...(c.freeDayCapUsd !== undefined ? { freeDayCapUsd: c.freeDayCapUsd } : {}), ...(c.freeWeekCapUsd !== undefined ? { freeWeekCapUsd: c.freeWeekCapUsd } : {}) };
      if (Object.keys(door).length) await config('door').set(door, { merge: true });
      if (Object.keys(ai).length) await config('ai').set(ai, { merge: true });
      if (c.contact) await config('contact').set(c.contact);
      if (c.admins) await config('admins').set({ emails: c.admins });
      if (Object.keys(c).length) await log(me, `Settings: ${JSON.stringify(c)}`);
      return '';
    },

    /** One person by address, or the newest. */
    async people(email: unknown) {
      if (typeof email === 'string' && email.trim()) {
        const u = await getAuth().getUserByEmail(email.trim()).catch(() => null);
        return u ? [await person(u)] : [];
      }
      const { users } = await getAuth().listUsers(1000);
      const newest = users.sort((a, b) => Date.parse(b.metadata.creationTime) - Date.parse(a.metadata.creationTime)).slice(0, 50);
      return Promise.all(newest.map(person));
    },

    /** Suspends an account (they may not share, and nothing of theirs is shown in the library; their plan goes on) or lets it back in; '' or why not. */
    async suspend(me: { uid: string; email: string }, raw: unknown): Promise<string> {
      const r = (raw && typeof raw === 'object' ? raw : {}) as { uid?: unknown; on?: unknown };
      if (typeof r.uid !== 'string' || typeof r.on !== 'boolean') return 'That was not understood.';
      const u = await getAuth().getUser(r.uid).catch(() => null);
      if (!u) return 'There is no such account.';
      if (u.uid === me.uid || (u.email && (await admins()).includes(u.email.toLowerCase()))) return 'An admin cannot be suspended. Take them off the admins first.';
      const { on } = r as { on: boolean };
      if (!on) {
        const incidents = await db.collection('incidents').where('uid', '==', u.uid).get();
        if (incidents.docs.some((d) => d.get('classification') === 'known_match' || d.get('report.state') === 'submitted' || d.get('account.state') === 'suspended')) return 'This account was suspended for child safety. Decide about it under Moderation, Child safety incidents.';
      }
      await store.change(u.uid, (a) => {
        a.noSharing = on;
        if (!on) a.frozen = false;
      });
      // the library looks again at whose themes it shows (web/src/lib/repo/gallery.ts)
      await db.collection('gallery').doc('rev').set({ id: 'rev', to: randomUUID() });
      await log(me.email, `${on ? 'Suspended' : 'Let back in'}: ${u.email ?? u.uid}`);
      return '';
    },
  };
}
