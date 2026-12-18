import Link from 'next/link';
import { DEFAULT_TIME_ZONE } from '@/lib/business-days';
import { copyrightCaseAction, copyrightFromEmailAction, counterFromEmailAction, taskDoneAction } from '@/app/actions';
import type { CopyrightCase, Task } from '@/lib/tables';

const when = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
// (dates where the deadlines are counted: the DMCA time zone, lib/business-days.ts; not UTC, where a day can end hours early)
const ZONE = process.env.DMCA_TIME_ZONE || DEFAULT_TIME_ZONE;
const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: ZONE });

const STATUS: Record<CopyrightCase['status'], string> = {
  notice: 'New notice: check it is complete enough',
  needs_info: 'Waiting for the claimant to complete the notice',
  taken_down: 'Taken down: the maker may send a counter-notice',
  counter_received: 'Counter-notice received: check it is complete enough',
  counter_valid: 'Counter-notice accepted: put back in the window unless the claimant goes to court',
  court_hold: 'The claimant went to court: stays down (legal review)',
  decision: 'Not put back automatically (late or missed): decide with counsel',
  kept_down: 'Kept down by a recorded decision (it holds the theme)',
  settled: 'Settled: no longer holds the theme',
  restored: 'Put back after a counter-notice',
  withdrawn: 'Notice withdrawn',
  dismissed: 'Notice not acted on',
};

