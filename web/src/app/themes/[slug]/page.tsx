import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ApplyPanel from '@/components/ApplyPanel';
import PreviewGallery from '@/components/PreviewGallery';
import ReportForm, { ReportSignedOut } from '@/components/ReportForm';
import SaveButton from '@/components/SaveButton';
import { getProfile } from '@/lib/repo/accounts';
import { getPublishedThemeBySlug, isSavedBy } from '@/lib/repo/themes';
import { contact } from '@/lib/contact';
import { currentUser } from '@/lib/session';
import { db, extensionIds, siteUrl } from '@/lib/server';
import { LICENSE_LONG, LICENSE_SHORT, LICENSE_URL } from '@/lib/license';
import { describePathScope } from '../../../../../theme-core/src';

export const dynamic = 'force-dynamic';

type Params = { slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getPublishedThemeBySlug(db(), slug);
  if (!t) return { title: 'Theme not found' };
  const first = t.previews.find((p) => p.role === 'after') ?? t.previews[0];
  return {
    title: `${t.title} for ${t.siteName}`,
    description: t.description || `A ${t.appearance} theme for ${t.siteName} by ${t.creator.displayName}.`,
    openGraph: { title: t.title, images: first ? [`${siteUrl()}/media/${first.mediaId}`] : undefined },
  };
}

export default async function ThemePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ published?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const theme = await getPublishedThemeBySlug(db(), slug);
  if (!theme || !theme.current) notFound();
  const user = await currentUser();
  const saved = user ? await isSavedBy(db(), user.id, theme.id) : false;
  const creator = await getProfile(db(), theme.creator.userId);
  const before = theme.previews.find((p) => p.role === 'before');
  const after = theme.previews.find((p) => p.role === 'after');
  const extras = theme.previews.filter((p) => p.role === 'extra');
  const isOwner = user?.id === theme.creator.userId;

  return (
    <>
      {sp.published && <div className="alert ok" role="status" style={{ marginBottom: 20 }}>Published! Share this page: <code>{siteUrl()}/themes/{theme.slug}</code></div>}
      <div className="detail-head">
        <div>
          <p className="muted small" style={{ margin: 0 }}><Link href="/explore">Themes</Link> / <Link href={`/explore?site=${theme.hostname}`}>{theme.siteName}</Link></p>
          <h1 style={{ margin: '6px 0' }}>{theme.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            by <Link href={`/creators/${theme.creator.username}`}>{theme.creator.displayName}</Link>
            {theme.creator.official && <span className="badge official" style={{ marginLeft: 8 }}>Official</span>}
          </p>
        </div>
        <div className="row">
          {isOwner && <Link className="btn secondary small" href={`/themes/${theme.slug}/edit`}>Edit</Link>}
          {user ? (
            <SaveButton themeId={theme.id} slug={theme.slug} saved={saved} />
          ) : (
            <Link className="btn secondary small" href={`/sign-in?next=${encodeURIComponent(`/themes/${theme.slug}`)}`}>Sign in to save</Link>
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

          <section>
            <h2>Compatibility</h2>
            {theme.compatNotes && <p style={{ whiteSpace: 'pre-wrap' }}><strong>Creator notes:</strong> {theme.compatNotes}</p>}
            <p className="muted small">Themes change how a page looks; they cannot read your data. They never run on sign-in, security or payment pages.</p>
          </section>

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
          {user ? <ReportForm themeId={theme.id} pictures={theme.previews.map((p, n) => ({ id: p.mediaId, label: p.role === 'before' ? 'The “Before” picture' : p.role === 'after' ? 'The “After” picture' : `Picture ${n + 1}` }))} /> : <ReportSignedOut slug={theme.slug} safety={(await contact(db())).safety} />}
          <div className="card-surface">
            <h3>Details</h3>
            <dl className="facts">
              <dt>Website</dt><dd>{theme.siteName} <span className="muted small">({theme.hostname})</span></dd>
              <dt>Pages</dt><dd>{describePathScope(theme.current.pathScope)}</dd>
              <dt>Look</dt><dd>{theme.appearance === 'mixed' ? 'Light & dark' : theme.appearance === 'dark' ? 'Dark' : 'Light'}</dd>
              <dt>Version</dt><dd>{theme.current.version}{theme.current.publishedAt && <span className="muted small"> · {new Date(theme.current.publishedAt).toLocaleDateString()}</span>}</dd>
              <dt>License</dt><dd>{LICENSE_SHORT} <span className="muted">· <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" title={LICENSE_LONG}>CC0</a></span></dd>
              {theme.saveCount > 0 && (<><dt>Saved by</dt><dd>{theme.saveCount} {theme.saveCount === 1 ? 'person' : 'people'}</dd></>)}
            </dl>
            {theme.tags.length > 0 && <div className="chips" style={{ marginTop: 12 }}>{theme.tags.map((t) => <Link key={t} className="badge" href={`/explore?tag=${encodeURIComponent(t)}`}>{t}</Link>)}</div>}
            {theme.current.changeNotes && <p className="small" style={{ marginTop: 12 }}><strong>What is new:</strong> {theme.current.changeNotes}</p>}
          </div>
          {creator?.bio && <p className="muted small">{creator.bio}</p>}
        </aside>
      </div>
    </>
  );
}
