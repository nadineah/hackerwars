import { contact } from './lib/contact';
import { tellOfCosts } from './lib/costs';
import { adminAuth } from './lib/firebase-admin';
import { sendInvites, sendWelcomes, tellOfSignups } from './lib/invites';
import { sendMail } from './lib/mail';
import { detectors } from './lib/safety/detect';
import { ncmecFrom, runWorker, type Deps } from './lib/safety/worker';
import { db, siteUrl } from './lib/server';
import { mailboxesFrom, syncInbox } from './lib/inbox/sync';
import { zohoFrom } from './lib/inbox/zoho';
import { removeFiles } from './lib/files';
import { runReview } from './lib/review/worker';

/** Everything that is done in the background, every few minutes (function.cjs): child safety first. */
const mail: NonNullable<Deps['mail']> = async (subject, text, to) => {
  const c = await contact(db());
  // (the admins too: an alert has to reach someone, even if that address stops working)
  const everyone = new Set([c[to], ...((await db().get('config', 'admins'))?.emails ?? [])].map((e) => e.toLowerCase()));
  const html = `<pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  for (const each of everyone) await sendMail({ to: each, subject, text, html, from: `Web Whimsy <${c.support}>` });
};

async function setSignIn(uid: string, allowed: boolean): Promise<void> {
  try {
    await adminAuth().updateUser(uid, { disabled: !allowed });
    if (!allowed) await adminAuth().revokeRefreshTokens(uid);
  } catch (e) {
    // (there is no such account any more: nothing to end)
    if ((e as { code?: unknown }).code !== 'auth/user-not-found') throw e;
  }
}

export async function run(): Promise<void> {
  const warn = (m: string) => console.error('[worker]', m);
  const canMail = !!process.env.RESEND_API_KEY;
  await runWorker(db(), { now: Date.now, detectors: detectors(), setSignIn, ncmec: ncmecFrom(process.env), siteUrl: siteUrl(), mail: canMail ? mail : null, warn });
  // theme review: checks not finished yet, emails about submissions, old review pictures (lib/review)
  await runReview(db(), { siteUrl: siteUrl(), send: canMail ? sendMail : null, remove: removeFiles, warn });
  // the business inbox, read only (lib/inbox): only once Zoho is set up (its secrets), else nothing is read
  const zoho = zohoFrom(process.env);
  if (zoho) {
    const boxes = mailboxesFrom(await contact(db()), (await db().get('config', 'inbox'))?.mailboxes);
    await syncInbox(db(), zoho, boxes, { alert: canMail ? (subject, text) => mail(subject, text, 'support') : undefined, backfillDays: Number(process.env.INBOX_BACKFILL_DAYS) || undefined }).catch((e: unknown) => warn(`inbox: ${String(e).slice(0, 300)}`));
  }
  if (!canMail) return;
  await tellOfCosts(db(), Date.now(), (subject, text) => mail(subject, text, 'support')).catch((e: unknown) => warn(`costs: ${String(e)}`));
  await tellOfSignups(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`sign-ups: ${String(e)}`));
  await sendWelcomes(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`welcomes: ${String(e)}`));
  await sendInvites(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`invitations: ${String(e)}`));
}
