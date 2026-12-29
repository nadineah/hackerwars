'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { toggleSaveAction } from '@/app/actions';

/** Like, with a heart: it fills and pops (a few sparkles) at once, while the save is stored. */
export default function SaveButton({ themeId = '', slug = '', saved, toggleWith }: { themeId?: string; slug?: string; saved: boolean; /** Another thing to like (a collection): given whether it is now liked. */ toggleWith?: (next: boolean) => Promise<void> }) {
  const [on, setOn] = useOptimistic(saved);
  const [, start] = useTransition();
  const [burst, setBurst] = useState(0); // a new value replays the pop

  const toggle = () => {
    const next = !on;
    if (next) setBurst((n) => n + 1);
    start(async () => {
      setOn(next);
      // if it could not be stored (too many saves in a row, signed out), the heart simply goes back to how it was
      await (toggleWith ? toggleWith(next) : toggleSaveAction(themeId, slug, next)).catch(() => undefined);
    });
  };

  return (
    <button type="button" className="save-btn" aria-pressed={on} onClick={toggle}>
      <span className="save-heart" key={burst} data-pop={burst > 0 && on ? '' : undefined} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2.1 0 3.5 1.2 5 3 1.5-1.8 2.9-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" /></svg>
        {burst > 0 && on && <span className="save-sparkles">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ ['--i' as string]: i }} />)}</span>}
      </span>
      {on ? 'Liked' : 'Like'}
    </button>
  );
}
