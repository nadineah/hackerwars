import Link from 'next/link';
import type { ThemeCard as Card } from '@/lib/repo/themes';
import ZoomButton from './ZoomButton';

/** How many cards make up a list's first row (the grid has three or four across): their pictures come first. */
export const FIRST_ROW = 4;

/**
 * A theme in a list, on a white card (a collection's card has none: the two are told apart at a glance). The whole
 * card opens the theme's page (the owner, 2026-12-28: no large preview in between, as a collection's card works).
 * `zoom`: a magnifying glass on the picture shows it large (a collection's page).
 */
export default function ThemeCard({ theme, first, zoom }: { theme: Card; first?: boolean; zoom?: boolean }) {
  return (
    <article className="theme-card">
      <div className="thumb">
        {theme.previewMediaId ? (
          // Previews are re-encoded WebP served from our own origin.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/media/${theme.previewMediaId}`} alt={`Preview of the ${theme.title} theme on ${theme.siteName}`} loading={first ? 'eager' : 'lazy'} fetchPriority={first ? 'high' : 'low'} />
        ) : (
          <div className="noimg">No preview</div>
        )}
        {zoom && theme.previewMediaId && <ZoomButton mediaId={theme.previewMediaId} alt={`Preview of the ${theme.title} theme on ${theme.siteName}`} title={theme.title} href={`/themes/${theme.slug}`} />}
      </div>
      <div className="body">
        <h3>
          <Link href={`/themes/${theme.slug}`}>{theme.title}</Link>
        </h3>
        <div className="meta">
          <span>{theme.siteName}</span>
          <span>{theme.appearance === 'mixed' ? 'Light & dark' : theme.appearance === 'dark' ? 'Dark' : 'Light'}</span>
        </div>
        {theme.tags.length > 0 && (
          <div className="chips" aria-label="Tags">
            {theme.tags.slice(0, 3).map((t) => (
              <span key={t} className="badge">{t}</span>
            ))}
          </div>
        )}
        <div className="meta" style={{ marginTop: 'auto' }}>
          <Link href={`/creators/${theme.creator.username}`} className="creator">
            @{theme.creator.username}
            {theme.creator.official && <span className="badge official" style={{ marginLeft: 6 }}>Official</span>}
          </Link>
          {theme.saveCount > 0 && <span>{theme.saveCount} {theme.saveCount === 1 ? 'like' : 'likes'}</span>}
        </div>
      </div>
    </article>
  );
}
