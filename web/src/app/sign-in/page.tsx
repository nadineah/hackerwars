import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import SignInCard from '@/components/SignInCard';
import { safeNext } from '@/lib/next-url';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Sign in or create an account' };
export const dynamic = 'force-dynamic';

/** With Google, or with an email and a password (SignInCard). The extension signs in through here too (/connect). */
export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string; confirmed?: string; signout?: string }> }) {
  const sp = await searchParams;
  // (back to where they were going; otherwise the themes, rather than the homepage)
  const next = safeNext(sp.next, '/explore');
  if (await currentUser()) redirect(next);
  const forExtension = next.startsWith('/connect?');
  return (
    <div className="sign-in-page">
      <h1>Sign in or create an account</h1>
      <p className="muted">{forExtension ? 'After signing in, you’ll return to the extension.' : 'One account for the website and the extension.'}</p>
      {sp.signout === 'failed' && <div className="alert error" role="alert" style={{ maxWidth: 440, margin: '16px auto 0' }}>We couldn’t finish signing you out, so this browser may still be signed in. Please try again in a moment.</div>}
      {sp.confirmed && <div className="alert ok" role="status" style={{ maxWidth: 440, margin: '16px auto 0' }}>You’re all set. Sign in to continue.</div>}
      <SignInCard next={next} />
    </div>
  );
}
