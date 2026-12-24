import { isArtKey, isArtRecord, type ArtRecord } from '../shared/art';
import { askServer, isSignedIn } from './account';

/**
 * Remake (docs/spec-remake.md): each picture our AI makes, or a later version of one, is sent to Web Whimsy in the
 * background, so the good ones can become starting points for new pictures. Only the picture, its description (the AI's
 * words) and its counts go: never the page, the chat or anything the person wrote. Pictures of the person's own (an
 * upload) and themes from the library carry no `made`, and are never sent. The server decides whether it takes any.
 */
const QUEUE = 'remakeQueue';
const PAUSE = 'remakePausedUntil';
/** At most this many wait to be sent; older ones are let go. */
const MOST = 40;
const HOUR = 3_600_000;

let busy = false;
let soon: ReturnType<typeof setTimeout> | undefined;

/** Every change to the line, one after another (two at once would each write over the other's). */
let line: Promise<unknown> = Promise.resolve();
function change(fn: (queue: string[]) => string[] | null): Promise<void> {
  const next = line.then(async () => {
    const queue = ((await chrome.storage.local.get(QUEUE))[QUEUE] as string[] | undefined) ?? [];
    const now = fn(queue);
    if (now === null) await chrome.storage.local.remove(QUEUE);
    else await chrome.storage.local.set({ [QUEUE]: now.slice(-MOST) });
  });
  line = next.catch(() => undefined);
  return next;
}

/** Sends what waits, one at a time. */
async function send(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const got = await chrome.storage.local.get([QUEUE, PAUSE]);
      const queue = (got[QUEUE] as string[] | undefined) ?? [];
      if (!queue.length) return;
      if (!(await isSignedIn())) return void (await change(() => null));
      if (Date.now() < Number(got[PAUSE] ?? 0)) return;
      const key = queue[0];
      const rec = (await chrome.storage.local.get(key))[key];
      const body = isArtRecord(rec) ? sendable(rec) : null;
      let code = '';
      if (body) {
        const r = await askServer('/remake/pictures', { body: JSON.stringify(body) }).catch(() => null);
        if (!r) return; // offline: tried again next time
        code = String(((await r.json().catch(() => null)) as { code?: unknown } | null)?.code ?? '');
        // not collecting: nothing more is sent for a while, and what waits is let go
        if (code === 'off') {
          await chrome.storage.local.set({ [PAUSE]: Date.now() + 6 * HOUR });
          // (only what was waiting then: a picture made meanwhile is sent once collecting is on again)
          return void (await change((now) => now.filter((k) => !queue.includes(k))));
        }
        if (code === 'too_many' || r.status >= 500) return void (await chrome.storage.local.set({ [PAUSE]: Date.now() + HOUR }));
      }
      await change((queue) => queue.filter((k) => k !== key));
    }
  } finally {
    busy = false;
  }
}

/** What is sent of a picture: the picture itself (a drawing as its text, a painting as its WebP) and what it says of itself. */
export function sendable(rec: ArtRecord): Record<string, unknown> | null {
  if (!rec.made) return null;
  const drawn = /^data:image\/svg\+xml;base64,(.+)$/.exec(rec.data);
  const painted = /^data:image\/webp;base64,(.+)$/.exec(rec.data);
  const data = drawn ? new TextDecoder().decode(Uint8Array.from(atob(drawn[1]), (c) => c.charCodeAt(0))) : painted?.[1];
  if (!data) return null;
  return { id: rec.made.id, by: rec.made.by, edits: rec.made.edits, kind: drawn ? 'drawn' : 'painted', w: rec.w, h: rec.h, description: rec.prompt, data };
}

/**
 * Whether pictures are sent at all. Off (owner, 2026-12-24): the collection is no longer offered to the chat's AI
 * (anthropic.ts REMAKE_OFFERED), so nothing is collected for it either. Nothing else uses this upload: reports and the
 * checks of shared themes go their own ways (the website), and pictures still record where they came from (`made`).
 */
export const SENDING = false;

/** A new picture made by our AI (or a new version of one) is put in line, and sent shortly. */
export function watchPictures(sending = SENDING): void {
  // (not sending: what an earlier version left waiting is let go, and nothing is put in line)
  if (!sending) return void chrome.storage.local.remove([QUEUE, PAUSE]).catch(() => undefined);
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    const fresh = Object.entries(changes).filter(([k, c]) => isArtKey(k) && !c.oldValue && isArtRecord(c.newValue) && c.newValue.made).map(([k]) => k);
    if (!fresh.length) return;
    void change((queue) => [...queue.filter((k) => !fresh.includes(k)), ...fresh]).then(() => {
      clearTimeout(soon);
      soon = setTimeout(() => void send().catch(() => undefined), 3000);
    });
  });
  // what was left when the browser closed
  void send().catch(() => undefined);
}
