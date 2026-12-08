import { randomUUID } from 'node:crypto';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { balance, freshAccount, type Account } from './core/account';
import { cleanSettings } from './core/settings';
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
    return { uid: u.uid, email: u.email ?? '', plan: a.plan, left: balance(a, Date.now()), suspended: a.frozen, joined: u.metadata.creationTime };
  }

  return {
    isAdmin: async (email: string) => (await admins()).includes(email.trim().toLowerCase()),

    async overview() {
      const [door, ai, spent, waiting, latest, entries] = await Promise.all([
        config('door').get(),
        config('ai').get(),
        store.spentOn(new Date().toISOString().slice(0, 10)),
        db.collection('waitlist').count().get(),
        db.collection('waitlist').orderBy('at', 'desc').limit(100).get(),
        db.collection('adminLog').orderBy('at', 'desc').limit(30).get(),
      ]);
      return {
        open: door.get('open') === true,
        emails: (door.get('emails') as string[] | undefined) ?? [],
        aiOn: ai.get('on') !== false,
        dailyCapUsd: (ai.get('dailyCapUsd') as number | undefined) ?? 25,
        admins: await admins(),
        spentToday: spent,
        waitlist: { count: waiting.data().count, latest: latest.docs.map((d) => String(d.get('email'))) },
        log: entries.docs.map((d) => ({ who: String(d.get('who')), what: String(d.get('what')), at: d.createTime.toMillis() })),
      };
    },

    /** Changes the switches; '' or why not. */
    async change(me: string, raw: unknown): Promise<string> {
      const c = cleanSettings(raw, me);
      if (typeof c === 'string') return c;
      const door = { ...(c.open !== undefined ? { open: c.open } : {}), ...(c.emails ? { emails: c.emails } : {}) };
      const ai = { ...(c.aiOn !== undefined ? { on: c.aiOn } : {}), ...(c.dailyCapUsd !== undefined ? { dailyCapUsd: c.dailyCapUsd } : {}) };
      if (Object.keys(door).length) await config('door').set(door, { merge: true });
      if (Object.keys(ai).length) await config('ai').set(ai, { merge: true });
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

    /** Suspends an account (no AI, no themes, no payments, and nothing of theirs is shown in the library) or lets it back in; '' or why not. */
    async suspend(me: { uid: string; email: string }, raw: unknown): Promise<string> {
      const r = (raw && typeof raw === 'object' ? raw : {}) as { uid?: unknown; on?: unknown };
      if (typeof r.uid !== 'string' || typeof r.on !== 'boolean') return 'That was not understood.';
      const u = await getAuth().getUser(r.uid).catch(() => null);
      if (!u) return 'There is no such account.';
      if (u.uid === me.uid || (u.email && (await admins()).includes(u.email.toLowerCase()))) return 'An admin cannot be suspended. Take them off the admins first.';
      const { on } = r as { on: boolean };
      await store.change(u.uid, (a) => void (a.frozen = on));
      // the library looks again at whose themes it shows (web/src/lib/repo/gallery.ts)
      await db.collection('gallery').doc('rev').set({ id: 'rev', to: randomUUID() });
      await log(me.email, `${on ? 'Suspended' : 'Let back in'}: ${u.email ?? u.uid}`);
      return '';
    },
  };
}
