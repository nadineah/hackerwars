import type { DecodedIdToken } from 'firebase-admin/auth';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Db } from './db';
import { adminAuth } from './firebase-admin';
import { siteUrl } from './server';
import { first, note } from './stats';
import { createUser, getUserById, type User } from './repo/accounts';

const COOKIE = '__session';
/** As long as Firebase allows. */
const SESSION_MS = 14 * 24 * 3600_000;

/** The signed-in person as Firebase knows them (from our cookie), or null. */
export const session = cache(async (): Promise<DecodedIdToken | null> => {
  const value = (await cookies()).get(COOKIE)?.value;
  return value ? adminAuth().verifySessionCookie(value).catch(() => null) : null;
});

/** Who just signed in, or null: not a sign-in we accept. (startSession then turns it into our cookie.) */
export async function verifySignIn(idToken: string): Promise<DecodedIdToken | null> {
  const who = await adminAuth().verifyIdToken(idToken).catch(() => null);
  // an address nobody confirmed could be someone else's; an old token could have been found somewhere
  if (!who?.email || !who.email_verified || Date.now() / 1000 - who.auth_time > 300) return null;
  return who;
}

export async function startSession(idToken: string): Promise<void> {
  const value = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MS });
  (await cookies()).set(COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_MS / 1000 });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** The website's own record of a person (their profile and themes hang on it): found, or made. */
export async function userFor(db: Db, who: { uid: string; email?: string; name?: string }): Promise<User | null> {
  const known = await getUserById(db, who.uid);
  if (known || !who.email) return known;
  const made = await createUser(db, { id: who.uid, email: who.email, name: who.name ?? null });
  // (they may have come in by the extension before)
  if (await first(db, who.uid, 'joined')) await note(db, 'joined');
  return made;
}

/** Only our own pages may use the cookie to do something. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !!origin && (origin === siteUrl() || new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host')));
}
