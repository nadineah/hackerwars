import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { safetySettingsAction } from '@/app/actions';
import { contact as addresses } from '@/lib/contact';
import { listIncidents, statusOf } from '@/lib/safety/incidents';
import { CLASS_WORDS, SOURCE_WORDS, STATUS_WORDS, when } from '@/lib/safety/words';
import { readiness } from '@/lib/safety/ready';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'Child safety incidents', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** What was written down about each incident. Nothing here shows, or leads to, the material itself. */
export default async function Incidents({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const { problem } = await searchParams;
  const incidents = await listIncidents(db(), user.id);
  const { checks, ready, open } = await readiness(db());
  const { safety: address } = await addresses(db());
  const contact = await db().get('config', 'safety');
  return (
    <div className="stack" style={{ gap: 24 }}>
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / Child safety</p>
      <h1>Child safety incidents</h1>
      {problem && <div className="alert error" role="alert">{problem}</div>}
      <div className="alert warn"><strong>Never look for, open or download the material.</strong> You can decide everything here without seeing it. If you come across it by accident, close it and don’t copy it.</div>

      <section className="stack" aria-labelledby="list">
        <h2 id="list">Incidents</h2>
        {incidents.length === 0 ? (
          <div className="empty">None.</div>
        ) : (
          <div className="table-wrap">
            <table style={{ width: '100%' }}>
              <thead><tr><th align="left">When</th><th align="left">Status</th><th align="left">What it is</th><th align="left">Found by</th><th align="left">Open</th></tr></thead>
              <tbody>
                {incidents.map((i) => (
                  <tr key={i.id}>
                    <td>{when(i.createdAt)}</td>
                    <td><strong>{STATUS_WORDS[statusOf(i)]}</strong></td>
                    <td>{CLASS_WORDS[i.classification]}</td>
                    <td>{SOURCE_WORDS[i.source]}</td>
                    <td><Link href={`/moderation/incidents/${i.id}`}>Details</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card-surface stack" aria-labelledby="ready">
        <h2 id="ready">Before everyone can share</h2>
        <p className="muted" style={{ margin: 0 }}>{open ? 'Sharing is open to everyone with an account.' : 'Only admins and invited testers can share for now, even if sign-ups are open.'}</p>
        <ul style={{ margin: 0 }}>
          {checks.map((c) => <li key={c.label}>{c.ok ? '✓' : '○'} <strong>{c.label}</strong>{!c.ok && <span className="muted"> · {c.todo}</span>}</li>)}
        </ul>
        <form action={safetySettingsAction} className="stack">
          <h3 style={{ marginBottom: 0 }}>Who NCMEC should contact</h3>
          <div className="row">
            <div className="field grow"><label htmlFor="firstName">First name</label><input id="firstName" name="firstName" defaultValue={contact?.firstName ?? ''} required maxLength={100} /></div>
            <div className="field grow" style={{ marginTop: 0 }}><label htmlFor="lastName">Last name</label><input id="lastName" name="lastName" defaultValue={contact?.lastName ?? ''} required maxLength={100} /></div>
          </div>
          <p className="hint">At {address}. Change it on the <a href="/admin">admin dashboard</a>.</p>
          {ready && <label className="check"><input type="checkbox" name="open" defaultChecked={contact?.open === true} /><span>Let everyone with an account share</span></label>}
          <div><button className="btn small">Save</button></div>
        </form>
      </section>
    </div>
  );
}
