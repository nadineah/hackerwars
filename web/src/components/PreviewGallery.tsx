'use client';

import { useState } from 'react';
import Lightbox, { type Shot } from './Lightbox';

/**
 * A theme page's pictures, large, one at a time: it opens on "After" (the theme itself). The arrows and the small
 * pictures under it go through them all, and a click on the large one shows it larger still.
 */
export default function PreviewGallery({ shots, title }: { shots: Shot[]; title: string }) {
  // (it opens on "After", the theme itself; the owner tried a turn from Before to After with a pop and did not like it)
  const after = shots.findIndex((s) => s.label === 'After');
  const [at, setAt] = useState(Math.max(0, after));
  const [large, setLarge] = useState<number | null>(null);
  if (shots.length === 0) return null;
  const go = (i: number) => setAt((i + shots.length) % shots.length);
  const shown = shots[at] ?? shots[0];
  const name = (s: Shot, i: number) => (s.label ? `the “${s.label}” picture` : `picture ${i + 1}`);
  return (
    <section aria-label="Screenshots" className="hero-shots">
      <div className="hero-frame">
        <button type="button" className="hero-shot" onClick={() => setLarge(at)} aria-label={`Show ${name(shown, at)} large`}>
          {shots.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={s.src} src={s.src} alt={i === at ? s.alt : ''} className={i === at ? 'on' : undefined} aria-hidden={i === at ? undefined : true} loading={i === at || i === after ? 'eager' : 'lazy'} />
          ))}
        </button>
        {shown.label && <span className="hero-label">{shown.label}</span>}
        {shots.length > 1 && (
          <>
            <button type="button" className="hero-arrow prev" onClick={() => go(at - 1)} aria-label="The picture before">‹</button>
            <button type="button" className="hero-arrow next" onClick={() => go(at + 1)} aria-label="The next picture">›</button>
          </>
        )}
      </div>
      {shots.length > 1 && (
        <div className="hero-thumbs">
          {shots.map((s, i) => (
            <button key={s.src} type="button" className={i === at ? 'on' : undefined} onClick={() => go(i)} aria-label={`Show ${name(s, i)}`} aria-current={i === at ? 'true' : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.src} alt="" loading="lazy" />
              {s.label && <span>{s.label}</span>}
            </button>
          ))}
        </div>
      )}
      <Lightbox shots={shots} index={large} onIndex={setLarge} title={title} />
    </section>
  );
}
