import type { CssNode, List, ListItem } from 'css-tree';
import generate from 'css-tree/generator';
import parse from 'css-tree/parser';
import walk from 'css-tree/walker';
import { splitSelectors } from './cssRules';

/**
 * Takes rules out of a design's CSS by their selectors. An edit only adds rules on top of the saved design, and a rule
 * added cannot undo one that should never have been written (a colour given to text the site keeps unseen, a part
 * hidden by mistake): asked to "undo that", a model could only pile another rule over it. With `remove` it names the
 * selectors, written as they stand in the saved CSS, and those rules go (in any @media too). A rule for several
 * selectors loses only the ones named. Returns the CSS and how many selectors were taken out; CSS that cannot be read,
 * or that names nothing found, comes back as it was.
 */
const norm = (sel: string): string => sel.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').trim().toLowerCase();

export function dropRules(css: string, selectors: readonly string[]): { css: string; removed: number } {
  // (named as the AI writes them: a whole rule, "#a{position:relative}", is its selector; "a, b" is each of them.
  // Seen 2026-12-22: a rule named whole was not taken out, and the fix the user had turned down stayed.)
  const named = selectors.filter((x) => typeof x === 'string' && x.trim()).slice(0, 40).flatMap((x) => splitSelectors(x.split('{')[0]));
  const want = new Set(named.map(norm).filter(Boolean));
  if (!want.size || !css.trim()) return { css, removed: 0 };
  let ast: CssNode;
  let failed = false;
  try {
    ast = parse(css, { positions: false, parseCustomProperty: false, parseValue: false, onParseError: () => (failed = true) });
  } catch {
    return { css, removed: 0 };
  }
  if (failed) return { css, removed: 0 };
  let removed = 0;
  walk(ast, {
    visit: 'Rule',
    enter(node: CssNode, item: ListItem<CssNode>, list: List<CssNode>) {
      if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') return;
      const prelude = node.prelude;
      const before = prelude.children.size;
      prelude.children.forEach((sel, selItem) => {
        if (want.has(norm(generate(sel)))) prelude.children.remove(selItem);
      });
      removed += before - prelude.children.size;
      if (prelude.children.isEmpty && list && item) list.remove(item);
    },
  });
  return removed ? { css: generate(ast), removed } : { css, removed: 0 };
}

/**
 * Each style rule with where it stands: the whole chain of @media, @supports and the like it is in, outermost first
 * (Codex review 2026-12-23: the nearest one alone took an @media under one @supports for the same @media under another).
 */
export type AtRule = { name: string; prelude: string };
function eachRule(ast: CssNode, visit: (node: CssNode & { type: 'Rule' }, place: string, item: ListItem<CssNode>, list: List<CssNode>, at: AtRule[]) => void): void {
  const chain: AtRule[] = [];
  walk(ast, {
    enter(node: CssNode, item: ListItem<CssNode>, list: List<CssNode>) {
      if (node.type === 'Atrule') chain.push({ name: node.name.toLowerCase(), prelude: node.prelude ? generate(node.prelude) : '' });
      else if (node.type === 'Rule') visit(node, chain.map((a) => `@${a.name} ${a.prelude}`).join(' > '), item, list, [...chain]);
    },
    leave(node: CssNode) {
      if (node.type === 'Atrule') chain.pop();
    },
  });
}

/**
 * An edit's rules take the place of the saved design's for the same selector, instead of piling up over them (seen
 * 2026-12-23: fixes for one part were stacked rule on rule, an older !important one kept winning, and the AI could no
 * longer tell which of its rules counted). Each property a new rule sets is taken out of the earlier rules with exactly
 * the same selector list in the same place (top level, or the same @media); a rule left empty goes. Rules for other
 * selectors, even of the same part, are left as they are. CSS that cannot be read comes back as it was.
 */
export function supersede(css: string, added: string): string {
  if (!css.trim() || !added.trim()) return css;
  let failed = false;
  const opts = { positions: false, parseCustomProperty: false, parseValue: false, onParseError: () => (failed = true) };
  const props = new Map<string, Set<string>>();
  let ast: CssNode;
  try {
    eachRule(parse(added, opts), (node, place) => {
      const key = `${place}|${norm(generate(node.prelude))}`;
      const set = props.get(key) ?? new Set<string>();
      node.block.children.forEach((d) => {
        if (d.type === 'Declaration') set.add(d.property.toLowerCase());
      });
      if (set.size) props.set(key, set);
    });
    if (failed || !props.size) return css;
    ast = parse(css, opts);
  } catch {
    return css;
  }
  if (failed) return css;
  let removed = 0;
  eachRule(ast, (node, place, item, list) => {
    const set = props.get(`${place}|${norm(generate(node.prelude))}`);
    if (!set) return;
    node.block.children.forEach((d, dItem) => {
      if (d.type === 'Declaration' && set.has(d.property.toLowerCase())) {
        node.block.children.remove(dItem);
        removed++;
      }
    });
    if (node.block.children.isEmpty && list && item) list.remove(item);
  });
  return removed ? generate(ast) : css;
}

