import { createHash } from 'node:crypto';
import { pictureHashes } from '../../../theme-core/src';
import { get, newId, run, type Db } from './db';
import { processImage, readMedia, storeMedia } from './media';
import { checkPicture, refusal, type PictureKind, type Verdict } from './picture-check';
import { enforceRateLimit, POLICY } from './ratelimit';
import { AppError } from './validation';

/** Takes an uploaded picture: limited, cleaned, looked at by AI, and only then kept. */
export async function acceptPicture(db: Db, userId: string, file: Buffer, kind: PictureKind, check: (webp: Buffer, kind: PictureKind) => Promise<Verdict> = (webp, k) => checkPicture(webp, k)): Promise<{ id: string; hash: string; mayBePrivate: boolean }> {
  enforceRateLimit(db, `upload:user:${userId}`, POLICY.upload.limit, POLICY.upload.windowMs);
  enforceRateLimit(db, 'upload:all', POLICY.uploadAll.limit, POLICY.uploadAll.windowMs);
  const img = await processImage(file, kind);
  const hash = createHash('sha256').update(img.data).digest('hex');
  // turned down before: not looked at (and paid for) again
  if (get(db, 'SELECT 1 AS x FROM refused_pictures WHERE hash = ?', hash)) throw new AppError(422, refusal(''));
  const verdict = await check(img.data, kind);
  if (!verdict.ok) {
    run(db, 'INSERT OR IGNORE INTO refused_pictures (hash, reason, created_at) VALUES (?, ?, ?)', hash, verdict.reason, Date.now());
    // the picture itself is not kept; who tried what is, for the moderators
    run(db, 'INSERT INTO moderation_log (id, actor_id, action, note, created_at) VALUES (?, ?, ?, ?, ?)', newId(), userId, verdict.reason === 'child_safety' ? 'URGENT refused-picture' : 'refused-picture', `${kind}: ${verdict.reason}`, Date.now());
    throw new AppError(422, refusal(verdict.reason));
  }
  const { id } = storeMedia(db, userId, img);
  if (kind === 'art') run(db, 'INSERT OR IGNORE INTO pictures (hash, media_id, created_at) VALUES (?, ?, ?)', hash, id, Date.now());
  return { id, hash, mayBePrivate: verdict.mayBePrivate };
}

/** The pictures a theme's CSS names that we do not have (nothing gets in that was not looked at). */
export const missingPictures = (db: Db, css: string): string[] => pictureHashes(css).filter((h) => !get(db, 'SELECT 1 AS x FROM pictures WHERE hash = ?', h));

/** A picture, if a theme people can get uses it: one that is hidden or removed takes its pictures with it. */
export function themePicture(db: Db, hash: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const p = get<{ media_id: string }>(db, 'SELECT media_id FROM pictures WHERE hash = ?', hash);
  const used = p && get(db, "SELECT 1 AS x FROM theme_versions v JOIN themes t ON t.id = v.theme_id WHERE t.status = 'published' AND v.state IN ('published', 'retired') AND instr(v.css, ?) > 0", `ww-pic:${hash}`);
  return p && used ? (readMedia(db, p.media_id)?.data ?? null) : null;
}
