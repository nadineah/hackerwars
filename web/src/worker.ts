import { contact } from './lib/contact';
import { tellOfCosts } from './lib/costs';
import { adminAuth } from './lib/firebase-admin';
import { sendInvites, sendWelcomes, tellOfSignups } from './lib/invites';
import { sendMail } from './lib/mail';
import { detectors } from './lib/safety/detect';
import { ncmecFrom, runWorker, type Deps } from './lib/safety/worker';
import { db, siteUrl } from './lib/server';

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
  if (!canMail) return;
  await tellOfCosts(db(), Date.now(), (subject, text) => mail(subject, text, 'support')).catch((e: unknown) => warn(`costs: ${String(e)}`));
  await tellOfSignups(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`sign-ups: ${String(e)}`));
  await sendWelcomes(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`welcomes: ${String(e)}`));
  await sendInvites(db(), siteUrl(), sendMail).catch((e: unknown) => warn(`invitations: ${String(e)}`));
}
