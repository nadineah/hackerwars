'use client';

import { useActionState, useTransition } from 'react';
import ConfirmButton from './ConfirmButton';
import { collectionStatusAction, deleteCollectionAction, reportCollectionAction } from '@/app/collections/actions';

/** Its maker shows a collection to everyone, or keeps it to themselves. (One a moderator made private has no such button.) */
export function CollectionVisibility({ id, status }: { id: string; status: 'public' | 'private' }) {
  const [pending, start] = useTransition();
  const next = status === 'public' ? 'private' : 'public';
  return (
    <button type="button" className="btn secondary small" disabled={pending} onClick={() => start(() => collectionStatusAction(id, next))}>
      {pending ? 'One moment…' : status === 'public' ? 'Make private' : 'Make public'}
    </button>
  );
}

export function DeleteCollection({ id, title }: { id: string; title: string }) {
  return (
    <ConfirmButton
      label="Delete"
      title={`Delete “${title}”?`}
      body="Only the collection goes. Its themes stay as they are, published or not."
      confirmLabel="Delete collection"
      action={deleteCollectionAction}
      fields={{ collectionId: id }}
      danger
    />
  );
}

/** Anyone signed in can say that a collection's name or description should not be shown. Its themes are reported on their own pages. */
export function ReportCollection({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reportCollectionAction, null);
  return (
    <details className="report">
      <summary className="btn danger small">Report</summary>
      <div className="card-surface stack">
        {state?.ok ? (
          <div className="alert ok" role="status">{state.ok}</div>
        ) : (
          <form action={action} className="stack">
            <input type="hidden" name="collectionId" value={id} />
            <div className="field">
              <label htmlFor="collection-report">What is wrong with this collection’s name or description?</label>
              <textarea id="collection-report" name="detail" rows={3} minLength={10} maxLength={500} required />
              <p className="hint">Is it one of the themes? Open that theme and report it there.</p>
            </div>
            {state?.error && <div className="alert error" role="alert">{state.error}</div>}
            <button className="btn small block" disabled={pending}>{pending ? 'Sending…' : 'Send report'}</button>
          </form>
        )}
      </div>
    </details>
  );
}
