import { useCallback, useEffect, useState } from 'react';
import { hasFull, type AccountState } from '../shared/types';
import { freeLimitWords } from '../shared/resets';
import { planWords } from '../../server/src/core/planwords';
import { SITE_URL } from '../shared/site';
import { LockIcon } from './Icons';

const ask = <T,>(type: string, more: object = {}): Promise<T | null> => chrome.runtime.sendMessage({ type, ...more }).catch(() => null);

/** Asks for the account again (the account card's "Try again"). */
const REFRESH = 'ww-account-refresh';

/** The account, kept up to date: when signing in or out, and when the panel is looked at again (after paying, say). */
export function useAccount(): AccountState | null {
  const [account, setAccount] = useState<AccountState | null>(null);
  const refresh = useCallback(() => void ask<AccountState>('ww:account:get').then((a) => a && setAccount(a)), []);
  useEffect(() => {
    refresh();
    const onMsg = (m: { type?: string }) => void (m?.type === 'ww:account:changed' && refresh());
    chrome.runtime.onMessage.addListener(onMsg);
    window.addEventListener('focus', refresh);
    window.addEventListener(REFRESH, refresh);
    let later: ReturnType<typeof setTimeout>[] = [];
    const onTab = (_id: number, info: { status?: string }, tab: { url?: string }) => {
      if (info.status !== 'complete' || !tab.url?.startsWith(`${SITE_URL}/account`)) return;
      later.forEach(clearTimeout);
      refresh();
      later = [3000, 8000, 20_000, 45_000, 90_000].map((ms) => setTimeout(refresh, ms));
    };
    chrome.tabs?.onUpdated?.addListener(onTab);
    return () => {
      chrome.runtime.onMessage.removeListener(onMsg);
      window.removeEventListener('focus', refresh);
      window.removeEventListener(REFRESH, refresh);
      chrome.tabs?.onUpdated?.removeListener(onTab);
      later.forEach(clearTimeout);
    };
  }, [refresh]);
  return account;
}

/**
 * Something that comes with a plan, where it was asked for: what it is, and the way to the plan (Stripe's page for
 * someone signed in; signing in first otherwise).
 */
