'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_TIME_ZONE } from '@/lib/business-days';

const FORMATS = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  datetime: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

/**
 * A time in the viewer's own time zone. The server cannot know it, so the first render (on the server, and while the page
 * hydrates) uses US Eastern, the same on both sides; it switches to the viewer's own as soon as the page runs.
 */
export default function LocalTime({ ms, format = 'date', className, style }: { ms: number; format?: keyof typeof FORMATS; className?: string; style?: React.CSSProperties }) {
  const [zone, setZone] = useState<string | undefined>(DEFAULT_TIME_ZONE);
  useEffect(() => setZone(undefined), []);
  return (
    <time className={className} style={style} dateTime={new Date(ms).toISOString()}>
      {new Date(ms).toLocaleString('en-US', { ...FORMATS[format], timeZone: zone })}
    </time>
  );
}
