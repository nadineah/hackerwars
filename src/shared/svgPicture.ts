/**
 * Pictures Claude draws (docs/spec-claude-box.md): an SVG, cleaned here and stored like any picture.
 * It is only ever shown as a picture (a background image), where an SVG can animate but never run anything or load
 * anything; the cleaner keeps it to shapes, text, paint and animation anyway, so what is stored is only that.
 *
 * Needs a DOM (DOMParser): it runs in the side panel (and the tests), not in the background.
 */

/** Elements a drawn picture may use: shapes, text, paint servers, clipping and masks, filters, CSS and SMIL animation. */
const ALLOWED = new Set(
  [
    'svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use', 'switch',
    'path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath',
    'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
    'filter', 'feGaussianBlur', 'feOffset', 'feBlend', 'feColorMatrix', 'feComposite', 'feFlood', 'feMerge', 'feMergeNode',
    'feMorphology', 'feTurbulence', 'feDisplacementMap', 'feDropShadow', 'feComponentTransfer', 'feFuncR', 'feFuncG', 'feFuncB', 'feFuncA',
    'style', 'animate', 'animateTransform', 'animateMotion', 'set', 'mpath',
  ].map((t) => t.toLowerCase()),
);
/** What draws something (a picture with none of these is dropped). */
const DRAWS = 'path,circle,rect,ellipse,line,polyline,polygon,text,use';
const SMIL = 'animate,animateTransform,animateMotion,set';
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Only references inside the picture itself: url(#id). Anything else (a web address, data, another file) goes, and so
 * does a CSS escape (a backslash), which could spell url( without this check seeing it.
 */
const outsideUrl = (v: string) => /url\(\s*(?!['"]?#)/i.test(v) || /@import|expression\(|javascript:|\\/i.test(v);

/** For people whose system asks for less motion: CSS animation stops (SMIL is handled by the still version). */
const STILL_FOR_REDUCED_MOTION = '@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}';

export interface CleanSvg {
  /** The picture as it is shown. */
  svg: string;
  /** The same without SMIL animation, for reduced motion; absent when it has none. */
  still?: string;
  w: number;
  h: number;
}

/** Cleans a drawn picture; null when it is not one, or nothing in it draws. */
export function cleanSvg(text: string): CleanSvg | null {
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(withNamespaces(text.trim()), 'image/svg+xml');
  } catch {
    return null;
  }
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
  for (const el of [...root.querySelectorAll('*')].reverse()) {
    if (el.namespaceURI !== SVG_NS || !ALLOWED.has(el.localName.toLowerCase())) el.remove();
    // an animation of a link could set it to an address (its to and values are not links to the check below)
    else if (el.matches(SMIL) && /href/i.test(el.getAttribute('attributeName') ?? '')) el.remove();
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const name = a.name.toLowerCase();
      const href = name === 'href' || name.endsWith(':href');
      if (name.startsWith('on') || (href && !a.value.trim().startsWith('#')) || outsideUrl(a.value)) el.removeAttribute(a.name);
    }
    if (el.localName === 'style') el.textContent = (el.textContent ?? '').split(/(?<=[;}])/).filter((part) => !outsideUrl(part)).join('');
  }
  if (!root.querySelector(DRAWS)) return null;

  // its size: from the viewBox, else width and height, else a square; shown scaled to fit its element
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const num = (v: string | null) => (v && /^[\d.]+(px)?$/.test(v.trim()) ? parseFloat(v) : NaN);
  let w = vb.length === 4 && vb[2] > 0 ? vb[2] : num(root.getAttribute('width'));
  let h = vb.length === 4 && vb[3] > 0 ? vb[3] : num(root.getAttribute('height'));
  if (!(w > 0 && h > 0)) w = h = 300;
  if (!(vb.length === 4 && vb[2] > 0 && vb[3] > 0)) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  root.setAttribute('xmlns', SVG_NS);
  // As a CSS image it takes the size the CSS gives it, as a painted picture does: "100% 100%" stretches it over its
  // box. An SVG's own default keeps its proportions whatever the CSS says, so a button picture drawn 180 by 44 showed
  // as a thin strip across a round button and too small in any button of another shape. cover, contain, auto and a
  // single length go by its width and height and come out the same as before.
  if (!root.hasAttribute('preserveAspectRatio')) root.setAttribute('preserveAspectRatio', 'none');
  // cleaned again after an edit: its reduced-motion rule is added once
  for (const st of root.querySelectorAll('style')) if (st.textContent === STILL_FOR_REDUCED_MOTION) st.remove();
  const reduced = doc.createElementNS(SVG_NS, 'style');
  reduced.textContent = STILL_FOR_REDUCED_MOTION;
  root.append(reduced);

  const out = new XMLSerializer();
  const svg = out.serializeToString(root);
  let still: string | undefined;
  if (root.querySelector(SMIL)) {
    for (const a of root.querySelectorAll(SMIL)) a.remove();
    still = out.serializeToString(root);
  }
  const size = (n: number) => Math.max(1, Math.min(4096, Math.round(n)));
  return { svg, ...(still ? { still } : {}), w: size(w), h: size(h) };
}

/** The SVG and xlink namespaces on its opening tag when it leaves them out (as written by hand, it often does). */
function withNamespaces(text: string): string {
  const open = /<svg\b[^>]*>/i.exec(text);
  if (!open) return text;
  let tag = open[0];
  if (!/\sxmlns\s*=/.test(tag)) tag = tag.replace(/^<svg/i, `<svg xmlns="${SVG_NS}"`);
  if (/xlink:/.test(text) && !/\sxmlns:xlink\s*=/.test(tag)) tag = tag.replace(/^<svg/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  return text.slice(0, open.index) + tag + text.slice(open.index + open[0].length);
}

/** A cleaned picture as a data address (shown as a background image, never as markup). */
export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}
