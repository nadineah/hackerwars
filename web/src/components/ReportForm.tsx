'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { reportThemeAction } from '@/app/actions';
import { REPORT_DETAIL, REPORT_REASONS } from '@/lib/validation';

/** A required text box that shows how much is left, and how much is still needed, as people type. */
function Counted({ id, name, min = REPORT_DETAIL.min, max, height = 100, placeholder, autoFocus }: { id: string; name: string; min?: number; max: number; height?: number; placeholder?: string; autoFocus?: boolean }) {
  const [n, setN] = useState(0);
  const short = n < min;
  return (
    <>
      <textarea id={id} name={name} required minLength={min} maxLength={max} style={{ minHeight: height }} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => setN(e.target.value.trim().length)} aria-describedby={`${id}-count`} />
      <p className="hint counter" id={`${id}-count`} aria-live="polite">{short ? 'Required' : `${n} / ${max}`}</p>
    </>
  );
}

/** How a theme is sexual or inappropriate: the next step after picking that reason (a child has its own form). */
const INAPPROPRIATE = ['Nudity or sexual content', 'Violent, hateful or disturbing', 'Not suitable for everyone in some other way'];

/**
 * Report as steps in one panel: each step replaces the last (nothing grows down the page), and every step after the
 * first has Back to the one before. What is wrong → (how, for "sexual or inappropriate") → a few words, or its own form.
 */
type Step =
  | { at: 'reasons' }
  | { at: 'how' } // how it is sexual or inappropriate
  | { at: 'describe'; reason: string; how?: string; from: 'reasons' | 'how' }
  | { at: 'child' }
  | { at: 'copyright' };

const BackIcon = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>;
const NextIcon = () => <svg className="report-next" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>;

export default function ReportForm({ themeId, pictures }: { themeId: string; pictures: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(reportThemeAction, null);
  const [step, setStep] = useState<Step>({ at: 'reasons' });
  if (state?.ok) return <div className="alert ok" role="status">{state.ok}</div>;

  const labelOf = (id: string) => REPORT_REASONS.find((r) => r.id === id)?.label ?? '';
  const option = (text: string, to: Step, more = false) => (
    <button key={text} type="button" className="btn secondary small block" onClick={() => setStep(to)}>{text}{more && <NextIcon />}</button>
  );
  const backTo = (to: Step) => (
    <button type="button" className="report-back" onClick={() => setStep(to)} disabled={pending}><BackIcon />Back</button>
  );
  const error = state?.error && <div className="alert error" role="alert">{state.error}</div>;
  const hidden = (reason: string) => <><input type="hidden" name="themeId" value={themeId} /><input type="hidden" name="reason" value={reason} /></>;

  let panel;
  if (step.at === 'reasons') {
    const describe = (id: string) => option(labelOf(id), { at: 'describe', reason: id, from: 'reasons' });
    panel = (
      <div className="card-surface report-menu">
        {error}
        <p><strong>What is wrong?</strong></p>
        {['harmful', 'sensitive', 'personal-info', 'broken'].map(describe)}
        {option(labelOf('sexual'), { at: 'how' }, true)}
        {option('It uses my work without permission', { at: 'copyright' }, true)}
        {describe('other')}
      </div>
    );
  } else if (step.at === 'how') {
    panel = (
      <div className="card-surface report-menu">
        {backTo({ at: 'reasons' })}
        <p><strong>How is it sexual or inappropriate?</strong></p>
        {INAPPROPRIATE.map((how) => option(how, { at: 'describe', reason: 'sexual', how, from: 'how' }))}
        {option('It sexualizes a child', { at: 'child' }, true)}
      </div>
    );
  } else if (step.at === 'describe') {
    panel = (
      <form action={action} className="card-surface stack" key={`${step.reason}|${step.how}`}>
        {backTo({ at: step.from })}
        {error}
        {hidden(step.reason)}
        {step.how && <input type="hidden" name="how" value={step.how} />}
        <p className="muted small" style={{ margin: 0 }}>{labelOf(step.reason)}{step.how && ` · ${step.how}`}</p>
        <div className="field" style={{ marginTop: 0 }}>
          <label htmlFor="report-detail">Tell us more</label>
          <Counted id="report-detail" name="detail" max={REPORT_DETAIL.max} placeholder="What did you see, and where on the page?" autoFocus />
        </div>
        <button className="btn small block" disabled={pending}>{pending ? 'Sending…' : 'Send report'}</button>
      </form>
    );
  } else if (step.at === 'child') {
    panel = (
      <div className="card-surface stack">
        {backTo({ at: 'how' })}
        {error}
        <ChildSafetyForm hidden={hidden('child-safety')} pictures={pictures} action={action} pending={pending} />
      </div>
    );
  } else {
    panel = (
      <form action={action} className="card-surface stack">
        {backTo({ at: 'reasons' })}
        {error}
        {hidden('copyright-notice')}
        <p className="muted small" style={{ margin: 0 }}>It uses my work without permission</p>
        <p className="hint" style={{ margin: 0 }}>This is a legal notice under the DMCA. The theme is hidden while we look at it. We may share your notice, including your name and email, with its maker.</p>
        <div className="field"><label htmlFor="work">What is your work, and where is it in this theme?</label><Counted id="work" name="work" max={1000} height={80} autoFocus /></div>
        <div className="field"><label htmlFor="claim-name">Your full name</label><input id="claim-name" name="name" type="text" required maxLength={100} autoComplete="name" /></div>
        <div className="field"><label htmlFor="claim-email">Your email</label><input id="claim-email" name="email" type="email" required autoComplete="email" /></div>
        <div className="field"><label htmlFor="claim-contact">Phone number <span className="muted">(optional)</span></label><input id="claim-contact" name="contact" type="tel" maxLength={40} autoComplete="tel" inputMode="tel" /></div>
        <label className="check"><input type="checkbox" name="goodFaith" required /><span>I believe in good faith that this use isn’t allowed by the owner, its agent or the law.</span></label>
        <label className="check"><input type="checkbox" name="perjury" required /><span>This notice is accurate and, under penalty of perjury, I am the owner or may act for them.</span></label>
        <div className="field"><label htmlFor="signature">Type your full name to sign</label><input id="signature" name="signature" type="text" required maxLength={100} autoComplete="off" /></div>
        <button className="btn danger small block" disabled={pending}>{pending ? 'Sending…' : 'Send notice'}</button>
      </form>
    );
  }

  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      {panel}
    </details>
  );
}

