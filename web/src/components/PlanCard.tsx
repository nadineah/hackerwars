'use client';

import { useEffect, useState } from 'react';
import LocalTime from './LocalTime';

interface Plan {
  plan: 'free' | 'plus';
  left: number;
  used: number;
  usedEver: number;
  renews: number | null;
  /** (the server says these since the free tier; an older answer has none of them) */
  paying?: boolean;
  intro?: number;
  themesLeft?: number | null;
  paused?: { kind: 'day' | 'week'; resets: number } | null;
}
/** A credit is a cent of AI. */
const credits = (micros: number): string => Math.max(0, Math.floor(micros / 10_000)).toLocaleString();

/** What someone has left, and paying (on Stripe's pages). */
export default function PlanCard() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    void fetch('/api/account')
      .then(async (r) => (r.ok ? setPlan((await r.json()) as Plan) : setProblem('Your credits can’t be shown right now. Try again in a moment.')))
      .catch(() => setProblem('Your credits can’t be shown right now. Check your connection.'));
  }, []);

  const go = async (what: string) => {
    setBusy(what);
    setProblem('');
    const r = await fetch(`/api/billing/${what}`, { method: 'POST' }).catch(() => null);
    const url = r?.ok ? String(((await r.json()) as { url?: unknown }).url) : '';
    if (/^https:\/\/(checkout|billing)\.stripe\.com\//.test(url)) return window.location.assign(url);
    setProblem('That page could not be opened. Try again in a moment.');
    setBusy('');
  };
  const button = (what: string, label: string, main = false) => (
    <button key={what} className={main ? 'btn' : 'btn secondary'} type="button" disabled={!!busy} onClick={() => void go(what)}>
      {busy === what ? 'Opening…' : label}
    </button>
  );

  return (
    <div className="stack" aria-live="polite">
      {problem && <div className="alert error" role="alert">{problem}</div>}
      {!plan && !problem && <p className="muted">Looking up your credits…</p>}
      {plan && (
        <>
          <div className="credits">
            <div><b>{credits(plan.left)}</b> AI credits left</div>
            <div><b>{credits(plan.used)}</b> used this month</div>
          </div>
          <progress max={1} value={plan.left + plan.used > 0 ? plan.used / (plan.left + plan.used) : 0} aria-label="Credits used this month" />
          {plan.paused && (
            <div className="alert" role="status">
              Web Whimsy has reached its free AI usage limit for {plan.paused.kind === 'day' ? 'today' : 'this week'}. Your remaining credits are safe and will be available again when the limit resets, on <LocalTime ms={plan.paused.resets} />.
            </div>
          )}
          {plan.paying === false && (
            <p className="hint">
              {(plan.intro ?? 0) > 0 ? 'These are your free credits to try Web Whimsy with, at the Subtle and Themed levels. ' : ''}
              {typeof plan.themesLeft === 'number' ? `${plan.themesLeft} of 2 free decorative themes left; accessibility themes are always free.` : ''}
            </p>
          )}
          <p className="hint">
            {credits(plan.usedEver)} used in all.{' '}
            {plan.renews ? <>Your plan {plan.plan === 'plus' ? 'renews' : 'ends'} on <LocalTime ms={plan.renews} />. Monthly credits don’t carry over; credits you add do.</> : 'A plan is $7.50 a month: 500 credits each month, the Bold and Ultra levels, and unlimited themes.'}
          </p>
          <div className="row">
            {plan.plan === 'plus' ? [button('topup5', 'Add 400 credits, $5', true), button('topup10', 'Add 850 credits, $10', true), button('manage', 'Manage or cancel plan')] : button('subscribe', 'Subscribe, $7.50 a month', true)}
          </div>
        </>
      )}
    </div>
  );
}
