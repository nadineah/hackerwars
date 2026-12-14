import type { Contact } from '../../../../server/src/core/contact';
import type { Db } from '../db';
import type { CopyrightCase, InboxCategory, InboxMessage, InboxSync } from '../tables';
import { addTask, TARGET } from '../repo/tasks';
import type { MailProvider, MailSummary } from './provider';
import { messageIds, oneLine, parseAddresses, safeText } from './text';

/**
 * Reads new mail from the provider into the inbox table, READ ONLY (the owner replies in Zoho, where every message stays).
 *  - Newest first, page by page, back to a little before the newest already kept (an overlap). Pages overlap too, and a
 *    pass that cannot read everything carries on next time from a little before where it stopped (`resume`): mail moved
 *    or deleted in Zoho meanwhile shifts the pages, and the overlaps absorb that. The checkpoint moves only once the old
 *    one was reached, and never past a message that could not be read (it is tried again). Once a day the last few days
 *    are read again in full, as a check. Everything read twice is recognised and kept once.
 *  - The first pass reads back `backfillDays` (older mail stays in Zoho only, and the page says from when).
 *  - A message is kept once: by the provider's id, and by its Message-ID at the same business address.
 *  - Sorted by the business address it came to (Delivered-To, else To and CC), against the configured ones.
 *  - Safety mail is restricted (written details only, links removed); the owner is alerted with no content, and an
 *    alert that could not be sent is tried again on the next pass.
 *  - Failures are counted per account; after a few the owner is alerted (again at most every few hours, counted from an
 *    alert that was actually sent). Two passes never read one account at once (a lease).
 */

const PAGE = 50;
/** Pages overlap by this many messages; a pass carried on next time starts a page earlier. */
const PAGE_OVERLAP = 10;
const MAX_PAGES = 10;
const OVERLAP = 15 * 60_000;
const DAY = 86_400_000;
const RECHECK_DAYS = 3;
const LEASE = 10 * 60_000;
export const BACKFILL_DAYS = 30;
export const ALERT_AFTER = 3;
const ALERT_AGAIN = 6 * 3600_000;

export type Mailboxes = Map<string, InboxCategory>;
const CATEGORIES: InboxCategory[] = ['support', 'copyright', 'safety', 'billing', 'waitlist', 'other'];
type Alert = (subject: string, text: string) => Promise<void>;

/** The business addresses and what each is for: the contact ones, and any more set in config/inbox. */
export function mailboxesFrom(contact: Contact, extra: { address: string; category: string }[] = []): Mailboxes {
  const m: Mailboxes = new Map();
  const add = (a: string, c: InboxCategory) => {
    const k = a.trim().toLowerCase();
    // (one address for two things, as abuse@ for safety and copyright by default: safety wins, it is restricted)
    if (k && m.get(k) !== 'safety') m.set(k, c);
  };
  for (const e of extra) if (CATEGORIES.includes(e.category as InboxCategory)) add(e.address, e.category as InboxCategory);
  add(contact.support, 'support');
  add(contact.waitlist, 'waitlist');
  add(contact.copyright, 'copyright');
  add(contact.safety, 'safety');
  return m;
}

const RANK: InboxCategory[] = ['safety', 'copyright', 'billing', 'support', 'waitlist', 'other'];

/** Which business address a message came to, and what for (none: '' and other). */
export function classify(boxes: Mailboxes, to: string[], cc: string[], deliveredTo: string): { mailbox: string; category: InboxCategory } {
  const delivered = parseAddresses(deliveredTo).map((a) => a.address);
  const candidates = (delivered.length ? delivered : [...to, ...cc]).filter((a) => boxes.has(a));
  if (!candidates.length) return { mailbox: '', category: 'other' };
  const best = candidates.sort((a, b) => RANK.indexOf(boxes.get(a)!) - RANK.indexOf(boxes.get(b)!))[0];
  return { mailbox: best, category: boxes.get(best)! };
}

export interface SyncResult {
  added: number;
  accounts: { id: string; ok: boolean; added: number; error?: string; caughtUp?: boolean; skipped?: boolean }[];
}

/** What is kept and shown of an error: the message only, without anything that looks like a credential. */
const redact = (e: unknown) =>
  String(e instanceof Error ? e.message : e)
    .replace(/(token|secret|code|password|authorization)["']?\s*[:=]\s*["']?[^&\s"',}]+/gi, '$1=…')
    .replace(/Zoho-oauthtoken\s+\S+/gi, 'Zoho-oauthtoken …')
    .slice(0, 300);

