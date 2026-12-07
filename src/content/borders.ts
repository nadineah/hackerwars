import { parseColor, type Rgba } from '../shared/contrast';
import { isProtectedMedia } from './media';

/**
 * Doubled borders are drawn once (a wrapper and the thing inside it), with no AI. Only lines are hidden: cards and
 * backgrounds keep the colours the design and the site gave them (readability is the text's job: contrast.ts).
 */

const BORDER_STYLE_ID = 'ww-border-style';
const BORDER_ATTR = 'data-ww-nb';
const MAX_ELEMENTS = 5000;
/** How far inside its parent a box still counts as the same box. */
const INSET = 9;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'IFRAME', 'OBJECT', 'EMBED', 'IMG', 'PICTURE', 'HEAD', 'MATH', 'LINK', 'META']);

let bordersFixed = 0;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export const getBordersFixed = (): number => bordersFixed;

const bordered = (cs: CSSStyleDeclaration) => {
  for (const s of ['top', 'right', 'bottom', 'left'] as const) {
    if (parseFloat(cs.getPropertyValue(`border-${s}-width`)) >= 0.5 && cs.getPropertyValue(`border-${s}-style`) !== 'none') {
      const c = parseColor(cs.getPropertyValue(`border-${s}-color`));
      if (c && c.a > 0.15) return c;
    }
  }
  if (parseFloat(cs.outlineWidth) >= 0.5 && cs.outlineStyle !== 'none') {
    const c = parseColor(cs.outlineColor);
    if (c && c.a > 0.15) return c;
  }
  return null;
};
const closeColor = (a: Rgba, b: Rgba) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 60;

/** An element's border as drawn without our fix (taken off and put straight back: nothing is painted in between). */
function borderOf(el: Element): Rgba | null {
  const mark = el.getAttribute(BORDER_ATTR);
  if (mark === null) return bordered(getComputedStyle(el));
  el.removeAttribute(BORDER_ATTR);
  const own = bordered(getComputedStyle(el));
  el.setAttribute(BORDER_ATTR, mark);
  return own;
}

/**
 * A border drawn twice (a box and its direct, almost identical child) is drawn once: the outer one stays. The whole page,
 * or only the parts that were added.
 */
export async function dedupeBorders(canRun: () => boolean = () => !document.hidden, roots?: readonly Element[]): Promise<number> {
  if (!canRun()) return bordersFixed;
  let seen = 0;
  for (const root of roots ?? [document.body ?? document.documentElement]) {
    if (!root.isConnected) continue;
    for (const el of roots ? [root, ...root.querySelectorAll('*')] : Array.from(root.querySelectorAll('*'))) {
      if (++seen > MAX_ELEMENTS) break;
      if (seen % 600 === 0) {
        await tick();
        if (!canRun()) return bordersFixed;
      }
      const double = isDoubled(el);
      if (double !== el.hasAttribute(BORDER_ATTR)) el.toggleAttribute(BORDER_ATTR, double);
    }
  }
  bordersFixed = document.querySelectorAll(`[${BORDER_ATTR}]`).length;
  if (bordersFixed && !document.getElementById(BORDER_STYLE_ID)) {
    const st = document.createElement('style');
    st.id = BORDER_STYLE_ID;
    // enough specificity to win against a design's own rules, whatever they are (as for text: contrast.ts)
    st.textContent = `[${BORDER_ATTR}]:is(#${BORDER_STYLE_ID}#${BORDER_STYLE_ID},[${BORDER_ATTR}]){border-color:transparent!important;outline-color:transparent!important}`;
    document.documentElement.append(st);
  }
  return bordersFixed;
}

function isDoubled(el: Element): boolean {
  const parent = el.parentElement;
  if (!parent || parent === document.body || SKIP_TAGS.has(el.tagName) || el.id?.startsWith('ww-') || isProtectedMedia(el)) return false;
  const own = borderOf(el);
  const around = own && borderOf(parent);
  if (!own || !around || !closeColor(own, around)) return false;
  const r = el.getBoundingClientRect();
  const p = parent.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return false;
  return (['left', 'right', 'top', 'bottom'] as const).every((side) => Math.abs(r[side] - p[side]) <= INSET);
}

/** Every border is drawn again as the design left it. */
export function clearBorders(): void {
  document.getElementById(BORDER_STYLE_ID)?.remove();
  document.querySelectorAll(`[${BORDER_ATTR}]`).forEach((e) => e.removeAttribute(BORDER_ATTR));
  bordersFixed = 0;
}
