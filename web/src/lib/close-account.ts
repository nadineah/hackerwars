import { CLAIM_KEEP_MS } from '../../../server/src/core/claims';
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
  // What is free is free once for each person: the record kept under a one-way mark of their address (never the
  // address) is left word of what this account had used, for a year. An account made again with that address goes on
  // from there (server/src/core/claims.ts).
  // (an account from before the free tier may never have had its themes sorted: its accessibility themes are not counted)
  const before = await db.get('accounts', userId);
  const easy = new Set(before?.themes?.open ?? []);
  if (before && !before.themes?.sorted) for (const id of (before.themes?.had ?? []).slice(0, 400)) if ((await db.get('themes', id))?.tags?.includes('accessibility')) easy.add(id);
  const now = Date.now();
  // In one step: the account is stopped (the server starts nothing more for it, so what is recorded is what it had),
  // and the record is left its word. Nobody can take the allowance over while the old account can still spend it.
  /** The one-way marks of their address: what the records of their removed themes know them by from now on. */
  const marks = new Set<string>(before?.claimKey ? [before.claimKey] : []);
  await db.tx(async (t) => {
    const a = await t.get('accounts', userId);
    if (a) t.set('accounts', { ...a, frozen: true });
    const decorative = (a?.themes?.had ?? []).filter((id) => !easy.has(id) && !(a?.themes?.open ?? []).includes(id)).length + (a?.themes?.before ?? 0);
    for (const c of await t.find('claims', ['uid', '==', userId])) marks.add(c.id);
    for (const c of await t.find('claims', ['uid', '==', userId])) t.set('claims', { id: c.id, uid: '', intro: Math.max(0, a?.intro ?? 0), themes: Math.max(0, decorative), at: now, gone: new Date(now + CLAIM_KEEP_MS) });
  });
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
  // their removed themes' records (repo/gone.ts) no longer name the account, only the marks of its address
  await inParts(db, 'goneThemes', ['uid', '==', userId], async (t, gone) => gone.forEach((g) => t.set('goneThemes', { ...g, uid: '', marks: [...new Set([...g.marks, ...marks])] })));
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
