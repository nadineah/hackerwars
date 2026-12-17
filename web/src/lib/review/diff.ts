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

/**
 * Stored CSS is one long line; for reading it, each rule and declaration goes on its own line, indented by nesting.
 * Only whitespace is added, never inside a string or brackets (a url() with a drawing in it stays whole).
 */
export function readableCss(css: string): string {
  let out = '';
  let depth = 0;
  let paren = 0;
  let quote = '';
  const line = () => '\n' + '  '.repeat(depth);
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      out += c;
      if (c === '\\') out += css[++i] ?? '';
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    if (paren > 0 || quote) {
      out += c;
      continue;
    }
    if (c === '{') {
      depth++;
      out = out.trimEnd() + ' {' + line();
    } else if (c === ';') {
      out += ';' + line();
    } else if (c === '}') {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + line() + '}' + line();
      if (depth === 0) out += '\n';
    } else if (/\s/.test(c) && /\s$/.test(out)) {
      continue;
    } else out += c;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
