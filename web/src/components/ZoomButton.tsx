'use client';

import Link from 'next/link';
import { useState } from 'react';
import Lightbox from './Lightbox';

/**
 * A magnifying glass on a theme card's picture: shows the preview large, right there, with a way on to the theme's
 * page. On a collection's page (the owner, 2026-12-28), where the themes are looked at side by side; in a list a
 * card simply opens its theme.
 */
export default function ZoomButton({ mediaId, alt, title, href }: { mediaId: string; alt: string; title: string; href: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const src = `/media/${mediaId}`;
  return (
    <>
      <button type="button" className="thumb-zoom" onClick={() => setIndex(0)} aria-label={`Show a large preview of ${title}`} title="Look closer">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.8-3.8M11 8v6M8 11h6" />
        </svg>
      </button>
      <Lightbox shots={[{ src, alt }]} index={index} onIndex={setIndex} title={title} actions={<Link className="btn small" href={href}>Open theme</Link>} />
    </>
  );
}
