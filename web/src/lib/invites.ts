import { createHash } from 'node:crypto';
import { contact } from './contact';
import type { Db } from './db';
import type { MailMessage } from './mail';
import type { Waiting } from './tables';

/** The waitlist's emails: that someone is on it, that they are in (the admin dashboard invites them), and to us, who is new. */
const PER_RUN = 40;
const TRIES = 5;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A card, with whatever it says in it, and the small print under it. On cream, said in every way inboxes listen to (but someone who reads in dark mode gets it dark). */
export const letter = (site: string, title: string, body: string, small: string, last = ''): string => `<!doctype html><html><head><meta charset="utf-8"></head><body bgcolor="#fbf4ee" style="margin:0;background:#fbf4ee;font-family:Figtree,Helvetica,Arial,sans-serif;color:#2b2631"><table role="presentation" width="100%" bgcolor="#fbf4ee" style="background:#fbf4ee" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#fbf4ee" style="padding:36px 16px;background:#fbf4ee"><table role="presentation" width="100%" bgcolor="#fffaf6" style="max-width:520px;background:#fffaf6;border:1px solid #e7ddd3;border-radius:22px" cellpadding="0" cellspacing="0"><tr><td style="padding:36px 32px">
<p style="margin:0 0 22px;font-size:17px;font-weight:bold"><img src="${site}/logo.png" width="34" height="34" alt="" style="border-radius:9px;vertical-align:middle;margin-right:10px">Web Whimsy</p>
<h1 style="margin:0 0 12px;font-size:32px;line-height:1.1">${title}</h1>
${body}
</td></tr>${last}</table><p style="max-width:520px;margin:18px auto 0;font-size:12px;line-height:1.5;color:#6c6475">${small}</p></td></tr></table></body></html>`;
const stopLink = (stop: string): string => `<a href="${stop}" style="color:#6c6475">Stop these emails</a>`;

export function invitation(to: string, site: string, leave: string, from: string, address: string): MailMessage {
  const start = `${site}/install`;
  const stop = `${site}/api/waitlist/leave?k=${leave}`;
  const text = ['You’re in!', '', 'Your spot on the Web Whimsy waitlist has come up. Describe a look, and Web Whimsy redesigns any website for you.', '', `Get started: ${start}`, '', `Sign in with this address (${to}), so we know it’s you.`, '', '--', ...(address ? [address.replace(/\s*\n\s*/g, ', ')] : []), `You joined the waitlist at ${site.replace(/^https:\/\//, '')}. Don’t want these emails? ${stop}`].join('\n');
  const html = letter(site, 'You’re in!', `<p style="margin:0 0 24px;font-size:16px;line-height:1.55">Your spot on the waitlist has come up. Describe a look, and Web Whimsy redesigns any website for you.</p>
<p style="margin:0 0 24px"><a href="${start}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#7a5ea8;color:#fff;font-size:16px;font-weight:bold;text-decoration:none">Get started</a></p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#6c6475">Sign in with this address (${esc(to)}), so we know it’s you.</p>`, `${address ? `${esc(address).replace(/\s*\n\s*/g, ', ')}<br>` : ''}You joined the waitlist at ${esc(site.replace(/^https:\/\//, ''))}. ${stopLink(stop)}`);
  return { to, from: `Web Whimsy <${from}>`, subject: 'You’re in! Welcome to Web Whimsy', text, html };
}

/** That they are on the list. (The picture is drawn by site/art/build.mjs. Inboxes keep it by its address: when it changes, so must v.) */
export function welcome(to: string, site: string, leave: string, from: string): MailMessage {
  const stop = `${site}/api/waitlist/leave?k=${leave}`;
  const words = 'You’re on the Web Whimsy waitlist. We’ll email you when it’s your turn.';
  const text = `Hi!\n\n${words}\n\nWeb Whimsy\n${site}\n\n--\nDidn’t sign up, or don’t want these emails? ${stop}`;
  const friends = `<tr><td align="center" style="padding:0 24px 24px"><a href="${site}"><img src="${site}/friends.png?v=3" width="440" alt="A panda, an owl, a hot air balloon and a lucky cat" style="display:block;width:100%;max-width:440px;height:auto;border:0"></a></td></tr>`;
  const html = letter(site, 'You’re on the list!', `<p style="margin:0;font-size:16px;line-height:1.55">Hi! ${words}</p>`, `Didn’t sign up, or don’t want these emails? ${stopLink(stop)}`, friends);
  return { to, from: `Web Whimsy <${from}>`, subject: 'You’re on the list!', text, html };
}

type Send = (m: MailMessage) => Promise<void>;

/** Sends one kind of email to everyone who is waiting for it, each once. */
async function sendAll(db: Db, kind: 'mail' | 'hello', compose: (w: Waiting) => MailMessage, send: Send, pause: number): Promise<void> {
  const count = kind === 'mail' ? 'tries' : 'helloTries';
  for (const w of await db.find('waitlist', [kind, '==', 'pending'], { limit: PER_RUN })) {
    let sent = false;
    let error = '';
    try {
      await send(compose(w));
      sent = true;
    } catch (e) {
      error = String(e);
      console.error('[worker]', kind === 'mail' ? 'invitation:' : 'welcome:', error);
    }
    // too many at once, or out of emails for today: the rest can wait
    const tooMany = /\b429\b/.test(error);
    await db.tx(async (t) => {
      const last = await t.get('waitlist', w.id);
      // (they may have asked for no more emails meanwhile)
      if (last?.[kind] !== 'pending' || tooMany) return;
      const tries = (last[count] ?? 0) + 1;
      t.set('waitlist', { ...last, [count]: tries, [kind]: sent ? 'sent' : tries >= TRIES ? 'failed' : 'pending' });
    });
    if (tooMany) return;
    await new Promise((next) => setTimeout(next, pause)); // (Resend takes two a second)
  }
}

export async function sendInvites(db: Db, site: string, send: Send, pause = 600): Promise<void> {
  const c = await contact(db);
  await sendAll(db, 'mail', (w) => ({ ...invitation(w.email, site, w.leave ?? '', c.waitlist, c.address), once: `invite-${w.id}-${w.invitedAt}` }), send, pause);
}

export async function sendWelcomes(db: Db, site: string, send: Send, pause = 600): Promise<void> {
  const c = await contact(db);
  await sendAll(db, 'hello', (w) => ({ ...welcome(w.email, site, w.leave ?? '', c.waitlist), once: `hello-${w.id}` }), send, pause);
}

/** Tells us who joined since the last time, in one email. */
export async function tellOfSignups(db: Db, site: string, send: Send): Promise<void> {
  const fresh = await db.find('waitlist', ['news', '==', 'pending'], { limit: 100 });
  if (!fresh.length) return;
  const { waitlist: us } = await contact(db);
  const emails = fresh.map((w) => w.email);
  const text = `${emails.join('\n')}\n\nSee everyone: ${site}/admin`;
  const once = createHash('sha256').update(fresh.map((w) => w.id).sort().join()).digest('hex');
  await send({ to: us, from: `Web Whimsy <${us}>`, subject: emails.length === 1 ? `New on the waitlist: ${emails[0]}` : `${emails.length} new people on the waitlist`, text, html: `<p>${emails.map(esc).join('<br>')}</p><p><a href="${site}/admin">See everyone</a></p>`, once: `news-${once}` });
  await db.tx(async (t) => {
    const now = await t.many('waitlist', fresh.map((w) => w.id));
    for (const w of now.values()) t.set('waitlist', { ...w, news: 'sent' });
  });
}
