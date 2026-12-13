'use client';

import { useState } from 'react';
import Lightbox, { type Shot } from './Lightbox';

/** A theme page's screenshots (before, after, then any extra), each labelled on the picture and opening large on click. */
export default function PreviewGallery({ shots, title }: { shots: Shot[]; title: string }) {
  const [index, setIndex] = useState<number | null>(null);
  if (shots.length === 0) return null;
  return (
    <section aria-label="Screenshots">
      <div className="ba">
        {shots.map((s, i) => (
          <figure key={s.src}>
            <button type="button" className="shot" onClick={() => setIndex(i)} aria-label={`Show ${s.label ? `the “${s.label}” picture` : `picture ${i + 1}`} large`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.src} alt={s.alt} loading={i > 1 ? 'lazy' : undefined} />
            </button>
            {s.label && <figcaption className="shot-label">{s.label}</figcaption>}
          </figure>
        ))}
      </div>
      <Lightbox shots={shots} index={index} onIndex={setIndex} title={title} />
    </section>
  );
}
