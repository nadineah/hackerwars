import type { MetaSnapshot, SubmittedAsset } from '../tables';

/** What changed between the published version and a proposed one, for the admin's comparison (approximate for CSS). */

/** CSS is stored as the check re-wrote it (often one long line): compared rule by rule. */
const rules = (css: string): string[] => css.split(/(?<=\})/).map((r) => r.trim()).filter(Boolean);

export function cssChanges(before: string, after: string): { added: string[]; removed: string[] } {
  const a = new Set(rules(before));
  const b = new Set(rules(after));
  return { added: [...b].filter((r) => !a.has(r)), removed: [...a].filter((r) => !b.has(r)) };
}

export function metaChanges(before: MetaSnapshot | null, after: MetaSnapshot): { field: string; before: string; after: string }[] {
  if (!before) return [];
  const show = (m: MetaSnapshot, k: keyof MetaSnapshot): string => (k === 'tags' ? m.tags.join(', ') : k === 'previews' ? m.previews.map((p) => `${p.role}:${p.mediaId.slice(0, 8)}`).join(' ') : String(m[k]));
  return (['title', 'description', 'tags', 'appearance', 'compatNotes', 'previews'] as (keyof MetaSnapshot)[]).filter((k) => show(before, k) !== show(after, k)).map((k) => ({ field: k === 'compatNotes' ? 'notes' : k === 'previews' ? 'screenshots' : k, before: show(before, k), after: show(after, k) }));
}

export function assetChanges(before: SubmittedAsset[], after: SubmittedAsset[]): { added: SubmittedAsset[]; removed: SubmittedAsset[]; modified: SubmittedAsset[] } {
  const key = (a: SubmittedAsset) => `${a.kind}:${a.ref}`;
  const was = new Map(before.map((a) => [key(a), a]));
  const now = new Map(after.map((a) => [key(a), a]));
  return {
    added: after.filter((a) => !was.has(key(a))),
    removed: before.filter((a) => !now.has(key(a))),
    modified: after.filter((a) => was.has(key(a)) && was.get(key(a))!.sha256 !== a.sha256),
  };
}
