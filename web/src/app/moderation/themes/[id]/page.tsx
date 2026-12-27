import { scriptSections } from '../../../../../../theme-core/src';
import { whenExact } from '@/lib/admin-time';
import Link from 'next/link';
import Flash from '@/components/Flash';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { approvalProblems, submissionDetail } from '@/lib/review/admin';
import { assetChanges, cssChanges, metaChanges, readableCss } from '@/lib/review/diff';
import RefreshWhile from '@/components/RefreshWhile';
import { CHECKS, REJECTION_CATEGORIES, checkName, guidelineOf } from '@/lib/review/policy';
import { drawingsOf, isAnimated, spread } from '@/lib/safety/drawings';
import { db, extensionIds } from '@/lib/server';
import TryForReview from '@/components/TryForReview';
import { currentUser } from '@/lib/session';
import type { CheckResult } from '@/lib/tables';
import { AppError } from '@/lib/validation';
import { approveAction, changesAction, noteAction, reinstateAction, rejectAction, rerunAction, restoreAction, restrictAction, retryPublishAction, revokeScriptAction, suspendAction, unpublishThemeAction } from '../actions';

export const metadata: Metadata = { title: 'Review a theme', robots: { index: false } };
export const dynamic = 'force-dynamic';

const when = (ms: number | null) => (ms ? whenExact(ms) : '');
const COLOR: Record<CheckResult, string> = { PASSED: '#2e7d32', FLAGGED: '#b26a00', FAILED: '#c62828', ERROR: '#c62828', NOT_CONFIGURED: '#6d6d6d', SKIPPED: '#6d6d6d', PENDING: '#6d6d6d', RUNNING: '#1565c0' };
const Result = ({ r }: { r: CheckResult }) => <span className="badge" style={{ color: '#fff', background: COLOR[r] }}>{r.replace('_', ' ')}</span>;

/**
 * One submission. Nothing submitted is ever run here: pictures are shown as images re-made on the server (moving drawings
 * also as the SVG itself, but only inside an img, where it cannot run or load anything), and CSS and words are shown as text. Every button posts to an action that checks again that you are an admin.
 */
