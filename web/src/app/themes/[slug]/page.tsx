import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ApplyPanel from '@/components/ApplyPanel';
import PreviewGallery from '@/components/PreviewGallery';
import ReportForm, { ReportSignedOut } from '@/components/ReportForm';
import GoneThemeReport from '@/components/GoneThemeReport';
import { findGone } from '@/lib/repo/gone';
import SaveButton from '@/components/SaveButton';
import { getProfile } from '@/lib/repo/accounts';
import { getPublishedThemeBySlug, isSavedBy } from '@/lib/repo/themes';
import { collectionsWith } from '@/lib/repo/collections';
import { StackIcon } from '@/components/CollectionCard';
import { contact } from '@/lib/contact';
import LocalTime from '@/components/LocalTime';
import { currentUser } from '@/lib/session';
import { db, extensionIds, siteUrl } from '@/lib/server';
import { LICENSE_LONG, LICENSE_SHORT, LICENSE_URL } from '@/lib/license';
import { describePathScope, scriptSections } from '../../../../../theme-core/src';

export const dynamic = 'force-dynamic';

type Params = { slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getPublishedThemeBySlug(db(), slug);
  if (!t) return { title: 'Theme not found' };
  const first = t.previews.find((p) => p.role === 'after') ?? t.previews[0];
  return {
    title: `${t.title} for ${t.siteName}`,
    description: t.description || `A ${t.appearance} theme for ${t.siteName} by @${t.creator.username}.`,
    openGraph: { title: t.title, images: first ? [`${siteUrl()}/media/${first.mediaId}`] : undefined },
  };
}

