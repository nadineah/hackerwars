import { useCallback, useEffect, useState } from 'react';
import type { AccountState } from '../shared/types';

const ask = <T,>(type: string, more: object = {}): Promise<T | null> => chrome.runtime.sendMessage({ type, ...more }).catch(() => null);

/** The account, kept up to date: when signing in or out, and when the panel is looked at again (after paying, say). */
export function useAccount(): AccountState | null {
  const [account, setAccount] = useState<AccountState | null>(null);
  const refresh = useCallback(() => void ask<AccountState>('ww:account:get').then((a) => a && setAccount(a)), []);
  useEffect(() => {
    refresh();
    const onMsg = (m: { type?: string }) => void (m?.type === 'ww:account:changed' && refresh());
    chrome.runtime.onMessage.addListener(onMsg);
    window.addEventListener('focus', refresh);
    return () => {
      chrome.runtime.onMessage.removeListener(onMsg);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);
  return account;
}

const dollars = (micros: number): string => `$${(Math.floor(micros / 10_000) / 100).toFixed(2)}`;

export function AccountCard({ account, flash }: { account: AccountState | null; flash: (s: string) => void }) {
  if (!account?.available) return null;
  const billing = async (what: 'subscribe' | 'topup5' | 'topup10' | 'manage') => {
    const problem = await ask<string>('ww:account:billing', { what });
    if (problem) flash(problem);
  };
  return (
    <section className="set-card" aria-labelledby="set-account">
      {!account.email ? (
        <>
          <div className="set-head">
            <h2 id="set-account">Sign in or create an account</h2>
            <p className="set-sub">One account for the website and the extension.</p>
          </div>
          <button className="primary" onClick={() => void ask('ww:account:signIn')}>Continue</button>
        </>
      ) : (
        <>
          <div className="set-head">
            <h2 id="set-account">Account</h2>
            <p className="set-sub account-email">{account.email}</p>
          </div>
          {account.plan && (
            <p className="account-left">
              <strong>{dollars(account.left ?? 0)}</strong> of AI left{account.renews ? `, renews ${new Date(account.renews).toLocaleDateString()}` : ''}
            </p>
          )}
          <div className="account-actions">
            {account.plan === 'free' && <button className="primary" onClick={() => void billing('subscribe')}>Subscribe</button>}
            {account.plan === 'plus' && <button className="primary" onClick={() => void billing('topup5')}>Add AI, $5</button>}
            {account.plan === 'plus' && <button className="primary" onClick={() => void billing('topup10')}>Add AI, $10</button>}
            {account.plan === 'plus' && <button onClick={() => void billing('manage')}>Manage plan</button>}
            <button onClick={() => void ask('ww:account:signOut')}>Sign out</button>
          </div>
        </>
      )}
    </section>
  );
}