export default async function ReviewSubmission({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; problem?: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== 'moderator') notFound();
  const { id } = await params;
  const sp = await searchParams;
  const d = await submissionDetail(db(), user.id, id).catch((e: unknown) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const { sub } = d;
  const problems = await approvalProblems(db(), sub, {});
  const waiting = ['PENDING_REVIEW', 'CHECK_ERROR', 'SUBMITTED', 'PROCESSING'].includes(sub.status);
  const here = `/moderation/themes/${sub.id}`;
  const css = d.previous ? cssChanges(d.previous.css, d.css) : null;
  const meta = d.previous ? metaChanges(d.previous.meta, sub.meta) : [];
  const count = (k: string) => sub.assets.filter((a) => a.kind === k).length;
  const moving = drawingsOf(d.css ?? '').filter(isAnimated);

  return (
    <div className="stack" style={{ gap: 24 }}>
      {['SUBMITTED', 'PROCESSING'].includes(sub.status) && <RefreshWhile seconds={5} note="Checks are running: this page updates by itself." />}
      <p className="muted small" style={{ margin: 0 }}><Link href="/moderation">Moderation</Link> / <Link href="/moderation/themes">Themes</Link> / {sub.meta.title}</p>
      <div className="spread">
        <div>
          <h1 style={{ margin: '4px 0' }}>{sub.meta.title}</h1>
          <p className="muted" style={{ margin: 0 }}><span className="badge">{sub.status.replace('_', ' ')}</span> {sub.type === 'new' ? 'New theme' : `Update: v${sub.versionNumber} to replace v${sub.previousVersionNumber}`}</p>
        </div>
      </div>
      {d.theme?.hostname && <TryForReview extensionIds={extensionIds()} submissionId={sub.id} hostname={d.theme.hostname} />}
      {sp.done && <Flash key={sp.done} param="done">{sp.done}</Flash>}
      {sp.problem && <div className="alert error" role="alert">{sp.problem}</div>}
      {sub.status === 'APPROVED' && sub.publishError && (
        <form action={retryPublishAction} className="alert error stack" role="alert">
          <input type="hidden" name="submissionId" value={sub.id} />
          <div>Approved, but publishing failed: {sub.publishError}. The version that was published before is unchanged.</div>
          <div><button className="btn small">Publish again</button></div>
        </form>
      )}

      <div className="two-col">
        <div className="stack" style={{ gap: 22 }}>
          <section className="card-surface stack" aria-labelledby="info">
            <h2 id="info" style={{ margin: 0 }}>Theme</h2>
            <dl className="small" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 14px', margin: 0 }}>
              <dt>Name</dt><dd>{sub.meta.title}</dd>
              <dt>Description</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{sub.meta.description || <span className="muted">none</span>}</dd>
              <dt>Tags</dt><dd>{sub.meta.tags.join(', ') || <span className="muted">none</span>}</dd>
              <dt>Website</dt><dd>{d.theme?.hostname}</dd>
              <dt>Intensity</dt><dd>{sub.meta.tags.find((x) => ['subtle', 'themed', 'bold', 'ultra'].includes(x)) ?? <span className="muted">not given</span>}</dd>
              <dt>Appearance</dt><dd>{sub.meta.appearance}</dd>
              <dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{sub.meta.compatNotes || <span className="muted">none</span>}</dd>
              <dt>Change notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{d.changeNotes || <span className="muted">none</span>}</dd>
              <dt>Submission</dt><dd><code>{sub.id}</code></dd>
              <dt>Theme</dt><dd><code>{sub.themeId}</code>{d.theme && <> · {d.theme.status}{d.theme.publishedVersion ? ` v${d.theme.publishedVersion}` : ''}{d.theme.suspended ? ' (suspended)' : ''}{d.theme.removed ? ' (removed)' : ''}</>}</dd>
              <dt>Version</dt><dd><code>{sub.versionId}</code> (v{sub.versionNumber})</dd>
              <dt>Package</dt><dd><code>{sub.packageHash.slice(0, 16)}…</code> · {sub.packageBytes.toLocaleString()} bytes · {sub.assets.length} files</dd>
              <dt>Submitted</dt><dd>{when(sub.createdAt)}</dd>
              <dt>Policy</dt><dd>{sub.policyVersion}</dd>
            </dl>
          </section>

          <section className="card-surface stack" aria-labelledby="visual">
            <h2 id="visual" style={{ margin: 0 }}>Pictures</h2>
            {sub.restricted ? (
              <div className="alert error">Pictures are not shown: a safety flag holds them.</div>
            ) : (
              <>
                <p className="muted small" style={{ margin: 0 }}>Screenshots are the maker’s own; the rendered pictures were made on the server from what is really in the theme (drawings drawn from its CSS, pictures re-encoded).</p>
                <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  {sub.meta.previews.map((p) => (
                    <figure key={p.id} style={{ margin: 0 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/media/${p.mediaId}`} alt={p.alt || `${p.role} screenshot`} style={{ maxWidth: 320, borderRadius: 8, display: 'block' }} />
                      <figcaption className="small muted">{p.role} screenshot{p.alt ? `: ${p.alt}` : ''}</figcaption>
                    </figure>
                  ))}
                </div>
                <h3 style={{ margin: '8px 0 0' }}>Rendered for review ({d.assets.length})</h3>
                <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  {d.assets.map((a) => (
                    <figure key={a.id} style={{ margin: 0 }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/moderation/assets/${a.id}`} alt={`${a.kind} as rendered`} style={{ maxWidth: 200, maxHeight: 200, borderRadius: 6, display: 'block', background: '#fff', border: '1px solid #ddd' }} />
                      <figcaption className="small muted">{a.kind}</figcaption>
                    </figure>
                  ))}
                  {d.assets.length === 0 && <span className="muted small">None (see the assets check).</span>}
                </div>
                {moving.length > 0 && (
                  <>
                    <h3 style={{ margin: '8px 0 0' }}>Moving drawings, as people see them ({moving.length})</h3>
                    <p className="muted small" style={{ margin: 0 }}>The rendered pictures above show every part at once. Watch these for anything that only appears while they move. Shown as images, so a drawing cannot run anything here.</p>
                    <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                      {moving.map((svg, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <figure key={i} style={{ margin: 0 }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`} alt={`Moving drawing ${i + 1}`} style={{ width: 200, height: 200, objectFit: 'contain', borderRadius: 6, background: '#fff', border: '1px solid #ddd' }} />
                          {spread(svg) > 2 && <figcaption className="small" style={{ color: '#b26a00', maxWidth: 200 }}>Draws far outside its frame ({spread(svg).toFixed(1)}× its size): watch what moves in.</figcaption>}
                        </figure>
                      ))}
                    </div>
                  </>
                )}
                {d.previous?.meta && sub.type === 'update' && (
                  <>
                    <h3 style={{ margin: '8px 0 0' }}>{sub.status === 'PUBLISHED' ? 'Published before it' : 'Published now'} (v{d.previous.version})</h3>
                    <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                      {d.previous.meta.previews.map((p) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={p.id} src={`/media/${p.mediaId}`} alt={p.alt || `${p.role} screenshot (published)`} style={{ maxWidth: 240, borderRadius: 8 }} />
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </section>

          {(d.script || d.previous?.script) && (
            <section className="card-surface stack" aria-labelledby="javascript">
              <h2 id="javascript" style={{ margin: 0 }}>JavaScript</h2>
              {d.script ? (
                <>
                  <p className="small" style={{ margin: 0 }}>
                    <strong>This theme carries a script.</strong> If you approve, exactly this text is published with it. People who install the theme are shown the script and decide whether it runs; it runs on <code>{d.theme?.hostname ?? 'its website'}</code> only.
                    {d.previous ? (d.previous.script ? (d.previous.script.code === d.script.code ? ' It is the same script as in the published version.' : ' It differs from the script in the published version.') : ' The published version has no script.') : ''}
                  </p>
                  <p className="small" style={{ margin: 0 }}><strong>What its maker says it does:</strong> {d.script.about || '(nothing said)'}</p>
                  {d.script.siteCode && <p className="small" style={{ margin: 0, color: '#8a5300' }}><strong>It asks to run inside the website&rsquo;s own code</strong>, where it can use everything the site itself can.</p>}
                  <p className="small muted" style={{ margin: 0 }}>What the automatic scan and the AI reviewer found is under &ldquo;Script security review&rdquo; in the checks below. Both are advice: neither proves a script safe.</p>
                  <details className="source small" open><summary>The script ({d.script.code.length.toLocaleString()} characters, {d.script.code.split('\n').length} lines)</summary>{scriptSections(d.script.code, d.script.about).map((s) => (
                    <div key={`${s.name}-${s.from}`}>
                      <p className="small" style={{ margin: '8px 0 2px' }}><strong>Script &ldquo;{s.name}&rdquo;</strong>{s.about ? `: ${s.about}` : ''}</p>
                      <pre className="css">{s.lines.map((l, i) => `${String(s.from + i).padStart(4)}  ${l}`).join('\n')}</pre>
                    </div>
                  ))}</details>
                </>
              ) : (
                <p className="small" style={{ margin: 0 }}>This version has no script. The published version (v{d.previous!.version}) has one: approving this takes the script away.</p>
              )}
              {d.previous?.script && d.script && d.previous.script.code !== d.script.code && <details className="source small"><summary>The published script (v{d.previous.version})</summary><pre className="css">{d.previous.script.code}</pre></details>}
            </section>
          )}

          <section className="card-surface stack" aria-labelledby="checks">
            <h2 id="checks" style={{ margin: 0 }}>Automated checks</h2>
            {CHECKS.map((c) => {
              const r = d.latest[c.type];
              const older = d.runs.filter((x) => x.check === c.type && x.id !== r?.id);
              return (
                <div key={c.type} className="stack" style={{ borderTop: '1px solid var(--line, #ddd)', paddingTop: 10 }}>
                  <div className="spread">
                    <div><strong>{c.name}</strong> {r ? <Result r={r.result} /> : <Result r="PENDING" />}{r?.blocking && r.result !== 'PASSED' ? <span className="small" style={{ color: '#c62828' }}> blocking</span> : null}</div>
                    {waiting && !sub.restricted && (
                      <form action={rerunAction}><input type="hidden" name="submissionId" value={sub.id} /><input type="hidden" name="check" value={c.type} /><button className="btn secondary small">Run again</button></form>
                    )}
                  </div>
                  {r && (
                    <div className="small muted">{r.provider} · {r.providerVersion} · policy {r.policyVersion} · run {r.run} · {when(r.startedAt)}{r.finishedAt ? ` (${Math.max(0, r.finishedAt - r.startedAt)} ms)` : ''}{r.costUsd ? ` · ~$${r.costUsd.toFixed(4)}` : ''}</div>
                  )}
                  {r?.error && <div className="small" style={{ color: '#c62828' }}>{r.error}</div>}
                  {r && r.findings.length > 0 && (
                    <ul className="small" style={{ margin: 0 }}>{r.findings.map((f, i) => <li key={i} style={{ color: f.severity === 'block' ? '#c62828' : f.severity === 'warn' ? '#8a5300' : undefined }}>{f.message}</li>)}</ul>
                  )}
                  {r && r.categories.length > 0 && (
                    <details className="small"><summary>Categories ({r.categories.filter((x) => x.flagged).length} flagged)</summary>
                      <ul style={{ margin: 0 }}>{r.categories.map((x, i) => <li key={i} style={{ fontWeight: x.flagged ? 700 : 400 }}>{guidelineOf(x.name)} ({x.name}){x.score !== null ? `: ${x.score.toFixed(3)}` : ''} · {x.input}{x.flagged ? ' · flagged' : ''}</li>)}</ul>
                    </details>
                  )}
                  {r && (r.scans?.length ?? 0) > 0 && (
                    // what the known-material provider said, picture by picture: states and numbers only, never a picture or a link to one
                    <details className="small"><summary>Scans ({r.scans!.length}: {r.scans!.filter((x) => x.state === 'NO_MATCH').length} no match, {r.scans!.filter((x) => x.state === 'ERROR' || x.state === 'NOT_CONFIGURED').length} not screened{r.scans!.some((x) => x.state === 'MATCH') ? ', MATCH' : ''})</summary>
                      <div className="table-wrap"><table style={{ width: '100%' }}>
                        <thead><tr><th align="left">Item</th><th align="left">State</th><th align="left">Classification</th><th align="left">HTTP</th><th align="left">Tries</th><th align="left">Time</th><th align="left">When</th><th align="left">Error</th></tr></thead>
                        <tbody>{r.scans!.map((x, i) => (
                          <tr key={i}>
                            <td>{x.kind} {x.state === 'MATCH' ? '(restricted)' : <code>{x.sha256.slice(0, 12)}</code>}</td>
                            <td><strong>{x.state}</strong></td>
                            <td>{x.classification || '-'}{x.matchType ? ` (${x.matchType})` : ''}{x.test ? ' · provider test media' : ''}</td>
                            <td>{x.httpStatus || '-'}</td><td>{x.attempts}</td><td>{x.ms} ms</td><td>{when(x.at)}</td><td>{x.error}</td>
                          </tr>
                        ))}</tbody>
                      </table></div>
                    </details>
                  )}
                  {older.length > 0 && <details className="small"><summary>Earlier runs ({older.length})</summary><ul style={{ margin: 0 }}>{older.map((x) => <li key={x.id}>run {x.run}: {x.result === 'RUNNING' ? 'STOPPED (did not finish; a later run replaced it)' : x.result} · {when(x.startedAt)}{x.error ? ` · ${x.error}` : ''}</li>)}</ul></details>}
                </div>
              );
            })}
            {waiting && !sub.restricted && <form action={rerunAction}><input type="hidden" name="submissionId" value={sub.id} /><input type="hidden" name="check" value="all" /><button className="btn secondary small">Run every check again</button></form>}
            {sub.overrides.length > 0 && <div className="small"><strong>Exceptions recorded:</strong><ul style={{ margin: 0 }}>{sub.overrides.map((o, i) => <li key={i}>{checkName(o.check)}: {o.reason} ({when(o.at)})</li>)}</ul></div>}
          </section>

          <section className="card-surface stack" aria-labelledby="compare">
            <h2 id="compare" style={{ margin: 0 }}>{sub.type === 'update' ? `Compared with ${sub.status === 'PUBLISHED' ? 'the version before it' : 'the published'} v${d.previous?.version ?? '?'}` : 'What it contains'}</h2>
            {sub.type === 'update' && (
              <>
                {meta.length ? <ul className="small" style={{ margin: 0 }}>{meta.map((m) => <li key={m.field}><strong>{m.field}</strong>: <del>{m.before || '(empty)'}</del> → <ins>{m.after || '(empty)'}</ins></li>)}</ul> : <p className="small muted" style={{ margin: 0 }}>The listing did not change.</p>}
                {css && <p className="small" style={{ margin: 0 }}>CSS: {css.added.length} rules added or changed, {css.removed.length} removed or changed.</p>}
                {css && css.added.length > 0 && <details className="source small"><summary>Rules added or changed</summary><pre className="css">{readableCss(css.added.join('\n'))}</pre></details>}
                {css && css.removed.length > 0 && <details className="source small"><summary>Rules removed or changed</summary><pre className="css">{readableCss(css.removed.join('\n'))}</pre></details>}
              </>
            )}
            <p className="small" style={{ margin: 0 }}>{count('preview')} screenshots, {count('picture')} uploaded pictures, {count('drawing')} drawings.{d.previousAssets ? ` Compared with v${d.previous?.version}: ${assetChanges(d.previousAssets, sub.assets).added.length} added, ${assetChanges(d.previousAssets, sub.assets).removed.length} removed.` : ''}</p>
            <details className="source small"><summary>The submitted CSS ({d.css.length.toLocaleString()} characters)</summary><pre className="css">{readableCss(d.css)}</pre></details>
            {d.previous && <details className="source small"><summary>The published CSS (v{d.previous.version})</summary><pre className="css">{readableCss(d.previous.css)}</pre></details>}
          </section>

          <section className="card-surface stack" aria-labelledby="history">
            <h2 id="history" style={{ margin: 0 }}>History and notes</h2>
            <form action={noteAction} className="stack">
              <input type="hidden" name="targetType" value="submission" /><input type="hidden" name="targetId" value={sub.id} /><input type="hidden" name="back" value={here} />
              <div className="field"><label htmlFor="note">Private note (admins only)</label><textarea id="note" name="text" maxLength={2000} style={{ minHeight: 60 }} /></div>
              <div><button className="btn secondary small">Add note</button></div>
            </form>
            {d.notes.length > 0 && <ul className="small" style={{ margin: 0 }}>{d.notes.map((n) => <li key={n.id}><strong>{n.author}</strong> on the {n.targetType} · {when(n.at)}: <span style={{ whiteSpace: 'pre-wrap' }}>{n.text}</span></li>)}</ul>}
            <ul className="small" style={{ margin: 0 }}>{d.history.map((h, i) => <li key={i}>{when(h.at)} · <strong>{h.action}</strong> by {h.by}{h.reason ? `: ${h.reason}` : ''}{h.userText ? ` (told the maker: “${h.userText}”)` : ''}</li>)}</ul>
          </section>
        </div>

        <aside className="stack" style={{ gap: 18 }}>
          <section className="card-surface stack" aria-labelledby="maker">
            <h2 id="maker" style={{ margin: 0 }}>Maker</h2>
            {d.submitter ? (
              <dl className="small" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px', margin: 0 }}>
                <dt>Username</dt><dd>{d.submitter.username}</dd>
                <dt>Account</dt><dd><code>{d.submitter.id}</code></dd>
                <dt>Joined</dt><dd>{when(d.submitter.createdAt).slice(0, 10)}</dd>
                <dt>Publishing</dt><dd>{d.submitter.restriction ? `restricted (${d.submitter.restriction.kind}${d.submitter.restriction.until ? ` until ${when(d.submitter.restriction.until).slice(0, 10)}` : ''})` : 'allowed'}</dd>
                <dt>Submissions</dt><dd>{d.submitter.submissions} ({d.submitter.approved} approved, {d.submitter.rejected} rejected)</dd>
                <dt>Reports on their themes</dt><dd>{d.submitter.reports}</dd>
                {d.submitter.history.length > 0 && <><dt>Restrictions</dt><dd>{d.submitter.history.map((h, i) => <div key={i}>{when(h.at).slice(0, 10)} {h.action}: {h.reason}</div>)}</dd></>}
              </dl>
            ) : <p className="muted small">The account no longer exists.</p>}
          </section>

          {(sub.status === 'PENDING_REVIEW' || sub.status === 'CHECK_ERROR') && (
            <section className="card-surface stack" aria-labelledby="approve">
              <h2 id="approve" style={{ margin: 0 }}>Approve and publish</h2>
              {problems.blocking.length > 0 ? (
                <div className="alert error small"><strong>It cannot be approved:</strong><ul style={{ margin: 0 }}>{problems.blocking.map((p) => <li key={p}>{p}</li>)}</ul></div>
              ) : (
                <form action={approveAction} className="stack">
                  <input type="hidden" name="submissionId" value={sub.id} />
                  <input type="hidden" name="packageHash" value={sub.packageHash} />
                  {problems.needReason.map((c) => (
                    <div key={c} className="field">
                      <label htmlFor={`o-${c}`}>Why approve despite “{checkName(c)}”: {d.latest[c]?.result ?? 'not run'}?</label>
                      <textarea id={`o-${c}`} name={`override-${c}`} required minLength={10} maxLength={1000} style={{ minHeight: 50 }} />
                    </div>
                  ))}
                  {!d.requireHash && d.latest.hash?.result !== 'PASSED' && <p className="small" style={{ color: '#8a5300', margin: 0 }}>Known-CSAM hash matching has not been performed for this submission.</p>}
                  {d.script && (
                    <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                      <input type="checkbox" name="scriptRead" required />
                      <span>I have read this theme&rsquo;s script. Approving publishes exactly that script with the theme.</span>
                    </label>
                  )}
                  <div className="field"><label htmlFor="a-note">Internal note (optional)</label><input id="a-note" name="note" maxLength={500} /></div>
                  <p className="small muted" style={{ margin: 0 }}>This approves exactly package {sub.packageHash.slice(0, 12)}…, and publishes it at once{sub.type === 'update' ? `, replacing v${sub.previousVersionNumber}` : ''}.</p>
                  <div><button className="btn">Approve and publish</button></div>
                </form>
              )}
            </section>
          )}

          {waiting && !sub.restricted && (
            <>
              <form action={changesAction} className="card-surface stack" aria-label="Request changes">
                <h2 style={{ margin: 0 }}>Request changes</h2>
                <input type="hidden" name="submissionId" value={sub.id} />
                <div className="field"><label htmlFor="c-user">What should change (the maker sees this)</label><textarea id="c-user" name="userText" required minLength={10} maxLength={2000} style={{ minHeight: 60 }} /></div>
                <div className="field"><label htmlFor="c-int">Internal note (optional)</label><input id="c-int" name="internal" maxLength={2000} /></div>
                <div><button className="btn secondary">Request changes</button></div>
              </form>

              <form action={rejectAction} className="card-surface stack" aria-label="Reject">
                <h2 style={{ margin: 0 }}>Reject this submission</h2>
                <input type="hidden" name="submissionId" value={sub.id} />
                <div className="field"><label htmlFor="r-cat">Category</label><select id="r-cat" name="category" required defaultValue=""><option value="" disabled>Choose…</option>{REJECTION_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
                <div className="field"><label htmlFor="r-int">Internal explanation</label><textarea id="r-int" name="internal" required minLength={10} maxLength={2000} style={{ minHeight: 50 }} /></div>
                <div className="field"><label htmlFor="r-user">What the maker is told</label><textarea id="r-user" name="userText" required minLength={10} maxLength={2000} style={{ minHeight: 50 }} /></div>
                <p className="small muted" style={{ margin: 0 }}>Only this submission.{sub.type === 'update' ? ' The published version stays published.' : ''} It does not restrict the maker.</p>
                <div><button className="btn danger">Reject submission</button></div>
              </form>
            </>
          )}

          {d.submitter && (
            <section className="card-surface stack" aria-labelledby="restrict">
              <h2 id="restrict" style={{ margin: 0 }}>Maker’s public publishing</h2>
              {d.submitter.restriction ? (
                <form action={restoreAction} className="stack">
                  <input type="hidden" name="userId" value={d.submitter.id} /><input type="hidden" name="back" value={here} />
                  <div className="field"><label htmlFor="rs-why">Why restore it</label><input id="rs-why" name="reason" required minLength={10} maxLength={500} /></div>
                  <p className="small muted" style={{ margin: 0 }}>Nothing they submitted before is published by this.</p>
                  <div><button className="btn secondary small">Restore publishing</button></div>
                </form>
              ) : (
                <form action={restrictAction} className="stack">
                  <input type="hidden" name="userId" value={d.submitter.id} /><input type="hidden" name="back" value={here} />
                  <div className="row">
                    <div className="field"><label htmlFor="rk">How long</label><select id="rk" name="kind" defaultValue="temporary"><option value="temporary">For some days</option><option value="indefinite">Until I restore it</option><option value="permanent">Permanently</option></select></div>
                    <div className="field"><label htmlFor="rd">Days</label><input id="rd" name="days" type="number" min={1} max={3650} defaultValue={30} /></div>
                  </div>
                  <div className="field"><label htmlFor="rr">Internal reason</label><input id="rr" name="reason" required minLength={10} maxLength={500} /></div>
                  <label className="check small"><input type="checkbox" name="confirm" required /> <span>Stop them publishing or updating public themes. Their private themes and anything they paid for are not affected; their published themes stay up.</span></label>
                  <div><button className="btn danger small">Restrict publishing</button></div>
                </form>
              )}
            </section>
          )}

          {d.theme && (d.theme.status === 'published' || d.theme.suspended) && (
            <section className="card-surface stack" aria-labelledby="live">
              <h2 id="live" style={{ margin: 0 }}>The published theme</h2>
              {d.theme.suspended ? (
                <form action={reinstateAction} className="stack">
                  <input type="hidden" name="themeId" value={d.theme.id} /><input type="hidden" name="back" value={here} />
                  <div className="field"><label htmlFor="ri">Why it can go back</label><input id="ri" name="reason" required minLength={10} maxLength={500} /></div>
                  <div><button className="btn secondary small">Reinstate it</button></div>
                </form>
              ) : (
                <form action={suspendAction} className="stack">
                  <input type="hidden" name="themeId" value={d.theme.id} /><input type="hidden" name="back" value={here} />
                  <div className="field"><label htmlFor="sp">Why hide it while you look</label><input id="sp" name="reason" required minLength={10} maxLength={500} /></div>
                  <label className="check small"><input type="checkbox" name="confirm" required /> <span>Hide it from the library for now</span></label>
                  <div><button className="btn secondary small">Suspend theme</button></div>
                </form>
              )}
              {d.theme.hasScript && (d.theme.scriptRevoked ? (
                <p className="small" style={{ margin: 0 }}>Its script is <strong>revoked</strong>: the theme is handed out with its look only. A new version approved through review can bring a script back.</p>
              ) : (
                <form action={revokeScriptAction} className="stack">
                  <input type="hidden" name="themeId" value={d.theme.id} /><input type="hidden" name="back" value={here} />
                  <div className="field"><label htmlFor="rs">Why withdraw its script</label><input id="rs" name="reason" required minLength={10} maxLength={500} /></div>
                  <label className="check small"><input type="checkbox" name="confirm" required /> <span>Stop handing out this theme&rsquo;s script (the look stays published). Copies already installed keep it until they next update; to stop the theme altogether, suspend it.</span></label>
                  <div><button className="btn secondary small">Revoke script</button></div>
                </form>
              ))}
              <form action={unpublishThemeAction} className="stack">
                <input type="hidden" name="themeId" value={d.theme.id} /><input type="hidden" name="back" value={here} />
                <div className="field"><label htmlFor="up">Internal reason</label><input id="up" name="reason" required minLength={10} maxLength={500} /></div>
                <div className="field"><label htmlFor="up-u">What its maker is told</label><input id="up-u" name="userText" required minLength={10} maxLength={500} /></div>
                <label className="check small"><input type="checkbox" name="confirm" required /> <span>Remove it for good: no new downloads. Copies people already installed stay on their computers.</span></label>
                <div><button className="btn danger small">Remove from the library</button></div>
              </form>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
