import Link from 'next/link';
import Flash from '@/components/Flash';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { listRestricted } from '@/lib/review/admin';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { restoreAction, restrictAction } from '../actions';

export const metadata: Metadata = { title: 'Publishing restrictions', robots: { index: false } };
export const dynamic = 'force-dynamic';

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Who may not publish public themes, and restricting someone by username. (Their private themes are never affected.) */
export default async function Restrictions({ searchParams }: { searchParams: Promise<{ done?: string; problem?: string; username?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const sp = await searchParams;
  const rows = await listRestricted(db(), user.id);
  const name = (sp.username ?? '').trim().toLowerCase();
  const found = name ? await db().get('names', name) : null;
  return (
    <div className="stack" style={{ gap: 22 }}>
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / <Link href="/moderation/themes">Themes</Link> / Publishing restrictions</p>
      <h1 style={{ margin: 0 }}>Publishing restrictions</h1>
      {sp.done && <Flash key={sp.done} param="done">{sp.done}</Flash>}
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      <p className="muted small" style={{ margin: 0 }}>A restriction stops someone submitting new public themes or updates, and stops their waiting submissions being approved. It does not remove their published themes, their private themes, or anything they paid for. Suspending a whole account is a separate step, in the admin dashboard.</p>

      <section className="stack" aria-labelledby="now">
        <h2 id="now">Restricted now ({rows.length})</h2>
        {rows.length === 0 ? <div className="empty">Nobody.</div> : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {rows.map((r) => (
              <li key={r.userId} className="card-surface stack">
                <div><strong>{r.username}</strong> <span className="muted small">· {r.kind}{r.until ? ` until ${day(r.until)}` : ''} · since {day(r.since)}</span></div>
                <div className="small">{r.reason}</div>
                <form action={restoreAction} className="row" style={{ alignItems: 'flex-end' }}>
                  <input type="hidden" name="userId" value={r.userId} /><input type="hidden" name="back" value="/moderation/themes/users" />
                  <div className="field grow"><label htmlFor={`why-${r.userId}`}>Why restore it</label><input id={`why-${r.userId}`} name="reason" required minLength={10} maxLength={500} /></div>
                  <button className="btn secondary small">Restore publishing</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card-surface stack" aria-labelledby="add">
        <h2 id="add" style={{ margin: 0 }}>Restrict someone</h2>
        <form className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field"><label htmlFor="username">Username</label><input id="username" name="username" defaultValue={sp.username ?? ''} /></div>
          <button className="btn secondary small">Find</button>
        </form>
        {name && !found && <p className="small muted">Nobody with that username.</p>}
        {found && (
          <form action={restrictAction} className="stack">
            <input type="hidden" name="userId" value={found.to} /><input type="hidden" name="back" value="/moderation/themes/users" />
            <div className="row">
              <div className="field"><label htmlFor="kind">How long</label><select id="kind" name="kind" defaultValue="temporary"><option value="temporary">For some days</option><option value="indefinite">Until I restore it</option><option value="permanent">Permanently</option></select></div>
              <div className="field"><label htmlFor="days">Days</label><input id="days" name="days" type="number" min={1} max={3650} defaultValue={30} /></div>
            </div>
            <div className="field"><label htmlFor="reason">Internal reason</label><input id="reason" name="reason" required minLength={10} maxLength={500} /></div>
            <label className="check small"><input type="checkbox" name="confirm" required /> <span>Restrict {name}’s public publishing</span></label>
            <div><button className="btn danger small">Restrict publishing</button></div>
          </form>
        )}
      </section>
    </div>
  );
}
