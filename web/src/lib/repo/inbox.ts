import type { Db, Reads } from '../db';
import type { InboxCategory, InboxMessage } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { requireModerator } from './accounts';
import { log } from './moderation';
import { dropTask } from './tasks';
import { restrictText } from '../inbox/text';

/**
 * The business inbox, for admins (moderators) only: mail read from Zoho by lib/inbox/sync.ts, VIEWING ONLY. Marking read,
 * archiving, sorting and linking are kept here and never written back to Zoho; "replied" is what an admin says they did
 * in Zoho, never claimed by the site.
 */

export const BOXES: { id: InboxCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All mail' },
  { id: 'support', label: 'Support' },
  { id: 'copyright', label: 'Copyright' },
  { id: 'safety', label: 'Safety' },
  { id: 'billing', label: 'Billing' },
  { id: 'waitlist', label: 'Waitlist' },
  { id: 'other', label: 'Other addresses' },
];
const IDS = BOXES.map((b) => b.id);
const CATEGORIES = IDS.filter((x): x is InboxCategory => x !== 'all');

/** What the list shows of a message: never the text of a restricted one. */
export type InboxRow = Omit<InboxMessage, 'text'> & { preview: string };

export interface InboxView {
  rows: InboxRow[];
  /** Unread, not archived, by box. */
  unread: Record<string, number>;
}

/** Shown at once (newest first); search looks through the newest READ of the box (indexes: firestore.indexes.json). */
const SHOWN = 200;
const READ = 2000;

/** The newest mail in a box (or archived), with a safe-field search (sender, subject, address), and unread counts. */
export async function listInbox(db: Reads, moderatorId: string | null, opts: { box?: string; archived?: boolean; q?: string } = {}): Promise<InboxView> {
  await requireModerator(db, moderatorId);
  const box = IDS.includes(opts.box as never) ? opts.box : 'all';
  const q = (opts.q ?? '').trim().toLowerCase().slice(0, 100);
  const unread: Record<string, number> = { all: 0 };
  for (const m of await db.find('inbox', ['unread', '==', true], { limit: 10_000 })) if (!m.archived) {
    unread.all++;
    unread[m.category] = (unread[m.category] ?? 0) + 1;
  }
  // (one field per search, newest first, so the limit never hides newer mail behind archived mail)
  const found = opts.archived
    ? box === 'all'
      ? await db.find('inbox', ['archived', '==', true], { newest: 'receivedAt', limit: READ })
      : await db.find('inbox', ['shelf', '==', `archived:${box}`], { newest: 'receivedAt', limit: READ })
    : box === 'all'
      ? await db.find('inbox', ['archived', '==', false], { newest: 'receivedAt', limit: READ })
      : await db.find('inbox', ['shelf', '==', box], { newest: 'receivedAt', limit: READ });
  const rows = found
    .filter((m) => (box === 'all' || m.category === box) && m.archived === !!opts.archived)
    .filter((m) => !q || [m.from, m.fromName, m.subject, m.mailbox].some((f) => f.toLowerCase().includes(q)))
    .sort((a, b) => b.receivedAt - a.receivedAt)
    .slice(0, SHOWN)
    .map(({ text, ...m }) => ({ ...m, preview: m.restricted ? '' : text.slice(0, 160).replace(/\s+/g, ' ') }));
  return { rows, unread };
}

/** One message and its conversation (oldest first); opening it marks it read. */
export async function openMessage(db: Db, moderatorId: string, id: string): Promise<{ message: InboxMessage; thread: InboxMessage[] }> {
  await requireModerator(db, moderatorId);
  const message = await db.get('inbox', id);
  if (!message) throw notFound('That message');
  if (message.unread) await db.tx(async (t) => {
    const m = await t.get('inbox', id);
    if (m?.unread) t.set('inbox', { ...m, unread: false });
  });
  const thread = (await db.find('inbox', ['threadId', '==', message.threadId], { limit: 50 })).sort((a, b) => a.receivedAt - b.receivedAt);
  return { message: { ...message, unread: false }, thread };
}

export type InboxChange =
  | { what: 'read' | 'unread' | 'archive' | 'unarchive' }
  | { what: 'category'; category: string }
  | { what: 'link'; kind: string; caseId: string }
  | { what: 'unlink' }
  | { what: 'replied'; note: string };

export async function changeMessage(db: Db, moderatorId: string, id: string, change: InboxChange, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const m = await t.get('inbox', id);
    if (!m) throw notFound('That message');
    let next: InboxMessage = m;
    switch (change.what) {
      case 'read':
      case 'unread':
        next = { ...m, unread: change.what === 'unread' };
        break;
      case 'archive':
      case 'unarchive':
        next = { ...m, archived: change.what === 'archive', shelf: change.what === 'archive' ? `archived:${m.category}` : m.category };
        if (change.what === 'archive') await dropTask(t, { kind: 'email', id }, 'read', now, 'Archived.');
        break;
      case 'category': {
        const c = change.category as InboxCategory;
        if (!CATEGORIES.includes(c)) throw new AppError(400, 'Choose a box.');
        // safety mail stays restricted wherever it is put; mail moved to Safety becomes restricted, its links removed
        const restricted = m.restricted || c === 'safety';
        next = { ...m, category: c, shelf: m.archived ? `archived:${c}` : c, restricted, text: restricted && !m.restricted ? restrictText(m.text) : m.text };
        break;
      }
      case 'link': {
        const kind = change.kind as 'copyright' | 'incident' | 'report';
        const caseId = change.caseId.trim();
        const table = kind === 'copyright' ? 'copyrightCases' : kind === 'incident' ? 'incidents' : kind === 'report' ? 'reports' : null;
        if (!table || !caseId) throw new AppError(400, 'Choose a case to link.');
        if (!(await t.get(table, caseId))) throw notFound('That case');
        next = { ...m, caseRef: { kind, id: caseId } };
        await dropTask(t, { kind: 'email', id }, 'read', now, 'Linked to a case.');
        break;
      }
      case 'unlink':
        next = { ...m, caseRef: null };
        break;
      case 'replied':
        next = { ...m, repliedAt: now, repliedNote: cleanText(change.note, 300), unread: false };
        await dropTask(t, { kind: 'email', id }, 'read', now, 'Replied from Zoho.');
        break;
    }
    t.set('inbox', next);
    if (change.what !== 'read' && change.what !== 'unread') log(t, moderatorId, `inbox: ${change.what}`, null, `${id}${change.what === 'link' ? ` -> ${change.kind} ${change.caseId}` : ''}`, now);
  });
}

/** Mail linked to a case, newest first (for the case's own page). */
export async function mailForCase(db: Reads, moderatorId: string | null, kind: 'copyright' | 'incident' | 'report', caseId: string): Promise<InboxRow[]> {
  await requireModerator(db, moderatorId);
  const all = await db.find('inbox', null, { newest: 'receivedAt', limit: 500 });
  return all.filter((m) => m.caseRef?.kind === kind && m.caseRef.id === caseId).map(({ text, ...m }) => ({ ...m, preview: m.restricted ? '' : text.slice(0, 160) }));
}
