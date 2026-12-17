// Changing an account's email address: confirmed from the new address, and what hangs on the address moves with it.
import { createHash } from 'node:crypto';
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import { confirmEmailChange, requestEmailChange, type ConfirmDeps } from '../web/src/lib/email-change';
import type { MailMessage } from '../web/src/lib/mail';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) {
    fails++;
    if (extra !== undefined) console.log('       ', JSON.stringify(extra).slice(0, 400));
  }
};
const fails$ = async (p: Promise<unknown>): Promise<string> => p.then(() => '', (e: unknown) => (e instanceof Error ? e.message : String(e)));
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

(async () => {
  const db = testDb();
  const sent: MailMessage[] = [];
  const signIns: [string, string][] = [];
  const takenInAuth = new Set<string>(['someone@else.com']);
  const deps: ConfirmDeps = { taken: async (e) => takenInAuth.has(e), send: async (m) => void sent.push(m), site: 'https://webwhimsy.com', from: 'help@webwhimsy.com', updateSignIn: async (u, e) => void signIns.push([u, e]) };
  const me = await accounts.createUser(db, { email: 'old@mail.com' });
  const other = await accounts.createUser(db, { email: 'taken@mail.com' });
  await db.tx(async (t) => {
    t.set('waitlist', { id: hash('old@mail.com'), email: 'old@mail.com', invitedAt: 1 });
    t.set('config', { id: 'admins', emails: ['old@mail.com', 'boss@mail.com'] });
  });

  ok('the same address is refused', /already your email/.test(await fails$(requestEmailChange(db, me.id, 'OLD@mail.com', deps))));
  ok('an address another account has is refused', /cannot be used/.test(await fails$(requestEmailChange(db, me.id, 'taken@mail.com', deps))) && /cannot be used/.test(await fails$(requestEmailChange(db, me.id, 'someone@else.com', deps))));
  ok('a bad address is refused', /valid email/.test(await fails$(requestEmailChange(db, me.id, 'nope', deps))));

  await requestEmailChange(db, me.id, 'New@Mail.com', deps);
  const link = sent.at(-1)!;
  const secret = /k=([A-Za-z0-9_-]+)/.exec(link.text)?.[1] ?? '';
  ok('the link goes to the new address only', link.to === 'new@mail.com' && secret.length > 20);
  ok('nothing changes before it is opened', (await db.get('people', me.id))?.email === 'old@mail.com' && signIns.length === 0);
  ok('someone else cannot use the link', /expired|already used/.test(await fails$(confirmEmailChange(db, other.id, secret, deps))));

  await confirmEmailChange(db, me.id, secret, deps);
  ok('the account and the sign-in now use the new address', (await db.get('people', me.id))?.email === 'new@mail.com' && signIns[0]?.[1] === 'new@mail.com');
  ok('the invitation comes along (they are still let in)', await accounts.letIn(db, 'new@mail.com'));
  ok('an admin stays an admin, under the new address', (await db.get('config', 'admins'))?.emails?.includes('new@mail.com') === true && !(await db.get('config', 'admins'))?.emails?.includes('old@mail.com') && (await accounts.getUserById(db, me.id))?.role === 'moderator');
  ok('the old address is told', sent.at(-1)?.to === 'old@mail.com' && /changed/.test(sent.at(-1)!.subject));
  ok('the link works once', /expired|already used/.test(await fails$(confirmEmailChange(db, me.id, secret, deps))));

  await requestEmailChange(db, me.id, 'later@mail.com', { ...deps, now: 1_000 });
  const late = /k=([A-Za-z0-9_-]+)/.exec(sent.at(-1)!.text)?.[1] ?? '';
  ok('an old link expires', /expired/.test(await fails$(confirmEmailChange(db, me.id, late, deps))));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error('TEST CRASHED', e);
  process.exit(2);
});
