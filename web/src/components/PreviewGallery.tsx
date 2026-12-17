'use client';

import { useState } from 'react';
import Lightbox, { type Shot } from './Lightbox';

/**
 * A theme page's screenshots: "Before" and "After" side by side, each labelled and opening large on click. More pictures
 * than that sit behind the second one, like a small stack of cards (with how many more): it opens large, and the arrows
 * there go through all of them.
 */
export default function PreviewGallery({ shots, title }: { shots: Shot[]; title: string }) {
  const [index, setIndex] = useState<number | null>(null);
  if (shots.length === 0) return null;
  const shown = shots.slice(0, 2);
  const more = shots.length - shown.length;
  return (
    <section aria-label="Screenshots">
      <div className={`ba${more > 0 ? ' stacked' : ''}`}>
        {shown.map((s, i) => {
          const stack = more > 0 && i === shown.length - 1;
          const name = s.label ? `the “${s.label}” picture` : `picture ${i + 1}`;
          return (
            <figure key={s.src} className={stack ? 'shot-stack' : undefined}>
              <div className="shot-pile">
                {stack && Array.from({ length: Math.min(more, 2) }, (_, n) => <span key={n} className={`shot-card c${n + 1}`} aria-hidden="true" />)}
                <button type="button" className="shot" onClick={() => setIndex(i)} aria-label={stack ? `Show ${name} large, and ${more} more` : `Show ${name} large`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.src} alt={s.alt} />
                  {stack && <span className="shot-more" aria-hidden="true">+{more}</span>}
                </button>
              </div>
              {(s.label || stack) && (
                <figcaption className="shot-label">
                  {s.label}
                  {stack && <span className="shot-count">{s.label ? ' · ' : ''}{more} more {more === 1 ? 'picture' : 'pictures'}</span>}
                </figcaption>
              )}
            </figure>
          );
        })}
      </div>
      <Lightbox shots={shots} index={index} onIndex={setIndex} title={title} />
    </section>
  );
}