export async function syncInbox(db: Db, provider: MailProvider, boxes: Mailboxes, opts: { now?: number; alert?: Alert; backfillDays?: number } = {}): Promise<SyncResult> {
  const now = opts.now ?? Date.now();
  const out: SyncResult = { added: 0, accounts: [] };
  let accounts;
  try {
    accounts = await provider.accounts();
  } catch (e) {
    await failed(db, `${provider.name}:accounts`, provider.name, redact(e), now, opts.alert);
    out.accounts.push({ id: 'accounts', ok: false, added: 0, error: redact(e) });
    return out;
  }
  await finish(db, `${provider.name}:accounts`, provider.name, now, {});
  // copyright cases, to link mail from a claimant or a maker to its case (read once a pass)
  const cases = (await db.find('copyrightCases', null, { newest: 'updatedAt', limit: 500 })).filter((c) => !['restored', 'settled', 'withdrawn', 'dismissed'].includes(c.status));
  for (const account of accounts) {
    const id = `${provider.name}:${account.id}`;
    const token = await lease(db, id, provider.name, now);
    if (!token) {
      out.accounts.push({ id: account.id, ok: true, added: 0, skipped: true });
      continue;
    }
    try {
      const r = await syncAccount(db, provider, account.id, boxes, cases, now, opts.backfillDays ?? BACKFILL_DAYS, token);
      out.added += r.added;
      if (r.unreadable) {
        await failed(db, id, provider.name, `${r.unreadable} message(s) could not be read; they are tried again next time${r.error ? ` (${r.error})` : ''}`, now, opts.alert, token);
        out.accounts.push({ id: account.id, ok: false, added: r.added, caughtUp: r.caughtUp, error: r.error });
      } else out.accounts.push({ id: account.id, ok: true, added: r.added, caughtUp: r.caughtUp });
    } catch (e) {
      await failed(db, id, provider.name, redact(e), now, opts.alert, token);
      out.accounts.push({ id: account.id, ok: false, added: 0, error: redact(e) });
    }
  }
  await sendSafetyAlerts(db, now, opts.alert);
  return out;
}

const blankSync = (id: string, provider: string, now: number): InboxSync => ({ id, provider, newestAt: 0, lastOkAt: null, lastTryAt: now, failures: 0, error: '', alertedAt: null, resume: null, leaseUntil: null });

/** Holds an account for this pass (its token); null when another pass holds it. */
async function lease(db: Db, id: string, provider: string, now: number): Promise<string | null> {
  return db.tx(async (t) => {
    const was = (await t.get('inboxSync', id)) ?? blankSync(id, provider, now);
    if (was.leaseUntil && was.leaseUntil > now) return null;
    const token = crypto.randomUUID();
    t.set('inboxSync', { ...was, leaseUntil: now + LEASE, leaseToken: token });
    return token;
  });
}

/** Keeps holding the account while a pass runs (time counted from the pass's start); throws if another pass took it. */
async function renew(db: Db, id: string, token: string, until: number): Promise<void> {
  await db.tx(async (t) => {
    const was = await t.get('inboxSync', id);
    if (!was || was.leaseToken !== token) throw new Error('another pass took over this account');
    t.set('inboxSync', { ...was, leaseUntil: until });
  });
}

/** Lets go of an account only when this pass still holds it. */
const release = (was: InboxSync, token?: string): Partial<InboxSync> => (!token || was.leaseToken === token ? { leaseUntil: null, leaseToken: '' } : {});

async function failed(db: Db, id: string, provider: string, error: string, now: number, alert?: Alert, token?: string): Promise<void> {
  const st = await db.tx(async (t) => {
    const was = (await t.get('inboxSync', id)) ?? blankSync(id, provider, now);
    if (token && was.leaseToken !== token) return null;
    const next: InboxSync = { ...was, lastTryAt: now, failures: was.failures + 1, error, ...release(was, token) };
    t.set('inboxSync', next);
    return next;
  });
  if (!st || !alert || st.failures < ALERT_AFTER || (st.alertedAt !== null && now - st.alertedAt <= ALERT_AGAIN)) return;
  // (no mail content, no secrets: what failed, since when; the mail itself is safe in Zoho)
  try {
    await alert('Web Whimsy: reading the business inbox is failing', `Reading mail from ${provider} has failed ${st.failures} times in a row (last: ${new Date(now).toISOString()}).\n\nError: ${st.error}\n\nMail still arrives in Zoho: read it there meanwhile. Moderation, Inbox shows the state.`);
  } catch {
    return; // (not sent: tried again on the next failure)
  }
  await db.tx(async (t) => {
    const was = await t.get('inboxSync', id);
    if (was) t.set('inboxSync', { ...was, alertedAt: now });
  });
}

