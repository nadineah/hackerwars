import { when } from '@/lib/admin-time';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { decideGoneAction, escalateReportAction, moderatorUnpublishAction, resolveReportAction } from '@/app/actions';
import { listGoneReports } from '@/lib/repo/gone';
import { listCollectionReports, listHiddenCollections } from '@/lib/repo/collections';
import { moderateCollectionAction } from '@/app/collections/actions';
import { suspendAction } from './themes/actions';
import { HIDES_PER_DAY, listModerationLog, listReports } from '@/lib/repo/moderation';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { moderationSettings, reportLabel } from '@/lib/review/policy';
import { ReportRules, UploadRules } from './rules';
import { listCases } from '@/lib/repo/copyright';
import { listTasks } from '@/lib/repo/tasks';
import { listIncidents } from '@/lib/safety/incidents';
import { CopyrightSection, TasksSection } from './sections';

export const metadata: Metadata = { title: 'Moderation', robots: { index: false } };
export const dynamic = 'force-dynamic';


export default async function Moderation({ searchParams }: { searchParams: Promise<{ status?: string; problem?: string }> }) {
  const user = await currentUser();
  // Do not reveal that this area exists to anyone else.
  if (!user || user.role !== 'moderator') notFound();
  const sp = await searchParams;
  const status = sp.status === 'actioned' || sp.status === 'dismissed' || sp.status === 'all' ? sp.status : 'open';
  const reports = await listReports(db(), user.id, status);
  const waitingThemes = (await db().find('submissions', null, { newest: 'createdAt', limit: 2000 })).filter((s) => ['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR'].includes(s.status));
  // themes that are gone, reported by someone who still has them (repo/gone.ts)
  const goneReports = await listGoneReports(db(), user.id);
  // collections whose name or description someone reported (repo/collections.ts)
  const collectionReports = await listCollectionReports(db(), user.id);
  // collections a moderator made private: allowed again from here (a collection's own page has no moderator's card)
  const hiddenCollections = await listHiddenCollections(db(), user.id);
  const log = await listModerationLog(db(), user.id, 50);
  const now = Date.now();
  const tasks = await listTasks(db(), user.id, now);
  const cases = await listCases(db(), user.id);
  // child safety: counts only here (the incidents page has the rest, and never any material)
  const incidents = (await listIncidents(db(), user.id)).filter((i) => i.open);
  const summary = [
    { label: 'Themes awaiting review', n: waitingThemes.length, note: waitingThemes.some((s) => s.flagged) ? `${waitingThemes.filter((s) => s.flagged).length} flagged` : '', href: '/moderation/themes', urgent: waitingThemes.some((s) => s.flagged) },
    { label: 'To do', n: tasks.open.length, note: tasks.overdue.length ? `${tasks.overdue.length} late` : '', href: '#tasks', urgent: tasks.open.some((x) => x.priority === 'urgent') },
    { label: 'Child safety incidents open', n: incidents.length, note: incidents.filter((i) => i.report.state === 'failed' || i.account.state === 'failed' || i.evidence.state === 'failed').length ? 'something failed' : '', href: '/moderation/incidents', urgent: incidents.length > 0 },
    { label: 'Copyright cases open', n: cases.length, note: '', href: '#copyright', urgent: false },
    { label: 'Reports open', n: status === 'open' ? reports.length : 0, note: status === 'open' ? '' : '(see Open)', href: '#reports', urgent: false },
  ];
  const reason = reportLabel;
  const settings = await moderationSettings(db());

  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1>Moderation</h1>
      <div className="row"><Link className="btn small" href="/moderation/themes">Theme moderation</Link><Link className="btn secondary small" href="/moderation/history">History</Link><Link className="btn secondary small" href="/moderation/incidents">Child safety incidents</Link><Link className="btn secondary small" href="/moderation/dmca">Copyright agent</Link></div>
      <ul className="row" aria-label="Summary" style={{ listStyle: 'none', padding: 0, flexWrap: 'wrap', gap: 10 }}>
        {summary.map((c) => (
          <li key={c.label}>
            <Link href={c.href} className="card-surface" style={{ display: 'block', padding: '10px 14px', minWidth: 150, textDecoration: 'none', color: 'inherit', borderLeft: c.urgent && c.n ? '4px solid #d33' : undefined }}>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{c.n}</div>
              <div className="small">{c.label}</div>
              {c.note && <div className="muted small">{c.note}</div>}
            </Link>
          </li>
        ))}
      </ul>
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      <section className="stack" aria-label="The rules" style={{ gap: 10 }}>
        <ReportRules settings={settings} />
        <UploadRules settings={settings} />
      </section>
      <TasksSection tasks={tasks.open} now={now} />
      <CopyrightSection cases={cases} />
      {hiddenCollections.length > 0 && (
        <section className="stack" aria-labelledby="collections-hidden">
          <h2 id="collections-hidden">Collections made private by a moderator</h2>
          <p className="muted small">Only its maker sees each of these. Allowing one again tells its maker, who can then make it public.</p>
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {hiddenCollections.map((c) => (
              <li key={c.id} className="card-surface spread">
                <span><strong><Link href={`/collections/${c.slug}`}>{c.title}</Link></strong> <span className="muted small">· by @{c.owner}</span></span>
                <form action={moderateCollectionAction}>
                  <input type="hidden" name="collectionId" value={c.id} />
                  <button className="btn secondary small" name="action" value="show">Allow it again</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      {collectionReports.length > 0 && (
        <section className="stack" aria-labelledby="collection-reports">
          <h2 id="collection-reports">Reports of collections</h2>
          <p className="muted small">About a collection’s name or description only. Making one private leaves its themes as they are, and tells its maker.</p>
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {collectionReports.map((r) => (
              <li key={r.id} className="card-surface stack">
                <div>
                  <strong><Link href={`/collections/${r.slug}`}>{r.title}</Link></strong> <span className="muted small">· by @{r.owner} · reported {when(r.createdAt)}</span>
                  {r.description && <p className="small" style={{ margin: '4px 0 0' }}>{r.description}</p>}
                </div>
                <p style={{ margin: 0 }}><span className="muted small">The report:</span> {r.detail}</p>
                <form action={moderateCollectionAction} className="row">
                  <input type="hidden" name="collectionId" value={r.collectionId} />
                  <button className="btn danger small" name="action" value="hide">Make the collection private</button>
                  <button className="btn secondary small" name="action" value="dismiss">Dismiss</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {goneReports.length > 0 && (
        <section className="stack" id="gone">
          <h2>Reports of themes that are gone</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Someone who still has one of these installed reported it. Nothing of the theme is kept, so it can’t be looked at here: only its record (which theme, the fingerprints of its pictures, when) and whether its maker has an account now. If a report describes the sexual abuse of a child, the person reporting holds the only copy: they were told to report it to NCMEC.
          </p>
          <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
            {goneReports.map((g) => (
              <li key={g.themeId} className="card-surface stack">
                <div>
                  <strong>{g.slug}</strong> <span className="muted small">for {g.hostname} · {g.publishedAt ? `published ${when(g.publishedAt)} · ` : ''}removed {when(g.deletedAt)} · {g.pictures} {g.pictures === 1 ? 'picture' : 'pictures'}{g.blocked ? ' · its pictures are blocked' : ''}</span>
                  <div className="muted small">
                    {g.makers.length ? `Its maker has ${g.makers.length === 1 ? 'an account' : `${g.makers.length} accounts`} now: ${g.makers.map((m) => `@${m.username || m.uid}${m.paused ? ' (sharing paused)' : ''}`).join(', ')}` : 'Its maker has no account now.'}
                  </div>
                </div>
                {g.reports.map((r) => (
                  <blockquote key={r.id} className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                    {r.detail}
                    <div className="small">reported by {r.reporter ?? 'someone'} · {when(r.createdAt)}</div>
                  </blockquote>
                ))}
                <form action={decideGoneAction} className="row" style={{ alignItems: 'flex-end' }}>
                  <input type="hidden" name="themeId" value={g.themeId} />
                  <div className="field grow"><label htmlFor={`gone-${g.themeId}`}>Note (kept in the log)</label><input id={`gone-${g.themeId}`} name="note" maxLength={300} /></div>
                  <button className="btn danger small" name="action" value="block" title="Its exact pictures can never be uploaded again; its maker’s accounts may not share, and cannot be deleted, until you lift it">Block its pictures, pause its maker</button>
                  {g.blocked && <button className="btn secondary small" name="action" value="lift">Lift that</button>}
                  <button className="btn secondary small" name="action" value="dismiss">Dismiss</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      <nav className="row" aria-label="Report status" id="reports">
        {(['open', 'actioned', 'dismissed', 'all'] as const).map((s) => (
          <Link key={s} className={status === s ? 'btn small' : 'btn secondary small'} href={`/moderation?status=${s}`} aria-current={status === s ? 'page' : undefined}>
            {s[0].toUpperCase() + s.slice(1)}
          </Link>
        ))}
      </nav>
      {reports.length === 0 ? (
        <div className="empty">No {status === 'all' ? '' : status} reports.</div>
      ) : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
          {reports.map((r) => (
            <li key={r.id} className="card-surface stack">
              <div className="spread">
                <div>
                  <strong>{r.themeTitle}</strong> <span className="muted small">by {r.ownerUsername} · {r.hidden ? 'hidden until you decide' : r.themeStatus}</span>
                  <div className="muted small">
                    {reason(r.reason)} · {when(r.createdAt)} · reported by {r.reporter ?? 'a visitor'}
                  </div>
                </div>
                {r.themeStatus === 'published' && (
                  <Link className="btn secondary small" href={`/themes/${r.themeSlug}`}>
                    View theme
                  </Link>
                )}
              </div>
              {r.claim && (
                <div className="alert warn">
                  <strong>Copyright notice (DMCA).</strong> Sworn to by {r.claim.name}.
                  <dl className="facts" style={{ marginTop: 8 }}>
                    <dt>Their work</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{r.claim.work}</dd>
                    <dt>Email</dt><dd><a href={`mailto:${r.claim.email}`}>{r.claim.email}</a></dd>
                    <dt>Address, phone</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{r.claim.contact}</dd>
                  </dl>
                </div>
              )}
              {r.detail && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.detail}</p>}
              {r.status === 'open' && r.whyNotHidden && (
                <p className="muted small" style={{ margin: 0 }}>
                  A report of {r.hideKind === 'violent' ? 'violent, hateful or disturbing' : 'sexual'} content that did not hide it: {{ cleared: 'this version was cleared after an earlier review', distrusted: 'this person’s earlier hiding reports were dismissed too often', allowance: `this person’s reports of this kind already hid the most themes allowed today (${r.hideKind === 'violent' ? HIDES_PER_DAY.violent : HIDES_PER_DAY.sexual})` }[r.whyNotHidden]}.
                </p>
              )}
              {r.status === 'open' && r.previewMediaId && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/media/${r.previewMediaId}`} alt={`Preview of ${r.themeTitle}`} style={{ maxWidth: 420, borderRadius: 9 }} />
              )}
              {r.status === 'open' && r.css && <details className="source"><summary>Its CSS</summary><pre>{r.css}</pre></details>}
              {r.status === 'open' && r.claim ? (
                <p className="muted small" style={{ margin: 0 }}>Handled as a copyright case (above).</p>
              ) : r.status === 'open' ? (
                <form action={resolveReportAction} className="stack">
                  <input type="hidden" name="reportId" value={r.id} />
                  <div className="field">
                    <label htmlFor={`note-${r.id}`}>Note (kept in the audit log)</label>
                    <input id={`note-${r.id}`} name="note" maxLength={300} />
                  </div>
                  <div className="row">
                    <button className="btn danger small" name="action" value="unpublish">
                      Remove theme
                    </button>
                    <button className="btn secondary small" name="action" value="dismiss">
                      {r.hidden ? 'Nothing wrong, restore it' : 'Nothing wrong'}
                    </button>
                  </div>
                </form>
              ) : null}
              {r.status === 'open' && !r.claim && (
                // it turns out to involve a child: the child safety path (pictures held from everyone; NCMEC on an admin's say)
                <form action={escalateReportAction} className="row" style={{ alignItems: 'flex-end' }}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <div className="field grow"><label htmlFor={`child-${r.id}`}>Note (kept in the incident’s log)</label><input id={`child-${r.id}`} name="note" maxLength={300} /></div>
                  <button className="btn danger small">It involves a child</button>
                </form>
              )}
              {r.status === 'open' && !r.claim && r.themeStatus === 'published' && (
                // most reports never hide a theme by themselves: an admin can, at once, while looking into it
                <form action={suspendAction} className="row" style={{ alignItems: 'flex-end' }}>
                  <input type="hidden" name="themeId" value={r.themeId} />
                  <input type="hidden" name="back" value="/moderation?status=open" />
                  <div className="field grow"><label htmlFor={`why-${r.id}`}>Why hide it now (internal)</label><input id={`why-${r.id}`} name="reason" maxLength={300} required minLength={10} /></div>
                  <label className="check small"><input type="checkbox" name="confirm" required /> <span>Hide it</span></label>
                  <button className="btn secondary small">Hide while I look</button>
                </form>
              )}
              {r.status === 'open' ? null : (
                <p className="muted small" style={{ margin: 0 }}>
                  {r.status === 'actioned' ? 'Actioned' : 'Dismissed'} {r.resolvedAt ? when(r.resolvedAt) : ''}
                  {r.resolutionNote ? `: ${r.resolutionNote}` : ''}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="log">
        <h2 id="log">Audit log</h2>
        <div className="table-wrap">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th align="left">When</th>
                <th align="left">Who</th>
                <th align="left">Action</th>
                <th align="left">Theme</th>
                <th align="left">Note</th>
              </tr>
            </thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id}>
                  <td>{when(l.createdAt)}</td>
                  <td>{l.actor ?? 'system'}</td>
                  <td>{l.action}</td>
                  <td>{l.themeTitle ?? '(deleted)'}</td>
                  <td>{l.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form action={moderatorUnpublishAction} className="row" style={{ marginTop: 16 }}>
          <label className="visually-hidden" htmlFor="direct-id">
            Theme id to unpublish
          </label>
          <input id="direct-id" name="themeId" placeholder="Theme id (direct unpublish)" required />
          <input name="note" placeholder="Reason" aria-label="Reason" maxLength={300} />
          <button className="btn danger small">Unpublish</button>
        </form>
      </section>
    </div>
  );
}
