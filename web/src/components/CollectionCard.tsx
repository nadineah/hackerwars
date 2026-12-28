import Link from 'next/link';
import { sitesOf, type CollectionCard as Card } from '@/lib/repo/collections';

export const StackIcon = ({ size = 15 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 3 8l9 5 9-5-9-5z" />
    <path d="m3 13 9 5 9-5" />
    <path d="m3 17.5 9 5 9-5" opacity=".55" />
  </svg>
);

/** The websites of a collection, in words: the first few, then how many more. */
export function sitesLine(sites: string[], show = 3): string {
  return sites.length <= show ? sites.join(' · ') : `${sites.slice(0, show).join(' · ')} · +${sites.length - show} more`;
}

/**
 * A collection in a list: its first theme's picture on top of a pile, the next two themes peeking out behind it, and
 * how many themes it holds. The whole card opens the collection.
 */
export default function CollectionCard({ collection: c, first }: { collection: Card; first?: boolean }) {
  const [top, ...rest] = c.themes;
  const behind = [rest[0], rest[1] ?? rest[0]];
  const img = (mediaId: string | null | undefined, eager = false) =>
    mediaId ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/media/${mediaId}`} alt="" loading={eager ? 'eager' : 'lazy'} />
    ) : null;
  return (
    <article className="collection-card">
      <div className="pile" aria-hidden="true">
        <span className="pile-back b2">{img(behind[1]?.previewMediaId)}</span>
        <span className="pile-back b1">{img(behind[0]?.previewMediaId)}</span>
        <span className="pile-top">
          {img(top?.previewMediaId, first) ?? <span className="noimg">No preview</span>}
          <span className="pile-count">
            <StackIcon />
            {c.themes.length} themes
          </span>
        </span>
      </div>
      <div className="body">
        <h3>
          <Link href={`/collections/${c.slug}`}>{c.title}</Link>
        </h3>
        <p className="sites">{sitesLine(sitesOf(c.themes))}</p>
        <Link href={`/creators/${c.creator.username}`} className="creator">
          @{c.creator.username}
          {c.creator.official && <span className="badge official" style={{ marginLeft: 6 }}>Official</span>}
        </Link>
      </div>
    </article>
  );
}
