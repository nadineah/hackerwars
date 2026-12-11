/**
 * The engine's own stylesheet (spec §7.4, §15.2): the escape hatch for what the operations cannot say. It is design
 * data, checked twice. The sanitizer (shared/validate.ts) already removes everything that could load or run something.
 * This policy is about the site staying usable: a rule may not move, size, hide or re-wire the site's parts at all
 * (structure is changed only with the layout tools, layout.ts, which write their own declarations); it may not reach
 * everything at once with a risky property;
 * and it may not touch Web Whimsy's own parts. What fails is taken out of the stylesheet and named; the rest stays.
 *
 * Nothing here is taken on trust from how a rule is written: a ::before or ::after is a part of the site like any
 * other (ornaments are placed with `attach`, whose CSS the engine builds itself), and an animation's frames are held
 * to the same rules as any declaration, since they end up on whatever names the animation.
 */
import type { CssNode, List } from 'css-tree';
import generate from 'css-tree/generator';
import parse from 'css-tree/parser';
import walk from 'css-tree/walker';
import { sanitizeCss } from '../shared/validate';
import { classOf } from './scope';
import type { Capabilities, Problem } from './types';

/** Selectors that reach (nearly) everything: fine for a colour, not for anything that changes how the page works. */
const BROAD = /^(\*|html|body|:root|div|span|a|p|section|main|li|ul|button|input|img|svg|:where\(\*\)|:is\(\*\))$/i;
const OURS = /ww-editor|ww-act|data-ww|#ww-/i;
/** Visual properties that are still risky on everything at once. */
const RISKY_WIDE = /^(filter|backdrop-filter|mix-blend-mode|transition|animation(-.+)?|font-size|line-height|letter-spacing|border(-.+)?-width|border|outline(-.+)?|box-shadow|background|background-image)$/;

export interface CssVerdict {
  css: string;
  problems: Problem[];
  /** How many declarations were taken out. */
  dropped: number;
}

const kids = (n: CssNode): List<CssNode> => (n as unknown as { children: List<CssNode> }).children;

/** The last compound of a selector: the parts that say what it lands on. */
function subjectParts(sel: CssNode): CssNode[] {
  const parts: CssNode[] = [];
  kids(sel).forEach((n) => {
    if (n.type === 'Combinator') parts.length = 0;
    else parts.push(n);
  });
  return parts;
}

/** The subject as text, without pseudo-elements and states (for telling a broad selector). */
function subjectOf(sel: CssNode): string {
  return subjectParts(sel)
    .filter((n) => n.type !== 'PseudoElementSelector' && !(n.type === 'PseudoClassSelector' && /^(hover|focus|focus-visible|focus-within|active|visited|before|after|first-child|last-child|not)$/i.test((n as { name: string }).name)))
    .map((n) => generate(n))
    .join('');
}

/** Checks a stylesheet the model wrote against the request's capabilities. Returns what may be kept. */
export function checkCss(input: string, caps: Capabilities, variables?: ReadonlySet<string>): CssVerdict {
  const problems: Problem[] = [];
  let dropped = 0;
  const no = (code: Problem['code'], at: string, why: string) => void (problems.length < 12 && problems.push({ code, at: at.slice(0, 80), why }));
  const safe = sanitizeCss(input);
  if (input.trim() && !safe.trim()) return { css: '', problems: [{ code: 'unsafe_css', at: 'css', why: 'The stylesheet could not be read, or nothing in it is allowed.' }], dropped: 0 };
  let ast: CssNode;
  try {
    ast = parse(safe, { parseValue: false, parseCustomProperty: false, positions: false });
  } catch {
    return { css: '', problems: [{ code: 'unsafe_css', at: 'css', why: 'The stylesheet could not be read.' }], dropped: 0 };
  }
  walk(ast, {
    visit: 'Rule',
    enter(rule, ruleItem, ruleList) {
      if (/keyframes$/i.test(this.atrule?.name ?? '')) {
        // an animation's frames land on whatever names the animation, now or later: only looks may be animated here
        // (motion belongs inside a picture, which moves nothing of the site)
        rule.block.children.forEach((decl, item, list) => {
          if (decl.type !== 'Declaration') return;
          const prop = decl.property.toLowerCase();
          if (classOf(prop.startsWith('--') ? decl.property : prop, generate(decl.value), variables) === 'style') return;
          list.remove(item);
          dropped++;
          no('not_allowed', `@keyframes { ${prop} }`, 'An animation may change looks (colour, shadow, a dim), not size, place or whether something shows: put motion inside a picture.');
        });
        if (rule.block.children.isEmpty) ruleList?.remove(ruleItem);
        return;
      }
      if (rule.prelude.type !== 'SelectorList') return;
      const selectors: CssNode[] = [];
      rule.prelude.children.forEach((s) => selectors.push(s));
      const text = generate(rule.prelude);
      if (OURS.test(text)) {
        ruleList?.remove(ruleItem);
        dropped++;
        return no('not_allowed', text, 'Web Whimsy\'s own parts are not styled by a design.');
      }
      const broad = selectors.some((s) => BROAD.test(subjectOf(s)));
      rule.block.children.forEach((decl, item, list) => {
        if (decl.type !== 'Declaration') return;
        const prop = decl.property.toLowerCase();
        const value = generate(decl.value);
        const kind = classOf(prop.startsWith('--') ? decl.property : prop, value, variables);
        // custom CSS holds looks only: structure is changed with the layout tools, whatever the request allows
        if (kind !== 'style') {
          list.remove(item);
          dropped++;
          return no('not_allowed', `${text} { ${prop} }`, kind === 'never' ? 'That property changes what clicks reach, what is drawn, or how the page stacks: it is never set by custom CSS (place pictures with attach).' : `Custom CSS sets looks only: moving, sizing and hiding are done with the layout tools (layout: [{do, target, …}])${caps.layout || caps.hide ? '' : ', which this request did not ask for'}. That declaration was left out.`);
        }
        if (broad && (kind !== 'style' || RISKY_WIDE.test(prop)) && !/^(html|body|:root)$/i.test(text.trim())) {
          list.remove(item);
          dropped++;
          return no('not_allowed', `${text} { ${prop} }`, 'Too broad: that selector reaches most of the page. Name the group or part it is for.');
        }
        // focus rings stay: a design may restyle one, not remove it
        if (/:focus/i.test(text) && /^outline(-style|-width)?$/.test(prop) && /^(none|0|0px)\b/i.test(value.trim())) {
          list.remove(item);
          dropped++;
          return no('not_allowed', `${text} { ${prop} }`, 'Focus outlines are kept (restyle them, do not remove them).');
        }
      });
      if (rule.block.children.isEmpty) ruleList?.remove(ruleItem);
    },
  });
  // (the sanitizer once more over our own output: nothing here could have added anything, but it is the last word)
  return { css: sanitizeCss(generate(ast)), problems, dropped };
}
