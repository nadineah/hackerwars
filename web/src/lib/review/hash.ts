import sharp from 'sharp';
import { photoDna, type Detection, type ScanMeta } from '../safety/detect';
import { QUALIFYING, SHIELD_NAME, shieldFrom, type ShieldClient } from '../safety/shield';

/**
 * Recognising known child sexual abuse material by its fingerprint, for theme review. The provider is Arachnid Shield
 * when its credentials are set (Secret Manager: ARACHNID_SHIELD_USERNAME, ARACHNID_SHIELD_PASSWORD); without them it is
 * the stub, which says NOT_CONFIGURED and nothing else: it never claims to have looked, and never sends a picture anywhere.
 * Publication always requires a NO_MATCH from a real provider for every picture (policy.ts), so a missing, failing or
 * incomplete scan keeps a submission from being approved. Another provider is a new `HashProvider` and a line in
 * `hashProviderFrom`; the pipeline only knows this interface.
 */
export type HashState = 'NOT_CONFIGURED' | 'PENDING' | 'NO_MATCH' | 'MATCH' | 'ERROR';
export interface HashMatch {
  /** NOT_CONFIGURED: nobody looked. ERROR: it could not say. NO_MATCH: no known match (never "safe"). MATCH: recognised. */
  state: HashState;
  /** The provider's own reference for having looked (kept only in the restricted incident on a match). */
  ref: string;
  error: string;
  /** The provider's word for what it recognised (Shield: csam, harmful-abusive-material, test, no-known-match). */
  classification: string;
  matchType: 'exact' | 'near' | null;
  /** The provider's harmless test media: blocks like a match, never reported. */
  test: boolean;
  meta: ScanMeta | null;
}
export interface HashProvider {
  name: string;
  version: string;
  /** Set up with credentials, and meant to be used (not a stub). */
  configured: boolean;
  stub: boolean;
  /** Whether it answers right now (for the dashboard's provider health). */
  health(): Promise<{ ok: boolean; detail: string }>;
  /** A picture as it is (PNG, JPEG or WebP; drawings are rasterized to PNG first). */
  screen(image: Buffer, contentType: string): Promise<HashMatch>;
}

export const STUB_NAME = 'Not configured (stub)';
const none = { classification: '', matchType: null, test: false, meta: null } as const;

export const stubHashProvider: HashProvider = {
  name: STUB_NAME,
  version: 'stub-1',
  configured: false,
  stub: true,
  health: async () => ({ ok: false, detail: 'No known-CSAM hash-matching provider is configured. Nothing is screened, so nothing can be published.' }),
  screen: async () => ({ state: 'NOT_CONFIGURED', ref: '', error: 'No known-CSAM hash-matching provider is configured: this picture was not screened.', ...none }),
};

/** A detection as a review answer. */
export function fromDetection(d: Detection): HashMatch {
  const state: HashState = d.state ?? (d.result === 'match' ? 'MATCH' : d.result === 'clear' ? 'NO_MATCH' : 'ERROR');
  return { state, ref: state === 'ERROR' ? '' : d.ref, error: state === 'ERROR' ? d.ref : '', classification: d.classification ?? '', matchType: d.matchType ?? null, test: !!d.test, meta: d.meta ?? null };
}

export function shieldProvider(client: ShieldClient): HashProvider {
  return {
    name: SHIELD_NAME,
    version: 'shield-api-v1 (openapi 1.1.0)',
    configured: true,
    stub: false,
    async health() {
      const v = await client.version();
      return { ok: v.ok, detail: v.detail };
    },
    async screen(image, type) {
      const s = await client.scan(image, type);
      const real = s.state === 'MATCH' && QUALIFYING.includes(s.classification as never);
      return {
        state: s.state,
        ref: s.state === 'ERROR' ? '' : s.sha256,
        error: s.error,
        classification: s.classification,
        matchType: s.matchType,
        test: s.state === 'MATCH' && !real,
        meta: { httpStatus: s.httpStatus, attempts: s.attempts, ms: s.ms, sha256: s.sha256, sizeBytes: s.sizeBytes, nearMatches: s.nearMatches },
      };
    },
  };
}

/** Microsoft PhotoDNA, through the UNCONFIRMED adapter in safety/detect.ts. Only with HASH_PROVIDER=photodna. */
export function photoDnaProvider(key: string): HashProvider {
  const d = photoDna(key);
  return {
    name: 'PhotoDNA',
    version: 'photodna-v1.0 (unconfirmed adapter)',
    configured: true,
    stub: false,
    health: async () => ({ ok: true, detail: 'Credentials set. The adapter has not been confirmed against the live service yet.' }),
    async screen(image) {
      try {
        const { match, ref } = await d.check(await sharp(image).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer());
        return { state: match ? 'MATCH' : 'NO_MATCH', ref, error: '', ...none, classification: match ? 'csam' : 'no-known-match' };
      } catch (e) {
        return { state: 'ERROR', ref: '', error: (e instanceof Error ? e.message : String(e)).slice(0, 200), ...none };
      }
    },
  };
}

export function hashProviderFrom(env: Record<string, string | undefined>): HashProvider {
  if (env.HASH_PROVIDER === 'photodna' && env.PHOTODNA_KEY) return photoDnaProvider(env.PHOTODNA_KEY);
  const shield = shieldFrom(env);
  return shield ? shieldProvider(shield) : stubHashProvider;
}
