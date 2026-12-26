/**
 * Feedback and bug reports (the /feedback page, linked from the website's footer and the extension's Settings): a
 * short form that is mailed to us. For now it goes to the "hello" address (owner, 2026-12-26); an address of its own
 * may come later. Nothing is stored on the website: the message is the email.
 */
import type { MailMessage } from './mail';
import { AppError } from './validation';

export const FEEDBACK_KINDS = [
  ['ai', 'The AI did something wrong'],
  ['extension', 'The extension is not working right'],
  ['website', 'Something on this website'],
  ['idea', 'An idea or a wish'],
  ['other', 'Something else'],
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number][0];

export const FEEDBACK = { min: 10, max: 4000, short: 200 };

export interface Feedback {
  kind: FeedbackKind;
  /** What happened, in their words. */
  what: string;
  /** What they expected instead (optional). */
  expected: string;
  /** The website it happened on (optional). */
  where: string;
  /** Does it happen every time? */
  often: string;
  /** Where to answer, if they want an answer (optional). */
  email: string;
  /** The extension's version, when the form was opened from the extension. */
  version: string;
  /** Their browser, as it names itself. */
  browser: string;
  /** Their Web Whimsy username, when they were signed in on the website. */
  username: string;
}

const line = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const block = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max) : '');

/** What the form sent, checked and trimmed. */
export function readFeedback(input: Record<string, unknown>): Feedback {
  const kind = FEEDBACK_KINDS.find(([id]) => id === input.kind)?.[0];
  if (!kind) throw new AppError(400, 'Choose what this is about.', 'kind');
  const what = block(input.what, FEEDBACK.max);
  if (what.length < FEEDBACK.min) throw new AppError(400, 'Tell us a little more about what happened.', 'what');
  const email = line(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(400, 'That email address does not look right. Leave it empty if you do not want an answer.', 'email');
  return {
    kind,
    what,
    expected: block(input.expected, FEEDBACK.max),
    where: line(input.where, FEEDBACK.short),
    often: ['every', 'sometimes', 'once'].includes(String(input.often)) ? String(input.often) : '',
    email,
    version: line(input.version, 30).replace(/[^\w.+-]/g, ''),
    browser: line(input.browser, 300),
    username: line(input.username, 60),
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const OFTEN: Record<string, string> = { every: 'Every time', sometimes: 'Sometimes', once: 'Once so far' };

/** The email we get: plain, with everything they wrote as text (never as markup). */
export function feedbackMail(f: Feedback, to: string, from: string): MailMessage {
  const about = FEEDBACK_KINDS.find(([id]) => id === f.kind)![1];
  const rows: [string, string][] = [
    ['About', about],
    ['Website', f.where],
    ['How often', OFTEN[f.often] ?? ''],
    ['What happened', f.what],
    ['What they expected', f.expected],
    ['Answer to', f.email || '(no answer asked for)'],
    ['Signed in as', f.username ? `@${f.username}` : ''],
    ['Extension version', f.version],
    ['Browser', f.browser],
  ].filter(([, v]) => v) as [string, string][];
  const subject = `Feedback: ${about}${f.where ? ` (${f.where.slice(0, 60)})` : ''}`;
  return {
    to,
    from,
    subject,
    text: rows.map(([k, v]) => `${k}:\n${v}`).join('\n\n'),
    html: `<h2>${escapeHtml(subject)}</h2>${rows.map(([k, v]) => `<p><strong>${escapeHtml(k)}</strong><br>${escapeHtml(v).replace(/\n/g, '<br>')}</p>`).join('')}`,
  };
}
