import { parseColor } from '../shared/contrast';
import { nameOf, withoutDesign } from './designOff';

/**
 * Split and segmented controls the design pulled apart, with no AI (seen 2026-12-22 on Google Docs: the two halves of
 * Share, one pill on the site, became two pills, then two bordered boxes). Two parts that touch side by side, in the
 * same colour, with square corners where they meet, read as one control; rounding those corners or giving each its own
 * border where they meet breaks it. Compared with the page as the site has it (the design off for a moment).
 */

type Look = { painted: string | null; rightR: number; leftR: number; rightB: number; leftB: number; edge: boolean };

const lookOf = (el: Element): Look => {
  const cs = getComputedStyle(el);
  const c = parseColor(cs.backgroundColor);
  const r = (v: string) => parseFloat(v) || 0;
  // a border that can be seen: drawn, and not in the colour of the part itself (Docs gives both halves of Share a
  // border in their own colour, unseen)
  const seen = (side: 'Top' | 'Right' | 'Bottom' | 'Left'): number => {
    if (cs.getPropertyValue(`border-${side.toLowerCase()}-style`) === 'none') return 0;
    const w = r(cs.getPropertyValue(`border-${side.toLowerCase()}-width`));
    const b = parseColor(cs.getPropertyValue(`border-${side.toLowerCase()}-color`));
    if (!w || !b || b.a <= 0.3) return 0;
    return c && c.a > 0.5 && Math.abs(b.r - c.r) + Math.abs(b.g - c.g) + Math.abs(b.b - c.b) < 12 ? 0 : w;
  };
  return {
    painted: c && c.a > 0.5 ? `${Math.round(c.r / 8)},${Math.round(c.g / 8)},${Math.round(c.b / 8)}` : null,
    rightR: Math.max(r(cs.borderTopRightRadius), r(cs.borderBottomRightRadius)),
    leftR: Math.max(r(cs.borderTopLeftRadius), r(cs.borderBottomLeftRadius)),
    rightB: seen('Right'),
    leftB: seen('Left'),
    // (an outline of its own: borders above and below, as a box has, not a divider at one side)
    edge: seen('Top') > 0 && seen('Bottom') > 0,
  };
};

export function splitControls(max = 2): string[] {
  // the candidates: control-sized boxes in the window
  const boxes = Array.from(document.querySelectorAll('body *'))
    .slice(0, 6000)
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.height >= 16 && r.height <= 64 && r.width >= 12 && r.width <= 400 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && !el.closest('[data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live]'))
    .slice(0, 2500);
  // pairs side by side: touching, level, the same height (found by where their tops are)
  const byTop = new Map<number, typeof boxes>();
  for (const b of boxes) {
    const k = Math.round(b.r.top / 4);
    byTop.set(k, [...(byTop.get(k) ?? []), b]);
  }
  const pairs: [Element, Element][] = [];
  for (const a of boxes) {
    for (const k of [Math.round(a.r.top / 4) - 1, Math.round(a.r.top / 4), Math.round(a.r.top / 4) + 1]) {
      for (const b of byTop.get(k) ?? []) {
        if (b === a || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const gap = b.r.left - a.r.right;
        if (gap >= -1 && gap <= 2 && Math.abs(b.r.top - a.r.top) <= 3 && Math.abs(b.r.height - a.r.height) <= 3) pairs.push([a.el, b.el]);
      }
    }
    if (pairs.length > 300) break;
  }
  if (!pairs.length) return [];
  const els = [...new Set(pairs.flat())];
  const was = new Map(withoutDesign(() => els.map((el) => [el, lookOf(el)] as const)));
  const now = new Map(els.map((el) => [el, lookOf(el)] as const));
  const found: string[] = [];
  const seen = new Set<string>();
  for (const [a, b] of pairs) {
    const wa = was.get(a)!, wb = was.get(b)!, na = now.get(a)!, nb = now.get(b)!;
    // one control on the site: both painted alike, square where they meet
    if (!wa.painted || wa.painted !== wb.painted || wa.rightR > 2 || wb.leftR > 2) continue;
    const rounded = na.rightR > 4 || nb.leftR > 4;
    const doubled = na.rightB > 0 && nb.leftB > 0 && !(wa.rightB > 0 && wb.leftB > 0);
    // one half outlined as a box of its own and the other not (the site had them alike)
    const boxed = na.edge !== nb.edge && wa.edge === wb.edge;
    if (!rounded && !doubled && !boxed) continue;
    const key = `${nameOf(a)}|${nameOf(b)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(`${nameOf(a)} and ${nameOf(b)} (${rounded ? 'now rounded where they meet' : doubled ? 'now each with a border where they meet' : 'now one outlined as a box of its own'})`);
  }
  if (!found.length) return [];
  return [`Split control pulled apart: ${found.slice(0, max).join('; ')}. On the site these two halves are one control (one pill or bar, square where they meet). Style the whole on their container (its shape, border and shadow) and give the halves no corners or borders of their own where they meet, only a divider if one is wanted.`];
}