/** The owner's to-do list: emails to send from Zoho, things to check and decide. */
export function TasksSection({ tasks, now }: { tasks: Task[]; now: number }) {
  return (
    <section className="stack" aria-labelledby="tasks" id="tasks">
      <h2 id="tasks">To do <span className="muted small">({tasks.length}{tasks.some((t) => t.dueAt < now) ? `, ${tasks.filter((t) => t.dueAt < now).length} late` : ''})</span></h2>
      {tasks.length === 0 ? <div className="empty">Nothing to do.</div> : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
          {tasks.map((t) => (
            <li key={t.id} className={`card-surface stack${t.priority === 'urgent' ? ' urgent' : ''}`}>
              <div className="spread">
                <div>
                  <strong>{t.priority === 'urgent' ? 'Urgent: ' : ''}{t.title}</strong>
                  <div className="muted small">{t.dueAt < now ? 'Late: ' : 'Do by '}{when(t.dueAt)} (our own target, not a legal deadline)</div>
                </div>
              </div>
              {t.to && <div className="small">To: <a href={`mailto:${t.to}`}>{t.to}</a> (send from Zoho; it is marked sent only when you say so)</div>}
              {t.text && <details className="source"><summary>{t.to ? 'The email to send' : 'What to do'}</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{t.text}</pre></details>}
              <form action={taskDoneAction} className="row">
                <input type="hidden" name="taskId" value={t.id} />
                <input name="note" placeholder={t.to ? 'When it was sent, or its reference (optional)' : 'Note (optional)'} aria-label="Note" maxLength={300} />
                <button className="btn small">{t.to ? 'Sent from Zoho' : 'Done'}</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Copyright (DMCA) cases, with what can be done at each step. */
export function CopyrightSection({ cases }: { cases: (CopyrightCase & { title: string; maker: string; missing: string[] })[] }) {
  const act = (c: CopyrightCase, what: string, label: string, danger = false, note = false) => (
    <form action={copyrightCaseAction} className="row">
      <input type="hidden" name="caseId" value={c.id} />
      <input type="hidden" name="what" value={what} />
      {note && <input name="note" placeholder="Note (kept in the audit log)" aria-label="Note" maxLength={300} required />}
      <button className={`btn small${danger ? ' danger' : ' secondary'}`}>{label}</button>
    </form>
  );
  return (
    <section className="stack" aria-labelledby="copyright" id="copyright">
      <h2 id="copyright">Copyright cases</h2>
      <p className="muted small" style={{ margin: 0 }}>A notice is an allegation: you check that it is complete enough to act on, not who is right. Dates come from when things were received.</p>
      {cases.length === 0 ? <div className="empty">No open copyright cases.</div> : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
          {cases.map((c) => (
            <li key={c.id} className="card-surface stack">
              <div><strong>{c.title}</strong> <span className="muted small">by {c.maker} · notice {when(c.noticeAt)} ({c.source === 'email' ? 'by email' : 'by the form'})</span></div>
              <div className="badge">{STATUS[c.status]}{c.status === 'counter_valid' ? (c.forwardedAt ? ` (sent on ${when(c.forwardedAt)})` : ' (not sent on yet: see To do)') : ''}</div>
              <dl className="facts">
                <dt>Claimant</dt><dd>{c.claim.name} · <a href={`mailto:${c.claim.email}`}>{c.claim.email}</a>{c.claim.contact ? ` · ${c.claim.contact}` : ''}</dd>
                <dt>Their work</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{c.claim.work}</dd>
                {c.noticeChecks && <><dt>In the email</dt><dd>Where used: {c.noticeChecks.location || '(not given)'} · good-faith statement: {c.noticeChecks.goodFaith ? 'yes' : 'no'} · accuracy, under penalty of perjury: {c.noticeChecks.perjury ? 'yes' : 'no'} · signed: {c.noticeChecks.signature || '(no)'} · original: {c.noticeChecks.reference}</dd></>}
                {c.missing.length > 0 && <><dt>Missing</dt><dd>{c.missing.join(', ')}</dd></>}
                {c.counter && <><dt>Counter-notice</dt><dd>{c.counter.name}, received {when(c.counter.receivedAt)} ({c.counter.source})</dd></>}
                {c.restoreEarliest && c.restoreLatest && <><dt>Put back</dt><dd>between {day(c.restoreEarliest)} and {day(c.restoreLatest)}{c.forwardedAt ? '' : ' (only if the counter-notice is sent on before then)'}</dd></>}
              </dl>
              <div className="row">
                {(c.status === 'notice' || c.status === 'needs_info') && c.missing.length === 0 && act(c, 'takedown', 'Complete: confirm takedown', true)}
                {c.status === 'notice' && act(c, 'ask', 'Missing something: ask the claimant')}
                {(c.status === 'notice' || c.status === 'needs_info') && act(c, 'dismiss', 'Not a valid notice: restore', false, true)}
                {c.status === 'counter_received' && act(c, 'accept', 'Counter-notice complete: send it on', true)}
                {c.status === 'counter_received' && act(c, 'return', 'Counter-notice incomplete: return it', false, true)}
                {(c.status === 'counter_received' || c.status === 'counter_valid') && act(c, 'court', 'Claimant went to court', false, true)}
                {['notice', 'needs_info', 'taken_down', 'counter_received', 'counter_valid', 'decision'].includes(c.status) && act(c, 'withdraw', 'Claimant withdrew')}
                {['court_hold', 'counter_valid', 'decision', 'kept_down'].includes(c.status) && act(c, 'restore', 'Decided (with counsel): put back', false, true)}
                {['court_hold', 'counter_valid', 'decision'].includes(c.status) && act(c, 'keep_down', 'Decided (with counsel): keep down', true, true)}
                <Link className="btn secondary small" href={`/moderation?theme=${encodeURIComponent(c.themeId)}#copyright`}>Theme id: {c.themeId.slice(0, 8)}</Link>
              </div>
              {(c.status === 'notice' || c.status === 'needs_info') && (
                <details>
                  <summary className="small">The claimant sent what was missing (or correct what was entered)</summary>
                  <form action={copyrightCaseAction} className="stack">
                    <input type="hidden" name="caseId" value={c.id} />
                    <input type="hidden" name="what" value="update" />
                    <p className="muted small" style={{ margin: 0 }}>Only what you fill in changes; ticks are added, never removed.</p>
                    <textarea name="work" placeholder="Their work" aria-label="Their work" />
                    <textarea name="location" placeholder="Where in the theme it is used" aria-label="Where it is used" />
                    <input name="email" placeholder="Claimant's email" aria-label="Claimant's email" />
                    <input name="contact" placeholder="Address, phone" aria-label="Address, phone" />
                    <label className="check"><input type="checkbox" name="goodFaith" /> It has the good-faith statement</label>
                    <label className="check"><input type="checkbox" name="perjury" /> It says it is accurate and they are authorised, under penalty of perjury</label>
                    <input name="signature" placeholder="Signature (as written)" aria-label="Signature" />
                    <input name="reference" placeholder="Their reply in Zoho (subject and date)" aria-label="Their reply" required />
                    <div><button className="btn small secondary">Update the notice</button></div>
                  </form>
                </details>
              )}
              {c.status === 'taken_down' && (
                <details>
                  <summary className="small">A counter-notice came by email</summary>
                  <form action={counterFromEmailAction} className="stack">
                    <input type="hidden" name="caseId" value={c.id} />
                    <div className="field"><label htmlFor={`rc-${c.id}`}>Received (date and time, New York time)</label><input id={`rc-${c.id}`} name="receivedAt" type="datetime-local" required /></div>
                    <input name="name" placeholder="Full name" aria-label="Full name" required />
                    <textarea name="address" placeholder="Address" aria-label="Address" required />
                    <input name="phone" placeholder="Phone" aria-label="Phone" required />
                    <input name="email" placeholder="Email" aria-label="Email" />
                    <textarea name="material" placeholder="What was removed, and where" aria-label="What was removed" required />
                    <label className="check"><input type="checkbox" name="mistake" /> It has the good-faith mistake statement, under penalty of perjury</label>
                    <label className="check"><input type="checkbox" name="jurisdiction" /> It consents to the court&apos;s jurisdiction</label>
                    <label className="check"><input type="checkbox" name="service" /> It accepts service from the claimant</label>
                    <input name="signature" placeholder="Signature (as written)" aria-label="Signature" required />
                    <div><button className="btn small">Record counter-notice</button></div>
                  </form>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary className="small">A copyright notice came by email</summary>
        <form action={copyrightFromEmailAction} className="stack">
          <input name="themeId" placeholder="Theme id" aria-label="Theme id" required />
          <div className="field"><label htmlFor="cn-received">Received (date and time, New York time)</label><input id="cn-received" name="receivedAt" type="datetime-local" required /></div>
          <input name="name" placeholder="Claimant's name" aria-label="Claimant's name" required />
          <input name="email" placeholder="Claimant's email" aria-label="Claimant's email" />
          <input name="contact" placeholder="Address, phone (optional)" aria-label="Address, phone" />
          <textarea name="work" placeholder="Their work" aria-label="Their work" required />
          <textarea name="location" placeholder="Where in the theme it is used, as the notice says" aria-label="Where it is used" />
          <label className="check"><input type="checkbox" name="goodFaith" /> It has the good-faith statement</label>
          <label className="check"><input type="checkbox" name="perjury" /> It says it is accurate and they are authorised, under penalty of perjury</label>
          <input name="signature" placeholder="Signature (as written; empty if none)" aria-label="Signature" />
          <input name="reference" placeholder="The original email in Zoho (subject and date)" aria-label="Original email" required />
          <p className="muted small" style={{ margin: 0 }}>Enter what the email actually contains. A notice missing a part cannot be confirmed: ask the claimant for it.</p>
          <div><button className="btn small">Open a case (hides the theme)</button></div>
        </form>
      </details>
    </section>
  );
}
