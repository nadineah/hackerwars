import { markOf } from '../../../server/src/core/remake';
import { contact } from './contact';
import { inParts, type Db, type Reads } from './db';
import { deleteAccount } from './repo/accounts';
import { AppError } from './validation';

/**
 * Closing an account: the plan is cancelled with Stripe first, and only once it is are the account and everything in it
 * deleted. Whatever goes wrong, nobody is left paying for an account they no longer have.
 */
type Deps = { key?: string; fetch?: typeof fetch };

export const hasPlan = async (db: Reads, userId: string): Promise<boolean> => (await db.get('accounts', userId))?.plan === 'plus';

export async function closeAccount(db: Db, userId: string, opts: { cancelPlan: boolean }, deps: Deps = {}): Promise<void> {
  if (!opts.cancelPlan && (await hasPlan(db, userId))) throw new AppError(409, 'You have a plan, which this would cancel. Please start again.');
  // (what is being looked into is not deleted; it does not say why)
  const held = (await db.find('themes', ['ownerId', '==', userId])).some((t) => t.heldBy) || !!(await db.get('people', userId))?.sharingPaused;
  if (held) throw new AppError(409, `Your account can’t be deleted right now. Write to ${(await contact(db)).support} and we’ll help.`);
  const customers = await db.find('customers', ['uid', '==', userId]);
  for (const c of customers) await cancelPlans(c.id, deps);
  // what they had and used, and who they are to Stripe (which keeps its own records of payments, as it has to)
  await db.wipe('accounts', userId);
  await db.wipe('journeys', userId);
  await inParts(db, 'hits', ['uid', '==', userId], async (t, hits) => hits.forEach((h) => t.remove('hits', h.id)));
  for (const c of customers) await db.wipe('customers', c.id);
  // pictures our AI made for them that wait for Remake stay, linked to nobody (docs/spec-remake.md)
  await inParts(db, 'remakeWaiting', ['uid', '==', userId], async (t, docs) => docs.forEach((d) => t.set('remakeWaiting', { ...d, uid: '' })));
  // and the marks that counted them once on others' pictures
  const mark = markOf(userId);
  await inParts(db, 'remakeWaiting', ['seenBy', 'array-contains', mark], async (t, docs) => docs.forEach((d) => t.set('remakeWaiting', { ...d, seenBy: (d.seenBy ?? []).filter((x) => x !== mark) })));
  await deleteAccount(db, userId);
}

async function cancelPlans(customer: string, deps: Deps): Promise<void> {
  const key = deps.key ?? process.env.STRIPE_KEY;
  const ask = async (method: string, path: string): Promise<{ data?: { id: string; status: string }[]; has_more?: boolean; status?: string }> => {
    const r = await (deps.fetch ?? fetch)(`https://api.stripe.com/v1/${path}`, { method, headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Stripe answered ${r.status}`);
    return r.json();
  };
  try {
    if (!key) throw new Error('STRIPE_KEY is not set');
    // (all that are not cancelled already, a page at a time; one that was never paid for has nothing to cancel)
    for (let after = '', more = true; more; ) {
      const { data, has_more } = await ask('GET', `subscriptions?customer=${encodeURIComponent(customer)}&limit=100${after}`);
      if (!Array.isArray(data)) throw new Error('Stripe gave no list');
      for (const s of data.filter((x) => x.status !== 'canceled' && x.status !== 'incomplete_expired')) {
        const gone = await ask('DELETE', `subscriptions/${encodeURIComponent(s.id)}`);
        if (gone.status !== 'canceled') throw new Error('Stripe did not cancel it');
      }
      more = has_more === true && data.length > 0;
      if (more) after = `&starting_after=${encodeURIComponent(data[data.length - 1].id)}`;
    }
  } catch (e) {
    console.error('[close account]', e instanceof Error ? e.message : e);
    throw new AppError(503, 'We could not cancel your plan just now, so your account was not deleted. Please try again in a moment.');
  }
}
