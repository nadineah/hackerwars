'use client';

import { useState } from 'react';
import { PROTOCOL } from '../../../theme-core/src';
import { detectExtension, sendToExtension } from '@/lib/extension-client';

/** For moderators: opens the submitted version on its website in a new tab, through the extension (nothing is installed). */
export default function TryForReview({ extensionIds, submissionId, hostname }: { extensionIds: string[]; submissionId: string; hostname: string }) {
  const [say, setSay] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    setSay(null);
    const d = await detectExtension(extensionIds);
    if (!d.found) {
      setBusy(false);
      return setSay({ ok: false, text: `${d.message} Install or switch on the extension, sign it in with your moderator account, then try again.` });
    }
    if (!d.ping.capabilities.includes('review-preview')) {
      setBusy(false);
      return setSay({ ok: false, text: 'Your extension is older than this feature: reload or update it, then try again.' });
    }
    const r = await sendToExtension(d.extensionId, { type: 'whimsyweb:review-preview', protocol: PROTOCOL, submissionId }, 45_000);
    setBusy(false);
    setSay(r.ok ? { ok: true, text: `Opened ${hostname} in a new tab with this version. It is gone when you leave that page.` } : { ok: false, text: 'message' in r && r.message ? r.message : 'The extension could not open it.' });
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <button type="button" className="btn" onClick={() => void go()} disabled={busy}>
          {busy ? 'Opening…' : `Try it on ${hostname}`}
        </button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Opens a new tab with this exact version applied, through your Web Whimsy extension (signed in as a moderator). Nothing is installed.
      </p>
      {say && (
        <div className={`alert ${say.ok ? 'ok' : 'error'}`} role="status">
          {say.text}
        </div>
      )}
    </div>
  );
}
