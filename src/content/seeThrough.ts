import { parseColor } from '../shared/contrast';
import { designStyles, nameOf, withoutDesign } from './designOff';

/**
 * Boxes the site lays over the page and keeps see-through, made solid by a design (seen 2026-12-22 on Google Docs: the
 * logo's 64px box takes the header's colour once the header is painted, and covers the start of the title and the
 * File menu). Such a box is never meant to be seen: when no rule of the design paints it itself (it only inherits a
 * colour), it is made see-through again here, as the readability fixes put faint text right, on every page and for
 * every design. One the design paints on purpose is left as it is and named to the AI (paintedCovers).
 */

const MARK = 'data-ww-clear';
const STYLE_ID = 'ww-clear-style';
const WORDS = 'input, textarea, button, a, [role="button"], [role="menuitem"], [role="tab"], label, h1, h2, h3, p, span';
const solid = (el: Element) => {
  const c = parseColor(getComputedStyle(el).backgroundColor);
  return !!c && c.a > 0.5;
};

type Cover = { el: Element; over: Element[]; targeted: boolean; colour: string };

/** The design's rules that paint a background (in any @media), to tell a box painted on purpose from one that inherits. */
function paintingRules(): CSSStyleRule[] {
  const out: CSSStyleRule[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule) {
        if (r.style.getPropertyValue('background-color') || r.style.getPropertyValue('background')) out.push(r);
      } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const s of designStyles()) {
    try {
      if (s.sheet) walk(s.sheet.cssRules);
    } catch {
      /* a sheet that cannot be read paints nothing here */
    }
  }
  return out;
}
const targetedBy = (el: Element, rules: CSSStyleRule[]) =>
  rules.some((r) => {
    try {
      return el.matches(r.selectorText);
    } catch {
      return false;
    }
  });

/** The site's see-through boxes laid over the page that a design made solid, with what they cover (measured once). */
export function coveringBoxes(): Cover[] {
  if (!designStyles().length) return [];
  const screen = innerWidth * innerHeight;
  const boxes = Array.from(document.querySelectorAll('body *'))
    .slice(0, 6000)
    .filter((el) => {
      if (el.closest('[data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live]')) return false;
      const pos = getComputedStyle(el).position;
      if (pos !== 'absolute' && pos !== 'fixed') return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width * r.height < screen * 0.05;
    })
    .slice(0, 600);
  if (!boxes.length) return [];
  // (measured as the design has it, without this module's own fix, so a box fixed before is still known)
  const own = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (own) own.disabled = true;
  try {
    const was = withoutDesign(() => boxes.map(solid));
    const now = boxes.map(solid);
    const rules = paintingRules();
    const out: Cover[] = [];
    boxes.forEach((el, i) => {
      if (was[i] || !now[i]) return;
      const r = el.getBoundingClientRect();
      const over = Array.from(document.querySelectorAll(WORDS)).filter((o) => {
        if (o === el || el.contains(o) || o.contains(el)) return false;
        const q = o.getBoundingClientRect();
        return q.width > 0 && q.height > 0 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top && !!(o.textContent?.trim() || o instanceof HTMLInputElement);
      });
      if (over.length) out.push({ el, over, targeted: targetedBy(el, rules), colour: getComputedStyle(el).backgroundColor });
    });
    return out;
  } finally {
    if (own) own.disabled = false;
  }
}

/** Makes the boxes no rule of the design paints see-through again; those no longer found are let go. How many now. */
export function keepSeeThrough(): number {
  const keep = new Set(coveringBoxes().filter((c) => !c.targeted).map((c) => c.el));
  for (const el of Array.from(document.querySelectorAll(`[${MARK}]`))) if (!keep.has(el)) el.removeAttribute(MARK);
  for (const el of keep) el.setAttribute(MARK, '');
  let style = document.getElementById(STYLE_ID);
  if (keep.size && !style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.setAttribute('data-ww', '');
    style.textContent = `[${MARK}]{background-color:transparent!important;background-image:none!important}`;
    document.documentElement.append(style);
  }
  if (!keep.size) style?.remove();
  return keep.size;
}

/** Takes every such fix away (the design is off, or the page shows the site as it is). */
export function clearSeeThrough(): void {
  for (const el of Array.from(document.querySelectorAll(`[${MARK}]`))) el.removeAttribute(MARK);
  document.getElementById(STYLE_ID)?.remove();
}

const SAFE = /^[A-Za-z_][\w-]{0,40}$/;
const stepOf = (el: Element): string => {
  const tag = el.tagName.toLowerCase();
  if (el.id && SAFE.test(el.id)) return `#${el.id}`;
  const cls = Array.from(el.classList).filter((c) => SAFE.test(c)).slice(0, 2).map((c) => `.${c}`).join('');
  return `${tag}${cls}`;
};
/** A selector that finds this element and nothing else here (up to an ancestor with an id, a few steps at most); '' when none. */
export function selectorFor(el: Element): string {
  const steps: string[] = [];
  for (let n: Element | null = el; n && n !== document.body && steps.length < 6; n = n.parentElement) {
    let step = stepOf(n);
    const parent = n.parentElement;
    if (!step.startsWith('#') && parent && Array.from(parent.children).filter((c) => c.matches(step)).length > 1) step += `:nth-child(${Array.from(parent.children).indexOf(n) + 1})`;
    steps.unshift(step);
    const sel = steps.join(' > ');
    try {
      const found = document.querySelectorAll(sel);
      if (found.length === 1 && found[0] === el) return sel;
    } catch {
      return '';
    }
    if (step.startsWith('#')) break;
  }
  return '';
}

/**
 * For a new theme, once, when it is saved (2026-12-23: worked out on every page load, the box showed for a moment
 * first): the rule that keeps the site's see-through boxes see-through, saved with the theme. It has no weight of its
 * own (:where), so any rule that paints such a box on purpose wins over it. '' when there are none.
 */
export function seeThroughRule(): string {
  const sels = coveringBoxes()
    .filter((c) => !c.targeted)
    .map((c) => selectorFor(c.el))
    .filter(Boolean)
    .slice(0, 12);
  return sels.length ? `/* the site's see-through boxes over the page, kept see-through */\n:where(${sels.join(', ')}) { background-color: transparent !important; background-image: none !important; }` : '';
}

/**
 * For the AI: the boxes that lie solid over other parts now. Those its own rules paint; and, on a theme whose see-through
 * boxes are kept by its own saved rule (not by the fix on page load), the ones a later change made solid: whether that
 * was asked for is the AI's call (a follow-up never changes the theme behind the user's back).
 */
export function paintedCovers(max = 3): string[] {
  const mine = coveringBoxes().filter((c) => c.targeted || !c.el.hasAttribute(MARK));
  if (!mine.length) return [];
  const one = (c: Cover) => {
    const r = c.el.getBoundingClientRect();
    return `${nameOf(c.el)} (${Math.round(r.width)}x${Math.round(r.height)}, now ${c.colour}) lies over ${[...new Set(c.over.slice(0, 3).map(nameOf))].join(', ')}`;
  };
  return [`See-through boxes of the site's that are solid now, over other parts: ${mine.slice(0, max).map(one).join('; ')}. The site lays them over the page and keeps them see-through (a solid one hides the edge of what is under it; it is solid when your rules paint it or the box it takes its colour from): give them background-color: transparent unless the user asked for them to be painted.`];
}
