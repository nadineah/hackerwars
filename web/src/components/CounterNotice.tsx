'use client';

import { useActionState } from 'react';
import { counterNoticeAction } from '@/app/actions';

/** The maker's counter-notice to a copyright takedown (17 U.S.C. 512(g)(3)), on their own theme. */
export function CounterNoticeForm({ caseId, work, again = false }: { caseId: string; work: string; again?: boolean }) {
  const [state, action, pending] = useActionState(counterNoticeAction, null);
  if (state?.ok) return <div className="alert ok" role="status">{state.ok}</div>;
  return (
    <details className="report">
      <summary className="btn secondary small">{again ? 'Send a corrected counter-notice' : 'Send a counter-notice'}</summary>
      <form action={action} className="stack">
        <input type="hidden" name="caseId" value={caseId} />
        <p className="hint">The notice says your theme uses this without permission: <em>{work}</em>. If it was removed by mistake or misidentification, you can say so here. We send your counter-notice, including your name, address and phone number, to the person who complained. The theme may be put back 10 to 14 business days later, unless they tell us they have gone to court.</p>
        <div className="field"><label htmlFor={`cn-${caseId}-name`}>Full name</label><input id={`cn-${caseId}-name`} name="name" required maxLength={100} autoComplete="name" /></div>
        <div className="field"><label htmlFor={`cn-${caseId}-address`}>Address</label><textarea id={`cn-${caseId}-address`} name="address" required maxLength={400} style={{ minHeight: 60 }} autoComplete="street-address" /></div>
        <div className="field"><label htmlFor={`cn-${caseId}-phone`}>Phone number</label><input id={`cn-${caseId}-phone`} name="phone" type="tel" required maxLength={40} autoComplete="tel" /></div>
        <div className="field"><label htmlFor={`cn-${caseId}-email`}>Email</label><input id={`cn-${caseId}-email`} name="email" type="email" maxLength={254} autoComplete="email" /></div>
        <div className="field"><label htmlFor={`cn-${caseId}-material`}>What was removed, and where it was</label><textarea id={`cn-${caseId}-material`} name="material" required maxLength={1000} style={{ minHeight: 60 }} /></div>
        <label className="check"><input type="checkbox" name="mistake" required /> Under penalty of perjury, I have a good faith belief that the material was removed or disabled as a result of mistake or misidentification.</label>
        <label className="check"><input type="checkbox" name="jurisdiction" required /> I consent to the jurisdiction of the Federal District Court for the judicial district where my address is (or, if it is outside the United States, any judicial district in which Web Whimsy may be found).</label>
        <label className="check"><input type="checkbox" name="service" required /> I will accept service of process from the person who sent the notice, or their agent.</label>
        <div className="field"><label htmlFor={`cn-${caseId}-signature`}>Signature (type your full name)</label><input id={`cn-${caseId}-signature`} name="signature" required maxLength={100} /></div>
        {state?.error && <div className="alert error" role="alert">{state.error}</div>}
        <div><button className="btn" disabled={pending}>{pending ? 'Sending…' : 'Send counter-notice'}</button></div>
      </form>
    </details>
  );
}
