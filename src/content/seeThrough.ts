import { parseColor } from '../shared/contrast';
import { designStyles, nameOf, OURS, swapQuietly, withoutDesign } from './designOff';
import { backgroundRules, type AtRule } from '../shared/dropRules';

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
      if (el.closest(OURS)) return false;
      const pos = getComputedStyle(el).position;
      if (pos !== 'absolute' && pos !== 'fixed') return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width * r.height < screen * 0.05;
    })
    .slice(0, 600);
  if (!boxes.length) return [];
  // (measured as the design has it, without this module's own fix, so a box fixed before is still known)
  const own = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  // (the fix switched off and on with the page's values settled: designOff.ts swapQuietly)
  return swapQuietly(
    () => own && (own.disabled = true),
    () => {
      // (clear on the site: no colour and no picture; one with a picture of its own is never made see-through; Codex)
      const was = withoutDesign(() => boxes.map((el) => solid(el) || getComputedStyle(el).backgroundImage !== 'none'));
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
    },
    () => own && (own.disabled = false),
  );
}

const hasUrl = (cs: CSSStyleDeclaration) => /url\(/.test(cs.backgroundImage);
const close = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) <= 6;

/**
 * Parts the site keeps see-through that a design paints in exactly the colour behind them (owner's idea, 2026-12-23,
 * Google Docs: the strip holding the menu row was given the header's parchment, and the title, which grows under it
 * while it is being renamed, was cut in half). With the site's own background again they look the same, and stop
 * covering what comes under them. Left as they are: parts things scroll under (fixed, sticky), parts with a picture of
 * their own, and parts with a picture between them and that colour (a card painted as the backing of words over the
 * theme's scene is meant to be solid). Measured as the design has it, without this module's own fix.
 *
 * A see-through colour counts as well (2026-12-26: bars at 90% over a painted scene, the same colour on the boxes
 * inside them; two such layers add up to a darker strip, which shows more than a solid colour painted twice does).
 */
export function sameColourParts(): Element[] {
  if (!designStyles().length) return [];
  const candidates = Array.from(document.querySelectorAll('body *'))
    .slice(0, 6000)
    .filter((el) => {
      if (el.closest(`${OURS}, [data-ww-part]`)) return false;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky' || cs.backgroundImage !== 'none') return false;
      const c = parseColor(cs.backgroundColor);
      if (!c || c.a < 0.05) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  if (!candidates.length) return [];
  // (clear on the site: no colour, and no picture either, or taking the design's background off would show it; Codex)
  const clear = withoutDesign(() =>
    candidates.map((el) => {
      const cs = getComputedStyle(el);
      return (parseColor(cs.backgroundColor)?.a ?? 0) < 0.05 && cs.backgroundImage === 'none';
    }),
  );
  const out: Element[] = [];
  let pictures: { host: Element; rect: DOMRect }[] | null = null;
  const picturesNow = () => {
    // (the pictures on the page, found once and only when needed: each element's own, or its ::before / ::after)
    if (pictures) return pictures;
    pictures = [];
    for (const el of Array.from(document.querySelectorAll('body *')).slice(0, 6000)) {
      if (hasUrl(getComputedStyle(el))) pictures.push({ host: el, rect: el.getBoundingClientRect() });
      for (const p of ['::before', '::after'] as const) {
        const cs = getComputedStyle(el, p);
        if (cs.content !== 'none' && hasUrl(cs)) pictures.push({ host: el, rect: cs.position === 'fixed' ? new DOMRect(0, 0, innerWidth, innerHeight) : el.getBoundingClientRect() });
      }
    }
    return pictures;
  };
  candidates.forEach((el, i) => {
    if (!clear[i]) return;
    const mine = parseColor(getComputedStyle(el).backgroundColor)!;
    // what is behind it: the nearest box that paints a colour (the page itself when none does)
    let under: Element = document.documentElement;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (hasUrl(cs)) return; // (a picture right behind it)
      if ((parseColor(cs.backgroundColor)?.a ?? 0) > 0.05) {
        under = p;
        break;
      }
    }
    // (no box paints: the page's own white, not the "no colour" of the page element, which reads as black)
    const painted = parseColor(getComputedStyle(under).backgroundColor);
    const behind = painted && painted.a > 0.05 ? painted : { r: 255, g: 255, b: 255, a: 1 };
    if (!close(mine, behind)) return;
    const r = el.getBoundingClientRect();
    // (a picture under most of it, like the scene under a card; an icon or a logo beside it, partly under it, is not one)
    const area = (x: DOMRect) => Math.max(0, Math.min(x.right, r.right) - Math.max(x.left, r.left)) * Math.max(0, Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top));
    const between = picturesNow().some((x) => x.host !== el && !el.contains(x.host) && (under.contains(x.host) || x.host === under) && area(x.rect) >= r.width * r.height * 0.5);
    if (!between) out.push(el);
  });
  return out;
}

