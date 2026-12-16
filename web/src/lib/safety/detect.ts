import sharp from 'sharp';
import { sniffImage } from '../media';
import { forReview } from './drawings';
import { QUALIFYING, SHIELD_NAME, shieldFrom, type ShieldClient, type ShieldScan } from './shield';

/**
 * Services that recognise known child sexual abuse material by its fingerprint. Any number can be used, one after the
 * other; each is off until its credentials are set. Nothing found means only that: not that a picture is safe. (The
 * general AI checks are a different thing, and are never relied on for this.)
 *
 * A service either scans the picture as it is (`scan`: Arachnid Shield), or a JPEG made from it (`check`: PhotoDNA).
 */
export type ScanState = 'NOT_CONFIGURED' | 'PENDING' | 'NO_MATCH' | 'MATCH' | 'ERROR';

export interface Detector {
  name: string;
  scan?(image: Buffer, contentType: string): Promise<Detection>;
  /** Whether a picture is a known one, and the service's own reference for having looked. Throws when it could not say. */
  check?(jpeg: Buffer): Promise<{ match: boolean; ref: string }>;
}
export interface ScanMeta {
  httpStatus: number;
  attempts: number;
  ms: number;
  /** Of the picture as it was sent (the provider's own reckoning when it gave one). */
  sha256: string;
  sizeBytes: number;
  nearMatches: string[];
}
export interface Detection {
  provider: string;
  result: 'match' | 'clear' | 'error';
  ref: string;
  at: number;
  state?: ScanState;
  /** The provider's own word for what it recognised (Shield: csam, harmful-abusive-material, test, no-known-match). */
  classification?: string;
  matchType?: 'exact' | 'near' | null;
  /** The provider's harmless test media: blocks, is never reported, never counts as real material. */
  test?: boolean;
  meta?: ScanMeta;
}
export type Outcome = 'match' | 'clear' | 'error' | 'off';

const TRIES = 3;
/** Smaller pictures are enlarged: too small a one cannot be fingerprinted. */
const MIN_EDGE = 200;
const MAX_EDGE = 2000;

/**
 * Microsoft PhotoDNA (free, after approval). Its documentation is only shown to approved customers, so this is written
 * from its public form and HAS NOT BEEN CONFIRMED: check it against the portal, and with the harmless test pictures there,
 * before switching it on. Any answer that is not exactly as expected counts as a failure, never as "nothing found".
 * (Not needed for v1: Arachnid Shield is the provider. Kept so a second provider can be added.)
 */
