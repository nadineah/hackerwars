import { when } from '@/lib/admin-time';
import Link from 'next/link';
import Flash from '@/components/Flash';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { listQueue, overview, type QueueFilter } from '@/lib/review/admin';
import { CATEGORIES } from '@/lib/review/policy';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import type { CheckResult } from '@/lib/tables';

export const metadata: Metadata = { title: 'Theme moderation', robots: { index: false } };
export const dynamic = 'force-dynamic';

const STATUSES = ['waiting', 'SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED', 'all'];
const age = (ms: number) => (ms <= 0 ? '' : ms < 3600_000 ? `${Math.round(ms / 60_000)} min` : ms < 86_400_000 ? `${Math.round(ms / 3600_000)} h` : `${Math.round(ms / 86_400_000)} d`);
const COLOR: Record<CheckResult, string> = { PASSED: '#2e7d32', FLAGGED: '#b26a00', FAILED: '#c62828', ERROR: '#c62828', NOT_CONFIGURED: '#6d6d6d', SKIPPED: '#6d6d6d', PENDING: '#6d6d6d', RUNNING: '#1565c0' };
const SHORT: Record<string, string> = { validation: 'Val', security: 'Sec', assets: 'Art', hash: 'Hash', text: 'Text', images: 'Img', technical: 'Tech', script: 'JS' };