async function finish(db: Db, id: string, provider: string, now: number, patch: Partial<InboxSync>, token?: string): Promise<void> {
  await db.tx(async (t) => {
    const was = (await t.get('inboxSync', id)) ?? blankSync(id, provider, now);
    // (a pass that lost the account to another never writes over its progress)
    if (token && was.leaseToken !== token) return;
    t.set('inboxSync', { ...was, ...patch, lastTryAt: now, lastOkAt: now, failures: 0, error: '', alertedAt: null, ...release(was, token) });
  });
}

async function syncAccount(db: Db, provider: MailProvider, accountId: string, boxes: Mailboxes, cases: CopyrightCase[], now: number, backfillDays: number, token: string): Promise<{ added: number; caughtUp: boolean; unreadable: number; error?: string }> {
  const id = `${provider.name}:${accountId}`;
  const began = Date.now();
  const st = (await db.get('inboxSync', id)) ?? blankSync(id, provider.name, now);
  const since = st.since ?? now - backfillDays * DAY;
  const recheck = st.newestAt > 0 && (st.checkedAt === undefined || now - st.checkedAt > DAY);
  let floor = st.newestAt > 0 ? st.newestAt - OVERLAP : since;
  if (recheck) floor = Math.min(floor, now - RECHECK_DAYS * DAY);
  // a message that could not be read before: every pass reads back to it until it has been
  if (st.retryFrom != null) floor = Math.min(floor, st.retryFrom);
  floor = Math.max(since, floor);
  let start = st.resume ? Math.max(0, st.resume.start - PAGE) : 0;
  let newest = Math.max(st.resume?.newest ?? 0, st.newestAt);
  let added = 0;
  let caughtUp = false;
  let oldestFailed: number | null = null;
  let error: string | undefined;
  let tried = 0;
  const tryKeep = async (m: MailSummary): Promise<boolean> => {
    // (a long pass keeps holding the account; if another pass took it meanwhile, this one stops here)
    if (++tried % 10 === 0) await renew(db, id, token, now + (Date.now() - began) + LEASE);
    try {
      if (await keep(db, provider, m, boxes, cases, now)) added++;
      return true;
    } catch (e) {
      // (one message that cannot be read does not stop the others; it is remembered, and read again next time)
      oldestFailed = Math.min(oldestFailed ?? Infinity, m.receivedAt);
      error = redact(e);
      return false;
    }
  };
  // catching up on a backlog: the newest mail is read first all the same (safety mail must not wait behind it). This
  // does not move the checkpoint: what lies between is read once the backlog is done.
  if (st.resume) for (const m of await provider.list(accountId, { start: 0, limit: PAGE })) if (m.receivedAt >= floor) await tryKeep(m);
  for (let pages = 0; pages < MAX_PAGES && !caughtUp; pages++) {
    const page = await provider.list(accountId, { start, limit: PAGE });
    for (const m of page) {
      if (m.receivedAt < floor) {
        caughtUp = true;
        break;
      }
      if (await tryKeep(m)) newest = Math.max(newest, m.receivedAt);
    }
    if (page.length < PAGE) caughtUp = true;
    start += PAGE - PAGE_OVERLAP;
  }
  // A run reads from the newest down to the floor, in one pass or carried over several (`resume`); the floor reaches the
  // oldest earlier failure, so once a run is complete every earlier failure was read again, and only what failed during
  // this run is left to retry. Until then the older failures are kept (they hold the floor down).
  const failedAt = oldestFailed as number | null;
  const least = (...xs: (number | null | undefined)[]) => xs.filter((x): x is number => x != null).reduce<number | null>((a, b) => (a === null ? b : Math.min(a, b)), null);
  const failedThisRun = least(st.resume?.failed, failedAt);
  const patch: Partial<InboxSync> = caughtUp
    ? { newestAt: newest, resume: null, since, retryFrom: failedThisRun, ...(recheck || st.checkedAt === undefined ? { checkedAt: now } : {}) }
    : { resume: { start, newest, failed: failedThisRun }, since, retryFrom: least(st.retryFrom, failedAt) };
  const unreadable = failedAt === null ? 0 : 1;
  if (unreadable) {
    await db.tx(async (t) => {
      const was = await t.get('inboxSync', id);
      // (a pass that lost the account to another never writes over its progress)
      if (was && was.leaseToken === token) t.set('inboxSync', { ...was, ...patch });
    });
  } else await finish(db, id, provider.name, now, patch, token);
  return { added, caughtUp, unreadable, error };
}

