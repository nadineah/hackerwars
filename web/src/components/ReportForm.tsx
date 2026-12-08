'use client';

import { useActionState } from 'react';
import { reportThemeAction } from '@/app/actions';
import { REPORT_REASONS } from '@/lib/validation';

/** Two clicks: Report, then why. (Child safety asks for a few words.) */
export default function ReportForm({ themeId, pictures }: { themeId: string; pictures: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(reportThemeAction, null);
  if (state?.ok) return <div className="alert ok" role="status">{state.ok}</div>;
  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      <div className="card-surface stack">
        {state?.error && <div className="alert error" role="alert">{state.error}</div>}
        <form action={action}>
          <input type="hidden" name="themeId" value={themeId} />
          <p><strong>What is wrong?</strong></p>
          {REPORT_REASONS.filter((r) => r.id !== 'copyright').map((r) => (
            <button key={r.id} className="btn secondary small block" name="reason" value={r.id} disabled={pending}>{r.label}</button>
          ))}
        </form>
        <details className="report-child">
          <summary className="btn secondary small block">It uses my work without permission</summary>
          <form action={action} className="stack">
            <input type="hidden" name="themeId" value={themeId} />
            <input type="hidden" name="reason" value="copyright-notice" />
            <p className="hint">This is a legal notice under the DMCA. The theme is hidden while we look at it. We may share your notice, including your name and contact details, with its maker.</p>
            <div className="field"><label htmlFor="work">What is your work, and where is it in this theme?</label><textarea id="work" name="work" required minLength={10} maxLength={1000} style={{ minHeight: 80 }} /></div>
            <div className="field"><label htmlFor="claim-name">Your full name</label><input id="claim-name" name="name" type="text" required maxLength={100} autoComplete="name" /></div>
            <div className="field"><label htmlFor="claim-email">Your email</label><input id="claim-email" name="email" type="email" required autoComplete="email" /></div>
            <div className="field"><label htmlFor="claim-contact">Your address and phone number</label><textarea id="claim-contact" name="contact" required minLength={10} maxLength={400} style={{ minHeight: 70 }} /></div>
            <label className="check"><input type="checkbox" name="goodFaith" required /><span>I believe in good faith that this use isn’t allowed by the owner, its agent or the law.</span></label>
            <label className="check"><input type="checkbox" name="perjury" required /><span>This notice is accurate and, under penalty of perjury, I am the owner or may act for them.</span></label>
            <div className="field"><label htmlFor="signature">Type your full name to sign</label><input id="signature" name="signature" type="text" required maxLength={100} autoComplete="off" /></div>
            <button className="btn danger small block" disabled={pending}>{pending ? 'Sending…' : 'Send notice'}</button>
          </form>
        </details>
        <details className="report-child">
          <summary className="btn danger small block">It sexualizes a child</summary>
          <form action={action} className="stack">
            <input type="hidden" name="themeId" value={themeId} />
            <input type="hidden" name="reason" value="child-safety" />
            <div className="field">
              <label htmlFor="explanation">What did you see?</label>
              <textarea id="explanation" name="explanation" required minLength={10} maxLength={1000} style={{ minHeight: 90 }} />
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
            <button className="btn danger small block" disabled={pending}>{pending ? 'Sending…' : 'Send report'}</button>
            <p className="hint">You can also report it to the <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a>, or call 1-800-843-5678. If a child is in danger right now, call 911.</p>
          </form>
        </details>
      </div>
    </details>
  );
}

/** Reporting here takes an account; anyone can still write to us, or to NCMEC. */
export function ReportSignedOut({ slug, support, safety, copyright }: { slug: string; support: string; safety: string; copyright: string }) {
  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      <div className="card-surface stack">
        <a className="btn small block" href={`/sign-in?next=${encodeURIComponent(`/themes/${slug}`)}`}>Sign in to report</a>
        <p className="hint">No account? Email <a href={`mailto:${support}`}>{support}</a>. For copyright, <a href={`mailto:${copyright}`}>{copyright}</a> (<a href="/copyright">what to include</a>).</p>
        <p className="hint">If it sexualizes a child, email <a href={`mailto:${safety}`}>{safety}</a> in words only, or report it to the <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a> or 1-800-843-5678. If a child is in danger right now, call 911.</p>
      </div>
    </details>
  );
}