export default async function ThemeModeration({ searchParams }: { searchParams: Promise<QueueFilter & { done?: string; problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const sp = await searchParams;
  const o = await overview(db(), user.id);
  const rows = await listQueue(db(), user.id, sp);
  return (
    <div className="stack" style={{ gap: 22 }}>
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / Themes</p>
      <div className="spread">
        <h1 style={{ margin: 0 }}>Theme moderation</h1>
        <div className="row"><Link className="btn secondary small" href="/moderation/themes/users">Publishing restrictions</Link><Link className="btn secondary small" href="/moderation/themes/settings">Settings</Link></div>
      </div>
      {sp.done && <Flash key={sp.done} param="done">{sp.done}</Flash>}
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      <p className="muted small" style={{ margin: 0 }}>Every public theme, and every update to one, waits here for your decision. Automated checks help; they never publish anything.</p>

      <ul className="row" aria-label="Summary" style={{ listStyle: 'none', padding: 0, flexWrap: 'wrap', gap: 10 }}>
        {o.counts.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className="card-surface" style={{ display: 'block', padding: '10px 14px', minWidth: 150, textDecoration: 'none', color: 'inherit', borderLeft: c.urgent && c.n ? '4px solid #d33' : undefined }}>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{c.n}</div>
              <div className="small">{c.label}</div>
            </Link>
          </li>
        ))}
      </ul>

      <section className="card-surface stack" aria-labelledby="providers">
        <h2 id="providers" style={{ margin: 0 }}>Checks and providers</h2>
        <ul className="stack small" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {o.providers.map((p) => (
            <li key={p.name}>
              <span className="badge" style={{ background: p.state === 'ok' ? '#e6f4ea' : '#fdecea', color: p.state === 'ok' ? '#1e4620' : '#7a1c1c' }}>{p.state === 'ok' ? 'Working' : p.state === 'stub' ? 'Not configured (stub)' : p.state === 'not_configured' ? 'Not configured' : 'Error'}</span> <strong>{p.name}</strong>: {p.detail}
            </li>
          ))}
        </ul>
      </section>

      <form className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }} aria-label="Filter submissions">
        <div className="field"><label htmlFor="q">Search</label><input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="Theme, maker or website" /></div>
        <div className="field"><label htmlFor="status">Status</label><select id="status" name="status" defaultValue={sp.status ?? 'waiting'}>{STATUSES.map((s) => <option key={s} value={s}>{s === 'waiting' ? 'Waiting for review' : s === 'all' ? 'All' : s.replace('_', ' ').toLowerCase()}</option>)}</select></div>
        <div className="field"><label htmlFor="type">Type</label><select id="type" name="type" defaultValue={sp.type ?? ''}><option value="">Any</option><option value="new">New theme</option><option value="update">Update</option></select></div>
        <div className="field"><label htmlFor="category">Moderation category</label><select id="category" name="category" defaultValue={sp.category ?? ''}><option value="">Any</option>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.guideline} ({k})</option>)}</select></div>
        <div className="field"><label htmlFor="site">Website</label><input id="site" name="site" defaultValue={sp.site ?? ''} placeholder="www.youtube.com" /></div>
        <div className="field"><label htmlFor="user">Maker (username)</label><input id="user" name="user" defaultValue={sp.user ?? ''} /></div>
        <div className="field"><label htmlFor="from">From</label><input id="from" name="from" type="date" defaultValue={sp.from ?? ''} /></div>
        <div className="field"><label htmlFor="to">To</label><input id="to" name="to" type="date" defaultValue={sp.to ?? ''} /></div>
        <label className="check small"><input type="checkbox" name="flagged" value="1" defaultChecked={!!sp.flagged} /> <span>Flagged only</span></label>
        <label className="check small"><input type="checkbox" name="failed" value="1" defaultChecked={!!sp.failed} /> <span>Failed or errored checks</span></label>
        <div className="field"><label htmlFor="sort">Sort</label><select id="sort" name="sort" defaultValue={sp.sort ?? 'priority'}><option value="priority">Moderation priority</option><option value="age">Longest waiting</option><option value="date">Newest</option></select></div>
        <button className="btn small">Show</button>
      </form>

      {rows.length === 0 ? (
        <div className="empty">Nothing here.</div>
      ) : (
        <div className="table-wrap">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left' }}>
                <th></th><th>Theme</th><th>Website</th><th>Maker</th><th>Type</th><th>Version</th><th>Submitted</th><th>Status</th><th>Checks</th><th>Flags</th><th>Past violations</th><th>Waiting</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={{ borderTop: '1px solid var(--line, #ddd)', background: r.flagged ? 'rgba(255,170,0,.08)' : undefined }}>
                  <td>{r.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/media/${r.thumb}`} alt="" width={72} style={{ borderRadius: 6 }} />
                  ) : <span className="muted small">no picture</span>}</td>
                  <td><Link href={`/moderation/themes/${r.id}`}><strong>{r.title}</strong></Link>{r.hasScript && <span className="badge" style={{ marginLeft: 6, background: '#fff4e5', color: '#8a5300' }} title="This submission includes a script: read it before deciding">JavaScript</span>}{r.intensity && <div className="muted small">{r.intensity}</div>}</td>
                  <td className="small">{r.hostname}</td>
                  <td className="small">{r.submitter}</td>
                  <td className="small">{r.type === 'new' ? 'New' : 'Update'}</td>
                  <td className="small">v{r.version}{r.liveVersion ? ` (live v${r.liveVersion})` : ''}</td>
                  <td className="small">{when(r.createdAt)}</td>
                  <td className="small">{r.status.replace('_', ' ').toLowerCase()}</td>
                  <td className="small" style={{ whiteSpace: 'nowrap' }}>{Object.entries(r.summary).map(([k, v]) => <span key={k} title={`${k}: ${v}`} style={{ color: COLOR[v as CheckResult], marginRight: 4 }}>{SHORT[k]}{v === 'PASSED' ? '✓' : v === 'FLAGGED' ? '!' : v === 'NOT_CONFIGURED' ? '–' : v === 'SKIPPED' ? '·' : '✗'}</span>)}</td>
                  <td className="small">{r.categories.join(', ')}</td>
                  <td className="small">{r.previousViolations || ''}</td>
                  <td className="small">{age(r.waitingMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Key: ✓ passed, ! flagged, ✗ failed or error, – not configured, · skipped. Submissions under a restricted safety hold are not listed here.</p>
    </div>
  );
}