export function photoDna(key: string, get: typeof fetch = fetch): Detector & { check: NonNullable<Detector['check']> } {
  return {
    name: 'PhotoDNA',
    async check(jpeg) {
      const r = await get('https://api.microsoftmoderator.com/photodna/v1.0/Match', { method: 'POST', headers: { 'content-type': 'image/jpeg', 'ocp-apim-subscription-key': key }, body: new Uint8Array(jpeg), signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const j = (await r.json()) as { Status?: { Code?: unknown }; IsMatch?: unknown; TrackingId?: unknown };
      if (j.Status?.Code !== 3000 || typeof j.IsMatch !== 'boolean') throw new Error(`unexpected answer (${String(j.Status?.Code)})`);
      return { match: j.IsMatch, ref: String(j.TrackingId ?? '') };
    },
  };
}

/** A Shield answer as a detection. */
export function fromShield(s: ShieldScan): Detection {
  const real = s.state === 'MATCH' && QUALIFYING.includes(s.classification as never);
  return {
    provider: SHIELD_NAME,
    result: s.state === 'ERROR' ? 'error' : s.state === 'MATCH' ? 'match' : 'clear',
    ref: (s.state === 'ERROR' ? s.error : s.sha256).slice(0, 200),
    at: s.at,
    state: s.state,
    classification: s.classification,
    matchType: s.matchType,
    test: s.state === 'MATCH' && !real,
    meta: { httpStatus: s.httpStatus, attempts: s.attempts, ms: s.ms, sha256: s.sha256, sizeBytes: s.sizeBytes, nearMatches: s.nearMatches },
  };
}

export function shieldDetector(client: ShieldClient): Detector {
  return { name: SHIELD_NAME, scan: async (image, type) => fromShield(await client.scan(image, type)) };
}

/** The services that are set up: Arachnid Shield, and PhotoDNA if it is ever added. */
export function detectors(env: Record<string, string | undefined> = process.env): Detector[] {
  const shield = shieldFrom(env);
  return [...(shield ? [shieldDetector(shield)] : []), ...(env.PHOTODNA_KEY ? [photoDna(env.PHOTODNA_KEY)] : [])];
}

const TYPES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

async function asJpeg(picture: Buffer): Promise<Buffer> {
  const meta = await sharp(picture).metadata();
  const small = Math.min(meta.width ?? 0, meta.height ?? 0);
  const scale = Math.max(1, MIN_EDGE / Math.max(1, small));
  return sharp(picture).rotate().resize({ width: Math.min(MAX_EDGE, Math.ceil((meta.width ?? MIN_EDGE) * scale)), height: Math.min(MAX_EDGE, Math.ceil((meta.height ?? MIN_EDGE) * scale)), fit: 'inside' }).flatten({ background: '#fff' }).jpeg({ quality: 92 }).toBuffer();
}

const isSvg = (b: Buffer): boolean => /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(b.subarray(0, 4096).toString('utf8'));

/**
 * A drawing (SVG), drawn as a PNG so its picture can be fingerprinted: by sharp (librsvg), with size and time limits.
 * Only cleaned drawings reach this (theme-core drawingProblem refuses anything that could load or embed something).
 */
export async function rasterize(svg: Buffer, edge = 1024, ms = 5_000): Promise<Buffer> {
  let timer: NodeJS.Timeout | undefined;
  const work = sharp(svg, { limitInputPixels: 16_000_000, density: 144 }).resize(edge, edge, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer();
  try {
    return await Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('took too long to draw')), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

/** Asks every service about a picture (PNG, JPEG or WebP, or a drawing, rasterized first; never video). Stops at the first match. */
export async function detect(input: Buffer, services: Detector[] = detectors(), pause = 500): Promise<Detection[]> {
  if (!services.length) return [];
  let picture = input;
  if (!sniffImage(picture) && isSvg(picture)) {
    try {
      picture = await rasterize(Buffer.from(forReview(picture.toString('utf8'))));
    } catch (e) {
      return services.slice(0, 1).map((s) => failed(s.name, new Error(`the drawing could not be drawn: ${e instanceof Error ? e.message : String(e)}`)));
    }
  }
  const kind = sniffImage(picture);
  let jpeg: Buffer | null = null;
  const found: Detection[] = [];
  for (const s of services) {
    let last: Detection;
    if (s.scan) {
      // (the service does its own retrying, with what it says about rate limits)
      last = kind ? await s.scan(picture, TYPES[kind]).catch((e: unknown) => failed(s.name, e)) : failed(s.name, new Error('not a PNG, JPEG or WebP picture'));
    } else {
      let tried: Detection | null = null;
      for (let i = 0; i < TRIES && tried?.result !== 'match' && tried?.result !== 'clear'; i++) {
        if (i) await new Promise((next) => setTimeout(next, pause * i));
        try {
          jpeg ??= await asJpeg(picture);
          const { match, ref } = await s.check!(jpeg);
          tried = { provider: s.name, result: match ? 'match' : 'clear', ref: ref.slice(0, 200), at: Date.now(), state: match ? 'MATCH' : 'NO_MATCH' };
        } catch (e) {
          tried = failed(s.name, e);
        }
      }
      last = tried!;
    }
    found.push(last);
    if (last.result === 'match') break;
  }
  return found;
}

const failed = (provider: string, e: unknown): Detection => ({ provider, result: 'error', ref: (e instanceof Error ? e.message : String(e)).slice(0, 200), at: Date.now(), state: 'ERROR' });

export const outcome = (found: Detection[]): Outcome => (found.some((d) => d.result === 'match') ? 'match' : found.some((d) => d.result === 'error') ? 'error' : found.length ? 'clear' : 'off');
/** A match that is the provider's test media only (no real material recognised). */
export const onlyTest = (found: Detection[]): boolean => found.some((d) => d.result === 'match') && found.filter((d) => d.result === 'match').every((d) => d.test);
/** Shield's csam class, as opposed to harmful-abusive-material (or a provider that does not say: PhotoDNA, which is CSAM only). */
export const isCsam = (found: Detection[]): boolean => found.some((d) => d.result === 'match' && !d.test && (d.classification === undefined || d.classification === 'csam'));
