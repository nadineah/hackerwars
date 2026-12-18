import type { Metadata } from 'next';
import AccountAction from '@/components/AccountAction';
import { safeNext } from '@/lib/next-url';

// (the link carries a one-time code: it is not passed on to other sites)
export const metadata: Metadata = { title: 'Your account', referrer: 'no-referrer', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Where the links in our account emails lead (lib/account-mail.ts): choosing a new password, confirming an address. */
export default async function Action({ searchParams }: { searchParams: Promise<{ mode?: string; oobCode?: string; next?: string }> }) {
  const sp = await searchParams;
  const mode = sp.mode === 'resetPassword' || sp.mode === 'verifyEmail' ? sp.mode : null;
  return (
    <div className="sign-in-page">
      <AccountAction mode={mode} code={typeof sp.oobCode === 'string' ? sp.oobCode : ''} next={safeNext(sp.next, '/explore')} />
    </div>
  );
}
