import { newId, type Reads, type Tx } from '../db';
import type { AdminAction, Notice, Privilege } from '../tables';

/** The audit trail, notices to people, and who may publish. Everything here is written inside the change it records. */

/** Appends to the audit trail (never changed or deleted afterwards). Short summaries only: no pictures, secrets or raw answers. */
export function audit(t: Tx, a: Omit<AdminAction, 'id' | 'at'>, at = Date.now()): void {
  t.set('adminActions', { id: `${at.toString().padStart(15, '0')}-${newId()}`, at, ...a, before: a.before.slice(0, 300), after: a.after.slice(0, 300), reason: a.reason.slice(0, 2000), userText: a.userText.slice(0, 2000) });
}

/** Tells someone something about their themes: on their account at once, by email when mail is set up (the worker sends it). */
export function notify(t: Tx, n: Omit<Notice, 'id' | 'at' | 'read' | 'mail'>, email: boolean, at = Date.now()): void {
  t.set('notices', { id: newId(), at, read: false, mail: email ? 'pending' : 'off', ...n });
}

/** The restriction on someone's public publishing that is in force now, if any (a temporary one ends by itself). */
export function activeRestriction(p: Privilege | null, now = Date.now()): Privilege['restriction'] {
  const r = p?.restriction ?? null;
  return r && (r.until === null || r.until > now) ? r : null;
}
export async function restrictionOf(db: Reads, userId: string, now = Date.now()): Promise<Privilege['restriction']> {
  return activeRestriction(await db.get('privileges', userId), now);
}