/** Keeps one message, once. True when it was new. */
async function keep(db: Db, provider: MailProvider, m: MailSummary, boxes: Mailboxes, cases: CopyrightCase[], now: number): Promise<boolean> {
  const id = `${provider.name}:${m.accountId}:${m.messageId}`.slice(0, 400);
  if (await db.get('inbox', id)) return false;
  const d = await provider.detail(m);
  const h = d.headers;
  const headerId = messageIds(h['message-id'])[0] ?? '';
  const to = m.to.map((a) => a.toLowerCase());
  const cc = m.cc.map((a) => a.toLowerCase());
  const { mailbox, category } = classify(boxes, to, cc, h['delivered-to'] ?? '');
  // to none of our addresses, with nothing saying where it was delivered: it may have been a BCC to the safety address,
  // so it is restricted too (shown with its links removed, behind a click), never shown as ordinary mail by mistake
  const restricted = category === 'safety' || (!mailbox && !h['delivered-to']);
  const refs = [...messageIds(h['in-reply-to']), ...messageIds(h['references'])];
  const from = m.from.toLowerCase();
  const linked = category === 'copyright' || category === 'support' ? cases.find((c) => c.claim.email.toLowerCase() === from || c.counter?.email.toLowerCase() === from) : undefined;
  return db.tx(async (t) => {
    if (await t.get('inbox', id)) return false;
    // the same message at the same business address (copied into two accounts, or sent twice): kept once
    const same = headerId ? await t.find('inbox', ['headerId', '==', headerId]) : [];
    if (same.some((x) => x.mailbox === mailbox)) return false;
    let threadId = id;
    for (const r of refs.slice(-5)) {
      const earlier = (await t.find('inbox', ['headerId', '==', r], { limit: 1 }))[0];
      if (earlier) {
        threadId = earlier.threadId;
        break;
      }
    }
    const msg: InboxMessage = {
      id, provider: provider.name, accountId: m.accountId, folderId: m.folderId, messageId: m.messageId, headerId, references: refs.slice(-20), threadId,
      mailbox, category, autoCategory: category,
      from: from.slice(0, 254), fromName: oneLine(m.fromName, 100), replyTo: parseAddresses(h['reply-to'] ?? '')[0]?.address ?? '',
      to: to.slice(0, 20), cc: cc.slice(0, 20), subject: oneLine(m.subject, 300), receivedAt: m.receivedAt,
      text: safeText(d.body, { restricted }), hasAttachments: m.hasAttachments, restricted,
      unread: true, archived: false, shelf: category, alertPending: category === 'safety', repliedAt: null, repliedNote: '',
      caseRef: linked ? { kind: 'copyright', id: linked.id } : null, syncedAt: now,
    };
    t.set('inbox', msg);
    // copyright and safety mail is something to act on: a task (never a finding; a person reads it and decides)
    if (category === 'copyright' && !linked)
      await addTask(t, { source: { kind: 'email', id }, kind: 'read', title: `New copyright email: “${msg.subject || '(no subject)'}”`, text: 'Read it in the Inbox. If it is a notice, open a case from it (Copyright cases → A copyright notice came by email); if it is not, archive it.', dueAt: now + TARGET.review }, now);
    if (category === 'safety')
      await addTask(t, { source: { kind: 'email', id }, kind: 'read', title: 'New email to the safety address', text: 'Read its written details in the Inbox (restricted). If it reports a theme, open that theme in Child safety incidents. Never forward it or open attachments.', priority: 'urgent', dueAt: now + TARGET.urgent }, now);
    return true;
  });
}

/** Alerts the owner of new safety mail (with no content), and marks them alerted only once the alert went. */
async function sendSafetyAlerts(db: Db, now: number, alert?: Alert): Promise<void> {
  if (!alert) return;
  const pending = await db.find('inbox', ['alertPending', '==', true], { limit: 100 });
  if (!pending.length) return;
  try {
    await alert('Web Whimsy: new email to the safety address', `${pending.length} new message${pending.length === 1 ? '' : 's'} arrived at the safety address. Read ${pending.length === 1 ? 'it' : 'them'} in the admin Inbox (Safety). This alert holds no content.`);
  } catch {
    return; // (tried again on the next pass; the urgent task is on the list meanwhile)
  }
  for (const p of pending) await db.tx(async (t) => {
    const m = await t.get('inbox', p.id);
    if (m?.alertPending) t.set('inbox', { ...m, alertPending: false });
  });
  void now;
}

/** How each mailbox account's reading is going, for the Inbox page. */
export async function syncHealth(db: Db, now = Date.now()): Promise<{ id: string; ok: boolean; lastOkAt: number | null; failures: number; error: string; behind: boolean; stale: boolean; since: number | null }[]> {
  const all = await db.find('inboxSync', null, { limit: 50 });
  return all.map((s) => ({ id: s.id, ok: s.failures === 0, lastOkAt: s.lastOkAt, failures: s.failures, error: s.error, behind: s.resume !== null, stale: s.lastOkAt === null || now - s.lastOkAt > 3600_000, since: s.since ?? null }));
}
