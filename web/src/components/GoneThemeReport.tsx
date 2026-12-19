'use client';

import { useActionState } from 'react';
import { reportGoneThemeAction } from '@/app/actions';

/** Telling us about a theme that is no longer in the library (someone still has it installed). */
export default function GoneThemeReport({ themeId }: { themeId: string }) {
  const [state, action, pending] = useActionState(reportGoneThemeAction, null);
  if (state?.ok) return <div className="alert ok" role="status">{state.ok}</div>;
  return (
    <form action={action} className="card-surface stack">
      {state?.error && <div className="alert error" role="alert">{state.error}</div>}
      <input type="hidden" name="themeId" value={themeId} />
      <div className="field">
        <label htmlFor="gone-what">What did you see in it?</label>
        <textarea id="gone-what" name="explanation" required minLength={10} maxLength={1000} style={{ minHeight: 110 }} placeholder="In a few words: what it shows, and where in the theme." />
        <p className="hint">Please don’t send us the theme or its pictures.</p>
      </div>
      <button className="btn" disabled={pending}>{pending ? 'Sending…' : 'Report this theme'}</button>
    </form>
  );
}
