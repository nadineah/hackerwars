import { addTopup, endPlan, startMonth, takeBackTopup, type Account } from './account';
import { isTopupSize } from './money';
import { dayOf, quietly, type Happening } from './stats';
import type { Store } from './store';

/**
 * What Stripe tells us, turned into changes to an account. Stripe may send an event twice, late or out of order: each
 * counts once, and a late one never undoes a newer one. (Its signature is checked before it gets here.)
 */
export interface StripeEvent {
  id: string;
  type: string;
  /** `previous_attributes`: what changed, as it was before. */
  data: { object: Record<string, any>; previous_attributes?: { amount_refunded?: unknown } }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const idOf = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String(v.id) : '');

export async function onStripeEvent(store: Store, event: StripeEvent, planPrice: string, now = Date.now()): Promise<'done' | 'again' | 'not ours'> {
  const o = event.data.object;
  /** Which top-up this is about, if it is about one. */
  const size: unknown = o.metadata?.topup;
  const uid = await store.uidOf(idOf(o.customer));
  if (!uid) return 'not ours';
  /** Changes the account, and (for the dashboard) says what happened and how many cents came in. */
  const once = async (change: (a: Account) => void, cents: unknown = 0, what?: () => Promise<Happening> | Happening) => {
    if (!(await store.changeOnce(event.id, uid, change))) return 'again';
    const count = async () => {
      if (Number(cents)) await store.income(dayOf(now), Math.round(Number(cents) * 10_000));
      if (what) await store.note(dayOf(now), await what());
    };
    await quietly(count());
    return 'done';
  };
  switch (event.type) {
    // a month was paid for (the first, or a renewal)
    case 'invoice.paid': {
      const lines: Record<string, any>[] = o.lines?.data ?? []; // eslint-disable-line @typescript-eslint/no-explicit-any
      const line = lines.find((l) => idOf(l.price) === planPrice || idOf(l.pricing?.price_details?.price) === planPrice);
      const until = Number(line?.period?.end) * 1000;
      if (!line || !(until > 0) || !(Number(o.amount_paid) > 0)) return 'not ours';
      return once((a) => startMonth(a, until), o.amount_paid, async () => ((await store.first(uid, 'paid', now)) ? 'subscribed' : 'renewed'));
    }
    // a top-up was paid for (a bank transfer says so later, with the second one)
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (o.mode !== 'payment' || o.payment_status !== 'paid' || !isTopupSize(size)) return 'not ours';
      return once((a) => addTopup(a, size), o.amount_total, () => 'topups');
    case 'customer.subscription.deleted':
      return once(endPlan, 0, () => 'cancelled');
    // money went back: a top-up's AI goes with it. A dispute stops the account until someone has looked at it
    case 'charge.refunded':
      // (a part at a time: Stripe says how much has gone back in all, and how much had before)
      return once((a) => void (o.refunded === true && isTopupSize(size) && takeBackTopup(a, size)), Number(event.data.previous_attributes?.amount_refunded ?? 0) - Number(o.amount_refunded ?? 0));
    case 'charge.dispute.created':
      return once((a) => void (a.frozen = true));
    default:
      return 'not ours';
  }
}
