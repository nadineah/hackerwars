import { parseColor } from '../shared/contrast';
import { withoutDesign } from './designOff';

/**
 * How much of the design's background picture can be seen, measured on the page and told to the AI after it saves a
 * design (it easily hides its own picture behind panels). Only information: what to do about it is the AI's call.
 */

const COLS = 12;
const ROWS = 8;
const MEDIA = 'img,video,iframe,canvas,picture,object,embed';

const hasPicture = (cs: CSSStyleDeclaration): boolean => /url\(/.test(cs.backgroundImage);

/** How opaque a gradient is on the whole, 0 to 1: the mean of its colours' alphas (as the browser writes them: rgb() and rgba()). */
function colourAlphas(gradient: string): number {
  const alphas = [...gradient.matchAll(/rgba?\(([^)]*)\)/g)].map((m) => {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length > 3 ? Number(parts[3].replace('%', '')) / (parts[3].endsWith('%') ? 100 : 1) : 1;
  });
  return alphas.length ? alphas.reduce((a, b) => a + b, 0) / alphas.length : 0;
}

/** The elements that can hold the page's picture: the page itself, or a layer as big as the window. */
function holdsPicture(el: Element): boolean {
  const page = el === document.body || el === document.documentElement;
  const r = el.getBoundingClientRect();
  if (!page && (r.width < window.innerWidth * 0.8 || r.height < window.innerHeight * 0.8)) return false;
  return hasPicture(getComputedStyle(el)) || (['::before', '::after'] as const).some((p) => hasPicture(getComputedStyle(el, p)));
}

/** How much an element hides what is behind it, 0 to 1. */
export function covers(el: Element): number {
  const cs = getComputedStyle(el);
  const opacity = Number(cs.opacity || 1);
  if (el.matches(MEDIA) || hasPicture(cs)) return opacity;
  const flat = parseColor(cs.backgroundColor)?.a ?? 0;
  const gradient = /gradient\(/.test(cs.backgroundImage) ? colourAlphas(cs.backgroundImage) : 0;
  return (1 - (1 - flat) * (1 - gradient)) * opacity;
}

const nameOf = (el: Element): string => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + [...el.classList].slice(0, 3).map((c) => `.${c}`).join('');

/** What to tell the AI, or '' when the design has no background picture (or nothing can be seen now). */
export function pictureShows(): string {
  if (document.hidden || ![document.documentElement, document.body, ...document.querySelectorAll('body > *, body > * > *')].some(holdsPicture)) return '';
  let shown = 0;
  let media = 0;
  const hiders = new Map<Element, { points: number; alpha: number }>();
  for (let i = 0; i < COLS * ROWS; i++) {
    const x = ((i % COLS) + 0.5) * (window.innerWidth / COLS);
    const y = (Math.floor(i / COLS) + 0.5) * (window.innerHeight / ROWS);
    let left = 1;
    let byMedia = false;
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === document.body || el === document.documentElement || holdsPicture(el)) break;
      const alpha = covers(el);
      if (alpha < 0.05) continue;
      left *= 1 - alpha;
      if (el.matches(MEDIA)) byMedia = true;
      else if (alpha >= 0.3 && !byMedia) hiders.set(el, { points: (hiders.get(el)?.points ?? 0) + 1, alpha });
      if (left < 0.05) break;
    }
    shown += left;
    if (byMedia) media++;
  }
  const pct = (n: number) => Math.round((n / (COLS * ROWS)) * 100);
  const worst = [...hiders].sort((a, b) => b[1].points - a[1].points).slice(0, 3).filter(([, h]) => pct(h.points) >= 8);
  const by = worst.map(([el, h]) => `${nameOf(el)} (over ${pct(h.points)}% of the window, ${Math.round(h.alpha * 100)}% opaque)`).join(', ');
  return `Measured: about ${pct(shown)}% of the background picture shows in the window now; photos and videos of the site cover ${pct(media)}%.${by ? ` Besides those, it is hidden by ${by}.` : ''}`.slice(0, 700);
}

/** A size given in px ('auto' and the like: null). */
const px = (v: string): number | null => (/^-?[\d.]+px$/.test(v) ? parseFloat(v) : null);

/**
 * Whether a picture lies behind the whole page (owner, 2026-12-23: Themed designs with only a few small accents looked
 * plain and random; those with a painted background behind the page looked much better). A picture counts when it
 * fills most of the window: on the page, on a part that big, or on such a part's ::before / ::after laid over it
 * (its own size, or its insets, decide how big it is).
 */
export function hasBackdrop(): boolean {
  const now = bigPictures();
  if (!now.size) return false;
  // (one the site has itself does not count: Codex review 2026-12-23)
  const site = withoutDesign(bigPictures);
  return [...now].some((k) => !site.has(k));
}

/** The pictures that fill most of the window, each as "element index, layer, picture". */
function bigPictures(): Set<string> {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const big = (w: number, h: number) => w >= W * 0.6 && h >= H * 0.5;
  const out = new Set<string>();
  const all = [document.documentElement, document.body, ...Array.from(document.querySelectorAll('body *')).slice(0, 5000)];
  all.forEach((el, i) => {
    if (el.closest('[data-ww-part]')) return;
    const r = el.getBoundingClientRect();
    const page = el === document.body || el === document.documentElement;
    const own = getComputedStyle(el);
    // (a picture of a part's own is behind the page only when the part holds the page's content, not a picture on top)
    if (hasPicture(own) && (page || (big(r.width, r.height) && el.childElementCount > 0))) out.add(`${i} ${own.backgroundImage}`);
    for (const p of ['::before', '::after'] as const) {
      const cs = getComputedStyle(el, p);
      if (!hasPicture(cs) || cs.display === 'none') continue;
      const box = cs.position === 'fixed' ? { width: W, height: H } : r;
      const w = px(cs.width) ?? (px(cs.left) !== null && px(cs.right) !== null ? box.width - px(cs.left)! - px(cs.right)! : r.width);
      const h = px(cs.height) ?? (px(cs.top) !== null && px(cs.bottom) !== null ? box.height - px(cs.top)! - px(cs.bottom)! : r.height);
      if (big(w, h)) out.add(`${i}${p} ${cs.backgroundImage}`);
    }
  });
  return out;
}
