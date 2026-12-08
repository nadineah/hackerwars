import { contact } from './contact';
import type { Db } from './db';
import type { MailMessage } from './mail';

/** Tells people on the waitlist that they are in (the admin dashboard invites them). */
const PER_RUN = 40;
const TRIES = 5;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function invitation(to: string, site: string, leave: string, from: string, address: string): MailMessage {
  const start = `${site}/install`;
  const stop = `${site}/api/waitlist/leave?k=${leave}`;
  const text = ['You’re in!', '', 'Your spot on the Web Whimsy waitlist has come up. Describe a look, and Web Whimsy redesigns any website for you.', '', `Get started: ${start}`, '', `Sign in with this address (${to}), so we know it’s you.`, '', '--', ...(address ? [address.replace(/\s*\n\s*/g, ', ')] : []), `You joined the waitlist at ${site.replace(/^https:\/\//, '')}. Don’t want these emails? ${stop}`].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#fbf4ee;font-family:Figtree,Helvetica,Arial,sans-serif;color:#2b2631"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:36px 16px"><table role="presentation" width="100%" style="max-width:520px;background:#fffaf6;border:1px solid #e7ddd3;border-radius:22px" cellpadding="0" cellspacing="0"><tr><td style="padding:36px 32px">
<p style="margin:0 0 22px;font-size:17px;font-weight:bold"><img src="${site}/logo.png" width="34" height="34" alt="" style="border-radius:9px;vertical-align:middle;margin-right:10px">Web Whimsy</p>
<h1 style="margin:0 0 12px;font-size:32px;line-height:1.1">You’re in!</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.55">Your spot on the waitlist has come up. Describe a look, and Web Whimsy redesigns any website for you.</p>
<p style="margin:0 0 24px"><a href="${start}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#7a5ea8;color:#fff;font-size:16px;font-weight:bold;text-decoration:none">Get started</a></p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#6c6475">Sign in with this address (${esc(to)}), so we know it’s you.</p>
</td></tr></table><p style="max-width:520px;margin:18px auto 0;font-size:12px;line-height:1.5;color:#6c6475">${address ? `${esc(address).replace(/\s*\n\s*/g, ', ')}<br>` : ''}You joined the waitlist at ${esc(site.replace(/^https:\/\//, ''))}. <a href="${stop}" style="color:#6c6475">Stop these emails</a></p></td></tr></table></body></html>`;
  return { to, from: `Web Whimsy <${from}>`, subject: 'You’re in! Welcome to Web Whimsy', text, html };
}

export async function sendInvites(db: Db, site: string, send: (m: MailMessage) => Promise<void>, pause = 600): Promise<void> {
  const c = await contact(db);
  for (const w of await db.find('waitlist', ['mail', '==', 'pending'], { limit: PER_RUN })) {
    let sent = false;
    let error = '';
    try {
      await send({ ...invitation(w.email, site, w.leave ?? '', c.waitlist, c.address), once: `invite-${w.id}-${w.invitedAt}` });
      sent = true;
    } catch (e) {
      error = String(e);
    }
    await db.tx(async (t) => {
      const last = await t.get('waitlist', w.id);
      // (they may have asked for no more emails meanwhile)
      if (last?.mail !== 'pending') return;
      const tries = (last.tries ?? 0) + 1;
      t.set('waitlist', { ...last, tries, mail: sent ? 'sent' : tries >= TRIES ? 'failed' : 'pending' });
    });
    // too many at once, or out of emails for today: the rest can wait
    if (/\b429\b/.test(error)) {
      await db.tx(async (t) => {
        const last = await t.get('waitlist', w.id);
        if (last && last.mail !== 'sent') t.set('waitlist', { ...last, tries: w.tries ?? 0, mail: 'pending' });
      });
      return;
    }
    await new Promise((next) => setTimeout(next, pause)); // (Resend takes two a second)
  }
}
