import type { CssNode, List, ListItem } from 'css-tree';
import generate from 'css-tree/generator';
import parse from 'css-tree/parser';
import walk from 'css-tree/walker';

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
  const want = new Set(selectors.filter((x) => typeof x === 'string' && x.trim()).slice(0, 40).map(norm));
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
