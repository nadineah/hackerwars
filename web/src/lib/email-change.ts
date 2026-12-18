import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db';
import { letter } from './invites';
import type { MailMessage } from './mail';
import { AppError } from './validation';

/**
 * Changing the email address of an account. The new address must be confirmed from a link sent to it (so nobody can move
 * an account to an address they do not read), and the old address is told afterwards. What hangs on the address moves
 * with it: being let in before launch (a waitlist invitation or the testers' list) and being an admin.
 */
const LIFE_MS = 60 * 60_000;
const hash = (s: string): string => createHash('sha256').update(s).digest('hex');
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const button = (href: string, label: string): string =>
  `<p style="margin:0 0 20px"><a href="${href}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#7a5ea8;color:#fff;font-size:16px;font-weight:bold;text-decoration:none">${label}</a></p>`;

export const cleanEmail = (raw: string): string => {
  const email = raw.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new AppError(400, 'Enter a valid email address.', 'email');
  return email;
};

export interface ChangeDeps {
  /** Whether another sign-in (Firebase) already has this address. */
  taken: (email: string) => Promise<boolean>;
  send: (m: MailMessage) => Promise<void>;
  site: string;
  from: string;
  now?: number;
}

/** Sends the confirmation link to the new address. */
export async function requestEmailChange(db: Db, userId: string, raw: string, deps: ChangeDeps): Promise<string> {
  const email = cleanEmail(raw);
  const me = await db.get('people', userId);
  if (!me) throw new AppError(404, 'Your account was not found.');
  if (email === me.email) throw new AppError(400, 'That is already your email address.', 'email');
  if ((await db.find('people', ['email', '==', email], { limit: 1 })).length || (await deps.taken(email))) throw new AppError(409, 'That address cannot be used for this account.', 'email');
  const secret = randomBytes(32).toString('base64url');
  const now = deps.now ?? Date.now();
  await db.tx(async (t) => {
    // (only the newest link works)
    for (const old of await t.find('emailChanges', ['userId', '==', userId])) t.remove('emailChanges', old.id);
    t.set('emailChanges', { id: hash(secret), userId, email, createdAt: now, expiresAt: now + LIFE_MS });
  });
  const url = `${deps.site}/account/email?k=${secret}`;
  await deps.send({
    to: email,
    from: `Web Whimsy <${deps.from}>`,
    subject: 'Confirm your new email address',
    text: `Confirm your new email address\n\nOpen this link to use ${email} for your Web Whimsy account (it works for an hour):\n${url}\n\nIf you did not ask for this, ignore this email: nothing changes.`,
    html: letter(deps.site, 'Confirm your new address', `<p style="margin:0 0 20px;font-size:16px;line-height:1.55">Use <strong>${esc(email)}</strong> for your Web Whimsy account. The link works for an hour.</p>${button(url, 'Confirm this address')}`, 'If you did not ask for this, ignore this email: nothing changes.'),
  });
  return email;
}

/** The change a link stands for, if it is still good and belongs to this person. */
export async function pendingChange(db: Db, userId: string, secret: string, now = Date.now()): Promise<{ email: string } | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(secret)) return null;
  const c = await db.get('emailChanges', hash(secret));
  return c && c.userId === userId && c.expiresAt > now ? { email: c.email } : null;
}

export interface ConfirmDeps extends ChangeDeps {
  /** Changes the address of the sign-in itself. */
  updateSignIn: (userId: string, email: string) => Promise<void>;
}

/** Makes the change: the sign-in, the account, and what hangs on the address. The old address is told. */
export async function confirmEmailChange(db: Db, userId: string, secret: string, deps: ConfirmDeps): Promise<string> {
  const now = deps.now ?? Date.now();
  const change = await pendingChange(db, userId, secret, now);
  if (!change) throw new AppError(400, 'This link has expired or was already used. Ask for a new one on your Account page.');
  const me = await db.get('people', userId);
  if (!me) throw new AppError(404, 'Your account was not found.');
  const { email } = change;
  if ((await db.find('people', ['email', '==', email], { limit: 1 })).some((p) => p.id !== userId) || (await deps.taken(email))) throw new AppError(409, 'That address is now used by another account.');
  const old = me.email;
  await deps.updateSignIn(userId, email);
  await db.tx(async (t) => {
    const p = await t.get('people', userId);
    if (p) t.set('people', { ...p, email });
    t.remove('emailChanges', hash(secret));
    // let in before launch: by a waitlist invitation...
    const invited = await t.get('waitlist', hash(old));
    if (invited?.invitedAt !== undefined && !(await t.get('waitlist', hash(email)))) t.set('waitlist', { ...invited, id: hash(email), email });
    // ...or on the testers' list; and an admin stays one
    for (const id of ['door', 'admins']) {
      const c = await t.get('config', id);
      if (c?.emails?.some((e) => e.toLowerCase() === old)) t.set('config', { ...c, emails: [...new Set(c.emails.map((e) => (e.toLowerCase() === old ? email : e)))] });
    }
  });
  await deps
    .send({
      to: old,
      from: `Web Whimsy <${deps.from}>`,
      subject: 'Your Web Whimsy email address was changed',
      text: `The email address of your Web Whimsy account was changed to ${email}. From now on, sign in with that address.\n\nIf this was not you, write to us at ${deps.from} straight away.`,
      html: letter(deps.site, 'Your email address was changed', `<p style="margin:0 0 20px;font-size:16px;line-height:1.55">Your Web Whimsy account now uses <strong>${esc(email)}</strong>. From now on, sign in with that address.</p><p style="margin:0;font-size:14px;line-height:1.5;color:#6c6475">If this was not you, write to us at ${esc(deps.from)} straight away.</p>`, 'This was sent to your old address, so you know.'),
    })
    .catch(() => undefined);
  return email;
}
