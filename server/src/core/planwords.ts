/**
 * The plan's state in a sentence, the same in the extension and on the website. `day` writes a date the reader's own
 * way. Empty: there is nothing to say (no plan, and no paid month left).
 */
export interface PlanState {
  plan: 'free' | 'plus';
  /** Paid until (the month's end); null: no paid month now. */
  renews: number | null;
  /** Cancelled: the plan stops at this time. */
  ends?: number | null;
  /** Paused: no payments, and no new monthly credits, until `resumes` (null: until they resume it). */
  planPaused?: { resumes: number | null } | null;
  /** The last renewal's payment failed; Stripe is trying again. */
  paymentFailed?: boolean;
}

export function planWords(p: PlanState, day: (ms: number) => string): string {
  if (p.plan === 'plus' && p.paymentFailed) {
    const month = p.renews ? ` This month’s credits, Bold and Ultra last until ${day(p.renews)}.` : ' Bold, Ultra and new monthly credits are on hold until a payment goes through.';
    return `Your last payment didn’t go through. Update your card under Manage or cancel plan to keep your plan.${month}`;
  }
  if (p.plan === 'plus' && p.planPaused) {
    const until = p.planPaused.resumes ? ` until ${day(p.planPaused.resumes)}` : '';
    const month = p.renews ? ` This month’s credits, Bold and Ultra last until ${day(p.renews)}.` : '';
    return `Your plan is paused${until}: no payments are taken and no new monthly credits come.${month}`;
  }
  if (p.plan === 'plus' && p.ends) return `Your plan is cancelled and ends on ${day(p.ends)}. Until then you keep its credits, Bold and Ultra.`;
  if (p.plan === 'plus' && p.renews) return `Your plan renews on ${day(p.renews)}.`;
  if (p.renews) return `Your plan ends on ${day(p.renews)}.`;
  return '';
}
