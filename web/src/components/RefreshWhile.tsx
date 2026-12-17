'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Reloads the page's data every few seconds while it is shown (the server decides when it stops being shown). */
export default function RefreshWhile({ seconds, note }: { seconds: number; note: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return (
    <div className="alert info" role="status">
      {note}
    </div>
  );
}
