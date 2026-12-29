'use client';

import { useRef, type ReactNode } from 'react';

/** A soft white ring that spreads from a button when it is pressed and fades (rays were too much: the owner, 2026-12-29). */
export default function Burst({ children }: { children: ReactNode }) {
  const at = useRef<HTMLSpanElement>(null);
  const go = () => {
    const el = at.current;
    if (!el) return;
    el.classList.remove('on');
    void el.offsetWidth; // (so that a second press plays it again)
    el.classList.add('on');
  };
  return (
    <span ref={at} className="burst-host" onClickCapture={go} onAnimationEnd={(e) => (e as unknown as { animationName: string }).animationName === 'press-ring' && at.current?.classList.remove('on')}>
      {children}
    </span>
  );
}
