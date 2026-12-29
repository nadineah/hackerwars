import { fixColor, over, parseColor, ratio, targetFor, toHex, type Fix, type Rgba } from '../shared/contrast';
import type { ContrastReviewTarget } from '../shared/types';
import { isProtectedMedia, mediaRepairExclusion } from './media';
import { addContrastGroup, canLearnContrastGroup, clearContrastGroups, contrastTemplate, discardDetachedContrastExceptions, INDIVIDUAL_CONTRAST, NOT_HAND_COLOUR, samePaint, setIndividualContrast, sharedCorrection } from './contrast-groups';
import { HAND_COLOUR_ATTR } from '../shared/edits';
import { showsWords, unseenCopyOf } from './doubled';
import { withoutDesign } from './designOff';

/**
 * Makes text readable after a design is applied, with no AI. For every piece of visible text it works out the colour that
 * is really behind it, and if the contrast is too low it nudges the text colour the way it already leans (darker text
 * darker, lighter text lighter) until it passes. Elements with the same correction share one CSS rule. Changing
 * a correction moves only that element to a different rule, and "clear" puts everything back.
 * Icons too: a single-colour SVG icon is measured the same way against what is behind it (to 3:1, as for graphics),
 * and its drawn parts are nudged the same way.
 */

const ATTR = 'data-ww-fix';
const STYLE_ID = 'ww-contrast-style';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'IFRAME', 'OBJECT', 'EMBED', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'HEAD', 'TITLE', 'MATH']);
const CONTROLS = 'input:not([type]),input[type=text],input[type=search],input[type=email],input[type=password],input[type=url],input[type=tel],input[type=number],input[type=button],input[type=submit],input[type=reset],textarea,select';
/** Our own overlays: never judged, as text or as icons. */
const OVERLAYS = '[data-ww-preview],[data-ww-snip],ww-editor';
/**
 * Hidden from screen readers. Most of it is seen all the same: a caption beside its spoken label, an icon font's
 * glyph, the whole page behind an open dialog. Some is a copy the site keeps from the eye too, in the colour of what
 * is behind it, and a correction would make that copy show. So such text is corrected only when the site itself shows
 * its words (siteShows). Until 2026-12-27 none of it was judged: the caption of Google Docs' word count chip stayed
 * dark on a dark design.
 */
const HIDDEN_FROM_READERS = '[aria-hidden="true"]';
const MAX_ELEMENTS = 6000;
const CHUNK = 350;
const MAX_CACHED_PAIRS = 512;

export interface ContrastFailure {
  selector: string;
  text: string;
  ratio: number;
  color: string;
  background: string;
  suggested: string;
  reached: boolean;
}
export interface ContrastReport {
  checked: number;
  failing: number;
  fixed: number;
  /** Text it could not judge (image or gradient behind it). */
  unknown: number;
  failures: ContrastFailure[];
}

let current: ContrastReport = { checked: 0, failing: 0, fixed: 0, unknown: 0, failures: [] };
let scanQueue: Promise<unknown> = Promise.resolve();
let clearVersion = 0;
type ReviewCandidate = { kind: ContrastReviewTarget['kind']; source?: Element; placeholder: boolean };
const appliedFixes = new Map<Element, string>();
const palette = new Map<string, number>();
const installedRules = new Set<string>();
let contrastStyle: HTMLStyleElement | null = null;
let contrastSheet: CSSStyleSheet | null = null;
const reviewCandidates = new Map<Element, ReviewCandidate>();
const colourFixes = new Map<string, Fix | null>();
let unknownCount = 0;
/** Converts colour spaces the parser does not read (oklch, color(), ...) by letting the browser do it. */
let canvasCtx: CanvasRenderingContext2D | null | undefined;
function viaCanvas(css: string): Rgba | null {
  if (canvasCtx === undefined) canvasCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!canvasCtx) return null;
  try {
    canvasCtx.clearRect(0, 0, 1, 1);
    canvasCtx.fillStyle = '#000';
    canvasCtx.fillStyle = css;
    canvasCtx.fillRect(0, 0, 1, 1);
    const d = canvasCtx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  } catch {
    return null;
  }
}
const colorOf = (css: string): Rgba | null => css ? parseColor(css) ?? viaCanvas(css) : null;

export const getContrastStats = () => ({ fixed: current.fixed, checked: current.checked, unknown: current.unknown });
/** The last full report (what was checked, fixed, and still fails), for the AI's page checks. */
export const getContrastReport = (): ContrastReport => current;

function selectorOf(el: Element): string {
  if (el === document.body) return 'body';
  const parts: string[] = [];
  let n: Element | null = el;
  for (let i = 0; n && n !== document.body && i < 3; i++, n = n.parentElement) {
    let p = n.tagName.toLowerCase();
    if (n.id && n.id.length < 40 && /^[\w-]+$/.test(n.id)) {
      parts.unshift(`${p}#${n.id}`);
      break;
    }
    const cls = Array.from(n.classList).filter((c) => /^[\w-]{1,30}$/.test(c)).slice(0, 2);
    if (cls.length) p += '.' + cls.join('.');
    parts.unshift(p);
  }
  return parts.join(' > ');
}

type Surface = { style: CSSStyleDeclaration; colour: Rgba | null; image: boolean; opacity: number };
const opacityOf = (style: CSSStyleDeclaration): number => Number(style.opacity || 1);

/**
 * A gradient that is nearly one colour all over (a themed page's "deep green to slightly deeper green", a card's soft
 * sheen), as that colour: text over it can be judged like text over a plain colour, and made readable. Null for a
 * picture, for a gradient that runs from light to dark (no one answer for the text on it), and for one that fades out.
 */