export default async function ThemePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ published?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const theme = await getPublishedThemeBySlug(db(), slug);
  if (!theme || !theme.current) {
    // a theme that was here and is gone: someone who still has it installed can tell us about it (repo/gone.ts)
    const gone = theme ? null : await findGone(db(), slug);
    if (!gone) notFound();
    const reporter = await currentUser();
    const { safety } = await contact(db());
    return (
      <div className="stack" style={{ maxWidth: 640 }}>
        <h1>This theme is no longer in the library</h1>
        <p className="muted">It was removed by its maker, or with its maker’s account. If you still have it installed, it goes on working, but it can’t be downloaded again.</p>
        <h2 id="report">Is something wrong with it?</h2>
        <p>
          If you found something in it that should not be there, tell us. We no longer have the theme itself, so we can’t look at it; we can stop its pictures from being uploaded again and look into whoever made it.
        </p>
        <p>
          <strong>If it shows the sexual abuse of a child,</strong> please also report it to{' '}
          the <a href="https://report.cybertip.org" target="_blank" rel="noopener noreferrer">NCMEC CyberTipline</a> (1-800-843-5678), or to your local police: you have the only copy, and they can act on it. You can also write to <a href={`mailto:${safety}`}>{safety}</a>.
        </p>
        {reporter ? <GoneThemeReport themeId={gone.id} /> : <ReportSignedOut slug={slug} safety={safety} />}
      </div>
    );
  }
  const user = await currentUser();
  const saved = user ? await isSavedBy(db(), user.id, theme.id) : false;
  const creator = await getProfile(db(), theme.creator.userId);
  const before = theme.previews.find((p) => p.role === 'before');
  const after = theme.previews.find((p) => p.role === 'after');
  const extras = theme.previews.filter((p) => p.role === 'extra');
  const isOwner = user?.id === theme.creator.userId;
  const inCollections = await collectionsWith(db(), theme.id);

  return (
    <>
      {sp.published && <div className="alert ok" role="status" style={{ marginBottom: 20 }}>Published! Share this page: <code>{siteUrl()}/themes/{theme.slug}</code></div>}
      <div className="detail-head">
        <div>
          <p className="muted small" style={{ margin: 0 }}><Link href="/explore">Themes</Link> / <Link href={`/explore?site=${theme.hostname}`}>{theme.siteName}</Link></p>
          <h1 style={{ margin: '6px 0' }}>{theme.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            by <Link href={`/creators/${theme.creator.username}`}>@{theme.creator.username}</Link>
            {theme.creator.official && <span className="badge official" style={{ marginLeft: 8 }}>Official</span>}
            {theme.current.script?.code && <span className="badge" style={{ marginLeft: 8 }} title="This theme has JavaScript. Installing it adds the look; the script is shown to you and runs only if you approve it.">Interactive effects (JavaScript)</span>}
          </p>
        </div>
        <div className="row">
          {isOwner && <Link className="btn secondary small" href={`/themes/${theme.slug}/edit`}>Edit</Link>}
          {user ? (
            <SaveButton themeId={theme.id} slug={theme.slug} saved={saved} />
          ) : (
            <Link className="btn secondary small" href={`/sign-in?next=${encodeURIComponent(`/themes/${theme.slug}`)}`}>Sign in to like</Link>
          )}
        </div>
      </div>

      <div className="two-col">
        <div className="stack">
          <PreviewGallery
            title={theme.title}
            shots={[
              ...(before ? [{ src: `/media/${before.mediaId}`, alt: before.alt || `${theme.siteName} before the theme`, label: 'Before' }] : []),
              ...(after ? [{ src: `/media/${after.mediaId}`, alt: after.alt || `${theme.siteName} with the ${theme.title} theme`, label: 'After' }] : []),
              ...extras.map((e) => ({ src: `/media/${e.mediaId}`, alt: e.alt || `More of the ${theme.title} theme` })),
            ]}
          />

          {theme.description && <section><h2>About this theme</h2><p style={{ whiteSpace: 'pre-wrap' }}>{theme.description}</p></section>}

          {theme.current.script?.code && (
            <section className="card-surface stack" aria-labelledby="theme-js">
              <h2 id="theme-js" style={{ margin: 0 }}>Interactive effects (JavaScript)</h2>
              <p style={{ margin: 0 }}>{theme.current.script.about || 'This theme includes a script.'}</p>
              <p className="muted small" style={{ margin: 0 }}>
                The look installs without the script. The extension shows you the script and runs it only if you approve it, and you can turn it
                off at any time. A script can read what is on {theme.siteName}&rsquo;s pages and change them; a shared script may not contact any
                other website. An administrator read and approved this exact script: that is a check, not a guarantee that it is safe.
              </p>
              <details className="small">
                <summary>Read the script ({theme.current.script.code.split('\n').length} lines)</summary>
                <div style={{ margin: '8px 0 0', maxHeight: 420, overflow: 'auto', padding: 12, borderRadius: 10, border: '1px solid var(--line, #e4dccf)' }}>
                  {scriptSections(theme.current.script.code, theme.current.script.about).map((s) => (
                    <div key={`${s.name}-${s.from}`}>
                      <p style={{ margin: '0 0 2px' }}><strong>Script &ldquo;{s.name}&rdquo;</strong>{s.about ? `: ${s.about}` : ''}</p>
                      <pre style={{ margin: '0 0 10px', fontSize: 12.5, lineHeight: 1.5 }}>{s.lines.map((l, i) => `${String(s.from + i).padStart(4)}  ${l}`).join('\n')}</pre>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          )}

          {/* (no promise here about what a theme can never do: pages for signing in or paying are kept out by their
              addresses, which cannot be guaranteed for every website; owner, 2026-12-27) */}
          {theme.current.script?.code && <p className="muted small">This theme has a script as well as a look. The script runs only if you approve it.</p>}

          {/* (under the pictures, not squeezed in at the side: the owner, 2026-12-28. The side keeps "Apply this theme" alone) */}
          <div className="under-cards">
          <div className="card-surface">
            <h3>Details</h3>
            <dl className="facts">
              <dt>Website</dt><dd>{theme.siteName} <span className="muted small">({theme.hostname})</span></dd>
              <dt>Pages</dt><dd>{describePathScope(theme.current.pathScope)}</dd>
              {theme.current.script?.code && (
                <>
                  <dt>JavaScript</dt>
                  <dd>Yes, shown on this page. <span className="muted small">It runs only if you approve it.</span></dd>
                </>
              )}
              <dt>Look</dt><dd>{theme.appearance === 'mixed' ? 'Light & dark' : theme.appearance === 'dark' ? 'Dark' : 'Light'}</dd>
              <dt>Version</dt><dd>{theme.current.version}{theme.current.publishedAt && <span className="muted small"> · <LocalTime ms={theme.current.publishedAt} /></span>}</dd>
              <dt>License</dt><dd>{LICENSE_SHORT} <span className="muted">· <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" title={LICENSE_LONG}>CC0</a></span></dd>
              {theme.saveCount > 0 && (<><dt>Liked by</dt><dd>{theme.saveCount} {theme.saveCount === 1 ? 'person' : 'people'}</dd></>)}
            </dl>
            {theme.tags.length > 0 && <div className="chips" style={{ marginTop: 12 }}>{theme.tags.map((t) => <Link key={t} className="badge" href={`/explore?tag=${encodeURIComponent(t)}`}>{t}</Link>)}</div>}
            {theme.current.changeNotes && <p className="small" style={{ marginTop: 12 }}><strong>What is new:</strong> {theme.current.changeNotes}</p>}
          </div>
          {inCollections.length > 0 && (
            <div className="card-surface">
              <h3>Part of a collection</h3>
              <ul className="in-collections">
                {inCollections.map((c) => (
                  <li key={c.id}>
                    <StackIcon />
                    <span>
                      <Link href={`/collections/${c.slug}`}>{c.title}</Link>
                      <span className="muted small"> · {c.themes.length} themes</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="muted small" style={{ margin: '10px 0 0' }}>Open it to apply all of its themes in one go.</p>
            </div>
          )}
          </div>
          {creator?.bio && <p className="muted small">{creator.bio}</p>}
          <span id="report" />
          {user ? <ReportForm themeId={theme.id} pictures={theme.previews.map((p, n) => ({ id: p.mediaId, label: p.role === 'before' ? 'The “Before” picture' : p.role === 'after' ? 'The “After” picture' : `Picture ${n + 1}` }))} /> : <ReportSignedOut slug={theme.slug} safety={(await contact(db())).safety} />}
        </div>

        <aside className="stack">
          <ApplyPanel
            themeId={theme.id}
            versionId={theme.current.id}
            version={theme.current.version}
            slug={theme.slug}
            siteName={theme.siteName}
            hostname={theme.hostname}
            minExtensionVersion={theme.current.minExtensionVersion ?? undefined}
            extensionIds={extensionIds()}
          />
        </aside>
      </div>
    </>
  );
}
