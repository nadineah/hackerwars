import { madeNext, type ArtRecord, type Made } from '../shared/art';

/**
 * Where a saved picture came from, for Remake (docs/spec-remake.md): one our AI drew is new; one changed by hand is a
 * version of the picture it was, and only if that one was our AI's. A picture of the person's own (an upload, or one
 * they changed from an upload or from anything else that was not our AI's) gets none, and is never sent.
 */
export function collectible(by: unknown, parent: ArtRecord | undefined): { made?: Made } {
  if (by === 'ai' && !parent) return { made: madeNext(undefined, 'ai') };
  if ((by === 'ai' || by === 'hand') && parent?.made) return { made: madeNext(parent.made, by) };
  return {};
}
