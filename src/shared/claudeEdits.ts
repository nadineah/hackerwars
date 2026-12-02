import type { CssNode } from 'css-tree';
import parse from 'css-tree/parser';
import { describeBehavior } from './behaviors';
import { EDIT_ATTR, cleanValue, upsertEdit, type VisualEdit } from './edits';


/**
 * Claude and the editor work on the same element edits. Claude sees them as CSS (one rule per edit, with the selector
 * the page really uses) and changes them by writing CSS for that selector: those rules are taken out of its stylesheet
 * and into the edits. `revert-layer` takes a property out of an edit. An edit Claude does not mention stays as it is.
 */

/** At most this many edits are shown to Claude (the rest stay as they are). */
const MAX_SHOWN = 30;
/** Longer values are not shown (and so cannot be copied back cut short). */
const MAX_VALUE = 120;

const selectorOf = (e: VisualEdit) => `[${EDIT_ATTR}~="${e.id}"]${e.target.pseudo ?? ''}`;

/** The element edits as CSS for Claude, or '' when there are none with styles. */
export function editsAsCss(edits: VisualEdit[] = []): string {
  const styled = edits.filter((e) => !e.insert && (Object.keys(e.css).length || e.behavior || e.rules?.length));
  if (!styled.length) return '';
  const rules = styled.slice(0, MAX_SHOWN).map((e) => {
    const shown = Object.entries(e.css).filter(([, v]) => v.length <= MAX_VALUE);
    const long = Object.keys(e.css).filter((p) => e.css[p].length > MAX_VALUE);
    const what = `${e.label.replace(/\*\//g, '')}, by ${e.by === 'claude' ? 'Claude' : 'user'}${long.length ? `; also ${long.join(', ')} (long, not shown)` : ''}${e.behavior ? `; it ${describeBehavior(e.behavior).replace(/\*\//g, '')}` : ''}`;
    const own = `${selectorOf(e)} /* ${what} */ { ${shown.map(([p, v]) => `${p}: ${v}`).join('; ')} }`;
    // rules Claude wrote in Edit Mode for it and what is inside it (& is the element), and their animations: shown so
    // the chat builds on them (it changes them by writing its own rules that win)
    const scoped = (e.rules ?? []).map((r) => `${r.selector.split('&').join(selectorOf(e))} /* from Edit Mode */ { ${Object.entries(r.css).map(([p, v]) => `${p}: ${v.length > MAX_VALUE ? '(long)' : v}`).join('; ')} }`);
    const frames = (e.keyframes ?? []).map((k) => `/* animation ${k.name} on it (Edit Mode) */`);
    return [own, ...scoped, ...frames].join('\n');
  });
  const more = styled.length > MAX_SHOWN ? `\n/* ${styled.length - MAX_SHOWN} more element edits not shown; they stay as they are */` : '';
  return `/* Element edits, on top of everything above. Change one with a rule for its selector; revert-layer takes a property out. */\n${rules.join('\n')}${more}`;
}

const MARKER = new RegExp(`^\\[${EDIT_ATTR}~=(["']?)(e[a-f0-9]{6,16})\\1\\](::before|::after)?$`);

/**
 * Takes Claude's rules for element edits out of its stylesheet and applies them to the edits (marked as Claude's).
 * Rules for edits that do not exist are dropped. Values equal to the edit's are no change (a copied rule changes
 * nothing). Only top-level rules count; everything else stays in the stylesheet.
 */
export function takeEditRules(css: string, edits: VisualEdit[] = []): { css: string; edits: VisualEdit[]; touched: Set<string> } {
  const none = { css, edits, touched: new Set<string>() };
  if (!css.includes(EDIT_ATTR)) return none;
  let ast: CssNode;
  try {
    ast = parse(css, { positions: true, parseRulePrelude: false, parseValue: false, onParseError: () => undefined });
  } catch {
    return none;
  }
  if (ast.type !== 'StyleSheet') return none;
  const cuts: [number, number][] = [];
  /** `id|prop` of every value Claude set or took out (the safety net leaves those alone). */
  const touched = new Set<string>();
  let next = edits;
  ast.children.forEach((node) => {
    if (node.type !== 'Rule' || node.prelude.type !== 'Raw' || !node.loc) return;
    const m = MARKER.exec(node.prelude.value.replace(/\/\*[\s\S]*?\*\//g, '').trim());
    if (!m) return;
    cuts.push([node.loc.start.offset, node.loc.end.offset]);
    const edit = next.find((e) => e.id === m[2] && (e.target.pseudo ?? '') === (m[3] ?? ''));
    if (!edit) return;
    const patch: Record<string, string | null> = {};
    node.block.children.forEach((d) => {
      if (d.type !== 'Declaration' || d.value.type !== 'Raw') return;
      const prop = d.property.toLowerCase();
      const value = d.value.value.replace(/!\s*important\s*$/i, '').trim(); // edits are always on top
      if (value === 'revert-layer') {
        for (const p of prop === 'all' ? Object.keys(edit.css) : [prop]) if (p in edit.css) patch[p] = null;
        return;
      }
      // compared as the edit keeps it (cleaned), so a rule copied back with other spacing changes nothing
      const clean = cleanValue(prop, value);
      if (clean !== null && edit.css[prop] !== clean) patch[prop] = clean;
    });
    for (const p of Object.keys(patch)) touched.add(`${edit.id}|${p}`);
    if (Object.keys(patch).length) next = upsertEdit(next, { editId: edit.id, target: edit.target, label: edit.label, origin: edit.origin }, patch, { by: 'claude' }).edits;
  });
  if (!cuts.length) return none;
  let rest = css;
  for (const [a, b] of cuts.reverse()) rest = rest.slice(0, a) + rest.slice(b);
  return { css: rest.replace(/\n{3,}/g, '\n\n').trim(), edits: next, touched };
}

/** A value the page saw Claude's stylesheet change under an element edit (the safety net). */
export interface EditClaim {
  id: string;
  prop: string;
  value: string;
}

/**
 * Puts those values into the edits (marked as Claude's), so Claude's change shows and stays adjustable. Values Claude
 * set or took out itself (`touched`) are left as it wrote them.
 */
export function applyClaims(edits: VisualEdit[], claims: EditClaim[], touched = new Set<string>()): VisualEdit[] {
  let next = edits;
  for (const c of claims) {
    const edit = next.find((e) => e.id === c.id);
    if (edit && c.prop in edit.css && !touched.has(`${c.id}|${c.prop}`) && cleanValue(c.prop, c.value) !== edit.css[c.prop]) next = upsertEdit(next, { editId: edit.id, target: edit.target, label: edit.label, origin: edit.origin }, { [c.prop]: c.value }, { by: 'claude' }).edits;
  }
  return next;
}
