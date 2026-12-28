'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

/**
 * The end of a list that has more to show. As it comes near the window, the page is asked for its next part and the
 * list grows where it is (the address then says how much is shown, so going back or loading the page again keeps it).
 * Without scripts it is a plain link that does the same.
 */
export default function MoreOnScroll({ href }: { href: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = at.current;
    if (!el || pending) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && start(() => router.replace(href, { scroll: false })), { rootMargin: '500px 0px' });
    seen.observe(el);
    return () => seen.disconnect();
  }, [href, pending, router]);
  return (
    <div ref={at} className="more-on-scroll" aria-live="polite">
      {pending ? <span className="muted">Loading more…</span> : <Link className="btn secondary small" href={href} scroll={false}>Show more</Link>}
    </div>
  );
}
