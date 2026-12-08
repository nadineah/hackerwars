import { contact } from './lib/contact';
import { adminAuth } from './lib/firebase-admin';
import { sendMail } from './lib/mail';
import { detectors } from './lib/safety/detect';
import { ncmecFrom, runWorker } from './lib/safety/worker';
import { db, siteUrl } from './lib/server';

/** Runs every few minutes (function.cjs). */
export const run = (): Promise<void> =>
  runWorker(db(), {
    now: Date.now,
    detectors: detectors(),
    async setSignIn(uid, allowed) {
      try {
        await adminAuth().updateUser(uid, { disabled: !allowed });
        if (!allowed) await adminAuth().revokeRefreshTokens(uid);
      } catch (e) {
        // (there is no such account any more: nothing to end)
        if ((e as { code?: unknown }).code !== 'auth/user-not-found') throw e;
      }
    },
    ncmec: ncmecFrom(process.env),
    siteUrl: siteUrl(),
    mail: process.env.RESEND_API_KEY
      ? async (subject, text, to) => {
          const { support, ...addresses } = await contact(db());
          // (the admins too: an alert has to reach someone, even if that address stops working)
          const everyone = new Set([addresses[to], ...((await db().get('config', 'admins'))?.emails ?? [])].map((e) => e.toLowerCase()));
          const html = `<pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
          for (const each of everyone) await sendMail({ to: each, subject, text, html, from: `Web Whimsy <${support}>` });
        }
      : null,
    warn: (m) => console.error('[safety]', m),
  });
