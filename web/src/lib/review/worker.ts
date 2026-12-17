import type { Db } from '../db';
import type { MailMessage } from '../mail';
import { realDeps, processWaiting } from './pipeline';
import { moderationSettings } from './policy';
import type { Deps } from './checks';

/** Theme review's part of the background worker (src/worker.ts), every few minutes. */

/** Emails what people were told about their themes, once each (the notice itself is already on their account page). */
export async function sendNotices(db: Db, siteUrl: string, send: ((m: MailMessage) => Promise<void>) | null, most = 30): Promise<number> {
  const waiting = await db.find('notices', ['mail', '==', 'pending'], { limit: most });
  let n = 0;
  for (const notice of waiting) {
    const person = await db.get('people', notice.userId);
    let mail: 'sent' | 'failed' | 'off' = 'off';
    if (send && person) {
      const said = notice.message ? `\n\nMessage from the moderator:\n${notice.message}` : '';
      const text = `${notice.text}${said}\n\n${siteUrl}/account#notifications\n\nWeb Whimsy`;
      try {
        await send({ to: person.email, subject: notice.title, text, html: `<p>${esc(notice.text)}</p>${notice.message ? `<p><strong>Message from the moderator:</strong><br>${esc(notice.message)}</p>` : ''}<p><a href="${esc(`${siteUrl}/account#notifications`)}">Open your Notification Center</a></p><p>Web Whimsy</p>` });
        mail = 'sent';
        n++;
      } catch {
        mail = 'failed';
      }
    }
    await db.tx(async (t) => {
      const cur = await t.get('notices', notice.id);
      if (cur?.mail === 'pending') t.set('notices', { ...cur, mail });
    });
  }
  return n;
}
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Deletes the pictures made for review of submissions that ended without publication (rejected, withdrawn, replaced) once
 * the retention period has passed. Records stay. Never while a safety hold or incident applies.
 */
export async function cleanUpReviewPictures(db: Db, remove: (ids: string[]) => Promise<void>, now = Date.now()): Promise<number> {
  const { retentionDays } = await moderationSettings(db);
  const before = now - retentionDays * 86_400_000;
  let n = 0;
  for (const status of ['REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const) {
    for (const s of await db.find('submissions', ['status', '==', status], { limit: 200 })) {
      if (s.updatedAt > before || s.restricted || s.incidentId) continue;
      const assets = (await db.find('reviewAssets', ['submissionId', '==', s.id])).filter((a) => !a.held);
      if (!assets.length) continue;
      await remove(assets.map((a) => a.id));
      await db.tx(async (t) => assets.forEach((a) => t.remove('reviewAssets', a.id)));
      n += assets.length;
    }
  }
  return n;
}

export async function runReview(db: Db, opts: { siteUrl: string; send: ((m: MailMessage) => Promise<void>) | null; remove: (ids: string[]) => Promise<void>; deps?: Deps; warn: (m: string) => void }): Promise<void> {
  await processWaiting(db, opts.deps ?? realDeps()).catch((e: unknown) => opts.warn(`review: ${String(e).slice(0, 300)}`));
  await sendNotices(db, opts.siteUrl, opts.send).catch((e: unknown) => opts.warn(`review notices: ${String(e).slice(0, 300)}`));
  await cleanUpReviewPictures(db, opts.remove).catch((e: unknown) => opts.warn(`review clean-up: ${String(e).slice(0, 300)}`));
}