export function evenGradient(image: string): Rgba | null {
  if (!/gradient\(/.test(image) || /url\(|image-set\(|element\(|cross-fade\(|paint\(/.test(image)) return null;
  const stops = (image.match(/rgba?\([^)]*\)/g) ?? []).map((c) => parseColor(c)).filter((c): c is Rgba => !!c);
  if (stops.length < 2 || stops.length > 12) return null;
  const alphas = stops.map((s) => s.a);
  if (Math.max(...alphas) - Math.min(...alphas) > 0.25) return null;
  // (the two stops furthest apart in lightness, as the eye would see them on white and on black)
  for (const ground of [{ r: 255, g: 255, b: 255, a: 1 }, { r: 0, g: 0, b: 0, a: 1 }]) {
    const shown = stops.map((s) => over(s, ground));
    for (const a of shown) for (const b of shown) if (ratio(a, b) > 1.5) return null;
  }
  const n = stops.length;
  return { r: stops.reduce((t, s) => t + s.r, 0) / n, g: stops.reduce((t, s) => t + s.g, 0) / n, b: stops.reduce((t, s) => t + s.b, 0) / n, a: stops.reduce((t, s) => t + s.a, 0) / n };
}

/** One see-through colour over another, as one colour (neither need be solid). */
function layered(top: Rgba, under: Rgba): Rgba {
  const weight = under.a * (1 - top.a);
  const a = top.a + weight;
  return a <= 0 ? top : { r: (top.r * top.a + under.r * weight) / a, g: (top.g * top.a + under.g * weight) / a, b: (top.b * top.a + under.b * weight) / a, a };
}

function surfaceOf(el: Element, cache: Map<Element, Surface>): Surface {
  const cached = cache.get(el);
  if (cached) return cached;
  const style = getComputedStyle(el);
  const own = colorOf(style.backgroundColor);
  const has = !!style.backgroundImage && style.backgroundImage !== 'none';
  // (an even gradient lies over the element's own colour, as one colour)
  const even = has ? evenGradient(style.backgroundImage) : null;
  const colour = even ? (own && own.a > 0 ? layered(even, own) : even) : own;
  const surface = {
    style,
    colour,
    image: has && !even,
    opacity: opacityOf(style),
  };
  cache.set(el, surface);
  return surface;
}

type Backdrop = { bg: Rgba | null; opacity: number; source?: Element; backing?: Element };

/**
 * What is painted behind an element: what it is inside of, and layers that only lie behind it (a site's black player
 * area under a see-through panel). Those are looked for only where they can show: on screen, with nothing solid of the
 * element's own close behind it.
 */
function backdrop(el: Element, cache: Map<Element, Surface>): Backdrop {
  const inside = composite(el, cache);
  if (inside.backing && !fillsWindow(inside.backing)) return inside;
  const layers = layersBehind(el);
  return layers.some((n) => !n.contains(el)) ? composite(el, cache, layers) : inside;
}

function fillsWindow(el: Element): boolean {
  if (el === document.body || el === document.documentElement) return true;
  const r = el.getBoundingClientRect();
  return r.width * r.height >= window.innerWidth * window.innerHeight * 0.4;
}

/** The elements under the middle of this one, front to back (empty off screen). */
function layersBehind(el: Element): Element[] {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (!document.elementsFromPoint || x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return [];
  const stack = document.elementsFromPoint(x, y);
  // what is in front of it (or only might be) does not count
  const own = stack.findIndex((n) => n.contains(el));
  return own < 0 ? [] : stack.slice(own).filter((n) => (n === el || !el.contains(n)) && !n.closest(OVERLAYS));
}

const PICTURES = 'img,video,canvas,iframe,picture,object,embed';

/** Composites each background and its contents as a group before applying its opacity. */
function composite(el: Element, cache: Map<Element, Surface>, layers: readonly Element[] = []): Backdrop {
  let bg: Rgba = { r: 0, g: 0, b: 0, a: 0 };
  let unknown = false;
  let opacity = 1;
  let source: Element | undefined;
  let backing: Element | undefined;
  const paint = (under: Rgba | null, image: boolean): void => {
    if (image && bg.a < 1) unknown = true;
    if (unknown || !under || bg.a >= 1) return;
    const underWeight = under.a * (1 - bg.a);
    const alpha = bg.a + underWeight;
    if (alpha <= 0) return;
    bg = {
      r: (bg.r * bg.a + under.r * underWeight) / alpha,
      g: (bg.g * bg.a + under.g * underWeight) / alpha,
      b: (bg.b * bg.a + under.b * underWeight) / alpha,
      a: alpha,
    };
  };
  let next = 0;
  for (let node: Element | null = el; node; node = node.parentElement) {
    // layers in front of this one that the element is not inside of
    const at = layers.indexOf(node);
    for (; next < at; next++) {
      const layer = layers[next];
      if (layer.contains(el)) continue;
      const s = surfaceOf(layer, cache);
      paint(s.colour && { ...s.colour, a: s.colour.a * s.opacity }, (s.image || layer.matches(PICTURES)) && s.opacity > 0);
    }
    const surface = surfaceOf(node, cache);
    if (surface.opacity < 1) {
      opacity *= surface.opacity;
      source ??= node;
    }
    if (!unknown && bg.a === 0 && !surface.image && surface.colour?.a === 1) backing = node;
    paint(surface.colour, surface.image);
    bg.a *= surface.opacity;
  }
  return { bg: unknown ? null : over(bg, { r: 255, g: 255, b: 255, a: 1 }), opacity, source, backing };
}

function isVisible(el: Element, cs: CSSStyleDeclaration): boolean {
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || Number(cs.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width >= 2 && r.height >= 2;
}

/** A field whose own words the site keeps unseen on purpose (they show in a label under it): never "too faint". */
const keptUnseen = (control: Element): boolean => {
  try {
    return !!unseenCopyOf(control);
  } catch {
    return false;
  }
};

function collectText(root: Element, out: Set<Element>, limit: number): void {
  if (root.matches(CONTROLS) && !keptUnseen(root)) out.add(root);
  for (const control of root.querySelectorAll(CONTROLS)) {
    if (out.size >= limit) break;
    if (!keptUnseen(control)) out.add(control);
  }
  const tw = document.createTreeWalker(root, window.NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      if (!p || SKIP_TAGS.has(p.tagName) || !n.textContent?.trim()) return window.NodeFilter.FILTER_REJECT;
      return window.NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = tw.nextNode(); n && out.size < limit; n = tw.nextNode()) out.add(n.parentElement as Element);
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The site's own colour for a piece of text. Our fix is on the element only through its marker, so the colour is read
 * while the marker is absent and remembered once it is there: every pass judges the SITE's colour, never our earlier
 * correction. (Judging the correction made text pass, so the fix was dropped, so it failed again: it flip-flopped.)
 */
const siteColour = new WeakMap<Element, { colour: string; placeholder: boolean; gen: number }>();
/** Bumped when the designs change: remembered colours are then read again (see remeasureContrast). */
let generation = 0;
const textColour = (cs: CSSStyleDeclaration) => {
  const fill = cs.getPropertyValue('-webkit-text-fill-color');
  return fill && fill !== 'currentcolor' ? fill : cs.color;
};
function siteColourOf(el: Element, cs: CSSStyleDeclaration, placeholder: boolean, refresh: boolean, ignoreShared: boolean): string {
  const known = siteColour.get(el);
  if (!refresh && known?.gen === generation && known.placeholder === placeholder && el.hasAttribute(ATTR)) return known.colour;
  let colour: string;
  const marker = el.getAttribute(ATTR);
  const hideShared = ignoreShared && !el.hasAttribute(INDIVIDUAL_CONTRAST);
  if (marker !== null || hideShared) {
    // read it without our fix, and put the fix straight back (same task: nothing is painted in between, no flash)
    if (hideShared) el.setAttribute(INDIVIDUAL_CONTRAST, '');
    if (marker !== null) el.removeAttribute(ATTR);
    colour = textColour(getComputedStyle(el, placeholder ? '::placeholder' : null));
    if (marker !== null) el.setAttribute(ATTR, marker);
    if (hideShared) el.removeAttribute(INDIVIDUAL_CONTRAST);
  } else colour = textColour(cs);
  siteColour.set(el, { colour, placeholder, gen: generation });
  return colour;
}

/**
 * The designs changed, so the colours remembered for fixed text may be out of date. They are read again on the next
 * pass while every fix stays on screen until then (removing them first made that text flash).
 */
export function remeasureContrast(): void {
  generation++;
  rememberedFixes.clear();
  clearVersion++;
  clearContrastGroups();
  reviewCandidates.clear();
  unknownCount = 0;
}

type Verdict =
  | { kind: 'skip' | 'ok' | 'hidden' }
  | { kind: 'unknown'; placeholder: boolean }
  | { kind: 'fail'; ratio: number; fg: Rgba; bg: Rgba; fix: Fix; placeholder: boolean; source?: Element; backing?: Element; target: number };
type FailedContrast = Extract<Verdict, { kind: 'fail' }>;
const groupObservations = new WeakMap<Element, { version: number; selector: string; verdict: FailedContrast }>();

/** Share the expensive colour calculation, while always measuring each element's current styles. */
function fixForPair(fg: Rgba, bg: Rgba, target: number, opacity: number): Fix | null {
  const key = `${fg.r},${fg.g},${fg.b},${fg.a}|${bg.r},${bg.g},${bg.b}|${target}|${opacity}`;
  const cached = colourFixes.get(key);
  if (cached !== undefined) return cached;
  const fix = fixColor(fg, bg, target, opacity);
  if (colourFixes.size >= MAX_CACHED_PAIRS) {
    const oldest = colourFixes.keys().next().value;
    if (oldest !== undefined) colourFixes.delete(oldest);
  }
  colourFixes.set(key, fix);
  return fix;
}

/** Is this text readable on what is behind it, and if not, what colour fixes it? */
function judge(el: Element, cache: Map<Element, Surface>, refresh: boolean, individual: Map<Element, boolean>): Verdict {
  if (el.closest(OVERLAYS) || isProtectedMedia(el)) return { kind: 'skip' };
  // a colour set by hand is the user's choice: readability corrections are only for Claude's changes
  if (el.closest(`[${HAND_COLOUR_ATTR}]`)) return { kind: 'skip' };
  const { style: cs } = surfaceOf(el, cache);
  // hidden right now (a closed dropdown): judged when it shows; its fix stays meanwhile, so it never flashes back
  if (!isVisible(el, cs)) return { kind: 'hidden' };
  // gradient or background-clipped text, and disabled controls, are left as they are
  if (cs.webkitBackgroundClip === 'text' || (cs as unknown as { backgroundClip: string }).backgroundClip === 'text') return { kind: 'skip' };
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return { kind: 'skip' };
  const placeholder = el.matches(':placeholder-shown');
  const text = placeholder ? getComputedStyle(el, '::placeholder') : cs;
  const { bg, opacity, source, backing } = backdrop(el, cache);
  const effectiveOpacity = opacity * (placeholder ? opacityOf(text) : 1);
  const target = targetFor(parseFloat(text.fontSize || cs.fontSize) || 16, Number(text.fontWeight || cs.fontWeight) || 400);
  const shared = sharedCorrection(el);
  if (shared) {
    const fits = !placeholder && !!bg && effectiveOpacity === 1 && samePaint(bg, shared.background) && ratio(shared.colour, bg) >= target;
    individual.set(el, !fits);
    if (fits && bg) {
      const effective = colorOf(textColour(text));
      if (el.hasAttribute(INDIVIDUAL_CONTRAST) || (effective && ratio(over(effective, bg), bg) >= target)) return { kind: 'ok' };
    }
  } else if (el.hasAttribute(INDIVIDUAL_CONTRAST)) individual.set(el, false);
  const fg = colorOf(siteColourOf(el, text, placeholder, refresh, !!shared));
  if (!fg || fg.a === 0) return { kind: 'skip' };
  if (effectiveOpacity === 0) return { kind: 'skip' };
  if (!bg) return { kind: 'unknown', placeholder };
  const rendered = over({ ...fg, a: fg.a * effectiveOpacity }, bg);
  const measured = ratio(rendered, bg);
  if (measured >= target) return { kind: 'ok' };
  const fix = fixForPair(fg, bg, target, effectiveOpacity);
  return fix
    ? { kind: 'fail', ratio: measured, fg: rendered, bg, fix, placeholder, target, backing: effectiveOpacity === 1 && !placeholder ? backing : undefined, source: source ?? (effectiveOpacity < 1 ? el : undefined) }
    : { kind: 'ok' };
}

/** Icons: graphics need 3:1 against what is behind them (WCAG 1.4.11). */
const ICON_TARGET = 3;
const SHAPES = 'path,circle,rect,ellipse,polygon,polyline,line,text';
/** `im`: an icon cut out of a flat colour by a mask; its paint is its background colour. `ip`: an icon that is a picture; a filter repaints it. */
type IconPaint = { shape: Element; which: 'if' | 'is' | 'ib' | 'im' | 'ip' };
type IconVerdict = { kind: 'skip' | 'ok' | 'unknown' | 'hidden' } | { kind: 'fail'; ratio: number; fg: Rgba; bg: Rgba; fix: Fix; paints: IconPaint[] };

/** The small SVG icons in a root (not illustrations: those are big or have many parts or pictures in them). */
function collectIcons(root: Element, out: Set<Element>, limit: number): void {
  // a part of an icon that changed (a path swapped in): the icon it is in
  // (an svg inside another counts as part of the outer one)
  const around = root.matches('svg') ? root.parentElement?.closest('svg') ?? null : root.closest('svg');
  if (around) {
    let top: Element = around;
    for (let p = around.parentElement?.closest('svg'); p; p = p.parentElement?.closest('svg')) top = p;
    out.add(top);
    return;
  }
  const all = root.matches('svg') ? [root, ...root.querySelectorAll('svg')] : root.querySelectorAll('svg');
  for (const svg of all) {
    if (out.size >= limit) break;
    if (svg.parentElement?.closest('svg')) continue; // an svg inside an svg: part of the outer one
    out.add(svg);
  }
}

/** Whether an element is drawn as a mask over its background colour (an icon cut out of a flat colour). */
function maskOf(cs: CSSStyleDeclaration): boolean {
  const m = cs.getPropertyValue('mask-image') || cs.getPropertyValue('-webkit-mask-image');
  return !!m && m !== 'none';
}

/**
 * The small icons in a root that are a shape cut out of a flat colour: an element with no text and nothing inside
 * it, drawn as a mask over its background colour (Google Docs draws many of its icons so). Their colour can be read,
 * unlike that of an icon that is a picture.
 */
function collectMaskIcons(root: Element, out: Set<Element>, pictures: Set<Element>, limit: number): void {
  let looked = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (out.size + pictures.size >= limit || looked >= 6000) break;
    if (el.firstElementChild || el.namespaceURI === 'http://www.w3.org/2000/svg' || (el.textContent ?? '').trim()) continue;
    looked++;
    const cs = getComputedStyle(el);
    if (maskOf(cs)) out.add(el);
    else if (pictureUrl(el, cs)) pictures.add(el);
  }
}

// ---- icons that are pictures (an image sheet, an <img>): their colour is in the picture's own pixels

const urlIn = (v: string): string => (/^url\("?([^")]+)"?\)$/.exec((v || '').trim())?.[1] ?? '');
/** The picture an element shows by itself: an <img>, a `content` picture, or one picture as its background. */
function pictureUrl(el: Element, cs: CSSStyleDeclaration): string {
  if (el.tagName === 'IMG') return (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src || '';
  return urlIn(cs.content) || urlIn(cs.backgroundImage);
}

type Picture = { ctx: CanvasRenderingContext2D; w: number; h: number } | null;
const pictureCache = new Map<string, Promise<Picture>>();
/**
 * A picture's own pixels, read once (null: it could not be loaded for reading, or is too large to hold). Only a
 * picture its server lets other pages read comes back: one that does not is left unjudged.
 */
function pictureOf(url: string): Promise<Picture> {
  let got = pictureCache.get(url);
  if (!got) {
    got = new Promise<Picture>((done) => {
      if (pictureCache.size > 40 || !/^(https?:|data:image\/)/.test(url)) return done(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const give = () => {
        try {
          const w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h || w * h > 16_000_000) return done(null);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return done(null);
          ctx.drawImage(img, 0, 0);
          ctx.getImageData(0, 0, 1, 1); // (throws when the picture may not be read)
          done({ ctx, w, h });
        } catch {
          done(null);
        }
      };
      img.onload = give;
      img.onerror = () => done(null);
      img.src = url;
      setTimeout(() => done(null), 4000);
    });
    pictureCache.set(url, got);
  }
  return got;
}

/** The small box a picture icon shows in: itself, or what clips it (an image sheet is far larger than its box). */
function iconBox(el: Element): Element | null {
  const r = el.getBoundingClientRect();
  if (r.width >= 6 && r.height >= 6 && r.width <= 48 && r.height <= 48) return el;
  const p = el.parentElement;
  if (!p) return null;
  const pr = p.getBoundingClientRect();
  if (pr.width < 6 || pr.height < 6 || pr.width > 48 || pr.height > 48) return null;
  const o = getComputedStyle(p).overflow;
  return /hidden|clip/.test(o) ? p : null;
}

/**
 * Is this picture icon readable on what is behind it? Judged when the part of the picture that shows is one colour
 * (a glyph of an image sheet; a photo or a logo of several colours is left as it is), and nobody put a filter on it
 * already (a theme that did so chose its look on purpose). The fix is a filter that repaints the glyph in a grey
 * that stands out.
 */
async function judgePictureIcon(el: Element, cache: Map<Element, Surface>): Promise<IconVerdict> {
  if (el.closest(OVERLAYS) || isProtectedMedia(el) || el.closest(`[${HAND_COLOUR_ATTR}]`)) return { kind: 'skip' };
  const box = iconBox(el);
  if (!box) return { kind: 'skip' };
  // read without our fix (taken off and put straight back: nothing is painted in between)
  const mark = el.getAttribute(ATTR);
  if (mark !== null) el.removeAttribute(ATTR);
  let url = '';
  let own = 1;
  try {
    const cs = getComputedStyle(el);
    if (!isVisible(el, cs)) return { kind: 'hidden' };
    url = pictureUrl(el, cs);
    own = Number(cs.opacity || 1);
    // (a filter on it or around it, up to its box: someone painted it on purpose)
    for (let n: Element | null = el; n; n = n === box ? null : n.parentElement) if (getComputedStyle(n).filter !== 'none') return { kind: 'skip' };
  } finally {
    if (mark !== null) el.setAttribute(ATTR, mark);
  }
  if (!url) return { kind: 'skip' };
  const pic = await pictureOf(url);
  if (!pic || !el.isConnected) return { kind: 'skip' };
  const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (!r.width || !r.height) return { kind: 'skip' };
  // the part of the picture that shows in the box, in the picture's own pixels
  const kx = pic.w / r.width, ky = pic.h / r.height;
  const x = Math.max(0, Math.round((Math.max(r.left, b.left) - r.left) * kx)), y = Math.max(0, Math.round((Math.max(r.top, b.top) - r.top) * ky));
  const w = Math.min(pic.w - x, Math.round((Math.min(r.right, b.right) - Math.max(r.left, b.left)) * kx)), h = Math.min(pic.h - y, Math.round((Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top)) * ky));
  if (w < 4 || h < 4 || w * h > 40_000) return { kind: 'skip' };
  let data: Uint8ClampedArray;
  try {
    data = pic.ctx.getImageData(x, y, w, h).data;
  } catch {
    return { kind: 'skip' };
  }
  let n = 0, R = 0, G = 0, B = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 110) continue;
    n++;
    R += data[i];
    G += data[i + 1];
    B += data[i + 2];
  }
  if (n < Math.max(6, (w * h) / 60)) return { kind: 'skip' }; // (hardly anything drawn there)
  const colour: Rgba = { r: R / n, g: G / n, b: B / n, a: 1 };
  // one colour only: how far its drawn pixels stray from their mean
  let off = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 110) off += Math.abs(data[i] - colour.r) + Math.abs(data[i + 1] - colour.g) + Math.abs(data[i + 2] - colour.b);
  if (off / n > 60) return { kind: 'skip' };
  const { bg, opacity: around } = backdrop(box === el ? (el.parentElement ?? el) : box, cache);
  const opacity = around * own;
  if (opacity === 0) return { kind: 'skip' };
  if (!bg) return { kind: 'unknown' };
  const rendered = over({ ...colour, a: opacity }, bg);
  const measured = ratio(rendered, bg);
  if (measured >= ICON_TARGET) return { kind: 'ok' };
  // (the repainting aims higher than the pass mark: thin strokes in a grey at exactly 3:1 still read dim)
  const fix = fixForPair(colour, bg, 4.5, opacity);
  if (!fix) return { kind: 'ok' };
  // (a filter can only repaint it in a grey: the grey as light as the colour that would do)
  const grey = Math.round(0.2126 * fix.color.r + 0.7152 * fix.color.g + 0.0722 * fix.color.b);
  return { kind: 'fail', ratio: measured, fg: rendered, bg, fix: { ...fix, color: { r: grey, g: grey, b: grey, a: 1 } }, paints: [{ shape: el, which: 'ip' }] };
}

/** Is this masked icon readable on what is behind it? Judged as a drawn icon is: its one colour against its ground. */
function judgeMaskIcon(el: Element, cache: Map<Element, Surface>): IconVerdict {
  if (el.closest(OVERLAYS) || isProtectedMedia(el) || el.closest(`[${HAND_COLOUR_ATTR}]`)) return { kind: 'skip' };
  const parent = el.parentElement;
  if (!parent) return { kind: 'skip' };
  // read without our fix (taken off and put straight back: nothing is painted in between)
  const mark = el.getAttribute(ATTR);
  if (mark !== null) el.removeAttribute(ATTR);
  let colour: Rgba | null = null;
  let own = 1;
  try {
    const cs = getComputedStyle(el);
    if (!maskOf(cs)) return { kind: 'skip' };
    if (!isVisible(el, cs)) return { kind: 'hidden' };
    // (the mask's own box: an image sheet behind a mask is far larger than what shows, so the size is not asked for)
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return { kind: 'skip' }; // a picture or gradient under the mask
    colour = colorOf(cs.backgroundColor);
    own = Number(cs.opacity || 1);
  } finally {
    if (mark !== null) el.setAttribute(ATTR, mark);
  }
  if (!colour || colour.a === 0) return { kind: 'skip' };
  // (what is behind it is its parent's ground: its own background is the icon itself)
  const { bg, opacity: around } = backdrop(parent, cache);
  const opacity = around * own;
  if (opacity === 0) return { kind: 'skip' };
  if (!bg) return { kind: 'unknown' };
  const rendered = over({ ...colour, a: colour.a * opacity }, bg);
  const measured = ratio(rendered, bg);
  if (measured >= ICON_TARGET) return { kind: 'ok' };
  const fix = fixForPair(colour, bg, ICON_TARGET, opacity);
  return fix ? { kind: 'fail', ratio: measured, fg: rendered, bg, fix, paints: [{ shape: el, which: 'im' }] } : { kind: 'ok' };
}

/**
 * Is this icon readable on what is behind it, and if not, what colour fixes it? Only a single-colour icon is judged
 * (a multicolour logo or a gradient is left as it is). Its colour is read without our fix on it, as for text.
 */
function judgeIcon(svg: Element, cache: Map<Element, Surface>): IconVerdict {
  if (svg.closest(OVERLAYS) || isProtectedMedia(svg) || svg.closest(`[${HAND_COLOUR_ATTR}]`)) return { kind: 'skip' };
  const { style: cs } = surfaceOf(svg, cache);
  if (!isVisible(svg, cs)) return { kind: 'hidden' };
  const r = svg.getBoundingClientRect();
  if (r.width > 96 || r.height > 96 || r.width < 6 || r.height < 6) return { kind: 'skip' };
  if (svg.querySelector('image,foreignObject')) return { kind: 'skip' };
  const shapes = [...svg.querySelectorAll(SHAPES)];
  if (!shapes.length || shapes.length > 40) return { kind: 'skip' };
  // read without our fix (taken off and put straight back: nothing is painted in between)
  const marked = shapes.filter((n) => n.hasAttribute(ATTR)).map((n) => [n, n.getAttribute(ATTR)!] as const);
  for (const [n] of marked) n.removeAttribute(ATTR);
  const paints: IconPaint[] = [];
  let colour: Rgba | null = null;
  /** How see-through its paint is drawn (the shape's opacity, and its fill or outline opacity). */
  let paintOpacity = 1;
  let mixed = false;
  try {
    for (const shape of shapes) {
      const ss = getComputedStyle(shape);
      if (ss.display === 'none' || ss.visibility === 'hidden' || Number(ss.opacity) === 0) continue;
      const fill = ss.fill && ss.fill !== 'none' && Number(ss.fillOpacity || 1) > 0 ? ss.fill : '';
      const stroke = ss.stroke && ss.stroke !== 'none' && (parseFloat(ss.strokeWidth) || 0) > 0 && Number(ss.strokeOpacity || 1) > 0 ? ss.stroke : '';
      // the shape's own opacity, and that of every group between it and the icon
      let shapeOpacity = Number(ss.opacity || 1);
      for (let g = shape.parentElement; g && g !== svg; g = g.parentElement) shapeOpacity *= Number(getComputedStyle(g).opacity || 1);
      for (const [paint, own] of [[fill, Number(ss.fillOpacity || 1)], [stroke, Number(ss.strokeOpacity || 1)]] as const) {
        if (!paint) continue;
        if (/url\(/.test(paint)) return { kind: 'skip' }; // a gradient or pattern
        const c = colorOf(paint);
        if (!c || c.a === 0) continue;
        const o = shapeOpacity * own;
        // the same colour drawn more or less see-through is a different paint: not one single-colour icon
        if (colour && (!samePaint(c, colour) || Math.abs(c.a - colour.a) > 0.05 || Math.abs(o - paintOpacity) > 0.05)) mixed = true;
        if (!colour) {
          colour = c;
          paintOpacity = o;
        }
      }
      if (fill && stroke) paints.push({ shape, which: 'ib' });
      else if (fill) paints.push({ shape, which: 'if' });
      else if (stroke) paints.push({ shape, which: 'is' });
      if (mixed) return { kind: 'skip' }; // several colours: a logo or illustration, drawn that way on purpose
    }
  } finally {
    for (const [n, m] of marked) n.setAttribute(ATTR, m);
  }
  if (!colour || !paints.length) return { kind: 'skip' };
  const { bg, opacity: around } = backdrop(svg, cache);
  const opacity = around * paintOpacity;
  if (opacity === 0) return { kind: 'skip' };
  if (!bg) return { kind: 'unknown' };
  const rendered = over({ ...colour, a: colour.a * opacity }, bg);
  const measured = ratio(rendered, bg);
  if (measured >= ICON_TARGET) return { kind: 'ok' };
  const fix = fixForPair(colour, bg, ICON_TARGET, opacity);
  return fix ? { kind: 'fail', ratio: measured, fg: rendered, bg, fix, paints } : { kind: 'ok' };
}

/** For text hidden from screen readers: whether the site itself shows its words (the site's own look does not change). */
const siteShows = new WeakMap<Element, boolean>();
/** Measured for all of them at once, with the design switched off for that moment. */
function learnWhatTheSiteShows(els: Element[]): void {
  const fresh = els.filter((el) => !siteShows.has(el));
  if (!fresh.length) return;
  const shows = withoutDesign(() => fresh.map(showsWords));
  fresh.forEach((el, i) => siteShows.set(el, shows[i]));
}

type ScanOptions = { apply: boolean; maxFailures?: number; roots?: readonly Element[]; removed?: boolean; canRun?: () => boolean };

/** Checks either the whole page or only changed roots. Report-only runs leave the installed fixes alone. */
export function runContrast(opts: ScanOptions): Promise<ContrastReport> {
  const version = clearVersion;
  const scan = scanQueue.then(() => inspectContrast(opts, version));
  scanQueue = scan.catch(() => undefined);
  return scan;
}

async function inspectContrast(opts: ScanOptions, version: number): Promise<ContrastReport> {
  const cache = new Map<Element, Surface>();
  const report: ContrastReport = { checked: 0, failing: 0, fixed: 0, unknown: 0, failures: [] };
  const fixes = new Map<Element, string>();
  const candidates = new Map<Element, ReviewCandidate>();
  const individual = new Map<Element, boolean>();
  const groupSeeds = new Map<string, { el: Element; verdict: FailedContrast; distinct: boolean }>();
  let groupProbes = 0;
  const nodes = new Set<Element>();
  const canRun = () => (!opts.apply || version === clearVersion) && (opts.canRun?.() ?? true);
  if (!canRun()) return report;
  const roots = opts.roots ?? [document.body ?? document.documentElement];
  for (const root of roots) {
    if (!root.isConnected || root.closest(OVERLAYS)) continue;
    collectText(root, nodes, MAX_ELEMENTS);
    if (nodes.size >= MAX_ELEMENTS) break;
  }
  const icons = new Set<Element>();
  for (const root of roots) {
    if (!root.isConnected || root.closest(OVERLAYS)) continue;
    collectIcons(root, icons, 1500);
  }
  /** Icons cut out of a flat colour by a mask (judged like the drawn ones, their background colour being their paint). */
  const maskIcons = new Set<Element>();
  /** Icons that are pictures (judged by the picture's own pixels; the fix is a filter). */
  const pictureIcons = new Set<Element>();
  for (const root of roots) {
    if (!root.isConnected || root.closest(OVERLAYS)) continue;
    collectMaskIcons(root, maskIcons, pictureIcons, 900);
  }
  /** Every drawn part of the icons judged here (their fixes are reconsidered with them). */
  const iconParts = new Set<Element>();
  const parents = [...nodes];
  for (let i = 0; i < parents.length; i += CHUNK) {
    const chunk = parents.slice(i, i + CHUNK).map((el) => ({ el, v: judge(el, cache, !!opts.roots, individual), veiled: false }));
    // (text hidden from screen readers that would be corrected or asked about: only what the site itself shows)
    for (const c of chunk) c.veiled = (c.v.kind === 'fail' || c.v.kind === 'unknown') && !!c.el.closest(HIDDEN_FROM_READERS);
    learnWhatTheSiteShows(chunk.filter((c) => c.veiled).map((c) => c.el));
    for (const { el, v: judged, veiled } of chunk) {
      const v: Verdict = veiled && !siteShows.get(el) ? { kind: 'skip' } : judged;
      if (opts.apply) groupObservations.delete(el);
      if (v.kind === 'hidden') {
        const prev = appliedFixes.get(el);
        if (opts.apply && prev) fixes.set(el, prev);
        continue;
      }
      if (v.kind === 'skip') continue;
      report.checked++;
      if (v.kind === 'unknown') {
        report.unknown++;
        if (opts.apply) candidates.set(el, { kind: 'background', placeholder: v.placeholder });
      }
      if (v.kind !== 'fail') continue;
      report.failing++;
      if (report.failures.length < (opts.maxFailures ?? 60)) {
        report.failures.push({ selector: selectorOf(el) + (v.placeholder ? '::placeholder' : ''), text: el.matches(CONTROLS) ? '' : (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40), ratio: Math.round(v.ratio * 100) / 100, color: toHex(v.fg), background: toHex(v.bg), suggested: toHex(v.fix.color), reached: v.fix.reached });
      }
      if (opts.apply && v.fix.reached) fixes.set(el, `${v.placeholder ? 'p' : 't'}-${toHex(v.fix.color).slice(1)}`);
      // (a shared rule leaves text hidden from screen readers alone, so such text does not start one)
      if (opts.apply && v.fix.reached && v.backing && !veiled && canLearnContrastGroup() && groupProbes++ < 24) {
        const template = contrastTemplate(el, v.backing);
        if (template) {
          groupObservations.set(el, { version, selector: template.selector, verdict: v });
          if (!groupSeeds.has(template.selector) && !sharedCorrection(el)) groupSeeds.set(template.selector, { el, verdict: v, distinct: template.distinct });
        }
      }
      if (opts.apply && !v.fix.reached && v.source) candidates.set(el, { kind: 'opacity', source: v.source, placeholder: v.placeholder });
    }
    if (i + CHUNK < parents.length) await tick();
    if (!canRun()) return report;
  }
  let n = 0;
  for (const svg of icons) {
    const v = judgeIcon(svg, cache);
    for (const shape of svg.querySelectorAll(SHAPES)) iconParts.add(shape);
    if (v.kind === 'hidden') {
      for (const shape of svg.querySelectorAll(SHAPES)) {
        const prev = appliedFixes.get(shape);
        if (opts.apply && prev) fixes.set(shape, prev);
      }
      continue;
    }
    if (v.kind === 'skip') continue;
    report.checked++;
    if (v.kind === 'unknown') report.unknown++;
    if (v.kind !== 'fail') continue;
    report.failing++;
    if (report.failures.length < (opts.maxFailures ?? 60)) {
      report.failures.push({ selector: selectorOf(svg), text: '(icon)', ratio: Math.round(v.ratio * 100) / 100, color: toHex(v.fg), background: toHex(v.bg), suggested: toHex(v.fix.color), reached: v.fix.reached });
    }
    if (opts.apply && v.fix.reached) for (const p of v.paints) fixes.set(p.shape, `${p.which}-${toHex(v.fix.color).slice(1)}`);
    if (++n % CHUNK === 0) {
      await tick();
      if (!canRun()) return report;
    }
  }
  for (const el of maskIcons) {
    const v = judgeMaskIcon(el, cache);
    iconParts.add(el);
    if (v.kind === 'hidden') {
      const prev = appliedFixes.get(el);
      if (opts.apply && prev) fixes.set(el, prev);
      continue;
    }
    if (v.kind === 'skip') continue;
    report.checked++;
    if (v.kind === 'unknown') report.unknown++;
    if (v.kind !== 'fail') continue;
    report.failing++;
    if (report.failures.length < (opts.maxFailures ?? 60)) {
      report.failures.push({ selector: selectorOf(el), text: '(icon)', ratio: Math.round(v.ratio * 100) / 100, color: toHex(v.fg), background: toHex(v.bg), suggested: toHex(v.fix.color), reached: v.fix.reached });
    }
    if (opts.apply && v.fix.reached) fixes.set(el, `im-${toHex(v.fix.color).slice(1)}`);
    if (++n % CHUNK === 0) {
      await tick();
      if (!canRun()) return report;
    }
  }
  for (const el of pictureIcons) {
    const v = await judgePictureIcon(el, cache);
    if (!canRun()) return report;
    iconParts.add(el);
    if (v.kind === 'hidden') {
      const prev = appliedFixes.get(el);
      if (opts.apply && prev) fixes.set(el, prev);
      continue;
    }
    if (v.kind === 'skip') continue;
    report.checked++;
    if (v.kind === 'unknown') report.unknown++;
    if (v.kind !== 'fail') continue;
    report.failing++;
    if (report.failures.length < (opts.maxFailures ?? 60)) {
      report.failures.push({ selector: selectorOf(el), text: '(picture icon)', ratio: Math.round(v.ratio * 100) / 100, color: toHex(v.fg), background: toHex(v.bg), suggested: toHex(v.fix.color), reached: v.fix.reached });
    }
    if (opts.apply && v.fix.reached) fixes.set(el, `ip-${toHex(v.fix.color).slice(1)}`);
  }
  if (opts.apply) {
    for (const [el, excluded] of individual) if (el.isConnected) setIndividualContrast(el, excluded);
    if (opts.removed) discardDetachedContrastExceptions();
    let groupsAdded = 0;
    let validatedGroups = 0;
    for (const [selector, seed] of groupSeeds) {
      if (!canLearnContrastGroup() || groupsAdded >= 4 || validatedGroups++ >= 6) break;
      if (!seed.el.isConnected || !seed.el.matches(selector)) continue;
      let supporting = false;
      let conflict = false;
      let sampled = 0;
      for (const peer of document.querySelectorAll(selector)) {
        if (peer === seed.el) continue;
        if (++sampled > 3) break;
        const observed = groupObservations.get(peer);
        const v = observed?.version === version && observed.selector === selector ? observed.verdict : judge(peer, cache, false, new Map());
        if (v.kind === 'skip' || v.kind === 'hidden') continue;
        const expected = seed.verdict;
        if (v.kind !== 'fail' || !v.backing || v.target !== expected.target || !samePaint(v.bg, expected.bg) || !samePaint(v.fg, expected.fg)) {
          conflict = true;
          break;
        }
        supporting = true;
      }
      if (!conflict && (supporting || seed.distinct) && addContrastGroup(seed.el, selector, seed.verdict.bg, seed.verdict.fix.color)) groupsAdded++;
    }
    let changed = false;
    const covered = opts.roots ? new Set([...nodes, ...roots, ...iconParts]) : new Set([...appliedFixes.keys(), ...reviewCandidates.keys()]);
    if (opts.removed) {
      for (const el of appliedFixes.keys()) if (!el.isConnected) covered.add(el);
      for (const el of reviewCandidates.keys()) if (!el.isConnected) covered.add(el);
    }
    for (const el of covered) {
      if (reviewCandidates.get(el)?.kind === 'background') unknownCount--;
      reviewCandidates.delete(el);
      const prev = appliedFixes.get(el);
      if (!prev) continue;
      const next = el.isConnected ? fixes.get(el) : undefined;
      if (next === prev) {
        fixes.delete(el);
        if (el.getAttribute(ATTR) !== prev) el.setAttribute(ATTR, prev);
        continue;
      }
      if (!next) el.removeAttribute(ATTR);
      appliedFixes.delete(el);
      countRule(prev, -1);
      changed = true;
    }
    for (const [el, fix] of fixes) {
      if (!el.isConnected) continue;
      remember(el, fix);
      appliedFixes.set(el, fix);
      countRule(fix, 1);
      if (el.getAttribute(ATTR) !== fix) el.setAttribute(ATTR, fix);
      changed = true;
    }
    if (changed || (palette.size && !contrastStyle?.isConnected)) syncPalette();
    for (const [el, candidate] of candidates) {
      if (!el.isConnected || reviewCandidates.size >= MAX_ELEMENTS) continue;
      reviewCandidates.set(el, candidate);
      if (candidate.kind === 'background') unknownCount++;
    }
    report.fixed = appliedFixes.size;
    current = { ...report, checked: opts.roots ? Math.max(current.checked, report.checked) : report.checked, unknown: unknownCount };
  }
  return report;
}

/** Reuses measured candidates, filtering to those on screen for the screenshot review. */
export function getContrastReviewTargets(): ContrastReviewTarget[] {
  const targets = new Map<string, ContrastReviewTarget>();
  for (const [el, candidate] of reviewCandidates) {
    if (!el.isConnected || isProtectedMedia(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) continue;
    const base = selectorOf(el);
    if (!base) continue;
    const selector = base + (candidate.placeholder ? '::placeholder' : '');
    if (targets.has(selector)) continue;
    const source = candidate.source && (candidate.source === el ? selector : selectorOf(candidate.source));
    targets.set(selector, { selector, kind: candidate.kind, ...(source && { source }) });
    if (targets.size >= 16) break;
  }
  return [...targets.values()];
}

function countRule(marker: string, delta: 1 | -1): void {
  const count = (palette.get(marker) ?? 0) + delta;
  if (count > 0) palette.set(marker, count);
  else palette.delete(marker);
}

function removePalette(): void {
  contrastStyle?.remove();
  contrastStyle = contrastSheet = null;
  installedRules.clear();
}

/** Only add or delete CSS rules when the set of in-use colours changes. */
function syncPalette(): void {
  if (!palette.size) {
    removePalette();
    return;
  }
  if (!contrastStyle) {
    contrastStyle = document.createElement('style');
    contrastStyle.id = STYLE_ID;
    contrastStyle.setAttribute('data-ww-contrast', '');
  }
  if (!contrastStyle.isConnected) document.documentElement.append(contrastStyle);
  const sheet = contrastStyle.sheet;
  if (!sheet) return;
  if (sheet !== contrastSheet) {
    contrastSheet = sheet;
    installedRules.clear();
  }
  const previous = [...installedRules];
  for (let i = previous.length - 1; i >= 0; i--) {
    if (palette.has(previous[i])) continue;
    sheet.deleteRule(i);
    installedRules.delete(previous[i]);
  }
  for (const marker of palette.keys()) {
    if (installedRules.has(marker)) continue;
    // Enough specificity to win against normal themed ID rules using !important, and against an element edit (three
    // ids, EDIT_LIFT in shared/edits.ts): a colour the AI gave a part is corrected like any other when it cannot be
    // read. A colour a person chose by hand is never touched (NOT_HAND_COLOUR), whatever the strength here.
    const selector = `[${ATTR}="${marker}"]:is(#ww-contrast-style#ww-contrast-style#ww-contrast-style#ww-contrast-style,[${ATTR}])${NOT_HAND_COLOUR}${mediaRepairExclusion()}`;
    const kind = marker.slice(0, marker.indexOf('-'));
    const colour = '#' + marker.slice(kind.length + 1);
    const pseudo = kind === 'p' ? '::placeholder' : '';
    // an icon's drawn part: its fill, its outline, or both
    const paint = kind === 'if' ? `fill:${colour}!important` : kind === 'is' ? `stroke:${colour}!important` : kind === 'ib' ? `fill:${colour}!important;stroke:${colour}!important` : kind === 'im' ? `background-color:${colour}!important` : kind === 'ip' ? `filter:brightness(0) invert(${(parseInt(colour.slice(1, 3), 16) / 255).toFixed(3)})!important` : `color:${colour}!important;-webkit-text-fill-color:${colour}!important`;
    sheet.insertRule(`${selector}${pseudo}{${paint}}`, sheet.cssRules.length);
    installedRules.add(marker);
  }
}

/**
 * The fixes made, by what the text looks like to the site (its place, classes and words): a dropdown or menu the site
 * builds again each time it opens gets its fix as soon as it is added, before it is drawn, instead of flashing its
 * unreadable colour until the next check (which then confirms it, or takes it off). Forgotten when the designs change.
 */
const rememberedFixes = new Map<string, string>();
const MAX_REMEMBERED = 3000;
/** Its tag and classes and those of the two around it (not ids: a rebuilt menu often gets new ones), and its words. */
const shapeOf = (el: Element): string => {
  const parts: string[] = [];
  for (let n: Element | null = el, i = 0; n && n !== document.body && i < 3; n = n.parentElement, i++) parts.unshift(n.tagName + (n.classList.length ? '.' + [...n.classList].slice(0, 3).join('.') : ''));
  return parts.join('>');
};
const signatureOf = (el: Element): string => `${shapeOf(el)}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
function remember(el: Element, fix: string): void {
  if (!/^[tp]-/.test(fix)) return; // text only (an icon's parts have no words to know them by)
  const key = signatureOf(el);
  rememberedFixes.delete(key);
  rememberedFixes.set(key, fix);
  if (rememberedFixes.size > MAX_REMEMBERED) rememberedFixes.delete(rememberedFixes.keys().next().value!);
}
/** Elements just added to the page: text fixed before (the same text in the same place) gets its fix straight away. */
export function restoreRememberedFixes(added: readonly Element[]): void {
  if (!rememberedFixes.size) return;
  let changed = false;
  let seen = 0;
  for (const root of added) {
    if (!root.isConnected || root.closest(OVERLAYS)) continue;
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (++seen > 2000) break;
      if (el.hasAttribute(ATTR) || SKIP_TAGS.has(el.tagName)) continue;
      let own = false;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent?.trim()) own = true;
      if (!own && !el.matches(CONTROLS)) continue;
      const fix = rememberedFixes.get(signatureOf(el));
      if (!fix) continue;
      el.setAttribute(ATTR, fix);
      const prev = appliedFixes.get(el);
      if (prev) countRule(prev, -1);
      appliedFixes.set(el, fix);
      countRule(fix, 1);
      changed = true;
    }
  }
  if (changed) syncPalette();
}

/** Removes every correction (the page is exactly as the design left it). */
export function clearContrast(): void {
  clearVersion++;
  rememberedFixes.clear();
  clearContrastGroups();
  removePalette();
  for (const el of appliedFixes.keys()) el.removeAttribute(ATTR);
  appliedFixes.clear();
  palette.clear();
  reviewCandidates.clear();
  unknownCount = 0;
  current = { checked: 0, failing: 0, fixed: 0, unknown: 0, failures: [] };
}
