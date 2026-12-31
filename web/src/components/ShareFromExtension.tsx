'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import LocalTime from './LocalTime';
import { PROTOCOL, type MyDesign } from '../../../theme-core/src';
import { detectExtension, sendToExtension, type Detection } from '@/lib/extension-client';

type State =
  | { at: 'checking' }
  | { at: 'missing'; why: Exclude<Detection, { found: true }>['reason'] }
  | { at: 'old' }
  | { at: 'list'; extensionId: string; designs: MyDesign[] };

/**
 * The sharing page without a design attached: with the extension running, the person's own designs to pick from (read
 * from the extension in this browser only, nothing is sent to us until one is shared); without it, how sharing works.
 */
export default function ShareFromExtension({ extensionIds }: { extensionIds: string[] }) {
  const router = useRouter();
  const [s, setS] = useState<State>({ at: 'checking' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const d = await detectExtension(extensionIds);
      if (!live) return;
      if (!d.found) return setS({ at: 'missing', why: d.reason });
      if (!d.ping.capabilities.includes('my-designs')) return setS({ at: 'old' });
      const r = await sendToExtension(d.extensionId, { type: 'whimsyweb:my-designs', protocol: PROTOCOL });
      if (!live) return;
      setS(r.ok && 'designs' in r ? { at: 'list', extensionId: d.extensionId, designs: r.designs } : { at: 'old' });
    })();
    return () => void (live = false);
  }, [extensionIds]);

  async function share(extensionId: string, id: string) {
    setBusy(id);
    setError('');
    const r = await sendToExtension(extensionId, { type: 'whimsyweb:share-design', protocol: PROTOCOL, designId: id }, 15_000);
    if (r.ok && 'draftId' in r) return router.push(`/publish?draft=${encodeURIComponent(r.draftId)}`);
    setBusy('');
    setError(('message' in r && r.message) || 'The extension could not get that design ready. Please try again.');
  }

  if (s.at === 'checking') return <div className="alert info" role="status">Looking for the Web Whimsy extension in this browser…</div>;

  if (s.at === 'list') {
    if (!s.designs.length)
      return (
        <section className="card-surface stack">
          <h2>No designs to share yet</h2>
          <p>Create a theme on a site you love, then come back here to share it.</p>
        </section>
      );
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = s.designs.filter((d) => words.every((w) => `${d.name} ${d.hostname} ${d.path ?? ''}`.toLowerCase().includes(w)));
    return (
      <section className="stack">
        <h2>Choose a theme to share</h2>
        <p className="muted">Only the theme you choose is sent to us. It stays private until approved.</p>
        {error && <div className="alert error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="share-search">Search your themes</label>
          <input id="share-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Theme name or website" autoComplete="off" />
        </div>
        {shown.length === 0 && <p className="muted">No themes match “{q.trim()}”.</p>}
        <ul className="grid share-pick">
          {shown.map((d) => (
            <li key={d.id} className="theme-card">
              <div className="thumb">{d.thumb ? <img src={d.thumb} alt="" /> : <span className="share-pick-site">{d.hostname}</span>}</div>
              <div className="share-pick-body">
                <strong>{d.name}</strong>
                <span className="muted small">
                  {d.hostname}
                  {d.path ? ` · ${d.path} only` : ''} · changed <LocalTime ms={d.updatedAt} />
                </span>
                <button type="button" className="btn small" disabled={!!busy} onClick={() => void share(s.extensionId, d.id)}>
                  {busy === d.id ? 'Getting it ready…' : 'Share this theme'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="muted small">Missing a theme? You can share your own work once you’ve made changes. Installed themes can’t be shared as your own.</p>
      </section>
    );
  }

  return (
    <section className="card-surface stack share-help">
      <h2>Share from Web Whimsy</h2>
      {s.at === 'old' ? (
        <div className="alert warn" role="status">Update Web Whimsy to see your themes here, or share from the extension.</div>
      ) : s.at === 'missing' && s.why === 'unsupported-browser' ? (
        <div className="alert warn" role="status">Open this page in Chrome, Edge, Brave or Arc with Web Whimsy installed.</div>
      ) : (
        <div className="alert warn" role="status">
          We couldn’t find your extension. If it’s installed, turn it on at chrome://extensions and refresh this page.
        </div>
      )}
      <p>You can also share from the extension.</p>
      <ol className="stack">
        <li>Open a website you restyled with Web Whimsy.</li>
        <li>Find your theme in Web Whimsy and choose <strong>Share</strong>.</li>
        <li>On the page that opens, add the details and save. Then add screenshots and submit for review.</li>
      </ol>
      <p className="muted small">
        Need the extension? <Link href="/install">Get Web Whimsy</Link>.
      </p>
    </section>
  );
}
