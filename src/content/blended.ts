import { over, parseColor } from '../shared/contrast';
import { designStyles, nameOf, OURS, withoutDesign } from './designOff';

/**
 * Parts of the site that blended in before the design and stand out now, with no AI (investigated 2026-12-22 on
 * Google Docs). Sites keep many parts unseen by matching what is behind them: a field painted in its toolbar's colour,
 * a large see-through box over a logo, a button the colour of its bar. A design that repaints one side and not the
 * other makes a patch: the field becomes a box in a rounded toolbar, the logo's box a square over the title, the old
 * toolbar colour a tile behind each button. Found by comparing the page with the design's styles switched off for a
 * moment (read, switched on again, nothing is painted in between).
 *
 * A part is judged by what is seen, so see-through colours count (2026-12-26, a night theme whose bars were 90% opaque
 * over a painted scene: the same colour given to a bar and to the boxes inside it showed as darker strips, a field at
 * 45% as a box, and neither was found while only solid colours were compared).
 *
 * The AI is told, not overruled: a part painted on purpose (a highlight, a button made to stand out) is its call. The
 * same see-through colour painted again inside itself is never meant, and is named as a fault.
 */

type Rgba = NonNullable<ReturnType<typeof parseColor>>;
type Paint = { colour: Rgba | null; picture: boolean };
type Look = { own: Rgba | null; behind: Rgba | null; blends: boolean };

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
const css = (c: Rgba) => (c.a < 0.98 ? `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Math.round(c.a * 100) / 100})` : `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`);
const far = (a: Rgba, b: Rgba) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
/** Two colours a person would not tell apart. */
const alike = (a: Rgba, b: Rgba) => far(a, b) < 12;

/** What an element paints behind its content: its colour, and whether it carries a picture (its own, or its ::before / ::after). */
function paintOf(el: Element, memo: Map<Element, Paint>): Paint {
  const known = memo.get(el);
  if (known) return known;
  const cs = getComputedStyle(el);
  let picture = /url\(/.test(cs.backgroundImage);
  for (const p of ['::before', '::after'] as const) {
    if (picture) break;
    const ps = getComputedStyle(el, p);
    picture = ps.content !== 'none' && /url\(/.test(ps.backgroundImage);
  }
  const paint = { colour: parseColor(cs.backgroundColor), picture };
  memo.set(el, paint);
  return paint;
}

/**
 * How a part looks against what is behind it. Behind it are its containers' colours, nearest first, down to a solid
 * one; where a picture (or nothing solid) lies behind them, the part is tried on white and on black, and blends only
 * if it shows on neither.
 */
function lookOf(el: Element, memo: Map<Element, Paint>): Look {
  const own = paintOf(el, memo).colour;
  const layers: Rgba[] = [];
  let base: Rgba | null = WHITE; // (the page's own white, when no container paints)
  for (let n = el.parentElement; n; n = n.parentElement) {
    const p = paintOf(n, memo);
    // (a container's picture lies over its own colour: what is behind the part is the picture)
    if (p.picture) {
      base = null;
      break;
    }
    if (p.colour && p.colour.a >= 0.98) {
      base = p.colour;
      break;
    }
    if (p.colour && p.colour.a > 0.02) layers.push(p.colour);
  }
  const behind = layers[0] ?? base;
  if (!own || own.a <= 0.02) return { own: null, behind, blends: true };
  let most = 0;
  for (const ground of base ? [base] : [WHITE, BLACK]) {
    let under = ground;
    for (let i = layers.length - 1; i >= 0; i--) under = over(layers[i], under);
    most = Math.max(most, far(over(own, under), under));
  }
  return { own, behind, blends: most < 12 };
}

/** A control, as a person would tell it apart. */
const isControl = (el: Element) => el.matches('input, textarea, select, button, [role="button"], [role="menuitem"], [role="tab"], [role="combobox"]');

export function blendedParts(max = 5): string[] {
  if (!designStyles().length) return [];
  const screen = innerWidth * innerHeight;
  // the parts: shown in the window, and small enough to be a part (a whole region is the design's to repaint)
  const parts = Array.from(document.querySelectorAll('body *'))
    .filter((el) => {
      if (el.closest(OURS)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width * r.height < screen * 0.05;
    })
    .slice(0, 3000);
  if (!parts.length) return [];
  const before = withoutDesign(() => {
    const memo = new Map<Element, Paint>();
    return parts.map((el) => lookOf(el, memo));
  });
  const memo = new Map<Element, Paint>();
  const after = parts.map((el) => lookOf(el, memo));

  type Patch = { el: Element; line: string; rank: number; again: boolean };
  const patches: Patch[] = [];
  parts.forEach((el, i) => {
    const was = before[i];
    const now = after[i];
    // (a see-through box laid over the page is seeThrough.ts's: made see-through again, or named there if painted)
    if (!was.blends || !now.own) return;
    // the colour behind it, painted again: see-through, so the two add up to a darker (or lighter) strip. (Named even
    // where a third layer no longer shows: taking the outer one out would bring it up next.)
    const again = !!now.behind && now.own.a < 0.98 && now.behind.a < 0.98 && alike(now.own, now.behind);
    if (now.blends && !again) return;
    const r = el.getBoundingClientRect();
    patches.push({ el, again, line: `${nameOf(el)} (${Math.round(r.width)}x${Math.round(r.height)}, now ${css(now.own)} on ${now.behind ? css(now.behind) : 'a picture'})`, rank: (isControl(el) || el.querySelector('input, button, svg, img') ? 0 : 1) + (r.width * r.height) / screen });
  });
  const lines: string[] = [];
  const list = (ps: Patch[], n: number) => `${ps.slice(0, n).map((p) => p.line).join('; ')}${ps.length > n ? `; and ${ps.length - n} more` : ''}`;

  // the same see-through colour painted again inside itself (every one is named: each is its own strip)
  const again = patches.filter((p) => p.again).sort((a, b) => a.rank - b.rank);
  if (again.length) lines.push(`The same see-through colour painted twice: ${list(again, 8)}. Each has the see-through colour of the part it sits in, so the two add up and it shows as a strip of another shade. Paint the outer surface once and take these out of that rule (remove, or background: transparent).`);

  // (the outermost of a patch and its own parts is named, once)
  const others = patches.filter((p) => !p.again);
  const named = others.filter((p) => !others.some((o) => o !== p && o.el.contains(p.el))).sort((a, b) => a.rank - b.rank);
  if (named.length)
    lines.push(`Parts that blended in before (see-through, or the colour of what is behind them) and stand out now as patches: ${list(named, max)}. Where that is not on purpose, give each the colour of what is behind it or make it see-through, and style a toolbar or button group as one whole.`);
  return lines;
}
