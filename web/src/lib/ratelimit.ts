import { get, run, type Db } from './db';
import { AppError } from './validation';

export interface RateResult {
  ok: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Fixed-window counter stored in the database, so limits survive restarts and apply across server
 * processes sharing one database. `bucket` should combine the action and the actor, for example
 * "publish:user:<id>" or "report:ip:<hash>".
 */
export function checkRateLimit(db: Db, bucket: string, limit: number, windowMs: number, now = Date.now()): RateResult {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  run(db, 'INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1) ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1', bucket, windowStart);
  const row = get<{ count: number }>(db, 'SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?', bucket, windowStart)!;
  // Opportunistic cleanup of windows that can no longer matter.
  if (Math.random() < 0.02) run(db, 'DELETE FROM rate_limits WHERE window_start < ?', now - 24 * 3600 * 1000);
  return { ok: row.count <= limit, remaining: Math.max(0, limit - row.count), retryAfterMs: windowStart + windowMs - now };
}

/** Throws a 429 AppError when the limit is exceeded. */
export function enforceRateLimit(db: Db, bucket: string, limit: number, windowMs: number): void {
  const r = checkRateLimit(db, bucket, limit, windowMs);
  if (!r.ok) throw new AppError(429, `You are doing that too quickly. Try again in ${Math.ceil(r.retryAfterMs / 1000)} seconds.`);
}

/** Per-action policies in one place. */
export const POLICY = {
  /** New themes a person may start, and versions they may publish, in a day. */
  newTheme: { limit: 5, windowMs: 86_400_000 },
  publish: { limit: 10, windowMs: 86_400_000 },
  /** Themes one visitor may download: at once, and in a day. */
  download: { limit: 10, windowMs: 60_000 },
  downloadDay: { limit: 100, windowMs: 86_400_000 },
  draftSave: { limit: 120, windowMs: 3600_000 },
  /** Pictures a person may upload in an hour (each at most MAX_UPLOAD_BYTES). */
  upload: { limit: 15, windowMs: 3600_000 },
  /** Reports by one person (or visitor), and by all visitors who are not signed in. */
  /** Themes one person may have checked in a day, and refused ones they may ask about. */
  check: { limit: 20, windowMs: 86_400_000 },
  appeal: { limit: 3, windowMs: 86_400_000 },
  /** Pictures everyone together may upload in a day (each is looked at by AI, which costs a little). */
  uploadAll: { limit: 3000, windowMs: 86_400_000 },
  pictureDownload: { limit: 60, windowMs: 60_000 },
  report: { limit: 5, windowMs: 3600_000 },
  reportDay: { limit: 10, windowMs: 86_400_000 },
  reportVisitors: { limit: 100, windowMs: 3600_000 },
  signInEmail: { limit: 5, windowMs: 900_000 },
  signInEmailSender: { limit: 10, windowMs: 3600_000 },
  signInEmailAll: { limit: 300, windowMs: 3600_000 },
  save: { limit: 300, windowMs: 3600_000 },
} as const;
