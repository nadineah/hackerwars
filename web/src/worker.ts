import { contactFrom } from '../../server/src/core/contact';
import { contact } from './lib/contact';
import { dmcaReminders } from './lib/dmca';
import { tellOfCosts } from './lib/costs';
import { adminAuth } from './lib/firebase-admin';
import { sendInvites, sendWelcomes, tellOfSignups } from './lib/invites';
import { sendMail } from './lib/mail';
import { detectors } from './lib/safety/detect';
import { BASES, checkAccess, reporterFrom } from './lib/safety/cybertip';
import { shieldFrom } from './lib/safety/shield';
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

/** Whether each provider accepts our credentials. Read-only calls: Shield GET /v1/version, NCMEC GET /status. */
async function health(): Promise<Record<string, { ok: boolean; detail: string }>> {
  const out: Record<string, { ok: boolean; detail: string }> = {};
  const shield = shieldFrom(process.env);
  out.shield = shield ? await shield.version() : { ok: false, detail: 'Not configured (ARACHNID_SHIELD_USERNAME / ARACHNID_SHIELD_PASSWORD).' };
  const ncmec = async (base: string, user?: string, password?: string) => {
    if (!user || !password) return { ok: false, detail: 'No credentials set.' };
    try {
      await checkAccess({ base, user, password });
      return { ok: true, detail: 'Credentials accepted (GET /status answered 0).' };
    } catch (e) {
      return { ok: false, detail: e instanceof Error ? e.message : String(e) };
    }
  };
  out.ncmecProduction = await ncmec(BASES.live, process.env.NCMEC_PROD_USERNAME, process.env.NCMEC_PROD_PASSWORD);
  out.ncmecTest = await ncmec(BASES.test, process.env.NCMEC_TEST_USERNAME, process.env.NCMEC_TEST_PASSWORD);
  out.reporter = reporterFrom(process.env.NCMEC_REPORTER) ? { ok: true, detail: 'Set (NCMEC_REPORTER).' } : { ok: false, detail: 'Not set, or not readable (NCMEC_REPORTER).' };
  return out;
}

export async function run(): Promise<void> {
  const warn = (m: string) => console.error('[worker]', m);
  const canMail = !!process.env.RESEND_API_KEY;
  await runWorker(db(), { now: Date.now, detectors: detectors(), setSignIn, ncmec: ncmecFrom(process.env), reporter: reporterFrom(process.env.NCMEC_REPORTER), health, siteUrl: siteUrl(), mail: canMail ? mail : null, warn });
  // theme review: checks not finished yet, emails about submissions, old review pictures (lib/review)
  // (from our own address, as every other email: Resend's default sender only reaches the account's owner)
  const support = (await contact(db())).support;
  const notify = async (m: Parameters<typeof sendMail>[0]) => sendMail({ ...m, from: m.from ?? `Web Whimsy <${support}>` }).catch((e: unknown) => (warn(`review notice: ${String(e).slice(0, 300)}`), Promise.reject(e)));
  await runReview(db(), { siteUrl: siteUrl(), send: canMail ? notify : null, remove: removeFiles, warn });
  // the business inbox, read only (lib/inbox): only once Zoho is set up (its secrets), else nothing is read
  const zoho = zohoFrom(process.env);
  if (zoho) {
    // (a copyright address set before the DMCA agent's (config/contact) is still sorted as copyright: notices can go to it)
    const earlier = contactFrom(await db().get('config', 'contact')).copyright;
    const boxes = mailboxesFrom(await contact(db()), [...((await db().get('config', 'inbox'))?.mailboxes ?? []), { address: earlier, category: 'copyright' }]);
    await syncInbox(db(), zoho, boxes, { alert: canMail ? (subject, text) => mail(subject, text, 'support') : undefined, backfillDays: Number(process.env.INBOX_BACKFILL_DAYS) || undefined }).catch((e: unknown) => warn(`inbox: ${String(e).slice(0, 300)}`));
  }
  // the DMCA agent registration: renewal and check-the-directory reminders on the to-do list (lib/dmca.ts)
  await dmcaReminders(db()).catch((e: unknown) => warn(`dmca: ${String(e).slice(0, 300)}`));
  if (!canMail) return;
  await tellOfCosts(db(), Date.now(), (subject, text) => mail(subject, text, 'support')).catch((e: unknown) => warn(`costs: ${String(e)}`));
  await tellOfSignups(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`sign-ups: ${String(e)}`));
  await sendWelcomes(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`welcomes: ${String(e)}`));
  await sendInvites(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`invitations: ${String(e)}`));
}
