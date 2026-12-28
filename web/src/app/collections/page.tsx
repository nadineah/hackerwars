import Link from 'next/link';
import type { Metadata } from 'next';
import CollectionCard from '@/components/CollectionCard';
import { FIRST_ROW } from '@/components/ThemeCard';
import { listPublicCollections } from '@/lib/repo/collections';
import { db } from '@/lib/server';

export const metadata: Metadata = { title: 'Collections' };
export const dynamic = 'force-dynamic';

/** Every collection people can see: themes that belong together, to apply in one go. */
export default async function Collections({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim().slice(0, 80);
  const found = await listPublicCollections(db(), { q });
  return (
    <>
      <p className="muted small" style={{ margin: 0 }}><Link href="/explore">Themes</Link> / Collections</p>
      <h1 style={{ marginTop: 6 }}>Collections</h1>
      <p className="muted" style={{ marginTop: -8 }}>Themes that belong together, such as one look made for several websites. Apply a whole collection in one go.</p>
      <form className="filters" action="/collections" method="get" role="search" aria-label="Find collections" key={q}>
        <div className="filters-search">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" name="q" defaultValue={q} placeholder="Search collections, websites or makers" aria-label="Search" maxLength={80} enterKeyHint="search" />
        </div>
        <button className="visually-hidden" type="submit">Search</button>
      </form>
      {found.length > 0 ? (
        <>
          <p className="muted" role="status">
            {found.length} {found.length === 1 ? 'collection' : 'collections'}
            {q && (
              <>
                {' · '}
                <Link href="/collections">Clear search</Link>
              </>
            )}
          </p>
          <div className="grid collections">{found.map((c, i) => <CollectionCard key={c.id} collection={c} first={i < FIRST_ROW} />)}</div>
        </>
      ) : (
        <div className="empty plain" role="status">
          <h2>{q ? 'Nothing matches that search' : 'No collections yet'}</h2>
          <p>{q ? 'Try other words, or clear the search.' : 'A collection bundles themes you have published. Make the first one from My library.'}</p>
          {q ? <Link className="btn secondary" href="/collections">Clear search</Link> : <Link className="btn" href="/collections/new">New collection</Link>}
        </div>
      )}
    </>
  );
}
