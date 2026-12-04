/**
 * Basic editing of a drawn SVG picture (one Whimsy Web drew): its colours, how thick its lines are, which of its parts
 * show, and turning it. Every edit is worked out from the original drawing, so the same settings always give the same
 * picture. Needs a DOM (DOMParser): it runs in the side panel (and the tests).
 */

export interface SvgEdits {
  /** A colour as written in the drawing (lowercase) → the one to use instead. */
  colors: Record<string, string>;
  /** Line width as a multiple of the drawing's own (1: as drawn). */
  stroke: number;
  /** Top-level parts (by position) not shown. */
  hidden: number[];
  flipH: boolean;
  flipV: boolean;
  /** Quarter turns clockwise, 0-3. */
  turns: number;
}

export const NO_EDITS: SvgEdits = { colors: {}, stroke: 1, hidden: [], flipH: false, flipV: false, turns: 0 };

const SVG_NS = 'http://www.w3.org/2000/svg';
const PAINT_ATTRS = ['fill', 'stroke', 'stop-color', 'flood-color', 'color'];
const PAINT_IN_CSS = /(^|[;{\s])(fill|stroke|stop-color|flood-color|color)\s*:\s*([^;}!]+)/gi;
/** Not colours to offer: no paint, inherited paint, or a gradient or pattern of the picture's own. */
const NOT_A_COLOR = /^(none|currentcolor|inherit|transparent|context-fill|context-stroke)$|^url\(/i;
/** What a part of the picture is not: its definitions, styles and descriptions. */
const NOT_A_PART = new Set(['defs', 'style', 'title', 'desc', 'metadata']);

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const serialize = (doc: Document) => new XMLSerializer().serializeToString(doc.documentElement);
const norm = (c: string) => c.trim().toLowerCase();

/** Every element's paint: its attributes, its style attribute, and the picture's style sheets. */
function eachPaint(doc: Document, visit: (value: string, set: (v: string) => void) => void): void {
  for (const el of [doc.documentElement, ...doc.documentElement.querySelectorAll('*')]) {
    for (const a of PAINT_ATTRS) {
      const v = el.getAttribute(a);
      if (v) visit(v, (nv) => el.setAttribute(a, nv));
    }
    const style = el.getAttribute('style');
    if (style) el.setAttribute('style', style.replace(PAINT_IN_CSS, (m, pre, prop, v) => { let out = m; visit(v, (nv) => (out = `${pre}${prop}:${nv}`)); return out; }));
    if (el.localName === 'style' && el.textContent) el.textContent = el.textContent.replace(PAINT_IN_CSS, (m, pre, prop, v) => { let out = m; visit(v, (nv) => (out = `${pre}${prop}:${nv}`)); return out; });
  }
}

/** The colours the drawing uses (as written, lowercase), most used first. */
export function colorsOf(svg: string): string[] {
  const doc = parse(svg);
  const count = new Map<string, number>();
  eachPaint(doc, (v) => {
    const c = norm(v);
    if (!NOT_A_COLOR.test(c)) count.set(c, (count.get(c) ?? 0) + 1);
  });
  return [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** Whether it draws lines (so their width can change). */
export function hasLines(svg: string): boolean {
  return /stroke\s*(=\s*["']|:\s*)(?!none\b)[^"';}\s]/i.test(svg);
}

/** Its top-level parts, named as the drawing names them (id, class) or by what they are. */
export function partsOf(svg: string): string[] {
  const root = parse(svg).documentElement;
  return [...root.children].filter((el) => !NOT_A_PART.has(el.localName)).map((el, i) => el.getAttribute('id') || el.getAttribute('class')?.split(/\s+/)[0] || `${el.localName} ${i + 1}`);
}

/** The drawing with the edits made. */
export function applySvgEdits(svg: string, e: SvgEdits): string {
  const doc = parse(svg);
  const root = doc.documentElement;
  const swap = new Map(Object.entries(e.colors).map(([k, v]) => [norm(k), v]));
  if (swap.size) eachPaint(doc, (v, set) => {
    const to = swap.get(norm(v));
    if (to) set(to);
  });
  if (e.stroke !== 1) {
    let any = false;
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const w = el.getAttribute('stroke-width');
      if (w && Number.isFinite(parseFloat(w))) {
        el.setAttribute('stroke-width', String(round(parseFloat(w) * e.stroke)));
        any = true;
      }
      const style = el.getAttribute('style');
      if (style && /stroke-width\s*:/.test(style)) {
        el.setAttribute('style', style.replace(/stroke-width\s*:\s*([\d.]+)/g, (_, n) => `stroke-width:${round(parseFloat(n) * e.stroke)}`));
        any = true;
      }
    }
    // lines drawn at the default width (1)
    if (!any) root.setAttribute('stroke-width', String(round(e.stroke)));
  }
  const parts = [...root.children].filter((el) => !NOT_A_PART.has(el.localName));
  for (const i of e.hidden) parts[i]?.setAttribute('display', 'none');

  if (e.flipH || e.flipV || e.turns % 4) {
    let [x, y, w, h] = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)) {
      w = parseFloat(root.getAttribute('width') ?? '') || 300;
      h = parseFloat(root.getAttribute('height') ?? '') || 300;
      x = y = 0;
    }
    const wrap = (transform: string) => {
      const g = doc.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', transform);
      for (const el of [...root.childNodes]) if (!(el instanceof Element && NOT_A_PART.has(el.localName))) g.append(el);
      root.append(g);
    };
    if (e.flipH) wrap(`matrix(-1 0 0 1 ${round(2 * x + w)} 0)`);
    if (e.flipV) wrap(`matrix(1 0 0 -1 0 ${round(2 * y + h)})`);
    for (let t = 0; t < ((e.turns % 4) + 4) % 4; t++) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      wrap(`rotate(90 ${round(cx)} ${round(cy)})`);
      [x, y, w, h] = [cx - h / 2, cy - w / 2, h, w];
    }
    root.setAttribute('viewBox', [x, y, w, h].map(round).join(' '));
    if (root.hasAttribute('width') && root.hasAttribute('height')) {
      root.setAttribute('width', String(round(w)));
      root.setAttribute('height', String(round(h)));
    }
  }
  return serialize(doc);
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The SVG text inside a stored picture's data address (null: not an SVG). */
export function svgFromDataUrl(data: string): string | null {
  const m = /^data:image\/svg\+xml;base64,(.+)$/.exec(data);
  if (!m) return null;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}
