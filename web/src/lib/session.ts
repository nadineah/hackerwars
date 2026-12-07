import { redirect } from 'next/navigation';
import { findUser, session } from './auth';
import { getProfile, syncModerators, type Profile, type User } from './repo/accounts';
import { db, moderatorEmails } from './server';
import { unauthorized } from './validation';

/**
 * The signed-in user, re-read from the database on EVERY call. The session token only carries an id,
 * so a deleted account (or a changed role) takes effect immediately; roles are never trusted from a cookie.
 */
export async function currentUser(): Promise<User | null> {
  const who = await session();
  if (!who) return null;
  let user = findUser(db(), who.uid);
  if (user && user.role !== 'moderator' && moderatorEmails().map((e) => e.toLowerCase()).includes(user.email.toLowerCase())) {
    syncModerators(db(), moderatorEmails());
    user = findUser(db(), who.uid);
  }
  return user;
}

export async function currentProfile(): Promise<Profile | null> {
  const u = await currentUser();
  return u ? getProfile(db(), u.id) : null;
}

/** For pages: send signed-out visitors to the sign-in page, returning them afterwards. */
export async function requireUserOrRedirect(next: string): Promise<User> {
  const u = await currentUser();
  if (!u) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return u;
}

/** For actions and API routes: fail with 401. */
export async function requireUserOrThrow(): Promise<User> {
  const u = await currentUser();
  if (!u) throw unauthorized();
  return u;
}