/** A background a rule paints: its colour, or the shorthand that sets it. */
const BACKGROUND = /^background(-color)?$/i;

/**
 * Takes the background out of a design's rules for these selectors, and nothing else (owner, 2026-12-23: a part the
 * site keeps see-through, painted by the theme in the very colour behind it, goes back to the site's own background;
 * nothing is forced on it, and its looks when pointed at, focused or chosen stay). A rule for these selectors alone
 * loses its background (and goes when nothing is left); a rule that also names others keeps them as it was, and these
 * get a rule of their own right after it with everything else it set. In any @media too. CSS that cannot be read, or
 * that names none of them, comes back as it was.
 */
export function revertBackgrounds(css: string, items: readonly { selector: string; place: string }[]): string {
  // (each in the place it was measured in: the same selector under another @media keeps its background; Codex review)
  const key = (place: string, sel: string) => `${place}|${norm(sel)}`;
  const want = new Set(items.filter((x) => x && typeof x.selector === 'string' && typeof x.place === 'string' && x.selector.trim()).map((x) => key(x.place, x.selector)));
  if (!want.size || !css.trim()) return css;
  let failed = false;
  const opts = { positions: false, parseCustomProperty: false, parseValue: false, onParseError: () => (failed = true) };
  let ast: CssNode;
  try {
    ast = parse(css, opts);
  } catch {
    return css;
  }
  if (failed) return css;
  let changed = false;
  eachRule(ast, (node, place, item, list) => {
    if (node.prelude.type !== 'SelectorList') return;
    const decls = node.block.children.toArray();
    if (!decls.some((d) => d.type === 'Declaration' && BACKGROUND.test(d.property))) return;
    const all = node.prelude.children.toArray();
    const hit = all.filter((sel) => want.has(key(place, generate(sel))));
    if (!hit.length) return;
    changed = true;
    const rest = decls.filter((d) => !(d.type === 'Declaration' && BACKGROUND.test(d.property)));
    if (hit.length === all.length) {
      // (a rule for these alone: its background comes out)
      node.block.children.forEach((d, dItem) => {
        if (d.type === 'Declaration' && BACKGROUND.test(d.property)) node.block.children.remove(dItem);
      });
      if (node.block.children.isEmpty && list && item) list.remove(item);
      return;
    }
    // (a rule that names others too: they keep it as it was; these get what else it set, in a rule of their own)
    const prelude = node.prelude;
    prelude.children.forEach((sel, selItem) => {
      if (want.has(key(place, generate(sel)))) prelude.children.remove(selItem);
    });
    if (rest.length && list && item) {
      const own = parse(`${hit.map((s) => generate(s)).join(',')}{${rest.map((d) => generate(d)).join(';')}}`, { context: 'rule', positions: false, parseValue: false, parseCustomProperty: false });
      list.insert(list.createItem(own), item.next);
    }
  });
  return changed ? generate(ast) : css;
}

/**
 * The rules of a design that paint a background, one per selector, with where each stands (the whole chain of @media,
 * @supports and the like): for the page to tell which apply now (content/seeThrough.ts backgroundsToRevert).
 */
export function backgroundRules(css: string): { selector: string; place: string; at: AtRule[] }[] {
  let ast: CssNode;
  try {
    ast = parse(css, { positions: false, parseCustomProperty: false, parseValue: false, onParseError: () => undefined });
  } catch {
    return [];
  }
  const out: { selector: string; place: string; at: AtRule[] }[] = [];
  eachRule(ast, (node, place, _item, _list, at) => {
    if (node.prelude.type !== 'SelectorList') return;
    if (!node.block.children.toArray().some((d) => d.type === 'Declaration' && BACKGROUND.test(d.property))) return;
    node.prelude.children.forEach((sel) => {
      out.push({ selector: generate(sel), place, at });
    });
  });
  return out;
}
