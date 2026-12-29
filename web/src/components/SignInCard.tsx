'use client';
import { createUserWithEmailAndPassword, GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { browserAuth, finishSignIn, whyClosed } from '@/lib/firebase-client';
import { sendConfirmationAction, sendPasswordResetAction } from '@/app/actions';
import PasswordInput from './PasswordInput';

type Mode = 'sign-in' | 'create' | 'reset';
const MIN_PASSWORD = 8;

/** Firebase's answers, in words (anything else: a plain "try again"). */
const WORDS: Record<string, string> = {
  'auth/invalid-credential': 'That email and password don’t match. Check them, or reset your password.',
  'auth/wrong-password': 'That email and password don’t match. Check them, or reset your password.',
  'auth/user-not-found': 'That email and password don’t match. Check them, or reset your password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead (with Google, if that is how you made it).',
  'auth/weak-password': `Choose a longer password (at least ${MIN_PASSWORD} characters).`,
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, or reset your password.',
  'auth/user-disabled': 'This account can’t sign in.',
  'auth/operation-not-allowed': 'Signing in with a password isn’t available yet. Use Continue with Google for now.',
  'auth/network-request-failed': 'We couldn’t reach the sign-in service. Check your connection and try again.',
};
const codeOf = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String(e.code) : '');

/**
 * Signing in and making an account, on the website and for the extension (which signs in through here): with Google, or
 * with an email and a password. A new password account confirms its email once, before it is let in; after that it is
 * an ordinary sign-in.
 */
export default function SignInCard({ next }: { next: string }) {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  // a password account whose email is not confirmed yet: they can ask for the link again
  const [unconfirmed, setUnconfirmed] = useState<User | null>(null);
  // whose confirmation this page is waiting for: it looks every few seconds, and signs them in when it has happened
  const [waiting, setWaiting] = useState<User | null>(null);
  useEffect(() => {
    if (!waiting) return;
    let over = false;
    const until = Date.now() + 20 * 60_000;
    const look = async () => {
      if (over || document.visibilityState !== 'visible') return;
      if (Date.now() > until) return void setWaiting(null);
      try {
        await waiting.reload();
        if (over || !waiting.emailVerified) return;
        over = true;
        setWaiting(null);
        setUnconfirmed(null);
        setError('');
        setInfo('Your email is confirmed. Signing you in…');
        setBusy(true);
        await waiting.getIdToken(true); // (a new token, which says the email is confirmed)
        await finishSignIn(waiting, next);
      } catch (e) {
        if (over) failed(e); // (a look that failed is only tried again; a sign-in that failed is said)
      }
    };
    const timer = setInterval(() => void look(), 3000);
    return () => {
      over = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, next]);

  const start = () => {
    setBusy(true);
    setError('');
    setInfo('');
  };
  const failed = (e: unknown) => {
    const code = codeOf(e);
    const shown = e && typeof e === 'object' && 'shown' in e ? String(e.shown) : '';
    setError(shown || whyClosed(e) || WORDS[code] || 'We could not sign you in. Please try again.');
    setBusy(false);
  };
  // our own emails (from a Web Whimsy address, in our look); their link opens /sign-in/action, then back here
  const confirmEmail = async (user: User): Promise<string> => {
    const r = await sendConfirmationAction(await user.getIdToken(), next);
    if (r?.error) throw Object.assign(new Error(r.error), { shown: r.error });
    return r?.ok ?? '';
  };

  const google = async () => {
    start();
    try {
      const { user } = await signInWithPopup(browserAuth(), new GoogleAuthProvider());
      await finishSignIn(user, next);
    } catch (e) {
      // closing Google's window is not an error
      if (/popup-closed|cancelled-popup/.test(codeOf(e))) return setBusy(false);
      if (codeOf(e) === 'auth/popup-blocked') return (setError('Your browser blocked Google’s window. Allow pop-ups for this site and try again.'), setBusy(false));
      failed(e);
    }
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    start();
    const auth = browserAuth();
    try {
      if (mode === 'reset') {
        // (whether an address has an account is not said: the same answer either way)
        const r = await sendPasswordResetAction(email, next);
        if (r?.error) return (setError(r.error), setBusy(false));
        setInfo(r?.ok ?? '');
        setMode('sign-in');
        return setBusy(false);
      }
      if (mode === 'create') {
        if (password.length < MIN_PASSWORD) return (setError(WORDS['auth/weak-password']), setBusy(false));
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await confirmEmail(user);
        setWaiting(user);
        setInfo(`Almost done: we sent a link to ${email.trim()}. Open it to confirm your email. This page signs you in when you have.`);
        setMode('sign-in');
        setPassword('');
        return setBusy(false);
      }
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!user.emailVerified) {
        setUnconfirmed(user);
        setWaiting(user);
        setError('Confirm your email first: open the link we sent you when you made the account.');
        return setBusy(false);
      }
      await finishSignIn(user, next);
    } catch (e) {
      failed(e);
    }
  };

  const resend = async () => {
    if (!unconfirmed) return;
    start();
    try {
      setInfo(await confirmEmail(unconfirmed));
    } catch (e) {
      failed(e);
    }
    setBusy(false);
  };

  const title = mode === 'create' ? 'Create an account' : mode === 'reset' ? 'Reset your password' : 'Sign in with email';
  return (
    <div className="sign-in card-surface">
      {error && <div className="alert error" role="alert">{error}{unconfirmed && <> <button type="button" className="link-button" onClick={() => void resend()} disabled={busy}>Send the link again</button></>}</div>}
      {info && <div className="alert ok" role="status">{info}</div>}
      <button className="btn secondary block" type="button" onClick={() => void google()} disabled={busy}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" /><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-7.9-6.2a24 24 0 0 0 0 21.6l7.9-6.2z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" /></svg>
        Continue with Google
      </button>
      <div className="sign-in-or"><span>or</span></div>
      <form onSubmit={(e) => void submit(e)} className="stack" style={{ gap: 10 }}>
        <h2 className="sign-in-mode">{title}</h2>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
        </div>
        {mode !== 'reset' && (
          <div className="field">
            <label htmlFor="password">Password</label>
            <PasswordInput id="password" value={password} onChange={setPassword} newPassword={mode === 'create'} minLength={mode === 'create' ? MIN_PASSWORD : 1} />
            {mode === 'create' && <p className="hint" style={{ margin: 0 }}>At least {MIN_PASSWORD} characters.</p>}
          </div>
        )}
        <button className="btn block" type="submit" disabled={busy}>
          {busy ? 'One moment…' : mode === 'create' ? 'Create account' : mode === 'reset' ? 'Send me a reset link' : 'Sign in'}
        </button>
      </form>
      <p className="hint sign-in-switch">
        {mode === 'sign-in' ? (
          <>
            New here? <button type="button" className="link-button" onClick={() => (setMode('create'), setError(''), setInfo(''))}>Create an account</button>
            {' · '}
            <button type="button" className="link-button" onClick={() => (setMode('reset'), setError(''), setInfo(''))}>Forgot password?</button>
          </>
        ) : (
          <button type="button" className="link-button" onClick={() => (setMode('sign-in'), setError(''))}>Back to sign in</button>
        )}
      </p>
    </div>
  );
}
