import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { inboxAction } from '@/app/actions';
import { syncHealth } from '@/lib/inbox/sync';
import { BOXES, listInbox, openMessage } from '@/lib/repo/inbox';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import type { InboxMessage } from '@/lib/tables';

export const metadata: Metadata = { title: 'Inbox', robots: { index: false } };
export const dynamic = 'force-dynamic';

const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const ZOHO = 'https://mail.zoho.com/zm/';

/**
 * The business inbox (lib/inbox), VIEWING ONLY: mail is read from Zoho and shown as plain text; replies are written in
 * Zoho. Nothing from an email is ever rendered as HTML, loaded, or made clickable.
 */
export default async function Inbox({ searchParams }: { searchParams: Promise<{ box?: string; id?: string; q?: string; archived?: string; problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const sp = await searchParams;
  const box = sp.box ?? 'all';
  const archived = sp.archived === '1';
  const view = await listInbox(db(), user.id, { box, archived, q: sp.q });
  const open = sp.id ? await openMessage(db(), user.id, sp.id).catch(() => null) : null;
  const health = await syncHealth(db());
  const here = (more: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ box, q: sp.q, archived: archived ? '1' : undefined, ...more }).filter((e): e is [string, string] => !!e[1]));
    return `/moderation/inbox${q.size ? `?${q}` : ''}`;
  };
  const back = here({ id: sp.id });

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Inbox</h1>
        <div className="row">
          <Link className="btn secondary small" href="/moderation">Moderation</Link>
          <a className="btn secondary small" href={ZOHO} target="_blank" rel="noreferrer noopener">Open Zoho to reply</a>
        </div>
      </div>
      <p className="muted small" style={{ margin: 0 }}>Read only: mail is copied from Zoho every few minutes and shown as plain text (no pictures, no attachments, no links to click). Reply in Zoho; marking read, archiving and sorting here do not change Zoho.</p>
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      {health.length === 0 ? (
        <div className="alert info">Reading mail is not set up yet: see docs/owner-actions-admin-email.md. Until then, read mail in Zoho.</div>
      ) : (
        [...health.filter((h) => h.since !== null).slice(0, 1).map((h) => (
          <p key="since" className="muted small" style={{ margin: 0 }}>Mail from before {when(h.since!).slice(0, 10)} was not copied here: it is in Zoho only.</p>
        )), ...health.filter((h) => !h.ok || h.stale || h.behind).map((h) => (
          <div key={h.id} className="alert error" role="alert">
            {!h.ok ? `Reading ${h.id} has failed ${h.failures} time(s): ${h.error}` : h.behind ? `Still catching up on ${h.id} (more mail than one pass reads).` : `Nothing read from ${h.id} for over an hour${h.lastOkAt ? ` (last: ${when(h.lastOkAt)})` : ''}.`} Mail is safe in Zoho meanwhile.
          </div>
        ))]
      )}

      <div className="two-col" style={{ alignItems: 'start' }}>
        <nav className="stack" aria-label="Mailboxes" style={{ gap: 6 }}>
          {BOXES.map((b) => (
            <Link key={b.id} href={here({ box: b.id, id: undefined })} className={`btn small ${b.id === box ? '' : 'secondary'}`} aria-current={b.id === box ? 'page' : undefined}>
              {b.label}{view.unread[b.id] ? ` (${view.unread[b.id]})` : ''}
            </Link>
          ))}
          <Link className="small" href={here({ archived: archived ? undefined : '1', id: undefined })}>{archived ? 'Back to the inbox' : 'Archived mail'}</Link>
          <form className="row" action="/moderation/inbox">
            <input type="hidden" name="box" value={box} />
            <input name="q" defaultValue={sp.q ?? ''} placeholder="Sender, subject, address" aria-label="Search" maxLength={100} />
            <button className="btn small secondary">Search</button>
          </form>
        </nav>

        <div className="stack">
          {open && <Message m={open.message} thread={open.thread} back={back} />}
          {view.rows.length === 0 ? <div className="empty">No mail here.</div> : (
            <ul className="stack" style={{ listStyle: 'none', padding: 0, gap: 6 }}>
              {view.rows.map((m) => (
                <li key={m.id} className="card-surface" style={{ padding: '10px 14px', borderLeft: m.unread ? '4px solid var(--accent, #7c5cff)' : undefined }}>
                  <Link href={here({ id: m.id })} style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
                    <div className="spread">
                      <strong style={{ fontWeight: m.unread ? 700 : 500 }}>{m.subject || '(no subject)'}</strong>
                      <span className="muted small">{when(m.receivedAt)}</span>
                    </div>
                    <div className="muted small">
                      {m.fromName ? `${m.fromName} · ` : ''}{m.from} → {m.mailbox || 'an address not set up here'}
                      {m.restricted ? ' · restricted' : ''}{m.hasAttachments ? ' · has attachments (not shown)' : ''}{m.caseRef ? ` · linked to a ${m.caseRef.kind}` : ''}{m.repliedAt ? ' · replied' : ''}
                    </div>
                    {m.preview && <div className="small" style={{ opacity: 0.8 }}>{m.preview}</div>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Message({ m, thread, back }: { m: InboxMessage; thread: InboxMessage[]; back: string }) {
  const act = (what: string, label: string, extra?: React.ReactNode) => (
    <form action={inboxAction} className="row">
      <input type="hidden" name="id" value={m.id} />
      <input type="hidden" name="what" value={what} />
      <input type="hidden" name="back" value={back} />
      {extra}
      <button className="btn small secondary">{label}</button>
    </form>
  );
  const others = thread.filter((x) => x.id !== m.id);
  return (
    <article className="card-surface stack" aria-labelledby="msg-subject">
      <h2 id="msg-subject" style={{ margin: 0 }}>{m.subject || '(no subject)'}</h2>
      <dl className="facts">
        <dt>From</dt><dd>{m.fromName ? `${m.fromName} ` : ''}&lt;{m.from}&gt;{m.replyTo && m.replyTo !== m.from ? ` (replies go to ${m.replyTo})` : ''}</dd>
        <dt>To</dt><dd>{m.mailbox || 'an address not set up here'}{m.to.length ? ` · To: ${m.to.join(', ')}` : ''}{m.cc.length ? ` · Cc: ${m.cc.join(', ')}` : ''}</dd>
        <dt>Received</dt><dd>{when(m.receivedAt)}</dd>
        {m.hasAttachments && <><dt>Attachments</dt><dd>Not copied here and never opened. Look in Zoho only if it is safe to (never for safety mail).</dd></>}
        {m.caseRef && <><dt>Case</dt><dd>{m.caseRef.kind} {m.caseRef.id.slice(0, 8)}</dd></>}
        {m.repliedAt && <><dt>Replied</dt><dd>{new Date(m.repliedAt).toISOString().slice(0, 16)} UTC{m.repliedNote ? ` · ${m.repliedNote}` : ''} (as marked here)</dd></>}
      </dl>
      {m.restricted ? (
        <details>
          <summary className="small">Restricted (safety): show the written details</summary>
          <p className="muted small">Links and attachments have been removed. Do not forward this message or open anything from it; follow the child safety steps (Moderation, Child safety incidents).</p>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{m.text}</pre>
        </details>
      ) : (
        <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{m.text || '(no text)'}</pre>
      )}
      <p className="muted small" style={{ margin: 0 }}>To reply: open Zoho, search for “{m.subject.slice(0, 60)}” from {m.from}, reply there, then mark it replied here.</p>
      <div className="row">
        {act('unread', 'Mark unread')}
        {act(m.archived ? 'unarchive' : 'archive', m.archived ? 'Back to the inbox' : 'Archive')}
        {act('replied', 'Replied in Zoho', <input name="note" placeholder="When, or a reference (optional)" aria-label="Reply note" maxLength={300} />)}
        {act('category', 'Move', (
          <select name="category" aria-label="Box" defaultValue={m.category}>
            {BOXES.filter((b) => b.id !== 'all').map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        ))}
        {m.caseRef ? act('unlink', 'Unlink the case') : act('link', 'Link', (
          <>
            <select name="kind" aria-label="Case type" defaultValue="copyright">
              <option value="copyright">Copyright case</option>
              <option value="incident">Child safety incident</option>
              <option value="report">Report</option>
            </select>
            <input name="caseId" placeholder="Case id" aria-label="Case id" required maxLength={100} />
          </>
        ))}
      </div>
      {others.length > 0 && (
        <details>
          <summary className="small">The conversation ({others.length} more)</summary>
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {others.map((x) => (
              <li key={x.id} className="small"><strong>{when(x.receivedAt)}</strong> {x.from}: {x.subject}{x.restricted ? ' (restricted)' : ''}</li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
