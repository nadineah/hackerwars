'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import LocalTime from './LocalTime';
import { dismissNoticeAction, readNoticesAction } from '@/app/actions';

export interface NoticeItem {
  id: string;
  kind: string;
  title: string;
  text: string;
  message: string;
  at: number;
  isNew: boolean;
  slug: string | null;
}

/** How many older (seen) notices show before "Show N older". */
const OLDER_SHOWN = 3;

/**
 * Decisions about one's themes. Once the list has been on screen for a moment, the new ones count as seen (the count on
 * the Account tab goes); each can be closed with its ×. New ones are shown in full; older ones are folded to one line
 * (title and date, opened with a click), and only the latest few until asked, so they do not pile up down the page
 * (owner, 2026-12-20).
 */
export default function NotificationCenter({ items, unseen, restricted }: { items: NoticeItem[]; unseen: number; restricted: string }) {
  const router = useRouter();
  const ref = useRef<HTMLElement>(null);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [allOlder, setAllOlder] = useState(false);
  // folded away by the person (remembered in this browser): the heading stays, with the count of new ones
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    try {
      setClosed(localStorage.getItem('ww.notifications.closed') === '1');
    } catch {
      /* not remembered */
    }
  }, []);
  const fold = () =>
    setClosed((c) => {
      try {
        localStorage.setItem('ww.notifications.closed', c ? '0' : '1');
      } catch {
        /* not remembered */
      }
      return !c;
    });

  useEffect(() => {
    // (folded shut, nothing was read)
    if (!unseen || closed || !ref.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(([e]) => {
      clearTimeout(timer);
      if (e?.isIntersecting)
        timer = setTimeout(() => {
          watch.disconnect();
          void readNoticesAction().then(() => router.refresh());
        }, 2500);
    }, { threshold: 0.3 });
    watch.observe(ref.current);
    return () => (clearTimeout(timer), watch.disconnect());
  }, [unseen, closed, router]);

  const shown = items.filter((n) => !gone.has(n.id));
  const fresh = shown.filter((n) => n.isNew);
  const older = shown.filter((n) => !n.isNew);
  const olderShown = allOlder ? older : older.slice(0, OLDER_SHOWN);
  const remove = (n: NoticeItem) => (
    <button
      type="button"
      className="notice-x"
      aria-label={`Remove “${n.title}”`}
      onClick={() => {
        setGone((g) => new Set(g).add(n.id));
        void dismissNoticeAction(n.id).then(() => router.refresh());
      }}
    >
      ×
    </button>
  );
  const body = (n: NoticeItem) => (
    <>
      {n.text && <p className="small" style={{ margin: '6px 0 0' }}>{n.text}</p>}
      {n.message && (
        <div className="notice-message">
          <div className="small muted">{n.kind === 'changes' ? 'Changes the moderator asked for' : 'Message from the moderator'}</div>
          <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{n.message}</p>
        </div>
      )}
      {n.slug && (
        <div style={{ marginTop: 10 }}>
          {n.kind === 'changes' ? (
            <Link className="btn small" href={`/themes/${n.slug}/edit`}>
              Make requested changes
            </Link>
          ) : n.kind === 'published' ? (
            <Link className="btn secondary small" href={`/themes/${n.slug}`}>
              See it in the library
            </Link>
          ) : (
            <Link className="btn secondary small" href={`/themes/${n.slug}/edit`}>
              Open the theme
            </Link>
          )}
        </div>
      )}
    </>
  );
  return (
    <section ref={ref} className="card-surface stack" id="notifications" aria-labelledby="notifications-h">
      <h2 id="notifications-h" className="row" style={{ gap: 10, margin: 0 }}>
        Notification Center
        {unseen > 0 && (
          <span className="nav-count" aria-label={`${unseen} new`}>
            {unseen > 9 ? '9+' : unseen}
          </span>
        )}
        <button type="button" className="btn secondary small" style={{ marginLeft: 'auto' }} aria-expanded={!closed} aria-controls="notifications-body" onClick={fold}>
          {closed ? `Show${shown.length ? ` (${shown.length})` : ''}` : 'Hide'}
        </button>
      </h2>
      {restricted && (
        <div className="alert error" role="status">
          {restricted}
        </div>
      )}
      <div id="notifications-body" className="stack" hidden={closed}>
      {shown.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>
          Nothing here. When one of your themes is approved, turned down or needs changes, you will see it here.
        </p>
      ) : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }}>
          {fresh.map((n) => (
            <li key={n.id} className="notice new">
              {remove(n)}
              <div className="row" style={{ gap: 8, paddingRight: 28 }}>
                <span className="nav-count" aria-label="new" />
                <strong>{n.title}</strong>
              </div>
              <LocalTime ms={n.at} format="datetime" className="muted small" style={{ display: 'block' }} />
              {body(n)}
            </li>
          ))}
          {olderShown.map((n) => (
            <li key={n.id} className="notice folded">
              {remove(n)}
              <details>
                <summary>
                  <strong>{n.title}</strong>
                  <LocalTime ms={n.at} format="date" className="muted small" />
                </summary>
                <div className="notice-open">
                  {body(n)}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {older.length > OLDER_SHOWN && (
        <button type="button" className="btn secondary small" style={{ alignSelf: 'flex-start' }} onClick={() => setAllOlder((v) => !v)}>
          {allOlder ? 'Show fewer' : `Show ${older.length - OLDER_SHOWN} older`}
        </button>
      )}
      </div>
    </section>
  );
}
