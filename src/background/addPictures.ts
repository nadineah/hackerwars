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
  const specs = pictures.flatMap((p) => ('paint' in p ? [{ id: p.id, prompt: p.paint.prompt, shape: p.paint.shape, transparent: p.paint.transparent, quality: p.paint.quality === 'high' ? ('high' as const) : p.paint.quality === 'low' ? ('low' as const) : ('medium' as const), // (kept as large as it shows: unsaid, as it was painted, so a background is not shrunk below what was paid for)
      ...(p.paint.size ? { size: p.paint.size } : p.paint.quality === 'high' ? { size: 'large' as const } : {}), ...(p.paint.editOf ? { editOf: p.paint.editOf } : {}), ...(p.paint.photo ? { photo: p.paint.photo } : {}) }] : []));
  if (!specs.length) return { pictures, problems: [] };
  // (a picture to change is read from where pictures are kept; one that is not there is painted afresh)
  const existing = new Map<string, { data: string; made?: unknown; prompt?: string }>();
  for (const sp of specs) {
    if (!('editOf' in sp) || !sp.editOf) continue;
    const rec = (await chrome.storage.local.get(artKey(sp.editOf)))[artKey(sp.editOf)] as { data?: unknown; made?: unknown; prompt?: string } | undefined;
    if (rec && typeof rec.data === 'string') existing.set(sp.editOf, { data: rec.data, made: rec.made, prompt: rec.prompt });
  }
  const { made, problems } = await generateIllustrations(specs, imageKey, signal, { onUsage, existing });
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
