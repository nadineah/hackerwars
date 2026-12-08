'use client';

import { useActionState } from 'react';
import { reportThemeAction } from '@/app/actions';
import { REPORT_REASONS } from '@/lib/validation';

/** Two clicks: Report, then why. */
export default function ReportForm({ themeId }: { themeId: string }) {
  const [state, action, pending] = useActionState(reportThemeAction, null);
  if (state?.ok) return <div className="alert ok" role="status">{state.ok}</div>;
  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      <form action={action} className="card-surface">
        <input type="hidden" name="themeId" value={themeId} />
        <p><strong>What is wrong?</strong></p>
        {state?.error && <div className="alert error" role="alert">{state.error}</div>}
        {REPORT_REASONS.map((r) => (
          <button key={r.id} className="btn secondary small block" name="reason" value={r.id} disabled={pending}>{r.label}</button>
        ))}
      </form>
    </details>
  );
}
