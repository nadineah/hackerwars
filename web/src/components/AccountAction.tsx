'use client';
import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { browserAuth } from '@/lib/firebase-client';
import PasswordInput from './PasswordInput';

const MIN_PASSWORD = 8;
const codeOf = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String(e.code) : '');
const EXPIRED = 'This link has expired or was already used. Ask for a new one from the sign-in page.';

/**
 * Finishes what an account email asked for, in our own look: choosing a new password, or confirming an address. The
 * address is confirmed with a button, so a mail scanner opening the link changes nothing.
 */
export default function AccountAction({ mode, code, next }: { mode: 'resetPassword' | 'verifyEmail' | null; code: string; next: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(mode && code ? '' : 'This link is not complete. Open it again from the email, or ask for a new one.');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const signIn = `/sign-in?next=${encodeURIComponent(next)}`;

  // a new password: whose it is, and whether the link still works
  useEffect(() => {
    if (mode !== 'resetPassword' || !code) return;
    verifyPasswordResetCode(browserAuth(), code).then(setEmail, () => setError(EXPIRED));
  }, [mode, code]);

  const act = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'resetPassword') {
        if (password.length < MIN_PASSWORD) throw Object.assign(new Error(), { code: 'auth/weak-password' });
        await confirmPasswordReset(browserAuth(), code, password);
      } else {
        await applyActionCode(browserAuth(), code);
      }
      setDone(true);
    } catch (e) {
      const c = codeOf(e);
      setError(c === 'auth/weak-password' ? `Choose a longer password (at least ${MIN_PASSWORD} characters).` : /expired|invalid-action-code/.test(c) ? EXPIRED : c === 'auth/network-request-failed' ? 'We couldn’t reach the sign-in service. Check your connection and try again.' : 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };

  const reset = mode === 'resetPassword';
  return (
    <>
      <h1>{done ? (reset ? 'Your password is changed' : 'Your email is confirmed') : reset ? 'Choose a new password' : 'Confirm your email'}</h1>
      <p className="muted">{done ? 'You can sign in now.' : reset ? (email ? <>For <strong>{email}</strong></> : ' ') : 'One click and your Web Whimsy account is ready.'}</p>
      <div className="sign-in card-surface">
        {error && <div className="alert error" role="alert">{error}</div>}
        {done ? (
          <a className="btn block" href={signIn}>Sign in</a>
        ) : error && (!mode || error === EXPIRED) ? (
          <a className="btn block" href={signIn}>Back to sign in</a>
        ) : (
          <form onSubmit={(e) => void act(e)} className="stack" style={{ gap: 10 }}>
            {reset && (
              <div className="field">
                <label htmlFor="new-password">New password</label>
                <PasswordInput id="new-password" value={password} onChange={setPassword} newPassword minLength={MIN_PASSWORD} />
                <p className="hint" style={{ margin: 0 }}>At least {MIN_PASSWORD} characters. A long phrase is easiest to remember.</p>
              </div>
            )}
            <button className="btn block" type="submit" disabled={busy || (reset && !email)}>
              {busy ? 'One moment…' : reset ? 'Save my new password' : 'Confirm my email'}
            </button>
          </form>
        )}
      </div>
    </>
  );
}
