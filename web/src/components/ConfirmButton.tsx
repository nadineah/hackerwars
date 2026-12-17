'use client';

import { useActionState, useRef } from 'react';

type State = { error?: string; ok?: string } | null;

/**
 * A button that asks "are you sure?" in a dialog first; only the dialog's own button sends the form.
 * `action` is a server action taking the form (its answer, if any, is shown in the dialog).
 */
export default function ConfirmButton({
  label,
  title,
  body,
  confirmLabel,
  action,
  fields,
  danger = false,
  small = true,
}: {
  label: string;
  title: string;
  body: string;
  confirmLabel: string;
  action: (fd: FormData) => Promise<State | void>;
  fields: Record<string, string>;
  danger?: boolean;
  small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, send, pending] = useActionState(async (_prev: State, fd: FormData) => {
    const r = (await action(fd)) ?? null;
    // done: the dialog closes (the page can change under it, and must not then offer the opposite action)
    if (!r?.error) ref.current?.close();
    return r;
  }, null);
  return (
    <>
      <button type="button" className={`btn ${danger ? 'danger' : 'secondary'}${small ? ' small' : ''}`} onClick={() => ref.current?.showModal()}>
        {label}
      </button>
      <dialog ref={ref} className="dialog" aria-labelledby={`${fields.themeId ?? fields.submissionId}-${label}`}>
        <form action={send} className="stack">
          {Object.entries(fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <h2 id={`${fields.themeId ?? fields.submissionId}-${label}`}>{title}</h2>
          <p>{body}</p>
          {state?.error && (
            <div className="alert error" role="alert">
              {state.error}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn secondary" onClick={() => ref.current?.close()}>
              Cancel
            </button>
            <button className={danger ? 'btn danger' : 'btn'} disabled={pending}>
              {pending ? 'One moment…' : confirmLabel}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
