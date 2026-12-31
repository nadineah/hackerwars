'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import LocalTime from './LocalTime';
import { planWords } from '../../../server/src/core/planwords';

interface Plan {
  plan: 'free' | 'plus';
  left: number;
  used: number;
  usedEver: number;
  renews: number | null;
  ends?: number | null;
  planPaused?: { resumes: number | null } | null;
  paymentFailed?: boolean;
  /** (the server says these since the free tier; an older answer has none of them) */
  paying?: boolean;
  intro?: number;
  themesLeft?: number | null;
  paused?: { kind: 'day' | 'week'; resets: number } | null;
}
/** Fewer than this (2 credits) is not enough for a request (server/src/core/account.ts MIN_TO_START). */
const TOO_FEW = 20_000;

/** A credit is a cent of AI. */
const credits = (micros: number): string => Math.max(0, Math.floor(micros / 10_000)).toLocaleString();
/** What was used is rounded up (what is left, down), so that the two always add up to what there was. */
const creditsUsed = (micros: number): string => Math.max(0, Math.ceil(micros / 10_000)).toLocaleString();

/** What someone has left, and paying (on Stripe's pages). */
export default function PlanCard() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  // (a plan that has stopped can still have a paid month to run: that is counted by the month too)
  const monthly = plan?.plan === 'plus' || !!plan?.renews;
  const used = (monthly ? plan?.used : plan?.usedEver) ?? 0;
  const planLine = plan ? planWords(plan, (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })) : '';

  useEffect(() => {
    void fetch('/api/account')
      .then(async (r) => (r.ok ? setPlan((await r.json()) as Plan) : setProblem('We couldn’t load your balance. Try again in a moment.')))
      .catch(() => setProblem('We couldn’t load your balance. Check your connection.'));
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
    <button key={what} className={main ? (what === 'subscribe' ? 'btn shine' : 'btn') : 'btn secondary'} type="button" disabled={!!busy} onClick={() => void go(what)}>
      {busy === what ? 'Opening…' : label}
    </button>
  );

  return (
    <div className="stack" aria-live="polite">
      {problem && <div className="alert error" role="alert">{problem}</div>}
      {!plan && !problem && <p className="muted">Loading your balance…</p>}
      {plan && (
        <>
          {/* (credits come every month only on a plan: without one, what was used is all that was ever used) */}
          <div className="credits">
            <div><b>{credits(plan.left)}</b> {monthly ? '' : (plan.intro ?? 0) > 0 ? 'free ' : ''}{credits(plan.left) === '1' ? 'AI credit left' : 'AI credits left'}</div>
            <div><b>{creditsUsed(used)}</b> {monthly ? 'used this month' : 'used'}</div>
          </div>
          <progress max={1} value={plan.left + used > 0 ? used / (plan.left + used) : 0} aria-label={monthly ? 'Credits used this month' : 'Credits used'} />
          {plan.left > 0 && plan.left < TOO_FEW && <p className="hint" role="status">You need at least 2 credits to start an AI request.</p>}
          {plan.paused && (
            <div className="alert" role="status">
              Web Whimsy has reached its free AI usage limit for {plan.paused.kind === 'day' ? 'today' : 'this week'}. Your remaining credits are safe and will be available again when the limit resets, on <LocalTime ms={plan.paused.resets} />.
            </div>
          )}
          {plan.paying === false && plan.plan !== 'plus' && typeof plan.themesLeft === 'number' && (
            <p className="hint">
              {plan.themesLeft || 'No'} decorative theme {plan.themesLeft === 1 ? 'install' : 'installs'} left. Accessibility themes are free.
            </p>
          )}
          {(monthly || planLine) && (
            <p className="hint">
              {monthly && <>{creditsUsed(plan.usedEver)} used in total.{' '}</>}
              {planLine && `${planLine}${plan.renews ? ' Unused monthly credits expire. Credits you buy separately carry over.' : ''}`}
            </p>
          )}
          {!planLine && plan.plan === 'free' && (
            <div className="plus-pitch">
              <h3>Make it yours. Keep it yours.</h3>
              <p>Plus includes <strong>unlimited themes</strong>, <span className="plus-levels">Bold &amp; Ultra</span> designs and 500 AI credits a month.</p>
              <p>About the price of a latte. Cancel anytime.</p>
            </div>
          )}
          <div className="row">
            {plan.plan === 'plus' ? [button('topup5', 'Add 400 credits, $5', true), button('topup10', 'Add 850 credits, $10', true), button('manage', 'Manage or cancel plan')] : button('subscribe', 'Subscribe to Plus · $6.99/month', true)}
            <Link className="btn secondary" href="/install">Get the extension</Link>
          </div>
        </>
      )}
    </div>
  );
}