export function Upgrade({ what, many, account, flash, onClose }: { what: string; /** More than one thing ("come with", not "comes with"). */ many?: boolean; account: AccountState | null; flash: (s: string) => void; onClose?: () => void }) {
  const go = async () => {
    if (!account?.email) return void ask('ww:account:signIn');
    const problem = await ask<string>('ww:account:billing', { what: 'subscribe' });
    if (problem) flash(problem);
  };
  return (
    <div className="upgrade" role="note">
      <LockIcon size={18} className="upgrade-lock" />
      <p>
        <strong>{what} {many ? 'come' : 'comes'} with Plus.</strong> Unlimited themes and 500 AI credits for $6.99 a month.
      </p>
      <button className="primary" onClick={() => void go()}>
        {account?.email ? 'Subscribe to Plus' : 'Sign in'}
      </button>
      {onClose && (
        <button className="upgrade-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      )}
    </div>
  );
}

/** Fewer than this (2 credits) is not enough for a request (server/src/core/account.ts MIN_TO_START). */
const TOO_FEW = 20_000;

/** A credit is a cent of AI. */
const credits = (micros: number): string => Math.max(0, Math.floor(micros / 10_000)).toLocaleString();
/** What was used is rounded up (what is left, down), so that the two always add up to what there was. */
const creditsUsed = (micros: number): string => Math.max(0, Math.ceil(micros / 10_000)).toLocaleString();

export function AccountCard({ account, flash }: { account: AccountState | null; flash: (s: string) => void }) {
  // (still looking the account up: said, rather than the card appearing only later)
  if (!account) return (
    <section className="set-card" aria-labelledby="set-account" aria-busy="true">
      <div className="set-head">
        <h2 id="set-account">Account</h2>
        <p className="set-sub">Loading your account…</p>
      </div>
    </section>
  );
  if (!account.available) return null;
  // credits come every month only on a plan: without one, what was used is all that was ever used
  // (a plan that has stopped can still have a paid month to run: that is counted by the month too)
  const monthly = account.plan === 'plus' || !!account.renews;
  const used = (monthly ? account.used : account.usedEver) ?? 0;
  const planLine = account.plan ? planWords({ plan: account.plan, renews: account.renews ?? null, ends: account.ends, planPaused: account.planPaused, paymentFailed: account.paymentFailed }, (ms) => new Date(ms).toLocaleDateString()) : '';
  const billing = async (what: 'subscribe' | 'topup5' | 'topup10' | 'manage') => {
    const problem = await ask<string>('ww:account:billing', { what });
    if (problem) flash(problem);
  };
  return (
    <section className="set-card" aria-labelledby="set-account">
      {!account.email ? (
        <>
          {account.ended && (
            <p className="account-unreachable sign-in-ended" role="status">
              {account.ended === 'gone' ? 'That account no longer exists, so you were signed out.' : 'Your session ended after a password change or a sign-out on all devices. Please sign in again.'}
            </p>
          )}
          <button id="set-account" className="primary sign-in" onClick={() => void ask('ww:account:signIn')}>Sign in or create an account</button>
        </>
      ) : (
        <>
          <div className="set-head">
            <h2 id="set-account">Account</h2>
            <p className="set-sub account-email">{account.email}</p>
          </div>
          {account.waiting && <p className="account-left">Web Whimsy isn’t open yet. We’ll email you when it is.</p>}
          {account.unreachable && (
            <>
              <p className="account-unreachable" role="status">
                We couldn’t load your balance. {account.unreachable === 'offline' ? 'Check your internet connection.' : 'Try again in a moment.'}
              </p>
              <div className="set-actions">
                <button onClick={() => window.dispatchEvent(new Event(REFRESH))}>Try again</button>
              </div>
            </>
          )}
          {account.plan && (
            <>
              <div className="account-credits">
                <div><strong>{credits(account.left ?? 0)}</strong> {monthly ? '' : (account.intro ?? 0) > 0 ? 'free ' : ''}{credits(account.left ?? 0) === '1' ? 'AI credit left' : 'AI credits left'}</div>
                <div><strong>{creditsUsed(used)}</strong> {monthly ? 'used this month' : 'used'}</div>
              </div>
              <progress className="account-meter" max={1} value={(account.left ?? 0) + used > 0 ? used / ((account.left ?? 0) + used) : 0} aria-label={monthly ? 'Credits used this month' : 'Credits used'} />
              {(account.left ?? 0) > 0 && (account.left ?? 0) < TOO_FEW && <p className="account-paused" role="status">You need at least 2 credits to start an AI request.</p>}
              {account.paused && <p className="account-paused" role="status">{freeLimitWords(account.paused.kind, account.paused.resets)}</p>}
              {!hasFull(account) && account.plan !== 'plus' && (
                <>
                  {typeof account.themesLeft === 'number' && (
                    <p className="hint">
                      {account.themesLeft || 'No'} decorative theme {account.themesLeft === 1 ? 'install' : 'installs'} left. Accessibility themes are free.
                    </p>
                  )}
                  <div className="plus-pitch">
                    <h3>Make it yours. Keep it yours.</h3>
                    <p>Plus includes <strong>unlimited themes</strong>, <span className="plus-levels">Bold &amp; Ultra</span> designs and 500 AI credits a month.</p>
                    <p>About the price of a latte. Cancel anytime.</p>
                  </div>
                </>
              )}
              {(monthly || planLine) && (
                <p className="hint">
                  {monthly ? `${creditsUsed(account.usedEver ?? 0)} used in total. ` : ''}
                  {planLine}
                  {account.renews ? ' Unused monthly credits expire. Credits you buy separately carry over.' : ''}
                </p>
              )}
            </>
          )}
          {/* (what is bought, in a row of its own; the rest under it) */}
          <div className="account-actions">
            {account.plan === 'free' && <button className="primary subscribe" onClick={() => void billing('subscribe')}>Subscribe to Plus · $6.99/month</button>}
            {account.plan === 'plus' && <button className="primary" onClick={() => void billing('topup5')}>Add 400 credits, $5</button>}
            {account.plan === 'plus' && <button className="primary" onClick={() => void billing('topup10')}>Add 850 credits, $10</button>}
          </div>
          <div className="account-actions">
            {account.plan === 'plus' && <button onClick={() => void billing('manage')}>Manage or cancel plan</button>}
            {/* (profile, email address, notifications and leaving are on the website) */}
            <button onClick={() => void chrome.tabs.create({ url: `${SITE_URL}/account` })}>View account</button>
            <button onClick={() => void ask('ww:account:signOut')}>Sign out</button>
          </div>
        </>
      )}
    </section>
  );
}
