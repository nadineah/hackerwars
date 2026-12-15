import type { Db } from '../../web/src/lib/db';
import * as admin from '../../web/src/lib/review/admin';
import type { Deps } from '../../web/src/lib/review/checks';
import { realFiles } from '../../web/src/lib/review/checks';
import { stubHashProvider } from '../../web/src/lib/review/hash';
import { devMockModerator } from '../../web/src/lib/review/openai';
import { acceptTerms, processSubmission, submitTheme } from '../../web/src/lib/review/pipeline';
import { getThemeForOwner, type ThemeDetail } from '../../web/src/lib/repo/themes';

/** Checks that run in the tests: the development mock for moderation (it says so), no hash provider (the stub). */
export const testDeps = (over: Partial<Deps> = {}): Deps => ({ moderator: devMockModerator(), hash: stubHashProvider, files: realFiles, now: Date.now, ...over });

/** The first admin's account (config/admins), who approves in the tests. */
export async function anAdmin(db: Db): Promise<string> {
  const emails = (await db.get('config', 'admins'))?.emails ?? [];
  for (const e of emails) {
    const p = (await db.find('people', ['email', '==', String(e).toLowerCase()]))[0];
    if (p) return p.id;
  }
  throw new Error('no admin account in this test');
}

/** Lets someone share while sharing is not open to everyone (the tests run as "production"): as an invited tester. */
export async function letShare(db: Db, userId: string): Promise<void> {
  const p = await db.get('people', userId);
  const door = await db.get('config', 'door');
  if (p && !(door?.emails ?? []).includes(p.email)) await db.put('config', { ...(door ?? { id: 'door' }), id: 'door', emails: [...(door?.emails ?? []), p.email] });
}

/**
 * What used to be "publish": submit for review, run the checks, and have an admin approve it. Throws what submitting
 * throws (the same problems publishing used to refuse with), or what approving throws.
 */
export async function publishViaReview(db: Db, userId: string, themeId: string, opts: { permissionConfirmed: boolean }, deps: Deps = testDeps()): Promise<ThemeDetail> {
  await letShare(db, userId);
  await acceptTerms(db, userId);
  const sub = await submitTheme(db, userId, themeId, opts);
  await processSubmission(db, sub.id, deps);
  const done = (await db.get('submissions', sub.id))!;
  const r = await admin.approveSubmission(db, await anAdmin(db), sub.id, { packageHash: done.packageHash });
  if (r.status !== 'PUBLISHED') throw new Error(`not published: ${r.error}`);
  return getThemeForOwner(db, userId, themeId);
}
