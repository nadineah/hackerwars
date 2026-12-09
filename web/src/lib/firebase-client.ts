'use client';
import { ABUSE_EMAIL } from '../../../server/src/core/contact';
import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, browserPopupRedirectResolver, type Auth, type User } from 'firebase/auth';

/**
 * Signing in, in the browser. Firebase checks who someone is; the website then keeps its own cookie (which scripts
 * cannot read), so nothing is left behind in the browser's storage. These settings are public by design.
 */
let auth: Auth | null = null;
export function browserAuth(): Auth {
  if (auth) return auth;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-whimsyweb';
  const app = getApps()[0] ?? initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'demo', authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`, projectId });
  auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  // without a project set up, development uses the emulator
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NODE_ENV !== 'production') connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  return auth;
}

/** Hands a finished sign-in to the website and goes on to where the person was headed. */
export async function finishSignIn(user: User, next: string): Promise<void> {
  const r = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await user.getIdToken() }) });
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { code?: string } | null)?.code ?? 'session');
  window.location.assign(next);
}

const CLOSED: Record<string, string> = {
  not_open: 'Web Whimsy isn’t open to everyone yet. Join the waitlist on our homepage, and we’ll email you when it’s your turn.',
  suspended: `This account is suspended. If you think that’s a mistake, email ${ABUSE_EMAIL}.`,
};
/** Why someone who did sign in is not let in, if that is what went wrong. */
export const whyClosed = (e: unknown): string => (e instanceof Error && CLOSED[e.message]) || '';
