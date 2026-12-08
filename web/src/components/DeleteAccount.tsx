'use client';

import { useActionState, useRef, useState } from 'react';
import { deleteAccountAction } from '@/app/actions';

/** Deleting an account, a step at a time. Nothing is cancelled or deleted until the last button. */
export default function DeleteAccount({ hasPlan }: { hasPlan: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<'plan' | 'delete'>('delete');
  const [typed, setTyped] = useState('');
  const [state, action, pending] = useActionState(deleteAccountAction, null);
  const open = () => {
    setStep(hasPlan ? 'plan' : 'delete');
    setTyped('');
    dialog.current?.showModal();
  };
  const keep = (
    <button className="btn secondary" type="button" disabled={pending} onClick={() => dialog.current?.close()}>
      Keep my account
    </button>
  );

  return (
    <>
      <div>
        <button className="btn danger small" type="button" onClick={open}>Delete my account</button>
      </div>
      <dialog ref={dialog} className="dialog" aria-labelledby="delete-title" onCancel={(e) => pending && e.preventDefault()}>
        {step === 'plan' ? (
          <div className="stack">
            <p className="muted small">Step 1 of 2</p>
            <h2 id="delete-title">Your plan will be cancelled</h2>
            <p>Deleting your account also cancels your plan, so you won’t be charged again.</p>
            <p>It ends right away. Any credits you have left are lost, including ones you bought separately, and the rest of this month isn’t refunded.</p>
            <p>Only want to stop paying? <a href="#plan" onClick={() => dialog.current?.close()}>Cancel your plan</a> instead, and keep your account and themes.</p>
            <div className="row">
              {keep}
              <button className="btn danger" type="button" onClick={() => setStep('delete')}>Continue</button>
            </div>
          </div>
        ) : (
          <form action={action} className="stack">
            {hasPlan && <p className="muted small">Step 2 of 2</p>}
            <h2 id="delete-title">Delete your account?</h2>
            <p>Your profile, the themes you shared, their pictures and your saved themes are removed for good. Themes other people already downloaded keep working for them.</p>
            {hasPlan && <input type="hidden" name="cancelPlan" value="on" />}
            <div className="field">
              <label htmlFor="confirm">Type “delete” to confirm</label>
              <input id="confirm" name="confirm" type="text" autoComplete="off" autoCapitalize="none" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
            {state?.error && <div className="alert error" role="alert">{state.error}</div>}
            <div className="row">
              {keep}
              <button className="btn danger" disabled={pending || typed.trim().toLowerCase() !== 'delete'}>
                {pending ? 'Deleting…' : hasPlan ? 'Cancel plan and delete account' : 'Delete account'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
