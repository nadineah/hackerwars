'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export interface Shot {
  src: string;
  alt: string;
  /** Shown on the picture, such as "Before" or "After". */
  label?: string;
}

interface Props {
  shots: Shot[];
  /** Which picture is showing, or null when closed. */
  index: number | null;
  onIndex: (i: number | null) => void;
  title: string;
  /** Extra buttons next to Close, such as "Open theme". */
  actions?: ReactNode;
}

const Chevron = ({ back }: { back?: boolean }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
);

/** Pictures shown large over the page. Arrows (on screen or the keyboard) move between them; Esc, the backdrop or a click on the picture closes. */
export default function Lightbox({ shots, index, onIndex, title, actions }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = index !== null;
  const many = shots.length > 1;
  const shot = open ? shots[index] : undefined;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const go = (step: number) => index !== null && onIndex((index + step + shots.length) % shots.length);

  return (
    <dialog
      ref={dialog}
      className="lightbox"
      aria-label={shot?.label ? `${title}: ${shot.label}` : title}
      onClose={() => onIndex(null)}
      // the picture floats on the backdrop: a click anywhere around it (not on a button) closes
      onClick={(e) => (e.target as HTMLElement).matches('dialog, .lightbox-inner, .lightbox-stage') && onIndex(null)}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }}
    >
      {shot && (
        <div className="lightbox-inner">
          {/* the arrows sit just beside the picture, never on it; the bar below is exactly as wide as the picture */}
          <div className={`lightbox-stage${many ? ' many' : ''}`}>
            {many && <button type="button" className="lightbox-nav" onClick={() => go(-1)} aria-label="Previous picture"><Chevron back /></button>}
            <figure className="lightbox-figure">
              {/* Previews are re-encoded WebP served from our own origin. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shot.src} alt={shot.alt} onClick={() => onIndex(null)} />
              <figcaption className="lightbox-bar">
                <div className="row" style={{ alignItems: 'center' }}>
                  {shot.label && <span className="shot-label">{shot.label}</span>}
                  <strong>{title}{many && <span className="muted" style={{ fontWeight: 500 }}> · {index! + 1} of {shots.length}</span>}</strong>
                </div>
                <div className="row">
                  {actions}
                  <button type="button" className="btn secondary small" onClick={() => onIndex(null)} autoFocus>Close</button>
                </div>
              </figcaption>
            </figure>
            {many && <button type="button" className="lightbox-nav" onClick={() => go(1)} aria-label="Next picture"><Chevron /></button>}
          </div>
        </div>
      )}
    </dialog>
  );
}
