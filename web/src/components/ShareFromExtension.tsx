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
          <p>Open any website, make a design in the Web Whimsy panel, and come back here: it will be listed for you to share.</p>
        </section>
      );
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = s.designs.filter((d) => words.every((w) => `${d.name} ${d.hostname} ${d.path ?? ''}`.toLowerCase().includes(w)));
    return (
      <section className="stack">
        <h2>Pick a design to share</h2>
        <p className="muted">These are the designs in your Web Whimsy extension. Only the one you choose is sent to us, and nothing is public until it is approved.</p>
        {error && <div className="alert error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="share-search">Search your designs</label>
          <input id="share-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or website, e.g. youtube" autoComplete="off" />
        </div>
        {shown.length === 0 && <p className="muted">No designs match “{q.trim()}”.</p>}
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
                  {busy === d.id ? 'Getting it ready…' : 'Share this design'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="muted small">Not listed? Library themes you applied cannot be shared as your own, and a design needs some changes before it can be shared.</p>
      </section>
    );
  }

  return (
    <section className="card-surface stack">
      <h2>Themes are shared from the extension</h2>
      {s.at === 'old' ? (
        <div className="alert warn" role="status">Your Web Whimsy extension is running, but it is an older version that cannot list your designs here. Update it, or share from its panel as below.</div>
      ) : s.at === 'missing' && s.why === 'unsupported-browser' ? (
        <div className="alert warn" role="status">This browser cannot talk to the extension. Open this page in Chrome, Edge, Brave or Arc, where Web Whimsy is installed.</div>
      ) : (
        <div className="alert warn" role="status">
          We could not find the Web Whimsy extension in this browser. Your designs live in the extension, so it has to be installed and switched on for this page to list them. If it is installed, check it is turned on at chrome://extensions, then refresh this page.
        </div>
      )}
      <p>Or share from the extension itself:</p>
      <ol className="stack">
        <li>Open a website you restyled with Web Whimsy.</li>
        <li>In the Web Whimsy panel, find your design in the list and press <strong>Share</strong>.</li>
        <li>This page opens with your design attached. Add a name and details, save, then add screenshots and submit it for review.</li>
      </ol>
      <p className="muted small">
        Do not have the extension yet? <Link href="/install">Get it here</Link>.
      </p>
    </section>
  );
}
