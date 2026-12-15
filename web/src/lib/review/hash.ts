import { photoDna } from '../safety/detect';

/**
 * Recognising known child sexual abuse material by its fingerprint, for theme review. Only a trusted provider can do this:
 * until one is set up, the provider is the stub below, which says NOT_CONFIGURED and nothing else. It never claims to have
 * looked, never makes up an answer or a report, and never sends a picture anywhere. Swapping in a real provider is a
 * change to `hashProviderFrom` alone; the pipeline only knows this interface.
 *
 * (Pictures are also compared when they are uploaded, by the same provider when there is one: lib/pictures.ts.)
 */
export interface HashMatch {
  /** NOT_CONFIGURED: nobody looked. ERROR: it could not say. CLEAR: no known match (never "safe"). MATCH: known material. */
  state: 'NOT_CONFIGURED' | 'ERROR' | 'CLEAR' | 'MATCH';
  /** The provider's own reference for having looked (kept only in the restricted incident on a match). */
  ref: string;
  error: string;
}
export interface HashProvider {
  name: string;
  version: string;
  /** Set up with credentials, and meant to be used (not a stub). */
  configured: boolean;
  stub: boolean;
  /** Whether it answers right now (for the dashboard's provider health). */
  health(): Promise<{ ok: boolean; detail: string }>;
  screen(jpeg: Buffer): Promise<HashMatch>;
}

export const STUB_NAME = 'Not configured (stub)';

export const stubHashProvider: HashProvider = {
  name: STUB_NAME,
  version: 'stub-1',
  configured: false,
  stub: true,
  health: async () => ({ ok: false, detail: 'No known-CSAM hash-matching provider is configured. Nothing is screened.' }),
  screen: async () => ({ state: 'NOT_CONFIGURED', ref: '', error: 'No known-CSAM hash-matching provider is configured: this picture was not screened.' }),
};

/**
 * Microsoft PhotoDNA, through the adapter in safety/detect.ts (written from its public description and NOT YET CONFIRMED
 * against the real service: see the note there). Used only when PHOTODNA_KEY is set and HASH_PROVIDER=photodna.
 */
export function photoDnaProvider(key: string): HashProvider {
  const d = photoDna(key);
  return {
    name: 'PhotoDNA',
    version: 'photodna-v1.0 (unconfirmed adapter)',
    configured: true,
    stub: false,
    health: async () => ({ ok: true, detail: 'Credentials set. The adapter has not been confirmed against the live service yet.' }),
    async screen(jpeg) {
      try {
        const { match, ref } = await d.check(jpeg);
        return { state: match ? 'MATCH' : 'CLEAR', ref, error: '' };
      } catch (e) {
        return { state: 'ERROR', ref: '', error: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
      }
    },
  };
}

export function hashProviderFrom(env: Record<string, string | undefined>): HashProvider {
  if (env.HASH_PROVIDER === 'photodna' && env.PHOTODNA_KEY) return photoDnaProvider(env.PHOTODNA_KEY);
  return stubHashProvider;
}
