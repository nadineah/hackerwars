import Link from 'next/link';
import type { Metadata } from 'next';
import { AppealForm, DeleteThemeForm, PreviewUpload, PublishForm, RemovePreview, VisibilityButtons } from '@/components/ThemeActions';
import { contact } from '@/lib/contact';
import { currentCheck, refusalWords } from '@/lib/share';
import ThemeForm from '@/components/ThemeForm';
import { CounterNoticeForm } from '@/components/CounterNotice';
import { casesForMaker } from '@/lib/repo/copyright';
import { scopeToForm } from '@/lib/theme-form';
import { publishChecks, getOwnedThemeBySlug } from '@/lib/repo/themes';
import { db, extensionIds } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Edit theme', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function EditTheme({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUserOrRedirect(`/themes/${slug}/edit`);
  // Throws 404/403 for anyone who does not own it: drafts are never visible to other people.
  const t = await getOwnedThemeBySlug(db(), user.id, slug);
  const version = t.draft ?? t.current;
  const checks = await publishChecks(db(), user.id, t.id, true);
  const report = t.draft?.validationReport ?? { errors: [], warnings: [] };
  const hasChanges = !!t.draft;
  const check = await currentCheck(db(), t);
  const isUpdate = t.status !== 'draft';
  const { safety } = await contact(db());
  const cases = t.forCopyright ? await casesForMaker(db(), user.id, t.id) : [];
  const day = (ms: number) => new Date(ms).toUTCString().slice(0, 16);
  void extensionIds;

  return (
    <div className="stack" style={{ gap: 28 }}>
      <div className="spread">
        <div>
          <p className="muted small" style={{ margin: 0 }}>
            <Link href="/library">My library</Link> / {t.title}
          </p>
          <h1 style={{ margin: '4px 0' }}>{t.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            <span className="badge">{t.status === 'draft' ? 'Draft' : t.status === 'published' ? `Published · v${t.version}` : t.unpublishedBy === 'moderation' ? 'Unpublished by a moderator' : 'Unpublished'}</span>{' '}
            {t.status === 'published' && <Link href={`/themes/${t.slug}`}>View public page</Link>}
          </p>
        </div>
        <VisibilityButtons themeId={t.id} status={t.status} byModerator={t.unpublishedBy === 'moderation'} />
      </div>

      {t.forCopyright && t.unpublishedBy === 'moderation' && (
        <div className="alert error stack" role="alert">
          <div><strong>Hidden because of a copyright notice.</strong> Someone told us this theme uses their work without permission. If that’s a mistake, <Link href="/copyright">here’s how to dispute it</Link>.</div>
          {cases.map((c) => (
            <div key={c.id} className="stack">
              {cases.length > 1 && <div className="small">Notice about: <em>{c.work}</em></div>}
              {c.status === 'notice' || c.status === 'needs_info' ? <div>We are checking the notice. The theme is hidden in the meantime.</div> : null}
              {c.status === 'taken_down' && <CounterNoticeForm caseId={c.id} work={c.work} again={c.countersReturned > 0} />}
              {c.status === 'counter_received' && <div>We received your counter-notice and are checking it.</div>}
              {c.status === 'counter_valid' && !c.forwarded && <div>Your counter-notice is complete, and we are sending it on to the person who complained.</div>}
              {c.status === 'counter_valid' && c.forwarded && c.restoreEarliest && c.restoreLatest && (
                <div>Your counter-notice was sent on. Unless the person who complained tells us they have gone to court, this theme is put back between {day(c.restoreEarliest)} and {day(c.restoreLatest)}{cases.length > 1 ? ' (once every notice about it is settled)' : ''}.</div>
              )}
              {c.status === 'court_hold' && <div>The person who complained told us they have gone to court, so the theme stays down for now.</div>}
              {c.status === 'decision' && <div>We are reviewing what happens next, and will email you.</div>}
              {c.status === 'kept_down' && <div>After review, the theme stays down. If you have questions, reply to our email.</div>}
            </div>
          ))}
        </div>
      )}
      {!t.forCopyright && t.unpublishedBy === 'moderation' && (
        <div className="alert error" role="alert">
          A moderator unpublished this theme. It cannot be republished. If you think this was a mistake, email <a href={`mailto:${safety}`}>{safety}</a>.
        </div>
      )}

      <div className="two-col">
        <div className="stack" style={{ gap: 22 }}>
          <ThemeForm
            themeId={t.id}
            lockHostname
            initial={{
              title: t.title,
              hostname: t.hostname,
              description: t.description,
              tags: t.tags.join(', '),
              appearance: t.appearance,
              compatNotes: t.compatNotes,
              changeNotes: t.draft?.changeNotes ?? '',
              css: version?.css ?? '',
              ...(version ? scopeToForm(version.pathScope) : {}),
            }}
          />
        </div>

        <aside className="stack" style={{ gap: 18 }}>
          <section className="card-surface stack" aria-labelledby="validation">
            <h2 id="validation">Design check</h2>
            {!t.draft ? (
              <p className="muted small">{t.current ? 'The published version passed validation. Edit the CSS and save to start a new version.' : 'Save the form to validate your CSS.'}</p>
            ) : report.errors.length === 0 ? (
              <div className="alert ok">Your design passed the safety check{report.warnings.length ? ` with ${report.warnings.length} warning(s)` : ''}.</div>
            ) : (
              <div className="alert error" role="alert">
                <strong>{report.errors.length} problem(s) to fix:</strong>
                <ul>
                  {report.errors.map((e, i) => (
                    <li key={i}>
                      {e.line ? `Line ${e.line}: ` : ''}
                      {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {report.warnings.length > 0 && (
              <ul className="small muted">
                {report.warnings.map((w, i) => (
                  <li key={i}>
                    {w.line ? `Line ${w.line}: ` : ''}
                    {w.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card-surface stack" aria-labelledby="shots">
            <h2 id="shots">Screenshots</h2>
            {t.previews.length === 0 ? (
              <p className="muted small">At least one is required to publish.</p>
            ) : (
              <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
                {t.previews.map((p) => (
                  <li key={p.id} className="spread">
                    <span className="row">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/media/${p.mediaId}`} alt={p.alt || `${p.role} screenshot`} width={96} style={{ borderRadius: 8 }} />
                      <span className="small">{p.role === 'before' ? 'Before' : p.role === 'after' ? 'After' : 'Extra'}</span>
                    </span>
                    <RemovePreview themeId={t.id} previewId={p.id} label={p.role} />
                  </li>
                ))}
              </ul>
            )}
            <PreviewUpload themeId={t.id} siteName={t.siteName} />
          </section>

          {t.status !== 'unpublished' || t.unpublishedBy !== 'moderation' ? (
            <section className="card-surface stack" aria-labelledby="publish">
              <h2 id="publish">{isUpdate ? 'Publish changes' : 'Publish'}</h2>
              {isUpdate && !hasChanges ? <p className="muted small">There are no unpublished changes. Edit and save the form to prepare a new version.</p> : check?.state === 'refused' && check.reason !== 'child_safety' ? <AppealForm themeId={t.id} message={refusalWords(check.reason)} /> : check?.state === 'refused' || check?.state === 'denied' ? <div className="alert error">{refusalWords(check.reason)} Change it to try again.</div> : check?.state === 'appealed' ? <div className="alert info">Someone is taking a look at this theme. It is published if they find nothing wrong.</div> : <PublishForm themeId={t.id} problems={checks.problems} isUpdate={isUpdate} />}
            </section>
          ) : null}

          {t.versions.length > 0 && (
            <section className="card-surface stack" aria-labelledby="versions">
              <h2 id="versions">Versions</h2>
              <ul className="small stack" style={{ listStyle: 'none', padding: 0 }}>
                {t.versions.map((v) => (
                  <li key={v.id}>
                    <strong>v{v.version}</strong> · {v.state}
                    {v.publishedAt ? ` · ${new Date(v.publishedAt).toISOString().slice(0, 10)}` : ''}
                    {v.changeNotes ? ` · ${v.changeNotes}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card-surface">
            <DeleteThemeForm themeId={t.id} />
          </section>
        </aside>
      </div>
    </div>
  );
}
