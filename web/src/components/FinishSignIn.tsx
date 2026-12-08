'use client';
import { isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import Link from 'next/link';
import { useState } from 'react';
import { browserAuth, finishSignIn, whyClosed } from '@/lib/firebase-client';

/**
 * Opened from the email. The address is asked for again: a link that was forwarded or intercepted is no use without
 * it, and a mail scanner that opens links does not use it up.
 */
export default function FinishSignIn({ next }: { next: string }) {
  const [email, setEmail] = useState('');
  const [closed, setClosed] = useState('');
  const [state, setState] = useState<'ask' | 'busy' | 'bad' | 'old' | 'failed'>('ask');
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('busy');
    try {
      const auth = browserAuth();
      if (!isSignInWithEmailLink(auth, window.location.href)) return setState('old');
      const { user } = await signInWithEmailLink(auth, email.trim(), window.location.href);
      await finishSignIn(user, next);
    } catch (err) {
      setClosed(whyClosed(err));
      const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      setState(/invalid-email/.test(code) ? 'bad' : /action-code/.test(code) ? 'old' : 'failed');
    }
  };
  return (
    <div className="sign-in-page">
      <h1>One last step</h1>
      <p className="muted">Confirm the email address this link was sent to.</p>
      <div className="sign-in card-surface">
        {state === 'bad' && <div className="alert error" role="alert">This link was sent to a different address.</div>}
        {state === 'old' && <div className="alert error" role="alert">This link has expired or was already used. <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Get a new one</Link>.</div>}
        {state === 'failed' && closed && <div className="alert error" role="alert">{closed}</div>}
        {state === 'failed' && !closed && <div className="alert error" role="alert">We could not sign you in. <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Try again</Link>.</div>}
        <form onSubmit={(e) => void go(e)}>
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn block" type="submit" disabled={state === 'busy'}>{state === 'busy' ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}
