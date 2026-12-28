import { createHash } from 'node:crypto';
import type { Db } from './db';
import { AppError } from './validation';

export interface RateResult {
  ok: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Counts what someone does in a stretch of time, in the database, so limits hold across restarts and servers. `bucket`
 * combines the action and the actor: "publish:user:<id>".
 */
export async function checkRateLimit(db: Db, bucket: string, limit: number, windowMs: number, now = Date.now()): Promise<RateResult> {
  const start = Math.floor(now / windowMs) * windowMs;
  const id = `web-${createHash('sha256').update(bucket).digest('hex').slice(0, 32)}-${start}`;
  const n = await db.tx(async (t) => {
    const count = ((await t.get('counts', id))?.n ?? 0) + 1;
    // past the limit there is nothing more to remember (and to pay for)
    if (count <= limit + 1) t.set('counts', { id, n: count, gone: new Date(start + 2 * windowMs) });
    return count;
  });
  return { ok: n <= limit, remaining: Math.max(0, limit - n), retryAfterMs: start + windowMs - now };
}

/** Throws a 429 AppError when the limit is exceeded. */
export async function enforceRateLimit(db: Db, bucket: string, limit: number, windowMs: number, why = 'You are doing that too quickly.'): Promise<void> {
  const r = await checkRateLimit(db, bucket, limit, windowMs);
  // (`why`: what the limit is, where "too quickly" would not say it, as for one a day)
  if (!r.ok) throw new AppError(429, `${why} Try again in ${wait(r.retryAfterMs)}.`);
}
const wait = (ms: number): string => (ms > 5_400_000 ? `${Math.ceil(ms / 3_600_000)} hours` : ms > 90_000 ? `${Math.ceil(ms / 60_000)} minutes` : `${Math.ceil(ms / 1000)} seconds`);

/** Per-action policies in one place. */
export const POLICY = {
  /** New themes a person may start, and versions they may publish, in a day. */
  newTheme: { limit: 5, windowMs: 86_400_000 },
  publish: { limit: 10, windowMs: 86_400_000 },
  /**
   * Times one visitor may ask for a theme (up to three for each they apply: what it is, the same again when they say
   * yes, its CSS): at once, and in a day. A collection applied at once asks twice for itself and once for each theme's
   * CSS, up to MAX_COLLECTION_THEMES of them. (Copying the library is held back by the account's themes, not by this.)
   */
  download: { limit: 60, windowMs: 60_000 },
  downloadDay: { limit: 300, windowMs: 86_400_000 },
  draftSave: { limit: 120, windowMs: 3600_000 },
  /**
   * Pictures a person may upload (each at most MAX_UPLOAD_BYTES), in an hour and in a day. One theme alone can bring
   * 6 painted pictures and 8 screenshots, and people re-share and swap screenshots: room for that, not for a script.
   */
  upload: { limit: 60, windowMs: 3600_000 },
  uploadDay: { limit: 200, windowMs: 86_400_000 },
  /** Themes one person may have checked in a day, and refused ones they may ask about. */
  check: { limit: 20, windowMs: 86_400_000 },
  appeal: { limit: 3, windowMs: 86_400_000 },
  /** Pictures everyone together may upload in a day (each is looked at by AI, which costs a little). */
  uploadAll: { limit: 3000, windowMs: 86_400_000 },
  pictureDownload: { limit: 60, windowMs: 60_000 },
  /**
   * Reports by one person, of every kind (signed in only): enough to report a whole wave of bad themes, not enough for a
   * script. What a report can hide has its own, lower allowance (repo/moderation.ts HIDES_PER_DAY).
   */
  report: { limit: 20, windowMs: 3600_000 },
  reportDay: { limit: 60, windowMs: 86_400_000 },
  signInEmail: { limit: 5, windowMs: 900_000 },
  emailChange: { limit: 5, windowMs: 86_400_000 },
  signInEmailSender: { limit: 10, windowMs: 3600_000 },
  signInEmailAll: { limit: 300, windowMs: 3600_000 },
  save: { limit: 300, windowMs: 3600_000 },
  /** Changes one person may make to their collections (each change of words is read by AI, which costs a little). */
  collection: { limit: 40, windowMs: 3600_000 },
} as const;
