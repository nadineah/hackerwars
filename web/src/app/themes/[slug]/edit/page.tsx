import Link from 'next/link';
import { DEFAULT_TIME_ZONE } from '@/lib/business-days';
import type { Metadata } from 'next';
import { NothingPrivateCheck, PreviewUpload, PublishForm, RemovePreview, WithdrawForm } from '@/components/ThemeActions';
import { contact } from '@/lib/contact';
import { reviewStateFor } from '@/lib/review/pipeline';
import ThemeForm from '@/components/ThemeForm';
import { CounterNoticeForm } from '@/components/CounterNotice';
import { Stepper } from '@/components/Stepper';
import ClearImports from '@/components/ClearImports';
import LocalTime from '@/components/LocalTime';
import { casesForMaker } from '@/lib/repo/copyright';
import { scopeToForm } from '@/lib/theme-form';
import { publishChecks, getOwnedThemeBySlug } from '@/lib/repo/themes';
import { db, extensionIds } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Edit theme', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function EditTheme({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ step?: string; imported?: string }> }) {
  const { slug } = await params;
  const { step: asked, imported } = await searchParams;
  const step = asked === '3' ? 3 : asked === '2' ? 2 : 1;
  const user = await requireUserOrRedirect(`/themes/${slug}/edit`);
  // Throws 404/403 for anyone who does not own it: drafts are never visible to other people.
  const t = await getOwnedThemeBySlug(db(), user.id, slug);
  // a new version starts from the newest one there is: one under review (or turned down) is newer than the published one
  const newest = [...t.versions].sort((a, b) => b.version - a.version)[0];
  const later = !t.draft && newest && newest.id !== t.current?.id ? await db().get('versions', newest.id) : null;
  const version = t.draft ?? (later && later.themeId === t.id ? { css: later.css, pathScope: later.pathScope, script: later.script ?? null } : t.current);
  const checks = await publishChecks(db(), user.id, t.id, true);
  const report = t.draft?.validationReport ?? { errors: [], warnings: [] };
  const review = await reviewStateFor(db(), user.id, t.id);
  const sub = review.submission;
  const waiting = sub && ['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR', 'APPROVED'].includes(sub.status);
  const hasChanges = !!t.draft || checks.problems.every((p) => !p.startsWith('There are no unpublished changes'));
  const isUpdate = review.liveVersion !== null || t.versions.some((v) => v.state === 'published' || v.state === 'retired');
  const { safety } = await contact(db());
  const cases = t.forCopyright ? await casesForMaker(db(), user.id, t.id) : [];
  // (in the time zone the copyright deadlines are counted in, lib/business-days.ts)
  const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: process.env.DMCA_TIME_ZONE || DEFAULT_TIME_ZONE });
  void extensionIds;
  // (a version under review was saved too: it is just not a draft any more)
  const saved = t.draft ? t.draft.validationStatus !== 'invalid' : !!t.current || !!waiting;
  const edit = `/themes/${t.slug}/edit`;
  const canSubmit = !!t.draft && !review.restricted && !waiting && !(isUpdate && !hasChanges) && !(t.status === 'unpublished' && t.unpublishedBy === 'moderation');

  // the same warning on many lines is said once, with its lines
  // (fonts swapped for sharing: a notice of its own, not one of the CSS warnings)
  const fontNote = report.warnings.find((w) => w.code === 'web-fonts');
  const warnings = [...report.warnings.filter((w) => w.code !== 'web-fonts').reduce((m, w) => m.set(w.message, [...(m.get(w.message) ?? []), ...(w.line ? [w.line] : [])]), new Map<string, number[]>())];
  const lines = (ns: number[]) => {
    const each = [...new Set(ns)];
    return each.length ? `${each.length === 1 ? 'Line' : 'Lines'} ${each.join(', ')}: ` : '';
  };
  // (CSS a moderator took down cannot be submitted again: said here at once, not only when it is submitted)
  const takenDown = t.draft ? checks.problems.find((p) => p.startsWith('A moderator took this CSS down')) : undefined;

  const designCheck = (
    <section className="card-surface stack" aria-labelledby="validation">
      <h2 id="validation">Design check</h2>
      {!t.draft ? (
        <p className="muted small">{t.current ? 'The published version passed validation. Edit the CSS and save to start a new version.' : 'Save the form to validate your CSS.'}</p>
      ) : takenDown ? (
        <div className="alert error" role="alert">
          <strong>{takenDown}</strong> Change the design and save it again.
        </div>
      ) : report.errors.length === 0 ? (
        <div className="alert ok">Your design passed the safety check{warnings.length ? ` with ${warnings.length} ${warnings.length === 1 ? 'warning' : 'warnings'}` : ''}.</div>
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
      {t.draft && fontNote && (
        <div className="alert info" role="status">
          <strong>Fonts:</strong> {fontNote.message}
        </div>
      )}
      {warnings.length > 0 && (
        <ul className="small muted">
          {warnings.map(([message, ns]) => (
            <li key={message}>
              {lines(ns)}
              {message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="stack" style={{ gap: 28 }}>
      {imported && <ClearImports draft={imported} />}
      <div className="spread">
        <div>
          <p className="muted small" style={{ margin: 0 }}>
            <Link href="/library">My library</Link> / {t.title}
          </p>
          <h1 style={{ margin: '4px 0' }}>{t.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            <span className="badge">{t.status === 'draft' ? (waiting ? 'Under review' : 'Draft') : t.status === 'published' ? `Published · v${t.version}` : t.unpublishedBy === 'moderation' ? 'Unpublished by a moderator' : 'Unpublished'}</span>{' '}
            {t.status === 'published' && <Link href={`/themes/${t.slug}`}>View public page</Link>}
          </p>
        </div>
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

      <Stepper
        current={step - 1}
        steps={[
          { label: 'Save changes', href: edit, done: saved },
          { label: 'Submit for review', href: `${edit}?step=2`, done: !!waiting },
          { label: 'Sent for review', ...(waiting ? { href: `${edit}?step=3`, done: true } : {}) },
        ]}
      />

      {step === 1 ? (
        <div className="stack" style={{ gap: 22 }}>
          {t.draft && report.errors.length > 0 && designCheck}
          <ThemeForm
            next={{ href: `${edit}?step=2`, label: 'Next: Submit for review' }}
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
              script: version && 'script' in version && version.script?.code ? JSON.stringify(version.script) : '',
              ...(version ? scopeToForm(version.pathScope) : {}),
            }}
          />
        </div>
      ) : step === 3 ? (
        <section className="card-surface stack" aria-labelledby="sent">
          {waiting && sub ? (
            <>
              <h2 id="sent">{sub.status === 'APPROVED' ? 'Approved' : 'Sent for review'}</h2>
              <div className="alert ok" role="status">
                {review.liveVersion ? `Version ${review.liveVersion} is currently published. ` : ''}Version {sub.versionNumber} is {sub.status === 'APPROVED' ? 'approved and being published' : 'awaiting review'}. You can keep editing: your changes go into a new version, which you can submit after this one.
              </div>
              <p>You can leave this page now: nothing more is needed from you. The result shows up here, in My library and on your account page.</p>
              <div className="row">
                <Link className="btn" href="/library">
                  Go to My library
                </Link>
                <Link className="btn secondary" href={edit}>
                  Make a new version
                </Link>
                {sub.status !== 'APPROVED' && <WithdrawForm submissionId={sub.id} />}
              </div>
            </>
          ) : (
            <>
              <h2 id="sent">Nothing is waiting for review</h2>
              <p className="muted">{sub?.status === 'WITHDRAWN' ? `You withdrew version ${sub.versionNumber}.` : sub ? 'The last submission has been decided: see Submit for review.' : 'This theme has not been sent for review yet.'}</p>
              <div>
                <Link className="btn secondary" href={t.draft ? `${edit}?step=2` : edit}>
                  {t.draft ? '← Back: Submit for review' : 'Make a new version'}
                </Link>
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="stack" style={{ gap: 22 }}>
          {designCheck}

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
                      <span className="small">{p.role === 'before' ? 'Before' : p.role === 'after' ? 'After' : 'More'}</span>
                    </span>
                    <RemovePreview themeId={t.id} previewId={p.id} label={p.role} />
                  </li>
                ))}
              </ul>
            )}
            <PreviewUpload themeId={t.id} siteName={t.siteName} has={t.previews.map((p) => p.role)} />
            {canSubmit && <NothingPrivateCheck />}
          </section>

          {t.status !== 'unpublished' || t.unpublishedBy !== 'moderation' ? (
            <section className="card-surface stack" aria-labelledby="publish">
              <h2 id="publish">{isUpdate ? 'Publish changes' : 'Publish'}</h2>
              {review.restricted ? (
                <div className="alert error" role="alert">
                  You can’t publish or update public themes right now{review.restricted.until ? ` (until ${day(review.restricted.until)})` : ''}. Your own themes still work as before. Questions? Email <a href={`mailto:${safety}`}>{safety}</a>.
                </div>
              ) : waiting && sub ? (
                <div className="stack">
                  <div className="alert info" role="status">
                    {review.liveVersion ? `Version ${review.liveVersion} is currently published. ` : ''}Version {sub.versionNumber} is {sub.status === 'APPROVED' ? 'approved and being published' : 'awaiting review'}. You can keep editing: your changes go into a new version, which you can submit after this one.
                  </div>
                  {sub.status !== 'APPROVED' && <WithdrawForm submissionId={sub.id} />}
                </div>
              ) : (
                <>
                  {/* (what the moderator wrote, in its own space and with its line breaks, as in the Notification Center) */}
                  {sub?.status === 'CHANGES_REQUESTED' && (
                    <div className="alert warn" role="status">
                      <strong>Changes requested for version {sub.versionNumber}.</strong>
                      {sub.userText && (
                        <div className="notice-message">
                          <div className="small muted">Changes the moderator asked for</div>
                          <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{sub.userText}</p>
                        </div>
                      )}
                    </div>
                  )}
                  {sub?.status === 'REJECTED' && (
                    <div className="alert error" role="status">
                      <strong>Version {sub.versionNumber} was not approved{sub.reason ? `: ${sub.reason}` : ''}.</strong>
                      {review.liveVersion ? ` Version ${review.liveVersion} stays published.` : ''}
                      {sub.userText && (
                        <div className="notice-message">
                          <div className="small muted">Message from the moderator</div>
                          <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{sub.userText}</p>
                        </div>
                      )}
                    </div>
                  )}
                  {sub?.status === 'WITHDRAWN' && <p className="muted small">You withdrew version {sub.versionNumber}.</p>}
                  {!t.draft ? (
                    // (a version that was sent stays as it was: what is sent next is saved anew, from it)
                    <div className="stack">
                      <p className="muted small" style={{ margin: 0 }}>{sub?.status === 'WITHDRAWN' || sub?.status === 'CHANGES_REQUESTED' || sub?.status === 'REJECTED' ? 'To send it again, save it once more in step 1 (with any changes): that makes the next version, ready to submit here.' : 'There are no unpublished changes. Edit and save the form to prepare a new version.'}</p>
                      <div>
                        <Link className="btn" href={edit}>Go to step 1: Save changes</Link>
                      </div>
                    </div>
                  ) : isUpdate && !hasChanges ? <p className="muted small">There are no unpublished changes. Edit and save the form to prepare a new version.</p> : <PublishForm themeId={t.id} problems={checks.problems} isUpdate={isUpdate} termsAccepted={review.termsAccepted} />}
                </>
              )}
            </section>
          ) : null}

          <div className="step-nav">
            <Link className="btn secondary" href={edit}>
              ← Back: Save changes
            </Link>
          </div>
        </div>
      )}

          {t.versions.length > 0 && (
            <section className="card-surface stack" aria-labelledby="versions">
              <h2 id="versions">Versions</h2>
              <ul className="small stack" style={{ listStyle: 'none', padding: 0 }}>
                {t.versions.map((v) => (
                  <li key={v.id}>
                    <strong>v{v.version}</strong> · {v.version === sub?.versionNumber && sub.status === 'CHANGES_REQUESTED' ? 'changes requested' : (({ draft: 'draft', pending: 'under review', rejected: 'not published', withdrawn: 'withdrawn', published: 'published', retired: 'earlier version' } as Record<string, string>)[v.state] ?? v.state)}
                    {v.publishedAt ? <> · <LocalTime ms={v.publishedAt} /></> : ''}
                    {v.changeNotes ? ` · ${v.changeNotes}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
    </div>
  );
}
