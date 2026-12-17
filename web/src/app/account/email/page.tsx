import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfirmEmailForm } from '@/components/SettingsForms';
import { pendingChange } from '@/lib/email-change';
import { db } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Confirm your new email address', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Opened from the link sent to the new address. Signed in as the account it is for, the change is one press away. */
export default async function ConfirmEmail({ searchParams }: { searchParams: Promise<{ k?: string }> }) {
  const secret = String((await searchParams).k ?? '');
  const user = await requireUserOrRedirect(`/account/email?k=${encodeURIComponent(secret)}`);
  const change = await pendingChange(db(), user.id, secret);
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <h1>Confirm your new email address</h1>
      <section className="card-surface stack">
        {change ? (
          <ConfirmEmailForm secret={secret} email={change.email} />
        ) : (
          <>
            <p style={{ margin: 0 }}>This link has expired, was already used, or is for another account.</p>
            <div>
              <Link className="btn secondary" href="/account#email">
                Back to Account
              </Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
