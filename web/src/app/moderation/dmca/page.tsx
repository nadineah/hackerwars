import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { dmca, dmcaHealth, postalLines, type Postal } from '@/lib/dmca';
import { listCases } from '@/lib/repo/copyright';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { saveDmcaAction } from './actions';

export const metadata: Metadata = { title: 'Copyright agent', robots: { index: false } };
export const dynamic = 'force-dynamic';

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/**
 * The DMCA designated agent and its registration: the one place these are kept (lib/dmca.ts). The public Copyright Policy,
 * the copyright address the inbox sorts by, and renewal reminders on the to-do list all come from here.
 */
export default async function DmcaAgent({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const { saved } = await searchParams;
  const s = await dmca(db());
  const h = dmcaHealth(s);
  const [openCases, copyrightMail] = await Promise.all([listCases(db(), user.id, true), db().find('inbox', ['shelf', '==', 'copyright'], { limit: 500 })]);
  const unread = copyrightMail.filter((m) => m.unread).length;

  const renewal =
    h.renewal.level === 'overdue' ? (
      <div className="alert error" role="alert"><strong>The registration expired on {day(s.registration.renewBy)}.</strong> Renew it at the Copyright Office now, then update the deadline below.</div>
    ) : h.renewal.level === 'urgent' ? (
      <div className="alert error" role="alert"><strong>Renew within {h.renewal.days} days</strong> (by {day(s.registration.renewBy)}).</div>
    ) : h.renewal.level === 'soon' ? (
      <div className="alert warn"><strong>Renewal is due in {h.renewal.days} days</strong> (by {day(s.registration.renewBy)}). Reminders are on the to-do list.</div>
    ) : null;

  const address = (p: string, v: Postal) => (
    <div className="stack" style={{ gap: 8 }}>
      <div className="field"><label htmlFor={`${p}.street`}>Street</label><input id={`${p}.street`} name={`${p}.street`} defaultValue={v.street} required maxLength={200} /></div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field grow"><label htmlFor={`${p}.city`}>City</label><input id={`${p}.city`} name={`${p}.city`} defaultValue={v.city} required maxLength={100} /></div>
        <div className="field"><label htmlFor={`${p}.state`}>State</label><input id={`${p}.state`} name={`${p}.state`} defaultValue={v.state} required maxLength={100} /></div>
        <div className="field"><label htmlFor={`${p}.zip`}>ZIP code</label><input id={`${p}.zip`} name={`${p}.zip`} defaultValue={v.zip} required maxLength={20} /></div>
      </div>
      <div className="field"><label htmlFor={`${p}.country`}>Country</label><input id={`${p}.country`} name={`${p}.country`} defaultValue={v.country} required maxLength={100} /></div>
    </div>
  );

  return (
    <div className="stack">
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / Copyright agent</p>
      <h1 style={{ margin: 0 }}>Copyright agent (DMCA)</h1>
      <p className="muted" style={{ margin: 0 }}>
        The designated agent and its registration with the U.S. Copyright Office, kept here once. The public{' '}
        <Link href="/copyright">Copyright Policy</Link>, the copyright address the inbox sorts mail by, and the renewal reminders all use it.
        Registering an agent is one condition of the DMCA safe harbor, not a guarantee of it.
      </p>
      {saved && <div className="alert ok" role="status">Saved. The Copyright Policy shows it now.</div>}
      {renewal}
      {h.verification.stale && <div className="alert warn">The directory entry was last checked on {day(s.registration.verifiedOn)}, over a year ago. Look it up and record today’s date below.</div>}
      {s.registration.status !== 'active' && <div className="alert error" role="alert">The registration was recorded as <strong>{s.registration.status}</strong> when it was last checked.</div>}

      <div className="two-col">
        <section className="card-surface stack" aria-labelledby="reg">
          <h2 id="reg">Registration</h2>
          <dl className="facts">
            <dt>Number</dt><dd><strong>{s.registration.number}</strong></dd>
            <dt>Status</dt><dd>{s.registration.status === 'active' ? 'Active' : s.registration.status} when last checked, on {day(s.registration.verifiedOn)}</dd>
            <dt>Effective</dt><dd>{day(s.registration.effectiveDate)}</dd>
            <dt>Renew by</dt><dd>{day(s.registration.renewBy)} <span className="muted small">({h.renewal.days >= 0 ? `${h.renewal.days} days` : `${-h.renewal.days} days ago`})</span></dd>
            <dt>Also known as</dt><dd>{s.registration.alternateNames.join(', ') || <span className="muted">none</span>}</dd>
            <dt>Directory</dt><dd><a href={s.registration.directoryUrl} target="_blank" rel="noopener noreferrer">Copyright Office DMCA directory</a> <span className="muted small">(search for {s.provider.legalName})</span></dd>
          </dl>
        </section>
        <section className="card-surface stack" aria-labelledby="agent">
          <h2 id="agent">Designated agent</h2>
          <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
            {s.agent.name}{'\n'}{s.agent.organization}{'\n'}{postalLines(s.agent).join('\n')}
          </p>
          <p style={{ margin: 0 }}>{s.agent.phone} · <a href={`mailto:${s.agent.email}`}>{s.agent.email}</a></p>
          <p className="muted small" style={{ margin: 0 }}>Service provider: {s.provider.legalName}, {postalLines(s.provider).join(', ')}</p>
        </section>
      </div>

      <section className="card-surface stack" aria-labelledby="work">
        <h2 id="work">Copyright work</h2>
        <div className="row">
          <Link className="btn secondary small" href="/moderation#copyright">Copyright cases ({openCases.length} open)</Link>
          <Link className="btn secondary small" href="/moderation/inbox?box=copyright">Copyright mail{unread ? ` (${unread} unread)` : ''}</Link>
          <Link className="btn secondary small" href="/copyright">Public Copyright Policy</Link>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Mail to {s.agent.email} is sorted into the Copyright box (read only: replies are sent from the mail account). Notices, takedowns,
          counter-notices and their business-day restore dates, court notices and repeat-infringer reviews are handled in the copyright cases.
        </p>
      </section>

      <form action={saveDmcaAction} className="card-surface stack" aria-labelledby="edit">
        <h2 id="edit">Change</h2>
        <p className="muted small" style={{ margin: 0 }}>For a renewal or an amendment: change what the Copyright Office changed, and record when you checked the directory. Every change is kept in the audit trail.</p>

        <fieldset className="stack">
          <legend>Registration</legend>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field"><label htmlFor="registration.number">Number</label><input id="registration.number" name="registration.number" defaultValue={s.registration.number} required maxLength={40} /></div>
            <div className="field"><label htmlFor="registration.effectiveDate">Effective date</label><input id="registration.effectiveDate" name="registration.effectiveDate" type="date" defaultValue={s.registration.effectiveDate} required /></div>
            <div className="field"><label htmlFor="registration.renewBy">Renew by</label><input id="registration.renewBy" name="registration.renewBy" type="date" defaultValue={s.registration.renewBy} required /></div>
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field">
              <label htmlFor="registration.status">Status when last checked</label>
              <select id="registration.status" name="registration.status" defaultValue={s.registration.status}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="expired">Expired</option>
                <option value="unknown">Not known</option>
              </select>
            </div>
            <div className="field"><label htmlFor="registration.verifiedOn">Last checked on</label><input id="registration.verifiedOn" name="registration.verifiedOn" type="date" defaultValue={s.registration.verifiedOn} required /></div>
            <label className="check small"><input type="checkbox" name="checkedToday" /> <span>I checked the directory today</span></label>
          </div>
          <div className="field"><label htmlFor="registration.alternateNames">Alternate names (one per line)</label><textarea id="registration.alternateNames" name="registration.alternateNames" defaultValue={s.registration.alternateNames.join('\n')} rows={3} /></div>
          <div className="field"><label htmlFor="registration.directoryUrl">Directory address</label><input id="registration.directoryUrl" name="registration.directoryUrl" type="url" defaultValue={s.registration.directoryUrl} required pattern="https://dmca\.copyright\.gov/.*" /></div>
        </fieldset>

        <fieldset className="stack">
          <legend>Designated agent (shown on the Copyright Policy)</legend>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field grow"><label htmlFor="agent.name">Agent name</label><input id="agent.name" name="agent.name" defaultValue={s.agent.name} required maxLength={200} /></div>
            <div className="field grow"><label htmlFor="agent.organization">Organization</label><input id="agent.organization" name="agent.organization" defaultValue={s.agent.organization} required maxLength={200} /></div>
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field grow"><label htmlFor="agent.phone">Telephone</label><input id="agent.phone" name="agent.phone" type="tel" defaultValue={s.agent.phone} required maxLength={40} /></div>
            <div className="field grow"><label htmlFor="agent.email">Email</label><input id="agent.email" name="agent.email" type="email" defaultValue={s.agent.email} required /></div>
          </div>
          {address('agent', s.agent)}
        </fieldset>

        <fieldset className="stack">
          <legend>Service provider</legend>
          <div className="field"><label htmlFor="provider.legalName">Legal name</label><input id="provider.legalName" name="provider.legalName" defaultValue={s.provider.legalName} required maxLength={200} /></div>
          {address('provider', s.provider)}
        </fieldset>

        <div className="field"><label htmlFor="notes">Notes (admins only, never shown publicly)</label><textarea id="notes" name="notes" defaultValue={s.notes} rows={3} maxLength={2000} /></div>
        <div className="row"><button className="btn">Save</button></div>
        {s.updatedAt && <p className="muted small" style={{ margin: 0 }}>Last changed {new Date(s.updatedAt).toUTCString().slice(0, 22)} UTC.</p>}
      </form>
    </div>
  );
}
