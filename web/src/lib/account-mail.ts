import { button } from './email-change';
import { letter } from './invites';
import type { MailMessage } from './mail';

/**
 * The emails of a password sign-in (choosing a new password, confirming the address of a new account), sent by us from
 * a Web Whimsy address in our own look, instead of Firebase's plain ones. Firebase still makes the one-time code; its
 * link is rewritten to our own page (/sign-in/action), which finishes the step in our look too.
 */
export type AccountAction = 'resetPassword' | 'verifyEmail';

export interface AccountMailDeps {
  site: string;
  /** The address it is sent from (the support address). */
  from: string;
  /** Firebase's link for this step (Admin SDK generatePasswordResetLink / generateEmailVerificationLink). */
  firebaseLink: () => Promise<string>;
  send: (m: MailMessage) => Promise<void>;
}

/** Our page for a Firebase link: the same one-time code, and where to go afterwards. Null when the link has no code. */
export function actionUrl(site: string, firebaseLink: string, mode: AccountAction, next: string): string | null {
  const code = new URL(firebaseLink).searchParams.get('oobCode');
  if (!code) return null;
  const q = new URLSearchParams({ mode, oobCode: code, next });
  return `${site}/sign-in/action?${q}`;
}

const WORDS: Record<AccountAction, { subject: string; title: string; body: string; label: string; small: string; text: string }> = {
  resetPassword: {
    subject: 'Choose a new Web Whimsy password',
    title: 'Choose a new password',
    body: 'Someone asked to set a new password for your Web Whimsy account. If it was you, choose one below. The link works for an hour.',
    label: 'Choose a new password',
    small: 'Didn’t ask for this? Ignore this email: your password stays as it is.',
    text: 'Open this link to choose a new password for your Web Whimsy account (it works for an hour):',
  },
  verifyEmail: {
    subject: 'Confirm your email for Web Whimsy',
    title: 'Confirm your email',
    body: 'Welcome to Web Whimsy! Confirm this is your address, then sign in.',
    label: 'Confirm my email',
    small: 'Didn’t make a Web Whimsy account? Ignore this email: nothing happens.',
    text: 'Open this link to confirm your email for Web Whimsy:',
  },
};

/** Sends the email for this step to `to`. False when Firebase's link had no code (nothing is sent). */
export async function sendAccountMail(to: string, mode: AccountAction, next: string, deps: AccountMailDeps): Promise<boolean> {
  const url = actionUrl(deps.site, await deps.firebaseLink(), mode, next);
  if (!url) return false;
  const w = WORDS[mode];
  await deps.send({
    to,
    from: `Web Whimsy <${deps.from}>`,
    subject: w.subject,
    text: `${w.title}\n\n${w.text}\n${url}\n\n${w.small}`,
    html: letter(deps.site, w.title, `<p style="margin:0 0 24px;font-size:16px;line-height:1.55">${w.body}</p>${button(url.replace(/&/g, '&amp;'), w.label)}`, w.small),
  });
  return true;
}
