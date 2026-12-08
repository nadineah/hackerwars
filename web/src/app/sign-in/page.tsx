import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import SignInCard from '@/components/SignInCard';
import { clientKey, guard, type ActionState } from '@/lib/action-utils';
import { adminAuth } from '@/lib/firebase-admin';
import { emailDeliveryMode, sendMail, signInEmail } from '@/lib/mail';
import { safeNext } from '@/lib/next-url';
import { enforceRateLimit, POLICY } from '@/lib/ratelimit';
import { db, siteUrl } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { AppError } from '@/lib/validation';

export const metadata: Metadata = { title: 'Sign in or create an account' };
export const dynamic = 'force-dynamic';

async function emailAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  'use server';
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const next = safeNext(String(fd.get('next') ?? '/'));
  const state = await guard(async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new AppError(400, 'Enter a valid email address.', 'email');
    // per address (no inbox is flooded), per visitor (no one sends to endless addresses), and for the whole site
    await enforceRateLimit(db(), `signin:${email}`, POLICY.signInEmail.limit, POLICY.signInEmail.windowMs);
    await enforceRateLimit(db(), `signin-from:${await clientKey()}`, POLICY.signInEmailSender.limit, POLICY.signInEmailSender.windowMs);
    await enforceRateLimit(db(), 'signin-all', POLICY.signInEmailAll.limit, POLICY.signInEmailAll.windowMs);
    const url = `${siteUrl()}/sign-in/finish?next=${encodeURIComponent(next)}`;
    await sendMail(signInEmail(email, await adminAuth().generateSignInWithEmailLink(email, { url, handleCodeInApp: true })));
  });
  if (state?.error) return state;
  redirect(`/sign-in/check-email?email=${encodeURIComponent(email)}`);
}

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser()) redirect(next);
  const mode = emailDeliveryMode();
  const forExtension = next.startsWith('/connect?');
  return (
    <div className="sign-in-page">
      <h1>Sign in or create an account</h1>
      <p className="muted">{forExtension ? 'Then you go straight back to the Web Whimsy extension.' : 'One account for the website and the extension.'}</p>
      <SignInCard next={next} emailAction={emailAction} emailOn={mode !== 'none'} />
      {mode === 'dev-file' && <p className="alert info small">Development: sign-in emails are listed at <a href="/dev/mail">/dev/mail</a>.</p>}
    </div>
  );
}
