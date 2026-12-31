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
      <section className="hero gallery-pitch">
        <h1>Make it yours. <span>Keep it yours.</span></h1>
        <p className="lead">
          A moonlit calendar. A quieter feed. Pick a theme for a site you use every day, or make your own with the Web Whimsy extension.
        </p>
        <div className="actions">
          <Link className="btn secondary" href="/explore">Explore themes</Link>
          <Link className="btn" href="/install">Get the extension</Link>
        </div>
        <ol className="steps">
          <li><strong>Discover</strong>Find a look for your favorite site.</li>
          <li><strong>Preview</strong>Compare the original with the theme.</li>
          <li><strong>Apply</strong>Confirm in the extension. You can switch back anytime.</li>
          <li><strong>Share</strong>Submit your theme for review.</li>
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
