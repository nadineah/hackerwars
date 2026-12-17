import type { Db } from '../db';
import type { MailMessage } from '../mail';
import { letter } from '../invites';
import type { Notice } from '../tables';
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
      try {
        await send({ to: person.email, ...noticeMail(notice, siteUrl) });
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
/** A notice as an email, in the same letter as the waitlist's, with a button to My library. */
export function noticeMail(n: Notice, site: string): { subject: string; text: string; html: string } {
  const library = `${site}/library`;
  const label = n.kind === 'changes' ? 'Make the changes' : 'Open My library';
  const what = n.kind === 'changes' ? 'Changes the moderator asked for' : 'Message from the moderator';
  const text = [n.text, ...(n.message ? ['', `${what}:`, n.message] : []), '', `${label}: ${library}`, '', 'Web Whimsy'].join('\n');
  const html = letter(
    site,
    esc(n.title),
    `<p style="margin:0 0 20px;font-size:16px;line-height:1.55">${esc(n.text)}</p>` +
      (n.message
        ? `<div style="margin:0 0 24px;padding:14px 18px;border-left:3px solid #7a5ea8;background:#f4eef9;border-radius:0 12px 12px 0"><p style="margin:0 0 6px;font-size:13px;color:#6c6475">${what}</p><p style="margin:0;font-size:15px;line-height:1.55;white-space:pre-wrap">${esc(n.message)}</p></div>`
        : '') +
      `<p style="margin:0"><a href="${library}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#7a5ea8;color:#fff;font-size:16px;font-weight:bold;text-decoration:none">${label}</a></p>`,
    `You get these emails about themes you share on ${esc(site.replace(/^https:\/\//, ''))}.`,
  );
  return { subject: n.title, text, html };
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
