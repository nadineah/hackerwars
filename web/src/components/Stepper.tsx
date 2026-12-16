'use client';

import Link from 'next/link';
import { useState } from 'react';

/**
 * Numbered steps across the top of a page; a step with an address can be gone back (or on) to. While a form on the page
 * has changes not yet saved (ThemeForm marks itself data-unsaved), moving on is held, so nothing is lost on the way.
 */
export function Stepper({ steps, current }: { steps: { label: string; href?: string; done?: boolean }[]; current: number }) {
  const [held, setHeld] = useState(false);
  return (
    <nav aria-label="Steps">
      <ol className="stepper">
        {steps.map((s, i) => {
          const state = i === current ? 'current' : s.done ? 'done' : '';
          const inner = (
            <>
              <span className="stepper-num" aria-hidden="true">{s.done && i !== current ? '✓' : i + 1}</span>
              <span>{s.label}</span>
            </>
          );
          return (
            <li key={s.label} className={state} aria-current={i === current ? 'step' : undefined}>
              {s.href && i !== current ? (
                <Link
                  href={s.href}
                  onClick={(e) => {
                    const unsaved = !!document.querySelector('form[data-unsaved="true"]');
                    setHeld(unsaved);
                    if (unsaved) e.preventDefault();
                  }}
                >
                  {inner}
                </Link>
              ) : (
                <span className="stepper-here">{inner}</span>
              )}
            </li>
          );
        })}
      </ol>
      {held && (
        <p className="alert warn" role="status" style={{ marginTop: 10 }}>
          Save your changes first, so they are not lost.
        </p>
      )}
    </nav>
  );
}
