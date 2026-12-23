import { parseColor } from '../shared/contrast';
import { designStyles, nameOf, withoutDesign } from './designOff';

/**
 * Parts of the site that blended in before the design and stand out now, with no AI (investigated 2026-12-22 on
 * Google Docs). Sites keep many parts unseen by matching what is behind them: a field painted in its toolbar's colour,
 * a large see-through box over a logo, a button the colour of its bar. A design that repaints one side and not the
 * other makes a patch: the field becomes a box in a rounded toolbar, the logo's box a square over the title, the old
 * toolbar colour a tile behind each button. Found by comparing the page with the design's styles switched off for a
 * moment (read, switched on again, nothing is painted in between).
 *
 * The AI is told, not overruled: a part painted on purpose (a highlight, a button made to stand out) is its call.
 */

type Rgba = NonNullable<ReturnType<typeof parseColor>>;
type Look = { solid: Rgba | null; blends: boolean };

const css = (c: Rgba) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
/** Two colours a person would not tell apart. */
const alike = (a: Rgba, b: Rgba) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 12;

/** The colour painted behind an element: the nearest container that is not see-through (white when none is). */
function groundOf(el: Element): Rgba {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const c = parseColor(getComputedStyle(n).backgroundColor);
    if (c && c.a > 0.5) return c;
  }
  return { r: 255, g: 255, b: 255, a: 1 };
}

function lookOf(el: Element): Look {
  const c = parseColor(getComputedStyle(el).backgroundColor);
  const solid = c && c.a > 0.5 ? c : null;
  return { solid, blends: !solid || alike(solid, groundOf(el)) };
}

/** A control, as a person would tell it apart. */
const isControl = (el: Element) => el.matches('input, textarea, select, button, [role="button"], [role="menuitem"], [role="tab"], [role="combobox"]');

export function blendedParts(max = 5): string[] {
  if (!designStyles().length) return [];
  const screen = innerWidth * innerHeight;
  // the parts: shown in the window, and small enough to be a part (a whole region is the design's to repaint)
  const parts = Array.from(document.querySelectorAll('body *'))
    .filter((el) => {
      if (el.closest('[data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live]')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width * r.height < screen * 0.05;
    })
    .slice(0, 3000);
  if (!parts.length) return [];
  const before = withoutDesign(() => parts.map(lookOf));
  const after = parts.map(lookOf);

  const patches: { el: Element; line: string; rank: number }[] = [];
  parts.forEach((el, i) => {
    const was = before[i];
    const now = after[i];
    // (a see-through box laid over the page is seeThrough.ts's: made see-through again, or named there if painted)
    if (!was.blends || !now.solid || now.blends) return;
    const r = el.getBoundingClientRect();
    patches.push({ el, line: `${nameOf(el)} (${Math.round(r.width)}x${Math.round(r.height)}, now ${css(now.solid)} on ${css(groundOf(el))})`, rank: (isControl(el) || el.querySelector('input, button, svg, img') ? 0 : 1) + (r.width * r.height) / screen });
  });
  // (the outermost of a patch and its own parts is named, once)
  const named = patches.filter((p) => !patches.some((o) => o !== p && o.el.contains(p.el))).sort((a, b) => a.rank - b.rank);

  const lines: string[] = [];
  if (named.length)
    lines.push(`Parts that blended in before (see-through, or the colour of what is behind them) and stand out now as patches: ${named.slice(0, max).map((p) => p.line).join('; ')}${named.length > max ? `; and ${named.length - max} more` : ''}. Where that is not on purpose, give each the colour of what is behind it or make it see-through, and style a toolbar or button group as one whole.`);
  return lines;
}
