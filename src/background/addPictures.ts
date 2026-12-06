/**
 * The Claude box's painted pictures (docs/spec-claude-box.md): the ones Claude described for the image model are
 * painted here, once each (several elements may show one), and stored like any picture. Drawn ones
 * (SVG) pass through: they are cleaned and stored by the side panel, which has a DOM to clean them with.
 */
import { newArtToken, artKey } from '../shared/art';
import type { Picture } from '../shared/claudePlan';
import type { Usage } from '../shared/types';
import { generateIllustrations } from './images';
import { markArtFresh } from '../shared/storage';

/** The pictures with painted ones stored (as tokens), and why any could not be painted. */
export async function paintPictures(pictures: Picture[], imageKey: string, onUsage: (u: Usage) => void, signal?: AbortSignal): Promise<{ pictures: Picture[]; problems: string[] }> {
  const specs = pictures.flatMap((p) => ('paint' in p ? [{ id: p.id, prompt: p.paint.prompt, shape: p.paint.shape, transparent: p.paint.transparent, quality: p.paint.quality === 'high' ? ('high' as const) : ('medium' as const), size: p.paint.quality === 'high' ? ('large' as const) : ('medium' as const) }] : []));
  if (!specs.length) return { pictures, problems: [] };
  const { made, problems } = await generateIllustrations(specs, imageKey, signal, { onUsage });
  const tokens = new Map<string, string>();
  for (const [id, rec] of made) {
    const token = newArtToken();
    await chrome.storage.local.set({ [artKey(token)]: rec });
    await markArtFresh(artKey(token)); // its edit is saved a moment later: not cleaned up meanwhile
    tokens.set(id, token);
  }
  const out = pictures.flatMap((p): Picture[] => ('paint' in p ? (tokens.has(p.id) ? [{ id: p.id, token: tokens.get(p.id)! }] : []) : [p]));
  return { pictures: out, problems };
}
