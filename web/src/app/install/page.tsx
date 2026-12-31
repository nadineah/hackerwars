import Link from 'next/link';
import type { Metadata } from 'next';
import ExtensionStatus from '@/components/ExtensionStatus';
import { contact } from '@/lib/contact';
import { db, extensionIds } from '@/lib/server';

export const metadata: Metadata = { title: 'Get the extension' };
export const dynamic = 'force-dynamic';

export default async function Install({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const sp = await searchParams;
  const theme = typeof sp.theme === 'string' && /^[a-z0-9-]{1,80}$/.test(sp.theme) ? sp.theme : null;
  const store = process.env.EXTENSION_STORE_URL;
  const { support } = await contact(db());
  return (
    <div className="narrow stack" style={{ margin: '0 auto' }}>
      <div className="install-pitch">
        <h1>Get the Web Whimsy extension</h1>
        <p>Use the extension to try themes on your favorite sites and switch back anytime.</p>
      </div>
      <ExtensionStatus extensionIds={extensionIds()} />
      {theme && (
        <div className="alert info" role="status">
          After you install the extension, <Link href={`/themes/${theme}`}>return to your theme</Link> and press “Apply theme”.
        </div>
      )}
      <section className="card-surface stack" aria-labelledby="chrome">
        <h2 id="chrome">Chrome, Edge, Brave and other Chromium browsers</h2>
        {store ? (
          <p>
            <a className="btn" href={store} rel="noopener">
              Add to your browser
            </a>
          </p>
        ) : (
          <p className="muted small">The extension isn’t in a browser store yet. To install it from the project files, follow these steps.</p>
        )}
        <ol className="stack">
          <li>
            Build the extension: run <code>npm install</code> then <code>npm run build</code> in the project folder. This creates a <code>dist</code> folder.
          </li>
          <li>
            Open <code>chrome://extensions</code> and turn on <strong>Developer mode</strong>.
          </li>
          <li>
            Choose <strong>Load unpacked</strong> and select the <code>dist</code> folder.
          </li>
          <li>
            Come back to a theme page and press <strong>Apply theme</strong>.
          </li>
        </ol>
      </section>
      <section className="card-surface stack" aria-labelledby="what">
        <h2 id="what">What happens when you apply a theme</h2>
        <ul className="stack">
          <li>The extension downloads the version you chose and checks it again.</li>
          <li>It shows you which site will change and asks you to confirm.</li>
          <li>You can turn off the theme or restore the previous look in the extension.</li>
          <li>This site only learns what you choose to send: it never receives your browsing history, page contents, cookies or tokens.</li>
        </ul>
      </section>
      <p className="muted small">Firefox and Safari are not supported yet. Stuck? Email <a href={`mailto:${support}`}>{support}</a>.</p>
    </div>
  );
}
