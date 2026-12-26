import { createHash } from 'node:crypto';
import { versionHash } from '../../../../theme-core/src';
import type { Reads } from '../db';
import { drawingsOf } from '../safety/drawings';
import type { MetaSnapshot, Submission, SubmittedAsset, Version } from '../tables';

/** What exactly a submission is: its version, its listing and its pictures, as one fingerprint. */
export const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

/** The same input always gives the same text (keys sorted), so that the fingerprint does not depend on key order. */
function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${stable((x as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(x ?? null);
}

export function packageHash(p: { versionHash: string; meta: MetaSnapshot; pictures: string[]; assets: SubmittedAsset[] }): string {
  return sha256(stable({ version: p.versionHash, meta: p.meta, pictures: [...p.pictures].sort(), assets: p.assets.map((a) => [a.kind, a.ref, a.sha256]).sort() }));
}

/** The package's fingerprint, worked out again from what is stored now (the version itself, not what the submission says of it). */
export const packageHashNow = (sub: Pick<Submission, 'meta' | 'pictures' | 'assets'>, version: Pick<Version, 'hash'>): string => packageHash({ versionHash: version.hash, meta: sub.meta, pictures: sub.pictures, assets: sub.assets });

/**
 * Whether the stored version is still exactly the submitted package: its fingerprint worked out again from its CSS
 * itself (not the fingerprint stored beside it), and the package's from that.
 */
export async function isIntact(sub: Pick<Submission, 'meta' | 'pictures' | 'assets' | 'packageHash'>, v: Version | null): Promise<boolean> {
  if (!v) return false;
  const hash = await versionHash({ hostname: v.hostname, pathScope: v.pathScope, css: v.css, formatVersion: v.formatVersion, script: v.script });
  return hash === v.hash && packageHashNow(sub, v) === sub.packageHash;
}

/** Everything a version shows or brings: its screenshots, the uploaded pictures its CSS uses, and the drawings in its CSS. */
export async function manifest(db: Reads, version: Version, meta: MetaSnapshot, pictures: string[]): Promise<SubmittedAsset[]> {
  const out: SubmittedAsset[] = [];
  const media = await db.many('media', meta.previews.map((p) => p.mediaId));
  for (const p of meta.previews) {
    const m = media.get(p.mediaId);
    out.push({ kind: 'preview', ref: p.mediaId, sha256: m?.hash ?? '', bytes: m?.bytes ?? 0 });
  }
  const pics = await db.many('pictures', pictures);
  const picMedia = await db.many('media', [...pics.values()].map((p) => p.mediaId));
  for (const hash of pictures) {
    const m = picMedia.get(pics.get(hash)?.mediaId ?? '');
    out.push({ kind: 'picture', ref: pics.get(hash)?.mediaId ?? '', sha256: hash, bytes: m?.bytes ?? 0 });
  }
  for (const svg of drawingsOf(version.css)) out.push({ kind: 'drawing', ref: sha256(svg).slice(0, 32), sha256: sha256(svg), bytes: Buffer.byteLength(svg) });
  return out;
}
