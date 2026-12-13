// Who may see the library before launch (middleware.ts): the same people who may sign in.
import { adminAuth } from './firebase-admin';
import { letIn } from './repo/accounts';
import { db } from './server';

/** Pages anyone may open before launch: the waitlist, signing in, and the legal pages the waitlist links to. */
const OPEN = ['/', '/sign-in', '/terms', '/privacy', '/copyright', '/community-guidelines', '/goodbye'];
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
  const who = await adminAuth().verifySessionCookie(cookie).catch(() => null);
  if (!who?.email) return false;
  const seen = known.get(who.email);
  if (seen && now - seen.at < FRESH_MS) return seen.ok;
  const ok = await letIn(db(), who.email).catch(() => false);
  known.set(who.email, { at: now, ok });
  return ok;
}
