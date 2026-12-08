'use client';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { useActionState, useState } from 'react';
import type { ActionState } from '@/lib/action-utils';
import { browserAuth, finishSignIn, whyClosed } from '@/lib/firebase-client';

/** The one way in: signing in and making an account are the same, on the website and for the extension. */
export default function SignInCard({ next, emailAction, emailOn }: { next: string; emailAction: (prev: ActionState, fd: FormData) => Promise<ActionState>; emailOn: boolean }) {
  const [email, send, sending] = useActionState(emailAction, null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const google = async () => {
    setBusy(true);
    setError('');
    try {
      const { user } = await signInWithPopup(browserAuth(), new GoogleAuthProvider());
      await finishSignIn(user, next);
    } catch (e) {
      const closed = whyClosed(e);
      const code = e && typeof e === 'object' && 'code' in e ? String(e.code) : '';
      // closing Google's window is not an error
      if (!/popup-closed|cancelled-popup/.test(code)) setError(closed ? closed : code === 'auth/popup-blocked' ? 'Your browser blocked Google’s window. Allow pop-ups for this site and try again.' : 'We could not sign you in. Please try again.');
      setBusy(false);
    }
  };

  const problem = error || email?.error;
  return (
    <div className="sign-in card-surface">
      {problem && <div className="alert error" role="alert">{problem}</div>}
      <button className="btn secondary block" type="button" onClick={() => void google()} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" /><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-7.9-6.2a24 24 0 0 0 0 21.6l7.9-6.2z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" /></svg>
        {busy ? 'Signing in…' : 'Continue with Google'}
      </button>
      {emailOn && <><div className="sign-in-or"><span>or</span></div>
      <form action={send}>
        <input type="hidden" name="next" value={next} />
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" />
        <button className="btn block" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Email me a link'}</button>
      </form></>}
      <p className="hint">New here? This makes your account. No password needed.</p>
    </div>
  );
}
