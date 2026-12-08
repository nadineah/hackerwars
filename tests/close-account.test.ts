// Deleting an account cancels its plan first, or does not happen.
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import { closeAccount } from '../web/src/lib/close-account';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};

(async () => {
  const db = testDb();
  let asked: string[] = [];
  let there = true;
  let pages = false;
  /** A stand-in for Stripe; `broken` is the request it fails at. */
  const stripe = (subs: { id: string; status: string }[], broken = '') => ({
    key: 'sk',
    fetch: (async (url: string, init: { method: string }) => {
      const what = `${init.method} ${url.replace('https://api.stripe.com/v1/', '')}`;
      asked.push(what);
      there = (await accounts.getUserById(db, 'u')) !== null && there;
      if (broken && what.startsWith(broken)) return new Response('{}', { status: 500 });
      if (init.method === 'GET' && pages) return Response.json(url.includes('starting_after=sub_1') ? { data: [{ id: 'sub_9', status: 'active' }], has_more: false } : { data: subs, has_more: true });
      return Response.json(init.method === 'GET' ? { data: subs } : { status: 'canceled' });
    }) as unknown as typeof fetch,
  });
  const someone = async (plan: 'plus' | 'free', customer = true) => {
    asked = [];
    there = true;
    await db.drop('customers');
    await accounts.createUser(db, { id: 'u', email: 'u@example.com' });
    await db.put('accounts', { id: 'u', plan });
    if (customer) await db.put('customers', { id: 'cus_1', uid: 'u' });
  };
  const close = (cancelPlan: boolean, deps: Parameters<typeof closeAccount>[3]) => closeAccount(db, 'u', { cancelPlan }, deps).then(() => '', (e: Error) => e.message);
  const gone = async () => (await accounts.getUserById(db, 'u')) === null;
  const active = [{ id: 'sub_1', status: 'active' }];

  await someone('free', false);
  ok('without a plan, it is just deleted', (await close(false, stripe([]))) === '' && (await gone()) && asked.length === 0);
  await someone('plus');
  ok('with one, not without saying it is to be cancelled', (await close(false, stripe(active))) !== '' && !(await gone()) && asked.length === 0);
  ok('the plan is cancelled, and then the account deleted', (await close(true, stripe(active))) === '' && (await gone()) && there && asked.join() === 'GET subscriptions?customer=cus_1&limit=100,DELETE subscriptions/sub_1', asked);
  ok('what they had, and who they were to Stripe, are gone too', (await db.get('accounts', 'u')) === null && (await db.get('customers', 'cus_1')) === null);
  for (const at of ['GET', 'DELETE']) {
    await someone('plus');
    ok(`if it cannot be cancelled (${at}), nothing is deleted`, /not deleted/.test(await close(true, stripe(active, at))) && !(await gone()));
  }
  await someone('plus');
  ok('nor if we cannot ask Stripe at all', /not deleted/.test(await close(true, { ...stripe(active), key: '' })) && !(await gone()) && asked.length === 0);
  await someone('plus');
  pages = true;
  ok('however many plans there are, all are cancelled', (await close(true, stripe(active))) === '' && asked.filter((a) => a.startsWith('DELETE')).join() === 'DELETE subscriptions/sub_1,DELETE subscriptions/sub_9', asked);
  pages = false;
  await someone('free', false);
  await Promise.all(Array.from({ length: 700 }, (_, i) => db.put('saves', { id: `u_t${i}`, userId: 'u', themeId: `t${i}`, createdAt: i })));
  ok('a very large account is deleted too', (await close(false, stripe([]))) === '' && (await gone()) && (await db.find('saves', null)).length === 0);
  await someone('free');
  ok('a plan we had not heard about yet is cancelled too; one that was never paid for is left', (await close(false, stripe([{ id: 'sub_2', status: 'past_due' }, { id: 'sub_3', status: 'incomplete_expired' }]))) === '' && asked.filter((a) => a.startsWith('DELETE')).join() === 'DELETE subscriptions/sub_2', asked);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
