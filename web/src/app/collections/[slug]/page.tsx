import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ApplyCollection from '@/components/ApplyCollection';
import SaveButton from '@/components/SaveButton';
import { toggleCollectionLikeAction } from '@/app/actions';
import { isSavedBy } from '@/lib/repo/themes';
import ThemeTint from '@/components/ThemeTint';
import { CollectionVisibility, DeleteCollection, ReportCollection } from '@/components/CollectionActions';
import { StackIcon } from '@/components/CollectionCard';
import PreviewGallery from '@/components/PreviewGallery';
import { getCollectionFor, getPublicCollection, sitesOf, SHOWN_FROM, type CollectionCard, type CollectionView } from '@/lib/repo/collections';
import { db, extensionIds, siteUrl } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';
type Params = { slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const c = await getPublicCollection(db(), (await params).slug);
  if (!c) return { title: 'Collection' };
  const cover = c.themes[0]?.previewMediaId;
  return {
    title: `${c.title} · collection`,
    description: c.description || `${c.themes.length} themes by @${c.creator.username} for ${sitesOf(c.themes).join(', ')}.`,
    openGraph: { title: c.title, images: cover ? [`${siteUrl()}/media/${cover}`] : undefined },
  };
}

/**
 * A collection: its themes, and one button that applies them all. Its maker (and a moderator) also sees it while it is
 * private or has too few published themes, with what to do about it.
 */
export default async function CollectionPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ saved?: string }> }) {
  const { slug } = await params;
  const user = await currentUser();
  const shown: CollectionCard | null = await getPublicCollection(db(), slug);
  // (its maker and moderators: in any state; "not found" for them is thrown as such)
  const own: CollectionView | null = user ? await getCollectionFor(db(), user, slug).catch(() => null) : null;
  const c = own ?? shown;
  if (!c) notFound();
  const isOwner = !!own && own.ownerId === user?.id;
  const sites = sitesOf(c.themes);
  // (the large picture and the small ones under it: one for each theme, named by its website)
  const shots = c.themes.flatMap((t) => (t.previewMediaId ? [{ src: `/media/${t.previewMediaId}`, alt: `Preview of the ${t.title} theme on ${t.siteName}`, label: t.siteName }] : []));
  const n = c.themes.length;
  const liked = !!user && n > 0 && (await Promise.all(c.themes.map((t) => isSavedBy(db(), user.id, t.id)))).every(Boolean);

  return (
    <>
      {(await searchParams).saved && <div className="alert ok" role="status" style={{ marginBottom: 20 }}>Saved.</div>}
      {own && !own.listed && (
        <div className="alert warn" role="status" style={{ marginBottom: 20 }}>
          {own.byModerator
            ? 'A moderator made this collection private: its name or description does not follow the community guidelines. Only its maker sees it.'
            : own.status === 'private'
              ? `This collection is private: only ${isOwner ? 'you' : 'its maker'} can see it.`
              : `Only ${isOwner ? 'you' : 'its maker'} can see this collection for now. It is shown to others once it has ${SHOWN_FROM} published themes.`}
        </div>
      )}
      <div className="detail-head">
        <div>
          <p className="muted small" style={{ margin: 0 }}><Link href="/explore">Themes</Link> / <Link href="/collections">Collections</Link></p>
          <h1 style={{ margin: '6px 0' }}>{c.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            <span className="collection-count"><StackIcon /> {n} {n === 1 ? 'theme' : 'themes'}</span>
            {' · '}by <Link href={`/creators/${c.creator.username}`}>@{c.creator.username}</Link>
            {c.creator.official && <span className="badge official" style={{ marginLeft: 8 }}>Official</span>}
          </p>
          {sites.length > 0 && <div className="chips" style={{ marginTop: 10 }}>{sites.map((s) => <span key={s} className="badge">{s}</span>)}</div>}
        </div>
        {/* (liked when every theme in it is: pressing the heart likes or unlikes them all) */}
        {n > 0 && shown && (
          <div className="row">
            {user ? <SaveButton saved={liked} toggleWith={toggleCollectionLikeAction.bind(null, c.id, c.slug)} /> : <Link className="btn secondary small" href={`/sign-in?next=${encodeURIComponent(`/collections/${c.slug}`)}`}>Sign in to like</Link>}
          </div>
        )}
        {isOwner && own && (
          <div className="row">
            <Link className="btn secondary small" href={`/collections/${c.slug}/edit`}>Edit</Link>
            {/* (no "Make private" for one that nobody else sees anyway: too few published themes) */}
            {!own.byModerator && (own.listed || own.status === 'private') && <CollectionVisibility id={c.id} status={own.status} />}
            <DeleteCollection id={c.id} title={c.title} />
          </div>
        )}
      </div>

      {c.description && <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 18px' }}>{c.description}</p>}
      {/* (the page takes the colour of the collection's first picture, as a theme's page does) */}
      {shots[0] && <ThemeTint src={shots[0].src} />}
      <div className="two-col collection">
        <div className="stack">
          {/* (one large picture, the small ones of its other themes under it; then its themes as a plain list. Full
              cards for each, with tags and maker repeated, were a lot to look at: the owner, 2026-12-29) */}
          {shots.length > 0 && <PreviewGallery title={c.title} shots={shots} />}
          {n > 0 ? (
            <ul className="collection-list">
              {c.themes.map((t) => (
                <li key={t.id}>
                  <Link href={`/themes/${t.slug}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {t.previewMediaId ? <img src={`/media/${t.previewMediaId}`} alt="" loading="lazy" /> : <span className="noimg" />}
                    <span className="name">{t.title}</span>
                    <span className="where">{t.siteName} · {t.appearance === 'mixed' ? 'Light & dark' : t.appearance === 'dark' ? 'Dark' : 'Light'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty"><p>No published themes in it yet.</p></div>
          )}
          {own && own.all.length > n && (
            <p className="muted small">
              {own.all.length - n} more {own.all.length - n === 1 ? 'theme is' : 'themes are'} in it but not public now, so not shown: {own.all.filter((t) => !c.themes.some((x) => x.id === t.id)).map((t) => t.title).join(', ')}.
            </p>
          )}
          {/* (Report at the foot of the page, under the themes: the owner, 2026-12-29) */}
          {shown && (user ? !isOwner && <ReportCollection id={c.id} /> : <Link className="btn danger small" href={`/sign-in?next=${encodeURIComponent(`/collections/${c.slug}`)}`}>Sign in to report</Link>)}
        </div>
        <aside className="stack stay">
          {n > 0 && <ApplyCollection collectionId={c.id} themes={c.themes.map((t) => ({ id: t.id, title: t.title, siteName: t.siteName, version: t.version }))} extensionIds={extensionIds()} />}
        </aside>
      </div>
    </>
  );
}
