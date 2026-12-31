'use client';

import { useActionState, useEffect, useState } from 'react';
import { sendFeedbackAction } from '@/app/actions';
import { FEEDBACK, FEEDBACK_KINDS } from '@/lib/feedback';

/**
 * The feedback form (/feedback): what it is about, where, what happened and what was expected. Sending it mails it to
 * us; when it is sent, the form gives way to a thank-you.
 */
export default function FeedbackForm({ version = '', username = '', email = '' }: { version?: string; username?: string; email?: string }) {
  const [state, action, pending] = useActionState(sendFeedbackAction, null);
  const [kind, setKind] = useState('');
  const [n, setN] = useState(0);
  const [browser, setBrowser] = useState('');
  useEffect(() => setBrowser(navigator.userAgent), []);
  if (state?.ok) {
    return (
      <div className="card-surface stack" role="status">
        <h2 style={{ margin: 0 }}>Thank you</h2>
        <p style={{ margin: 0 }}>{state.ok}</p>
      </div>
    );
  }
  const ai = kind === 'ai';
  return (
    <form action={action} className="card-surface stack">
      {state?.error && <div className="alert error" role="alert">{state.error}</div>}
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, padding: 0, marginBottom: 6 }}>What is this about?</legend>
        <div className="stack" style={{ gap: 6 }}>
          {FEEDBACK_KINDS.map(([id, label]) => (
            <label key={id} className="check">
              <input type="radio" name="kind" value={id} required checked={kind === id} onChange={() => setKind(id)} /> <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="fb-where">Which website were you on? <span className="muted small">(optional)</span></label>
        <input id="fb-where" name="where" maxLength={FEEDBACK.short} placeholder="e.g. docs.google.com" autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="fb-what">{ai ? 'What did you ask for, and what did the AI do?' : 'What happened?'}</label>
        <textarea id="fb-what" name="what" required minLength={FEEDBACK.min} maxLength={FEEDBACK.max} style={{ minHeight: 130 }} placeholder={ai ? 'I asked for … but the theme …' : 'What did you do just before it happened?'} onChange={(e) => setN(e.target.value.trim().length)} aria-describedby="fb-what-count" />
        <p className="hint counter" id="fb-what-count" aria-live="polite">{n < FEEDBACK.min ? 'Required' : `${n} / ${FEEDBACK.max}`}</p>
      </div>
      <div className="field">
        <label htmlFor="fb-expected">What did you expect instead? <span className="muted small">(optional)</span></label>
        <textarea id="fb-expected" name="expected" maxLength={FEEDBACK.max} style={{ minHeight: 70 }} />
      </div>
      <div className="field">
        <label htmlFor="fb-often">Does it happen every time? <span className="muted small">(optional)</span></label>
        <select id="fb-often" name="often" defaultValue="">
          <option value="">Not sure</option>
          <option value="every">Every time</option>
          <option value="sometimes">Sometimes</option>
          <option value="once">Once so far</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="fb-email">Your email, if you would like an answer <span className="muted small">(optional)</span></label>
        <input id="fb-email" name="email" type="email" maxLength={200} defaultValue={email} autoComplete="email" />
      </div>
      {/* (left empty by people; filled in by programs that fill in every box) */}
      <div aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1, overflow: 'hidden' }}>
        <label htmlFor="fb-company">Company</label>
        <input id="fb-company" name="company" tabIndex={-1} autoComplete="off" />
      </div>
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="browser" value={browser} />
      <input type="hidden" name="username" value={username} />
      <p className="hint" style={{ margin: 0 }}>
        We read every message. Please leave out passwords and anything private: what you write here is sent to us by email{version ? `, with your browser and the extension’s version (${version})` : ', with the name of your browser'}.
      </p>
      <div>
        <button className="btn" disabled={pending}>{pending ? 'Sending…' : 'Send'}</button>
      </div>
    </form>
  );
}
