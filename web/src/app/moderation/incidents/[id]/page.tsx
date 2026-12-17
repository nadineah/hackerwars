import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { incidentAction } from '@/app/actions';
import { harmfulToReview, incidentDetail, nearOnly, recognised, statusOf, whyKeep, type Decision } from '@/lib/safety/incidents';
import { CLASS_WORDS, MODE_WORDS, SOURCE_WORDS, STATUS_WORDS, when } from '@/lib/safety/words';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Child safety incident', robots: { index: false } };
export const dynamic = 'force-dynamic';

const SCAN = { pending: 'Not asked yet', off: 'No service is set up yet', error: 'Could not be asked; trying again', done: 'Asked' };

function Act({ id, what, label, hint, field, danger }: { id: string; what: Decision; label: string; hint: string; field?: string; danger?: boolean }) {
  return (
    <form action={incidentAction} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
      <input type="hidden" name="incidentId" value={id} />
      <p style={{ margin: 0 }}><strong>{label}.</strong> <span className="muted">{hint}</span></p>
      <div className="row">
        <input name="text" aria-label={field ?? 'Note'} placeholder={field ?? 'Note (optional)'} maxLength={500} required={!!field} style={{ maxWidth: 420 }} />
        <button className={`btn small ${danger ? 'danger' : 'secondary'}`} name="what" value={what}>{label}</button>
      </div>
    </form>
  );
}

