'use client';

import { useEffect, useState } from 'react';
import { detectExtension, type Detection } from '@/lib/extension-client';

/** Tells the visitor whether the extension is actually reachable from this page right now. */
export default function ExtensionStatus({ extensionIds }: { extensionIds: string[] }) {
  const [d, setD] = useState<Detection | 'checking'>('checking');
  useEffect(() => {
    detectExtension(extensionIds).then(setD);
  }, [extensionIds]);
  if (d === 'checking') return <div className="alert info" role="status">Checking for the extension…</div>;
  if (d.found) return <div className="alert ok" role="status">Web Whimsy {d.ping.extensionVersion} is ready. You can apply themes now.</div>;
  return (
    <div className="alert warn" role="status">
      {d.message} Just installed it? Reload Web Whimsy at chrome://extensions, then refresh this page.
    </div>
  );
}
