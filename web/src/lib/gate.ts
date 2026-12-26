// Who may see the library before launch (middleware.ts): the same people who may sign in.
import { adminAuth } from './firebase-admin';
import { letIn } from './repo/accounts';
import { db } from './server';

/**
 * Pages anyone may open before launch: the waitlist, signing in, the legal pages the waitlist links to, and where the
 * extension sends people to sign in (/connect shows nothing by itself: it asks for a sign-in, which lets in only the invited).
 */
const OPEN = ['/', '/sign-in', '/sign-in/action', '/connect', '/terms', '/privacy', '/copyright', '/community-guidelines', '/goodbye', '/feedback'];
export const isOpenPath = (path: string): boolean => OPEN.includes(path.replace(/\/+$/, '') || '/');

// the door and the admin list are read at most every 30 s per server, not on every page
let doorAt = 0;
let doorOpen = false;
const known = new Map<string, { at: number; ok: boolean }>();
const FRESH_MS = 30_000;

export async function allowedBeforeLaunch(cookie: string | undefined): Promise<boolean> {
  const now = Date.now();
  if (now - doorAt > FRESH_MS) {
    doorOpen = (await db().get('config', 'door').catch(() => null))?.open === true;
    doorAt = now;
  }
  if (doorOpen) return true;
  if (!cookie) return false;
  // (the cookie is our session's id, "~", then Firebase's own cookie: lib/auth.ts; the full checks are made on the page)
  const at = cookie.indexOf('~');
  const who = at > 0 ? await adminAuth().verifySessionCookie(cookie.slice(at + 1)).catch(() => null) : null;
  if (!who?.email) return false;
  const seen = known.get(who.email);
  if (seen && now - seen.at < FRESH_MS) return seen.ok;
  const ok = await letIn(db(), who.email).catch(() => false);
  known.set(who.email, { at: now, ok });
  return ok;
}