export default async function IncidentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const d = await incidentDetail(db(), user.id, (await params).id);
  if (!d) notFound();
  const { problem } = await searchParams;
  const i = d.incident;
  const reported = i.report.state === 'submitted';
  const reporting = ['pending', 'finishing', 'failed'].includes(i.report.state);
  const known = recognised(i);
  const mode = process.env.SAFETY_NCMEC || 'off';
  const automatic = mode === 'live' && process.env.SAFETY_NCMEC_AUTO === 'on';
  // (known harmful material always waits for an admin's review, even when production reporting is automatic)
  const toReview = harmfulToReview(i);
  const awaitingSend = !i.drill && i.report.state === 'pending' && !i.report.approvedBy && mode === 'live' && (!automatic || toReview);
  const near = nearOnly(i);
  const failed = [i.report.error, i.evidence.error, i.account.error].filter(Boolean);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / <Link href="/moderation/incidents">Child safety</Link> / {i.id.slice(0, 8)}</p>
      <h1>{STATUS_WORDS[statusOf(i)]}</h1>
      {problem && <div className="alert error" role="alert">{problem}</div>}
      {failed.length > 0 && <div className="alert error" role="alert"><strong>Needs attention.</strong> {failed.join(' ')}</div>}
      {reported && i.report.test && <div className="alert error" role="alert"><strong>Not a real report.</strong> It went to {i.report.mode === 'mock' ? 'the built-in mock (nothing left the server)' : 'NCMEC’s test system'}.</div>}
      {i.drill && <div className="alert" role="status"><strong>A drill.</strong> A harmless generated picture and made-up account, only ever sent to the mock or NCMEC’s test system.</div>}
      {toReview && <div className="alert error" role="alert"><strong>Known harmful material is reported by default, once you have reviewed it.</strong> {mode === 'live' ? 'Send it below' : 'Reporting is not live: file it at report.cybertip.org and record the number below'}, or, if it is not reportable, record why. The account’s sharing is paused; it is not suspended.{near ? ' Every match was a near match, not an exact one.' : ''}</div>}
      {i.classification === 'known_match' && !reported && <div className="alert error" role="alert"><strong>Known CSAM must be reported to NCMEC.</strong> {mode === 'live' ? (automatic ? 'It is being sent automatically.' : 'Production reporting is not automatic: send it below, or file it by hand and record the number.') : 'Automatic reporting is not live: file it at report.cybertip.org and record the number below.'}</div>}

      <section className="card-surface">
        <dl className="facts">
          <dt>What it is</dt><dd>{CLASS_WORDS[i.classification]}</dd>
          <dt>Found by</dt><dd>{SOURCE_WORDS[i.source]}, {when(i.createdAt)}</dd>
          <dt>Theme</dt><dd>{d.themeTitle ?? 'None: it was never published'} {i.themeId && <code>{i.themeId}</code>}</dd>
          <dt>Who can see it</dt><dd>{{ never_public: 'Nobody ever could', restricted: 'Nobody, until you decide', removed: 'Nobody: taken down for good', restored: 'Everyone: given back' }[i.access]}</dd>
          <dt>Account</dt><dd>{d.username ?? (i.drill ? 'Made up for the drill' : 'Account deleted')} <code>{i.uid}</code>: {{ active: 'not restricted', sharing_paused: 'cannot share', suspending: 'suspended; ending their sign-ins', suspended: 'suspended', restoring: 'being let back in', failed: 'suspended, but their sign-ins could not be ended yet' }[i.account.state]}</dd>
          <dt>Known material</dt><dd>{SCAN[i.scan.state]}{i.scan.results.map((r) => ` · ${r.provider}: ${r.result === 'match' ? `RECOGNISED${r.classification ? ` (${r.classification}${r.matchType ? `, ${r.matchType} match` : ''})` : ''}${r.test ? ', provider test media' : ''}` : r.result === 'clear' ? 'not recognised (which does not mean it is safe)' : `no answer${r.ref ? `: ${r.ref}` : ''}`}${r.meta ? ` [HTTP ${r.meta.httpStatus}, ${r.meta.attempts} tries, ${r.meta.ms} ms${r.meta.sha256 ? `, sha256 ${r.meta.sha256.slice(0, 16)}…` : ''}]` : ''} ${when(r.at)}`)}</dd>
          <dt>Evidence</dt><dd>{{ none: 'Not kept: only material a provider recognised, or that is reported, is locked away', pending: 'Being locked away', quarantined: 'Locked away', failed: 'COULD NOT be locked away', destroying: 'Being destroyed', destroyed: 'Destroyed' }[i.evidence.state]}, {i.evidence.files.length} files{i.evidence.place === 'fallback' && ' (not in storage of its own yet)'}{i.evidence.place === 'dedicated' && ' (the restricted evidence bucket)'}{i.evidence.until && `, kept until at least ${when(i.evidence.until)}`}{i.evidence.legalHold && ', legal hold'}</dd>
          <dt>NCMEC</dt><dd>{{ not_required: 'Not reported: not required', assessment: 'Not reported yet: you decide', pending: 'Being reported', finishing: 'Being reported', submitted: 'Reported', failed: 'COULD NOT be reported' }[i.report.state]}{i.report.id && `, number ${i.report.id}`}{i.report.by === 'hand' && ' (filed by hand)'}{i.report.submittedAt && `, ${when(i.report.submittedAt)}`}{i.report.attempts > 0 && !reported && `, tried ${i.report.attempts} times`}{i.report.mode && ` · via ${i.report.mode}`}{i.report.approvedBy && ` · sent on ${i.report.approvedBy}’s say`}{awaitingSend && ' · waiting for an admin to send it'}</dd>
          <dt>Reporting setup</dt><dd>{MODE_WORDS[mode] ?? mode}{mode === 'live' && (automatic ? ', automatic' : ', each report sent by an admin')}</dd>
        </dl>
      </section>

      {(i.report.tries?.length ?? 0) > 0 && (
        <section className="card-surface stack">
          <h2>Reporting tries</h2>
          <div className="table-wrap"><table style={{ width: '100%' }}><tbody>{i.report.tries!.map((x, n) => <tr key={n}><td>{when(x.at)}</td><td>{x.what}</td></tr>)}</tbody></table></div>
        </section>
      )}

      {d.reports.length > 0 && (
        <section className="card-surface stack">
          <h2>What people wrote</h2>
          {d.reports.map((r) => <p key={r.id} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.detail} <span className="muted small">· {when(r.createdAt)}{r.reporterId ? '' : ', not signed in'}</span></p>)}
        </section>
      )}

      <section className="card-surface stack">
        <h2>Decide</h2>
        {awaitingSend && <Act id={i.id} what="report" label="Send to NCMEC now" danger field="Note for the record" hint={`Sends this report to NCMEC’s production system through the API. ${toReview ? 'Known harmful material is reported by default.' : 'Known CSAM has to be reported.'} This cannot be taken back.`} />}
        {toReview && <Act id={i.id} what="not_reportable" label="Not reportable" field="Why it is not reportable" hint="Only after reviewing it, if you are sure it does not need reporting. The material stays taken down, the evidence is kept, and your reason stays on the record." />}
        {!reporting && !reported && !i.drill && i.classification !== 'provider_test' && <Act id={i.id} what="report" label="Report to NCMEC" danger field="Why you think it may be real" hint="If what you know suggests it is real. It is reported, taken down, and the account suspended. This cannot be taken back. If you aren’t sure, ask NCMEC or a lawyer, and leave it hidden meanwhile." />}
        {i.themeId && i.access !== 'removed' && <Act id={i.id} what="remove" label="Take it down" danger hint="You don’t want to host it, whatever it is. You don’t have to look. If you also think it may be real, report it." />}
        {!known && !reporting && !reported && i.open && <Act id={i.id} what="restore" label="Nothing wrong, give it back" hint="Only if what was written clearly describes something else. Not being recognised is not a reason." />}
        {i.open && <Act id={i.id} what="refer" label="Refer it" field="Who to (NCMEC, police, a specialist, a lawyer)" hint="Write down that you asked someone else to assess it." />}
        {(failed.length > 0 || reporting) && <Act id={i.id} what="retry" label="Try again now" hint="Whatever failed is tried again within a few minutes." />}
        {(!reported || i.report.test) && <Act id={i.id} what="filed" label="I reported it myself" field="NCMEC’s report number" hint="If it could not be sent from here: file it at report.cybertip.org, or call 1-800-843-5678." />}
        {i.account.state !== 'suspended' && i.account.state !== 'suspending' && <Act id={i.id} what="suspend" label="Suspend the account" danger hint="Not just because someone said so." />}
        {!known && ['suspended', 'sharing_paused'].includes(i.account.state) && <Act id={i.id} what="unsuspend" label="Lift restrictions" hint="The account can sign in and share again." />}
        {known && near && ['suspended', 'sharing_paused'].includes(i.account.state) && <Act id={i.id} what="unsuspend" label="Let them share again" field="Why the near match was a mistake" hint="Only for a near match you are sure was wrong (for example, confirmed by the Canadian Centre for Child Protection). The material stays taken down. An exact match can never be lifted." />}
        <Act id={i.id} what={i.evidence.legalHold ? 'release' : 'hold'} label={i.evidence.legalHold ? 'End the legal hold' : 'Put on legal hold'} hint="When the police or a court asks you to keep it: nothing is destroyed until you end the hold." />
        {i.open && <Act id={i.id} what="close" label="Close" hint="Once everything is decided. Evidence is kept as long as it has to be." />}
        {i.evidence.state === 'quarantined' && !whyKeep(i, Date.now()) && <Act id={i.id} what="destroy" label="Destroy the evidence" danger field="Type why" hint="It no longer has to be kept. This cannot be undone." />}
      </section>

      <section>
        <h2>Everything that happened</h2>
        <div className="table-wrap"><table style={{ width: '100%' }}><tbody>{d.log.map((l) => <tr key={l.id}><td>{when(l.at)}</td><td>{l.who}</td><td>{l.what}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}
