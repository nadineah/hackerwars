import type { CssNode } from 'css-tree';
import parse from 'css-tree/parser';
import { describeBehavior } from './behaviors';
import { EDIT_ATTR, cleanValue, scopedSelector, upsertEdit, type VisualEdit } from './edits';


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

/** Text for inside a CSS comment. */
const inComment = (s: string, max = 80) => s.replace(/\*\//g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const where = (t: { selectors: string[]; tag: string }) => inComment(t.selectors[0] ?? t.tag, 60);

/** What else an edit did besides its styles: an element added, moved, its words changed. */
function doneBesides(e: VisualEdit): string {
  if (e.insert) return `; an element the user ADDED (a ${e.insert.kind}${e.text ? ` saying "${inComment(e.text, 60)}"` : ''}, ${e.insert.position} ${where(e.target)}${e.insert.each ? ', in each one like it' : ''}): it is on the page already, do not add another`;
  const parts: string[] = [];
  if (e.move) parts.push(`moved by the user, ${e.move.position === 'first' || e.move.position === 'last' ? `${e.move.position} inside` : e.move.position} ${where(e.move.to)}`);
  if (e.text !== undefined) parts.push(`its words changed to "${inComment(e.text, 60)}"`);
  return parts.length ? `; ${parts.join('; ')}` : '';
}

/** The element edits as CSS for Claude, or '' when there are none. */
export function editsAsCss(edits: VisualEdit[] = []): string {
  const styled = edits.filter((e) => e.insert || e.move || e.text !== undefined || Object.keys(e.css).length || e.behavior || e.rules?.length);
  if (!styled.length) return '';
  const rules = styled.slice(0, MAX_SHOWN).map((e) => {
    const shown = Object.entries(e.css).filter(([, v]) => v.length <= MAX_VALUE);
    const long = Object.keys(e.css).filter((p) => e.css[p].length > MAX_VALUE);
    const what = `${e.label.replace(/\*\//g, '')}, by ${e.by === 'claude' ? 'Claude' : 'user'}${doneBesides(e)}${long.length ? `; also ${long.join(', ')} (long, not shown)` : ''}${e.behavior ? `; it ${describeBehavior(e.behavior).replace(/\*\//g, '')}` : ''}`;
    const own = `${selectorOf(e)} /* ${what} */ { ${shown.map(([p, v]) => `${p}: ${v}`).join('; ')} }`;
    // rules Claude wrote in Edit Mode for it and what is inside it (& is the element), and their animations: shown so
    // the chat builds on them (it changes them by writing its own rules that win)
    const scoped = (e.rules ?? []).map((r) => `${r.selector.split('&').join(selectorOf(e))} /* a rule of this edit: the same selector changes it, empty declarations take it out */ { ${Object.entries(r.css).map(([p, v]) => `${p}: ${v.length > MAX_VALUE ? '(long)' : v}`).join('; ')} }`);
    const frames = (e.keyframes ?? []).map((k) => `/* animation ${k.name} on it (Edit Mode) */`);
    return [own, ...scoped, ...frames].join('\n');
  });
  const more = styled.length > MAX_SHOWN ? `\n/* ${styled.length - MAX_SHOWN} more element edits not shown; they stay as they are */` : '';
  return `/* Element edits: changes made in Edit Mode (by the user, or by Claude there). They are already on the page and sit ON TOP of everything above: a rule of yours with another selector for the same element loses to them. To change one, write a rule for exactly its selector (that updates the edit; the same goes for its rules for what is inside it); revert-layer takes a property out. Never redo them (an added element, a move) in your own CSS or ops: that doubles them. */\n${rules.join('\n')}${more}`;
}

/** A rule for what is inside one edit: its marker, then more (a part inside it, or a state: ` .chip`, `:hover .x`). */
const INSIDE = new RegExp(`^\\[${EDIT_ATTR}~=(["']?)(e[a-f0-9]{6,16})\\1\\]((?!::(?:before|after)$)[\\s:.#\\[>][^,]*)$`);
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
    const prelude = node.prelude.value.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const m = MARKER.exec(prelude);
    // a rule for what is inside an edit (one the Claude box wrote, & .chip:hover): it changes that edit's own rules,
    // the same selector replacing it (empty: taken out). Its own stylesheet rule would always lose to the edit
    const inside = m ? null : INSIDE.exec(prelude);
    if (inside) {
      const edit = next.find((e) => e.id === inside[2] && !e.target.pseudo);
      const selector = edit ? scopedSelector(`&${inside[3]}`) : null;
      if (!edit || !selector) return;
      cuts.push([node.loc.start.offset, node.loc.end.offset]);
      const css: Record<string, string> = {};
      node.block.children.forEach((d) => {
        if (d.type !== 'Declaration' || d.value.type !== 'Raw') return;
        const clean = cleanValue(d.property.toLowerCase(), d.value.value.replace(/!\s*important\s*$/i, '').trim());
        if (clean !== null) css[d.property.toLowerCase()] = clean;
      });
      const rules = [...(edit.rules ?? []).filter((r) => r.selector !== selector), ...(Object.keys(css).length ? [{ selector, css }] : [])];
      touched.add(`${edit.id}|rules`);
      next = upsertEdit(next, { editId: edit.id, target: edit.target, label: edit.label, origin: edit.origin }, {}, { by: 'claude', rules }).edits;
      return;
    }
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
