import type { DecodedIdToken } from 'firebase-admin/auth';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Db } from './db';
import { adminAuth } from './firebase-admin';
import { randomBytes } from 'node:crypto';
import { db, siteUrl } from './server';
import { first, note } from './stats';
import { createUser, getUserById, type User } from './repo/accounts';

/** (Firebase Hosting passes on only a cookie of this name: the session's own id travels inside it, before a "~".) */
const COOKIE = '__session';
/** As long as Firebase allows. */
const SESSION_MS = 14 * 24 * 3600_000;

/** Our session id, and Firebase's session cookie, from the one cookie (an older cookie without an id: not a session). */
export function parts(value: string | undefined): { sid: string; firebase: string } | null {
  const at = value ? value.indexOf('~') : -1;
  if (!value || at < 1) return null;
  const sid = value.slice(0, at);
  return /^[a-f0-9]{32}$/.test(sid) ? { sid, firebase: value.slice(at + 1) } : null;
}

/**
 * The signed-in person as Firebase knows them (from our cookie), or null. Checked every time: the session must not have
 * been signed out (ours), and must not be older than a "sign out everywhere", nor belong to an account that was disabled
 * or deleted (Firebase's, checkRevoked).
 */
export const session = cache(async (): Promise<DecodedIdToken | null> => {
  const p = parts((await cookies()).get(COOKIE)?.value);
  if (!p) return null;
  const [who, ours] = await Promise.all([adminAuth().verifySessionCookie(p.firebase, true).catch(() => null), db().get('webSessions', p.sid).catch(() => null)]);
  if (!who || !ours || ours.uid !== who.uid || ours.endedAt !== null || ours.expiresAt < Date.now()) return null;
  return who;
});

/** Who just signed in, or null: not a sign-in we accept. (startSession then turns it into our cookie.) */
export async function verifySignIn(idToken: string): Promise<DecodedIdToken | null> {
  const who = await adminAuth().verifyIdToken(idToken).catch(() => null);
  // an address nobody confirmed could be someone else's; an old token could have been found somewhere
  if (!who?.email || !who.email_verified || Date.now() / 1000 - who.auth_time > 300) return null;
  return who;
}

/** A short, harmless description of the browser (its family and system), to tell sessions apart. */
export const deviceOf = (ua: string): string => {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'A browser';
  const system = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
};

export async function startSession(idToken: string, uid: string, userAgent = ''): Promise<void> {
  const value = await adminAuth().createSessionCookie(idToken, { expiresIn: SESSION_MS });
  const now = Date.now();
  const sid = randomBytes(16).toString('hex');
  // (their sessions that ended or ran out are tidied away: the list stays short, and counting it stays right)
  const gone = (await db().find('webSessions', ['uid', '==', uid], { limit: 500 }).catch(() => [])).filter((s) => s.endedAt !== null || s.expiresAt < now);
  await db().tx(async (t) => {
    for (const s of gone) t.remove('webSessions', s.id);
    t.set('webSessions', { id: sid, uid, createdAt: now, expiresAt: now + SESSION_MS, endedAt: null, device: deviceOf(userAgent) });
  });
  (await cookies()).set(COOKIE, `${sid}~${value}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_MS / 1000 });
}

/**
 * Signs this browser out: its session ends on our side too, so a copy of the cookie is of no use any more. False (and
 * the cookie kept) when that could not be made sure of: the person is told, rather than shown signed out while a copy
 * would still work.
 */
export async function endSession(): Promise<boolean> {
  const jar = await cookies();
  const p = parts(jar.get(COOKIE)?.value);
  if (p) {
    const sid = p.sid;
    const end = () =>
      db().tx(async (t) => {
        const s = await t.get('webSessions', sid);
        if (s && s.endedAt === null) t.set('webSessions', { ...s, endedAt: Date.now() });
      });
    // (tried twice; if the session still cannot be marked ended, every session of theirs is ended through Firebase
    // instead; if that cannot be done either, nothing is claimed)
    const closed = await end().then(() => true, () => end().then(() => true, () => false));
    if (!closed) {
      const who = await adminAuth().verifySessionCookie(p.firebase).catch(() => null);
      const revoked = who ? await adminAuth().revokeRefreshTokens(who.uid).then(() => true, () => false) : false;
      // (a cookie Firebase no longer accepts is no use to anyone: that is signed out too)
      const dead = !who && (await adminAuth().verifySessionCookie(p.firebase).then(() => false, (e: unknown) => /^auth\/(session-cookie-expired|session-cookie-revoked|user-disabled|user-not-found|argument-error)$/.test(String((e as { code?: string })?.code ?? ''))));
      if (!revoked && !dead) return false;
    }
  }
  jar.delete(COOKIE);
  return true;
}

/**
 * Signs someone out everywhere: every website session, and the extension wherever it is signed in (Firebase refuses
 * their sign-ins from now on, so the extension has to sign in again).
 */
export async function endAllSessions(uid: string): Promise<void> {
  await adminAuth().revokeRefreshTokens(uid);
  const now = Date.now();
  const open = (await db().find('webSessions', ['uid', '==', uid], { limit: 500 })).filter((s) => s.endedAt === null);
  if (open.length) await db().tx(async (t) => void open.forEach((s) => t.set('webSessions', { ...s, endedAt: now })));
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