/** A child: the report the law requires us to act on (it hides the theme at once). In words only, never the picture. */
function ChildSafetyForm({ hidden, pictures, action, pending }: { hidden: ReactNode; pictures: { id: string; label: string }[]; action: (fd: FormData) => void; pending: boolean }) {
  return (
    <form action={action} className="stack">
      {hidden}
      <p className="muted small" style={{ margin: 0 }}>Sexual or inappropriate · It sexualizes a child</p>
      <div className="field">
        <label htmlFor="explanation">What did you see?</label>
        <Counted id="explanation" name="explanation" max={1000} height={90} autoFocus />
        <p className="hint">In words only. Please don’t save, copy or send us the picture.</p>
      </div>
      {pictures.length > 0 && (
        <div className="field">
          <label htmlFor="asset">Where is it?</label>
          <select id="asset" name="asset" defaultValue="">
            <option value="">Somewhere else, or not sure</option>
            {pictures.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
      )}
      <button className="btn small block" disabled={pending}>{pending ? 'Sending…' : 'Send report'}</button>
      <p className="hint">You can also report it to the <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a>, or call 1-800-843-5678. If a child is in danger right now, call 911.</p>
    </form>
  );
}

/** Reporting here takes an account; anyone can still write to us, or to NCMEC. */
export function ReportSignedOut({ slug, safety }: { slug: string; safety: string }) {
  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      <div className="card-surface stack">
        <a className="btn small block" href={`/sign-in?next=${encodeURIComponent(`/themes/${slug}`)}`}>Sign in to report</a>
        <p className="hint">No account? Email <a href={`mailto:${safety}?subject=${encodeURIComponent(`Report: /themes/${slug}`)}`}>{safety}</a>. For copyright, <a href="/copyright">here’s what to include</a>.</p>
        <p className="hint">If it sexualizes a child, tell us in words only, or report it to the <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a> or 1-800-843-5678. If a child is in danger right now, call 911.</p>
      </div>
    </details>
  );
}
