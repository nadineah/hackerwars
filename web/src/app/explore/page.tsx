import Link from 'next/link';
import type { Metadata } from 'next';
import Filters from '@/components/Filters';
import ThemeCard, { FIRST_ROW } from '@/components/ThemeCard';
import CollectionCard from '@/components/CollectionCard';
import { listExplore, listPublicCollections } from '@/lib/repo/collections';
import MoreOnScroll from '@/components/MoreOnScroll';
import { galleryFacets } from '@/lib/repo/themes';
import { db } from '@/lib/server';
import { INTENSITY_TAGS, kindOf } from '@/lib/tags';
import { normalizeHostname, siteName } from '../../../../theme-core/src';

export const metadata: Metadata = { title: 'Explore themes' };
export const dynamic = 'force-dynamic';

type SP = { q?: string; site?: string; tag?: string; kind?: string; sort?: string; page?: string };

function href(sp: SP, over: Partial<SP>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...over })) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `/explore?${s}` : '/explore';
}

export default async function Explore({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const hostname = sp.site ? (normalizeHostname(sp.site) ?? undefined) : undefined;
  const kind = kindOf(sp.kind)?.tag;
  const sort = sp.sort === 'recent' ? 'recent' : 'saved';
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1);
  const facets = await galleryFacets(db());
  // the websites there are themes for (and the one asked for)
  const sites = [...facets.hostnames, ...(hostname && !facets.hostnames.some((s) => s.hostname === hostname) ? [{ hostname, name: siteName(hostname) }] : [])].sort((a, b) => a.name.localeCompare(b.name));
  const filtered = !!(sp.q || hostname || sp.tag || kind);
  // The tags suggested under the search box: one row of the most used (the one picked first). Left out: how strongly a
  // theme restyles, and a collection's own name (its card is in the list). The owner, 2026-12-28.
  const dull = new Set([...INTENSITY_TAGS, ...(await listPublicCollections(db())).map((c) => c.slug)]);
  const chips = facets.tags
    .filter((t) => t.tag === sp.tag || (!dull.has(t.tag) && (t.count > 1 || facets.tags.length < 8)))
    .sort((a, b) => Number(b.tag === sp.tag) - Number(a.tag === sp.tag))
    .slice(0, 14);
  // Collections and the themes in none of them, in one list with one ranking; a collection stands for its themes,
  // searched for or not. The list grows as the person scrolls (MoreOnScroll, no Next button: the owner, 2026-12-28):
  // `page` in the address is how many parts of it are shown.
  const PART = 12;
  const MOST = 40;
  const shown = Math.min(page, MOST);
  const list = await listExplore(db(), { q: sp.q, hostname, tag: sp.tag, kind, sort, pageSize: PART * shown });
  const result = { total: list.themes };
  const items = list.items;

  return (
    <>
      <h1 className="explore-title">Explore themes</h1>
      <Filters q={sp.q ?? ''} site={hostname ?? ''} kind={kind ?? ''} sort={sort} tag={sp.tag} sites={sites} />

      {chips.length > 0 && (
        <div className="chips scroll" aria-label="Popular tags">
          {chips.map((t) => (
            <Link key={t.tag} href={href(sp, { tag: sp.tag === t.tag ? undefined : t.tag, page: undefined })} className="badge" aria-current={sp.tag === t.tag ? 'true' : undefined} style={sp.tag === t.tag ? { background: 'var(--accent)', color: 'var(--accent-ink)' } : undefined}>
              {t.tag}
            </Link>
          ))}
        </div>
      )}

      {/* (with nothing found, the message below says so, once) */}
      {result.total > 0 && (
      <p className="muted" role="status">
        {`${result.total} ${result.total === 1 ? 'theme' : 'themes'}`}
        {hostname && ` for ${siteName(hostname)}`}
        {list.collections > 0 && (
          <>
            {' · '}
            <Link href="/collections">{`${list.collections} ${list.collections === 1 ? 'collection' : 'collections'}`}</Link>
          </>
        )}
        {filtered && (
          <>
            {' · '}
            <Link href="/explore">Clear filters</Link>
          </>
        )}
      </p>
      )}

      {items.length > 0 ? (
        <div className="grid mixed">
          {items.map((x, i) => (x.kind === 'collection' ? <CollectionCard key={x.collection.id} collection={x.collection} first={i < FIRST_ROW} /> : <ThemeCard key={x.theme.id} theme={x.theme} first={i < FIRST_ROW} />))}
        </div>
      ) : (
        <div className="empty plain search-empty" role="status">
          <h2>{filtered ? 'No themes match yet' : 'No themes here yet'}</h2>
          <p>{filtered ? 'Try a shorter search or remove a filter.' : 'Share the first one or come back soon.'}</p>
          {filtered ? <Link className="btn secondary" href="/explore">Clear filters</Link> : <Link className="btn" href="/publish">Publish a theme</Link>}
        </div>
      )}

      {/* (at the most that is shown in one list, it says so: asking for more would give the same list again. Codex review 2026-12-28) */}
      {list.pages > 1 && (shown < MOST ? <MoreOnScroll key={shown} href={href(sp, { page: String(shown + 1) })} /> : <p className="muted" role="status" style={{ textAlign: 'center', marginTop: 28 }}>These are the first {PART * MOST}. Search, or pick a website or a tag, to find the rest.</p>)}
    </>
  );
}
