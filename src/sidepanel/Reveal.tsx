/**
 * A row of the panel that comes and goes smoothly: its height and the gap after it grow from nothing while it fades
 * in, and go back to nothing while it fades out, so the rows around it never jump (owner, 2026-12-26: first done for
 * "Polish this page"). While it closes, what it last showed stays in place; once closed, nothing of it is left in the
 * page. Opened from the start, it is simply there.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A little longer than the transition in styles.css (.reveal). */
const SETTLE_MS = 420;

export function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
  const last = useRef<ReactNode>(null);
  if (open) last.current = children;
  // closed and done closing: nothing is rendered inside
  const [gone, setGone] = useState(!open);
  // open and done opening: what is inside may reach outside the row again (a menu, a focus ring)
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (open) setGone(false);
    else setSettled(false);
    const timer = setTimeout(() => (open ? setSettled(true) : setGone(true)), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <div className={`reveal${open ? ' open' : ''}${open && settled ? ' settled' : ''}`} aria-hidden={!open}>
      <div className="reveal-clip">{open || !gone ? last.current : null}</div>
    </div>
  );
}
