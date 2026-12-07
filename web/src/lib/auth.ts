import type { DecodedIdToken } from 'firebase-admin/auth';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { get, run, type Db } from './db';
import { adminAuth } from './firebase-admin';
import { createUser, getUserByEmail, getUserById, type User } from './repo/accounts';

const COOKIE = '__session';
/** As long as Firebase allows. */
const SESSION_MS = 14 * 24 * 3600_000;

/** The signed-in person as Firebase knows them (from our cookie), or null. */
export const session = cache(async (): Promise<DecodedIdToken | null> => {
  const value = (await cookies()).get(COOKIE)?.value;
  return value ? adminAuth().verifySessionCookie(value).catch(() => null) : null;
});

/** Turns a sign-in that just happened into our cookie. False: not a sign-in we accept. */
export async function startSession(idToken: string): Promise<DecodedIdToken | null> {
  const who = await adminAuth().verifyIdToken(idToken).catch(() => null);
  // an address nobody confirmed could be someone else's; an old token could have been found somewhere
  if (!who?.email || !who.email_verified || Date.now() / 1000 - who.auth_time > 300) return null;
  const value = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MS });
  (await cookies()).set(COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_MS / 1000 });
  return who;
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** The website's own record of a person (their profile and themes hang on it): found, linked by confirmed email, or made. */
export function userFor(db: Db, who: { uid: string; email?: string; name?: string; picture?: string }): User | null {
  const linked = get<{ user_id: string }>(db, "SELECT user_id FROM accounts WHERE provider = 'firebase' AND provider_account_id = ?", who.uid);
  if (linked) return getUserById(db, linked.user_id);
  if (!who.email) return null;
  const user = getUserByEmail(db, who.email) ?? createUser(db, { email: who.email, name: who.name ?? null, image: who.picture ?? null, emailVerified: Date.now() });
  run(db, "INSERT OR IGNORE INTO accounts (provider, provider_account_id, user_id, type) VALUES ('firebase', ?, ?, 'oauth')", who.uid, user.id);
  return user;
}

export const findUser = (db: Db, uid: string): User | null => {
  const linked = get<{ user_id: string }>(db, "SELECT user_id FROM accounts WHERE provider = 'firebase' AND provider_account_id = ?", uid);
  return linked ? getUserById(db, linked.user_id) : null;
};

/** Only our own pages may use the cookie to do something. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !!origin && new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host'));
}
