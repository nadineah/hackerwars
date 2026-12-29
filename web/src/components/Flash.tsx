'use client';

import { useEffect, useState } from 'react';

/**
 * A short "done" message: closed with its ×, or by itself after a minute. The query that brought it (`param`) is taken
 * out of the address at once, so a reload does not show it again.
 */
export default function Flash({ children, param, tone = 'ok', ms = 60_000, pop = false }: { children: React.ReactNode; param?: string; tone?: 'ok' | 'info'; ms?: number; /** Comes in with a little bounce and a tick (good news someone paid for). */ pop?: boolean }) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setOpen(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  useEffect(() => {
    // (the address only: asking the server again would take the message away at once)
    const u = new URL(window.location.href);
    if (!param || !u.searchParams.has(param)) return;
    u.searchParams.delete(param);
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }, [param]);

  if (!open) return null;
  return (
    <div className={`alert ${tone} flash${pop ? ' pop' : ''}`} role="status">
      {pop && <span className="flash-tick" aria-hidden="true">✓</span>}
      <span>{children}</span>
      <button type="button" className="notice-x" aria-label="Close" onClick={() => setOpen(false)}>
        ×
      </button>
    </div>
  );
}
