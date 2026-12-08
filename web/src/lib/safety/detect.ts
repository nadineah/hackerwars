import sharp from 'sharp';

/**
 * Services that recognise known child sexual abuse material by its fingerprint. Any number can be used, one after the
 * other; each is off until its credentials are set. Nothing found means only that: not that a picture is safe. (The
 * general AI check, picture-check.ts, is a different thing, and is not relied on for this.)
 */
export interface Detector {
  name: string;
  /** Whether a picture is a known one, and the service's own reference for having looked. Throws when it could not say. */
  check(jpeg: Buffer): Promise<{ match: boolean; ref: string }>;
}
export interface Detection {
  provider: string;
  result: 'match' | 'clear' | 'error';
  ref: string;
  at: number;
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
 */
export function photoDna(key: string, get: typeof fetch = fetch): Detector {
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

/** The services that are set up. */
export function detectors(): Detector[] {
  return process.env.PHOTODNA_KEY ? [photoDna(process.env.PHOTODNA_KEY)] : [];
}

/** Asks every service about a picture (PNG, JPEG or WebP). */
export async function detect(picture: Buffer, services: Detector[] = detectors(), pause = 500): Promise<Detection[]> {
  if (!services.length) return [];
  const meta = await sharp(picture).metadata();
  const small = Math.min(meta.width ?? 0, meta.height ?? 0);
  const scale = Math.max(1, MIN_EDGE / Math.max(1, small));
  const jpeg = await sharp(picture).rotate().resize({ width: Math.min(MAX_EDGE, Math.ceil((meta.width ?? MIN_EDGE) * scale)), height: Math.min(MAX_EDGE, Math.ceil((meta.height ?? MIN_EDGE) * scale)), fit: 'inside' }).flatten({ background: '#fff' }).jpeg({ quality: 92 }).toBuffer();
  const found: Detection[] = [];
  for (const s of services) {
    let last: Detection | null = null;
    for (let i = 0; i < TRIES && last?.result !== 'match' && last?.result !== 'clear'; i++) {
      if (i) await new Promise((next) => setTimeout(next, pause * i));
      try {
        const { match, ref } = await s.check(jpeg);
        last = { provider: s.name, result: match ? 'match' : 'clear', ref: ref.slice(0, 200), at: Date.now() };
      } catch (e) {
        last = { provider: s.name, result: 'error', ref: (e instanceof Error ? e.message : String(e)).slice(0, 200), at: Date.now() };
      }
    }
    found.push(last!);
    if (last!.result === 'match') break;
  }
  return found;
}

export const outcome = (found: Detection[]): Outcome => (found.some((d) => d.result === 'match') ? 'match' : found.some((d) => d.result === 'error') ? 'error' : found.length ? 'clear' : 'off');
