'use client';

import Link from 'next/link';
import { useState } from 'react';
import Lightbox from './Lightbox';

interface Props {
  mediaId: string;
  alt: string;
  title: string;
  href: string;
}

/** A theme card's picture: clicking it shows the preview large, right there, with a way on to the theme's page. */
export default function PreviewZoom({ mediaId, alt, title, href }: Props) {
  const [index, setIndex] = useState<number | null>(null);
  const src = `/media/${mediaId}`;
  return (
    <>
      <button type="button" className="thumb-zoom" onClick={() => setIndex(0)} aria-label={`Show a large preview of ${title}`}>
        {/* Previews are re-encoded WebP served from our own origin. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" />
      </button>
      <Lightbox shots={[{ src, alt }]} index={index} onIndex={setIndex} title={title} actions={<Link className="btn small" href={href}>Open theme</Link>} />
    </>
  );
}
