import Link from 'next/link';
import type { Metadata } from 'next';
import Filters from '@/components/Filters';
import ThemeCard, { FIRST_ROW } from '@/components/ThemeCard';
import { galleryFacets, listPublishedThemes } from '@/lib/repo/themes';
import { db } from '@/lib/server';
import { kindOf } from '@/lib/tags';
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
  const result = await listPublishedThemes(db(), { q: sp.q, hostname, tag: sp.tag, kind, sort, page, pageSize: 12 });
  const facets = await galleryFacets(db());
  // the websites there are themes for (and the one asked for)
  const sites = [...facets.hostnames, ...(hostname && !facets.hostnames.some((s) => s.hostname === hostname) ? [{ hostname, name: siteName(hostname) }] : [])].sort((a, b) => a.name.localeCompare(b.name));
  const filtered = !!(sp.q || hostname || sp.tag || kind);

  return (
    <>
      <h1>Explore themes</h1>
      <Filters q={sp.q ?? ''} site={hostname ?? ''} kind={kind ?? ''} sort={sort} tag={sp.tag} sites={sites} />

      {facets.tags.length > 0 && (
        <div className="chips scroll" aria-label="Popular tags">
          {facets.tags.filter((t) => t.count > 1 || t.tag === sp.tag || facets.tags.length < 8).slice(0, 14).map((t) => (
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
        {filtered && (
          <>
            {' · '}
            <Link href="/explore">Clear filters</Link>
          </>
        )}
      </p>
      )}

      {result.items.length > 0 ? (
        <div className="grid">{result.items.map((t, i) => <ThemeCard key={t.id} theme={t} first={i < FIRST_ROW} />)}</div>
      ) : (
        <div className="empty plain" role="status">
          <h2>{filtered ? 'Nothing matches those filters' : 'No themes have been published yet'}</h2>
          <p>{filtered ? 'Try a different search or clear the filters.' : 'Check back soon, or publish the first one.'}</p>
          {filtered ? <Link className="btn secondary" href="/explore">Clear filters</Link> : <Link className="btn" href="/publish">Publish a theme</Link>}
        </div>
      )}

      {result.pages > 1 && (
        <nav className="pagination" aria-label="Pagination">
          {result.page > 1 ? <Link className="btn secondary small" href={href(sp, { page: String(result.page - 1) })}>← Previous</Link> : <span />}
          <span className="muted">Page {result.page} of {result.pages}</span>
          {result.page < result.pages ? <Link className="btn secondary small" href={href(sp, { page: String(result.page + 1) })}>Next →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
