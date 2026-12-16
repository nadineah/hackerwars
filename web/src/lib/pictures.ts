import { createHash } from 'node:crypto';
import { pictureHashes } from '../../../theme-core/src';
import { newId, type Db, type Reads } from './db';
import { processImage, readMedia, storeMedia } from './media';
import { checkPicture, refusal, type PictureKind, type Verdict } from './picture-check';
import { enforceRateLimit, POLICY } from './ratelimit';
import { isHidden } from './repo/accounts';
import { detect, outcome, type Detector } from './safety/detect';
import { uploadIncident } from './safety/incidents';
import { requireSharing } from './safety/ready';
import { AppError } from './validation';

/** Takes an uploaded picture: limited, compared with known child abuse material, cleaned, looked at by AI, and only then kept. */
export async function acceptPicture(db: Db, userId: string, file: Buffer, kind: PictureKind, check: (webp: Buffer, kind: PictureKind) => Promise<Verdict> = (webp, k) => checkPicture(webp, k), from: { ip?: string; services?: Detector[] } = {}): Promise<{ id: string; hash: string; mayBePrivate: boolean }> {
  await requireSharing(db, await db.get('people', userId));
  await enforceRateLimit(db, `upload:user:${userId}`, POLICY.upload.limit, POLICY.upload.windowMs);
  await enforceRateLimit(db, `upload:user-day:${userId}`, POLICY.uploadDay.limit, POLICY.uploadDay.windowMs);
  await enforceRateLimit(db, 'upload:all', POLICY.uploadAll.limit, POLICY.uploadAll.windowMs);
  const img = await processImage(file, kind);
  const hash = createHash('sha256').update(img.data).digest('hex');
  // turned down before: not looked at (and paid for) again
  if (await db.get('refusedPictures', hash)) throw new AppError(422, refusal(''));
  // is it known child sexual abuse material? Asked before anything else sees it (safety/)
  const found = await detect(file, from.services);
  const upload = { uid: userId, kind, original: file, ip: from.ip ?? '' };
  if (outcome(found) === 'match') {
    await uploadIncident(db, upload, 'hash', found);
    throw new AppError(422, refusal(''));
  }
  if (outcome(found) === 'error') throw new AppError(503, 'We could not check that just now. Please try again in a moment.');
  const verdict = await check(img.data, kind);
  if (!verdict.ok) {
    await db.tx(async (t) => {
      t.set('refusedPictures', { id: hash, reason: verdict.reason, createdAt: Date.now() });
      // the picture itself is not kept (unless it has to be: safety/); who tried what is, for the moderators
      t.set('modLog', { id: newId(), actorId: userId, action: verdict.reason === 'child_safety' ? 'URGENT refused-picture' : 'refused-picture', themeId: null, note: `${kind}: ${verdict.reason}`, createdAt: Date.now() });
    });
    if (verdict.reason === 'child_safety') await uploadIncident(db, upload, 'ai', found);
    throw new AppError(422, refusal(verdict.reason));
  }
  const { id } = await storeMedia(db, userId, img, kind === 'art' ? hash : null);
  return { id, hash, mayBePrivate: verdict.mayBePrivate };
}

/** The pictures a theme's CSS names that we do not have (nothing gets in that was not looked at). */
export async function missingPictures(db: Reads, css: string): Promise<string[]> {
  const want = pictureHashes(css);
  const have = await db.many('pictures', want);
  return want.filter((h) => !have.has(h));
}

/** A picture, if a theme people can get uses it: one that is hidden or removed takes its pictures with it. */
export async function themePicture(db: Reads, hash: string): Promise<Buffer | null> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const p = await db.get('pictures', hash);
  if (!p) return null;
  const users = await db.find('themes', ['pictures', 'array-contains', hash]);
  let used = false;
  for (const t of users) used ||= t.versions.some((v) => (v.state === 'published' || v.state === 'retired') && v.pictures.includes(hash)) && t.status === 'published' && !(await isHidden(db, t.ownerId));
  return used ? ((await readMedia(db, p.mediaId))?.data ?? null) : null;
}
