import { parseColor } from '../shared/contrast';
import { designStyles, matchesOf, nameOf, withoutDesign } from './designOff';

/**
 * The site's own accent colours that still show under the design, with no AI (seen 2026-12-22 on Google Docs: a
 * "Document tabs" pill and the current heading in the outline stayed Google blue in a parchment and sage theme, and a
 * button recoloured on request kept its blue circle inside). A strong colour of the site's (blue links, a brand
 * button) that the design neither changed nor uses itself is named, with where it shows.
 *
 * changed: the selectors of the rules just written. Inside what they style, a site colour left is a fault (the user
 * asked for that part to change); elsewhere it is a note.
 */

type Rgba = NonNullable<ReturnType<typeof parseColor>>;

/**
 * A colour that stands out as a site's own: coloured, not a grey or a near-white (a pale tint counts: Docs' light blue
 * pill is 211, 227, 253, and its blue-grey one 215, 224, 236), seen.
 */
const accent = (c: Rgba | null): c is Rgba => {
  if (!c || c.a <= 0.5) return false;
  const max = Math.max(c.r, c.g, c.b) / 255, min = Math.min(c.r, c.g, c.b) / 255;
  const l = (max + min) / 2;
  const chroma = max - min;
  const saturation = chroma / (1 - Math.abs(2 * l - 1) || 1);
  // (a near-black, like Docs' dark navy icons, reads as ink, not as a colour of the site's)
  return chroma * 255 >= 18 && saturation >= 0.3 && l < 0.97 && l > 0.15;
};
const hue = (c: Rgba): number => {
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b), d = max - min || 1;
  const h = max === c.r ? ((c.g - c.b) / d) % 6 : max === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4;
  return (h * 60 + 360) % 360;
};
const near = (a: Rgba, b: Rgba) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 8;
const rgb = (c: Rgba) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

/** The colours the design itself uses (a site colour it chose to keep is its call). */
function designHues(): number[] {
  const text = designStyles().map((s) => s.textContent ?? '').join('\n');
  const out: number[] = [];
  for (const m of text.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi) ?? []) {
    const c = parseColor(m);
    // (by the same measure as a site's colour: a parchment tint of its own counts, as Wikipedia's beige buttons showed)
    if (c && (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) >= 50 || accent(c))) out.push(hue(c));
  }
  return out;
}

const SKIP = 'img, video, canvas, iframe, picture, object, embed';
const LOGO = '[id*="logo" i], [class*="logo" i], [aria-label*="logo" i]';
const ownText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim());
const isShape = (el: Element) => el instanceof SVGElement;

/** The colours of a part that a person sees: its words, its background, its border, an icon's fill. */
function coloursOf(el: Element): { what: string; c: Rgba | null }[] {
  const cs = getComputedStyle(el);
  const out: { what: string; c: Rgba | null }[] = [{ what: 'background', c: parseColor(cs.backgroundColor) }];
  if (ownText(el)) out.push({ what: 'text', c: parseColor(cs.color) });
  if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') out.push({ what: 'border', c: parseColor(cs.borderTopColor) });
  if (isShape(el) && cs.fill && cs.fill !== 'none') out.push({ what: 'icon', c: parseColor(cs.fill) });
  return out;
}

export function siteColoursLeft(changed: string[] = [], max = 4): string[] {
  if (!designStyles().length) return [];
  const screen = innerWidth * innerHeight;
  const parts = Array.from(document.querySelectorAll('body *'))
    .slice(0, 6000)
    .filter((el) => {
      if (el.matches(SKIP) || el.closest(`${LOGO}, [data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live]`)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width * r.height < screen * 0.05;
    })
    .slice(0, 2500);
  if (!parts.length) return [];
  const was = withoutDesign(() => parts.map(coloursOf));
  const now = parts.map(coloursOf);
  const hues = designHues();
  const kept = (c: Rgba) => hues.some((h) => Math.min(Math.abs(h - hue(c)), 360 - Math.abs(h - hue(c))) < 20);
  const left: { el: Element; what: string; c: Rgba }[] = [];
  parts.forEach((el, i) => {
    for (const [k, w] of was[i].entries()) {
      const n = now[i][k];
      if (!accent(w.c) || !n?.c || !near(w.c, n.c) || kept(w.c)) continue;
      left.push({ el, what: w.what, c: w.c });
    }
  });
  if (!left.length) return [];
  const lines: string[] = [];
  // inside what was just changed: the part asked for kept a colour of the site's
  // (a part asked about: not a decoration (::before), not the page or a large region, whose insides were not the point)
  const targets = changed
    .filter((s) => !/::?(before|after)\b/i.test(s))
    .flatMap((s) => matchesOf(s))
    .filter((t) => {
      if (t === document.documentElement || t === document.body) return false;
      const r = t.getBoundingClientRect();
      return r.width * r.height <= screen * 0.1;
    });
  // (a dark ink, like an icon's own, is the site's detail, not the colour the user asked to change)
  const light = (c: Rgba) => (Math.max(c.r, c.g, c.b) + Math.min(c.r, c.g, c.b)) / 510 >= 0.35;
  const inside = targets.length ? left.filter((l) => light(l.c) && targets.some((t) => t === l.el || t.contains(l.el))) : [];
  if (inside.length)
    lines.push(`Still the site's colour inside what you just changed: ${[...new Set(inside.slice(0, max).map((l) => `${nameOf(l.el)} (${l.what} ${rgb(l.c)})`))].join(', ')}. Recolour those parts too (an icon inside may be coloured by its fill, its background-color through a mask, or a span of its own).`);
  // elsewhere: grouped by colour, the most seen first
  const rest = left.filter((l) => !inside.includes(l));
  const groups = new Map<string, typeof rest>();
  for (const l of rest) groups.set(rgb(l.c), [...(groups.get(rgb(l.c)) ?? []), l]);
  const top = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 2);
  if (top.length)
    lines.push(`The site's own colours still show: ${top.map(([c, ls]) => `${c} on ${[...new Set(ls.map((l) => `${nameOf(l.el)} (${l.what})`))].slice(0, max).join(', ')}${ls.length > max ? ` and ${ls.length - max} more` : ''}`).join('; ')}. If they do not belong in the theme, recolour them.`);
  return lines;
}
