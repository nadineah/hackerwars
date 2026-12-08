import { artKey, isArtRecord, resolveArtTokens, tokensIn } from '../shared/art';
import type { Design } from '../shared/types';

/**
 * Generated illustrations are stored once by the extension; designs only carry a short token. Before designs are
 * applied, the pictures they need are read (by exact key, only for tokens that appear in the design) and kept here,
 * so the token can be swapped for the image when the stylesheet is built, after it has been sanitized.
 */
const cache = new Map<string, string>();
const lessMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function loadArt(designs: Design[]): Promise<void> {
  const need = new Set<string>();
  for (const d of designs) for (const t of tokensIn(`${d.css}\n${JSON.stringify(d.ops)}\n${JSON.stringify(d.edits ?? [])}`)) if (!cache.has(t)) need.add(t);
  if (!need.size) return;
  try {
    const keys = [...need].map(artKey);
    const got = await chrome.storage.local.get(keys);
    for (const t of need) {
      const rec = got[artKey(t)];
      // a moving drawn picture is shown still to people who ask for less motion (their system setting)
      if (isArtRecord(rec)) cache.set(t, rec.still && lessMotion() ? rec.still : rec.data);
    }
  } catch {
    /* storage unavailable: the design still applies, just without its pictures */
  }
}

/** Pictures for this page only (a theme being tried out). */
export function lendArt(art: Record<string, string>): void {
  for (const [token, data] of Object.entries(art)) cache.set(token, data);
}

/** Pictures named anywhere in this text (the editor's working edits, e.g. a replaced image). */
export async function loadArtFor(text: string): Promise<void> {
  await loadArt([{ css: text, ops: [] } as unknown as Design]);
}

/** The stored picture a shown image is (its data address), when it is one. */
export function artTokenOf(dataUrl: string): string | undefined {
  for (const [t, d] of cache) if (d === dataUrl) return t;
  return undefined;
}

/** Swaps stored-picture tokens in already-sanitized text for the real images (unknown ones become a blank pixel). */
export const withArt = (text: string): string => resolveArtTokens(text, cache);
