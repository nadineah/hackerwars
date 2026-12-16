import Link from 'next/link';
import ThemeCard, { FIRST_ROW } from '@/components/ThemeCard';
import { listFeatured, listPublishedThemes } from '@/lib/repo/themes';
import { db } from '@/lib/server';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const featured = await listFeatured(db(), 6);
  const total = (await listPublishedThemes(db(), { pageSize: 1 })).total;
  return (
    <>
      <section className="hero">
        <h1>Make the internet yours.</h1>
        <p className="lead">
          Web Whimsy is a library of themes for the websites you already use. Find one you love, preview it, and apply it with the
          browser extension. Or make your own and share it.
        </p>
        <div className="actions">
          <Link className="btn" href="/explore">Explore themes</Link>
          <Link className="btn secondary" href="/install">Get the extension</Link>
        </div>
        <ol className="steps">
          <li><strong>Discover</strong>Browse themes by website and look.</li>
          <li><strong>Preview</strong>See before-and-after screenshots.</li>
          <li><strong>Apply</strong>The extension asks you to confirm, then restyles the site. Undo any time.</li>
          <li><strong>Share</strong>Publish your own theme for everyone.</li>
        </ol>
      </section>

      <section aria-labelledby="featured">
        <div className="row spread" style={{ marginBottom: 16 }}>
          <h2 id="featured" style={{ margin: 0 }}>{featured.length > 0 ? 'Popular themes' : 'Themes'}</h2>
          {total > 0 && <Link href="/explore">See all {total}</Link>}
        </div>
        {featured.length > 0 ? (
          <div className="grid">{featured.map((t, i) => <ThemeCard key={t.id} theme={t} first={i < FIRST_ROW} />)}</div>
        ) : (
          <div className="empty">
            <h2>No themes yet</h2>
            <p>Be the first to publish one.</p>
            <Link className="btn" href="/publish">Publish a theme</Link>
          </div>
        )}
      </section>

    </>
  );
}