/**
 * Whether a selector names the part it styles by its id: the id is on its last compound (the part itself, not an
 * ancestor: "#toolbar .item" styles every item), and outside any :not(), :is() and the like (Codex review 2026-12-23).
 */
export function namesById(selector: string): boolean {
  // (the last compound, with whatever is inside brackets or parentheses, however deep, left out: it does not name the
  // part; nor anything escaped or quoted)
  let depth = 0;
  let quote = '';
  let last = '';
  const s = selector.trim();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && /[\s>+~]/.test(ch)) last = ''; // (a combinator at the top level starts a new compound)
    else if (depth === 0) last += ch;
  }
  return /#[A-Za-z_][\w-]*/.test(last);
}

/** A selector for a state (pointed at, focused, chosen, open): its background is the state's, and stays. */
const STATEFUL = /:(hover|focus|focus-visible|focus-within|active|checked|target|visited|open)\b|\[(aria-(selected|pressed|expanded|checked|current)|open|selected|checked)\b/i;

/**
 * For a new theme, once (owner, 2026-12-23: "a revert to the previous clear state", never a forced clear): the selectors
 * of the theme's own rules (as its CSS writes them) whose background is taken out, so the parts of sameColourParts have
 * the site's own background again. Only rules for a resting look (not pointed at, focused, chosen or open: the site's
 * and the theme's looks for those stay), and only those that paint nothing but such parts: a rule that also paints a
 * part that needs its colour is left as it is.
 */
export function backgroundsToRevert(designCss: string): { selector: string; place: string }[] {
  const parts = new Set(sameColourParts());
  if (!parts.size) return [];
  // (only rules that apply now were measured: one under an @media or @supports that does not apply now is left as it
  // is, and so is one under any other at-rule; Codex review 2026-12-23)
  const applies = (at: AtRule) => (at.name === 'media' ? matchMedia(at.prelude).matches : at.name === 'supports' ? CSS.supports(at.prelude) : at.name === 'layer');
  const out = new Map<string, { selector: string; place: string }>();
  for (const r of backgroundRules(designCss)) {
    if (STATEFUL.test(r.selector) || !r.at.every(applies)) continue;
    let found: Element[];
    try {
      found = Array.from(document.querySelectorAll(r.selector));
    } catch {
      continue; // (a ::before and the like: no element of its own)
    }
    // (only a selector naming one part by its id: one for a class or a tag would also find parts not on the page now, on
    // other pages or added later, that may need the colour; Codex review 2026-12-23)
    if (namesById(r.selector) && found.length === 1 && parts.has(found[0])) out.set(`${r.place}|${r.selector}`, { selector: r.selector, place: r.place });
  }
  return [...out.values()].slice(0, 40);
}

/** The site's see-through boxes over the page that only inherit a colour (the fix on page load, and the saved rule). */
function toClear(): Element[] {
  const own = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  return swapQuietly(
    () => own && (own.disabled = true),
    () => coveringBoxes().filter((c) => !c.targeted).map((c) => c.el),
    () => own && (own.disabled = false),
  );
}

// (the colour only: a picture of the site's own, there now or added later, is never hidden by it; Codex review 2026-12-23)
const CLEAR = 'background-color: transparent !important;';

/** Makes the boxes no rule of the design paints see-through again; those no longer found are let go. How many now. */
export function keepSeeThrough(): number {
  const keep = new Set(toClear());
  for (const el of Array.from(document.querySelectorAll(`[${MARK}]`))) if (!keep.has(el)) el.removeAttribute(MARK);
  for (const el of keep) el.setAttribute(MARK, '');
  let style = document.getElementById(STYLE_ID);
  if (keep.size && !style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.setAttribute('data-ww', '');
    style.textContent = `[${MARK}]{background-color:transparent!important}`;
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
 * For a new theme, once, when its first turn ends (2026-12-23: worked out on every page load, the box showed for a
 * moment first): the rule that keeps the site's see-through boxes over the page see-through, saved with the theme. It
 * has no weight of its own (:where), so any rule that paints such a box on purpose wins over it. With it, which of the
 * theme's own rules lose their background (backgroundsToRevert). Only selectors anchored on an id are saved: one unique
 * now only by a tag or a class could find other parts later (Codex review 2026-12-23); the fix on page load keeps the
 * rest see-through, for every theme.
 */
export function seeThroughFix(designCss: string): { rule: string; revert: { selector: string; place: string }[] } {
  // (only a box with an id of its own: a selector by position under an ancestor could find another part after the site
  // changes; Codex review 2026-12-23. The fix on page load keeps the others see-through)
  const over = toClear().map(selectorFor).filter(namesById).slice(0, 12);
  return { rule: over.length ? `/* the site's see-through boxes over the page, kept see-through */\n:where(${over.join(', ')}) { ${CLEAR} }` : '', revert: backgroundsToRevert(designCss) };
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
