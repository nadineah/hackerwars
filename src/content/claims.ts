import type { EditClaim } from '../shared/claudeEdits';
import { withDesignCss } from './apply';
import { editsOfDesign, elementsOfEdit, withoutEdits } from './editLayer';

/** Elements read per edit ("all like this" can mark many; a few tell). */
const PER_EDIT = 3;

/**
 * The safety net for a chat reply: which values under design `designId`'s element edits its new stylesheet `css`
 * changes on this page. The design's own values are read with the edits switched off, before and with the new
 * stylesheet; a value that changed was meant to change, and goes into the edit (see shared/claudeEdits.ts). Elements
 * not on this page, and hover or focus looks, are not checked: their edits stay as they are.
 */
export function editClaims(designId: string, css: string): EditClaim[] {
  const checks = editsOfDesign(designId)
    .filter((e) => !e.insert && Object.keys(e.css).length)
    .flatMap((e) => elementsOfEdit(e.id).slice(0, PER_EDIT).map((el) => ({ e, el, props: Object.keys(e.css) })));
  if (!checks.length) return [];
  const read = () => checks.map(({ e, el, props }) => {
    const cs = getComputedStyle(el, e.target.pseudo ?? null);
    return props.map((p) => cs.getPropertyValue(p));
  });
  const seen = withoutEdits(() => {
    const before = read();
    const after = withDesignCss(designId, css, read);
    return after ? { before, after } : null;
  });
  if (!seen) return [];
  const claims = new Map<string, EditClaim>();
  checks.forEach(({ e, props }, i) =>
    props.forEach((prop, j) => {
      const value = seen.after[i][j];
      const key = `${e.id}|${prop}`;
      if (value && value !== seen.before[i][j] && !claims.has(key)) claims.set(key, { id: e.id, prop, value });
    }),
  );
  return [...claims.values()];
}
