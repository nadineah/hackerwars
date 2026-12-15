import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { isOwnerRole } from '@/lib/review/admin';
import { ALWAYS_REQUIRED, CHECKS, POLICY_VERSION, TERMS_VERSION, moderationSettings } from '@/lib/review/policy';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { settingsAction } from '../actions';

export const metadata: Metadata = { title: 'Theme review settings', robots: { index: false } };
export const dynamic = 'force-dynamic';

/**
 * Theme review settings. There is no switch to publish without review (V1), security checks cannot be turned off, and
 * provider keys are server secrets, never settings here. Every change is written to the audit trail.
 */
export default async function ReviewSettings({ searchParams }: { searchParams: Promise<{ done?: string; problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const sp = await searchParams;
  const s = await moderationSettings(db());
  const owner = await isOwnerRole(db(), user.email);
  const num = (name: keyof typeof s, label: string, hint = '') => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type="number" defaultValue={String(s[name])} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
  return (
    <div className="stack" style={{ gap: 22 }}>
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / <Link href="/moderation/themes">Themes</Link> / Settings</p>
      <h1 style={{ margin: 0 }}>Theme review settings</h1>
      {sp.done && <div className="alert ok" role="status">{sp.done}</div>}
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      <p className="muted small" style={{ margin: 0 }}>Every public theme and update needs your approval: that cannot be switched off. Policy {POLICY_VERSION}; submission terms {TERMS_VERSION} (changed in the code, with the Terms page). Provider keys are set as server secrets (see docs/owner-actions-theme-review.md).</p>
      <form action={settingsAction} className="stack card-surface">
        <h2 style={{ margin: 0 }}>Limits</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {num('perDay', 'Submissions per person per day')}
          {num('outstanding', 'Waiting submissions per person')}
          {num('packageBytes', 'Largest theme package (bytes)')}
          {num('assetBytes', 'Largest single file (bytes)')}
          {num('assets', 'Most files in a theme')}
          {num('reportsPerDay', 'Reports per person per day')}
        </div>
        <h2 style={{ margin: 0 }}>Checks</h2>
        <fieldset className="stack" style={{ border: 0, padding: 0 }}>
          <legend className="small">Required before approval (others are shown, but an exception is not needed when they did not pass)</legend>
          {CHECKS.filter((c) => c.type !== 'hash').map((c) => (
            <label key={c.type} className="check small">
              <input type="checkbox" name={`required-${c.type}`} defaultChecked={s.required.includes(c.type)} disabled={ALWAYS_REQUIRED.includes(c.type)} />
              {ALWAYS_REQUIRED.includes(c.type) && <input type="hidden" name={`required-${c.type}`} value="on" />}
              <span>{c.name}{ALWAYS_REQUIRED.includes(c.type) ? ' (always)' : ''}</span>
            </label>
          ))}
        </fieldset>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {num('timeoutMs', 'Provider timeout (ms)')}
          {num('retries', 'Retries after a provider error')}
        </div>
        <div className="field">
          <label htmlFor="thresholds">Extra flag thresholds (category=score, one per line)</label>
          <textarea id="thresholds" name="thresholds" defaultValue={Object.entries(s.thresholds).map(([k, v]) => `${k}=${v}`).join('\n')} style={{ minHeight: 70 }} placeholder={'sexual=0.4\nviolence/graphic=0.5'} />
          <span className="hint">A category is always flagged when the provider flags it; these flag it earlier, from a lower score.</span>
        </div>
        <h2 style={{ margin: 0 }}>Known-CSAM hash matching</h2>
        <input type="hidden" name="requireHashMatchingShown" value={owner ? '1' : ''} disabled={!owner} />
        <label className="check small">
          <input type="checkbox" name="requireHashMatching" defaultChecked={s.requireHashMatching} disabled={!owner} />
          <span>Publication requires a configured, working hash-matching provider. With this on and no provider, nothing can be published.{owner ? '' : ' (Only the account owner can change this.)'}</span>
        </label>
        <h2 style={{ margin: 0 }}>People and records</h2>
        <label className="check small"><input type="checkbox" name="notifyByEmail" defaultChecked={s.notifyByEmail} /> <span>Email makers about their submissions (when email is set up)</span></label>
        {num('retentionDays', 'Days to keep review pictures of rejected, withdrawn and replaced submissions', 'Never deleted while a safety hold or investigation applies.')}
        <div><button className="btn">Save settings</button></div>
      </form>
    </div>
  );
}
