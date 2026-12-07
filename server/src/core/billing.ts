import { addTopup, endPlan, startMonth, takeBackTopup, type Account } from './account';
import { isTopupSize } from './money';
import type { Store } from './store';

/**
 * What Stripe tells us, turned into changes to an account. Stripe may send an event twice, late or out of order: each
 * counts once, and a late one never undoes a newer one. (Its signature is checked before it gets here.)
 */
export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const idOf = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String(v.id) : '');

export async function onStripeEvent(store: Store, event: StripeEvent, planPrice: string): Promise<'done' | 'again' | 'not ours'> {
  const o = event.data.object;
  /** Which top-up this is about, if it is about one. */
  const size: unknown = o.metadata?.topup;
  const uid = await store.uidOf(idOf(o.customer));
  if (!uid) return 'not ours';
  const once = async (change: (a: Account) => void) => ((await store.changeOnce(event.id, uid, change)) ? 'done' : 'again');
  switch (event.type) {
    // a month was paid for (the first, or a renewal)
    case 'invoice.paid': {
      const lines: Record<string, any>[] = o.lines?.data ?? []; // eslint-disable-line @typescript-eslint/no-explicit-any
      const line = lines.find((l) => idOf(l.price) === planPrice || idOf(l.pricing?.price_details?.price) === planPrice);
      const until = Number(line?.period?.end) * 1000;
      if (!line || !(until > 0) || !(Number(o.amount_paid) > 0)) return 'not ours';
      return once((a) => startMonth(a, until));
    }
    // a top-up was paid for (a bank transfer says so later, with the second one)
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      if (o.mode !== 'payment' || o.payment_status !== 'paid' || !isTopupSize(size)) return 'not ours';
      return once((a) => addTopup(a, size));
    case 'customer.subscription.deleted':
      return once(endPlan);
    // money went back: a top-up's AI goes with it. A dispute stops the account until someone has looked at it
    case 'charge.refunded':
      if (!isTopupSize(size) || o.refunded !== true) return 'not ours';
      return once((a) => takeBackTopup(a, size));
    case 'charge.dispute.created':
      return once((a) => void (a.frozen = true));
    default:
      return 'not ours';
  }
}
