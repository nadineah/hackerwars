import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import ApplyCollection from '@/components/ApplyCollection';
import { CollectionVisibility, DeleteCollection, ReportCollection } from '@/components/CollectionActions';
import { StackIcon } from '@/components/CollectionCard';
import ThemeCard, { FIRST_ROW } from '@/components/ThemeCard';
import { moderateCollectionAction } from '../actions';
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
  const n = c.themes.length;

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
        {isOwner && own && (
          <div className="row">
            <Link className="btn secondary small" href={`/collections/${c.slug}/edit`}>Edit</Link>
            {!own.byModerator && <CollectionVisibility id={c.id} status={own.status} />}
            <DeleteCollection id={c.id} title={c.title} />
          </div>
        )}
      </div>

      <div className="two-col collection">
        <div className="stack">
          {c.description && <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{c.description}</p>}
          {n > 0 ? (
            <div className="grid">{c.themes.map((t, i) => <ThemeCard key={t.id} theme={t} first={i < FIRST_ROW} />)}</div>
          ) : (
            <div className="empty"><p>No published themes in it yet.</p></div>
          )}
          {own && own.all.length > n && (
            <p className="muted small">
              {own.all.length - n} more {own.all.length - n === 1 ? 'theme is' : 'themes are'} in it but not public now, so not shown: {own.all.filter((t) => !c.themes.some((x) => x.id === t.id)).map((t) => t.title).join(', ')}.
            </p>
          )}
        </div>
        <aside className="stack">
          {n > 0 && <ApplyCollection collectionId={c.id} themes={c.themes.map((t) => ({ id: t.id, title: t.title, siteName: t.siteName, version: t.version }))} extensionIds={extensionIds()} />}
          <p className="muted small">Each theme changes one website only. Applying a collection counts each theme you apply, as when you apply them one by one.</p>
          {shown && (user ? !isOwner && <ReportCollection id={c.id} /> : <Link className="btn danger small" href={`/sign-in?next=${encodeURIComponent(`/collections/${c.slug}`)}`}>Sign in to report</Link>)}
          {user?.role === 'moderator' && own && (
            <form action={moderateCollectionAction} className="card-surface stack">
              <h3 style={{ margin: 0 }}>Moderator</h3>
              <input type="hidden" name="collectionId" value={c.id} />
              <input name="reason" maxLength={300} placeholder="Why (kept in the history)" aria-label="Why" />
              {own.byModerator ? (
                <button className="btn secondary small" name="action" value="show">Allow it again</button>
              ) : (
                <button className="btn danger small" name="action" value="hide">Make it private</button>
              )}
              <p className="hint">Only the collection: its themes are not touched.</p>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
