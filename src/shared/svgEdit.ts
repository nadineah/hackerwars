/**
 * Basic editing of a drawn SVG picture (one Web Whimsy drew): its colours (a colour, a gradient or transparent), how
 * thick its lines are, which of its parts show, how big each part is and which is in front, and turning it. Every
 * edit is worked out from the original drawing, so the same settings always give the same picture. Needs a DOM
 * (DOMParser): it runs in the side panel (and the tests).
 */
import { parseGradient, positionsOf, type Gradient } from './gradient';

export interface SvgEdits {
  /** A colour as written in the drawing (lowercase) → what to use instead: a colour, "transparent", or a CSS gradient. */
  colors: Record<string, string>;
  /** Line width as a multiple of the drawing's own (1: as drawn). */
  stroke: number;
  /** Top-level parts (by their place in the drawing) not shown. */
  hidden: number[];
  /** Top-level parts' sizes (by their place in the drawing), as a multiple of their own, about their middle. */
  sizes?: Record<number, number>;
  /** Top-level parts stretched (by their place in the drawing): width and height multiples, about their middle, with the size. */
  stretch?: Record<number, { x: number; y: number }>;
  /** The parts back to front (by their place in the drawing); absent: as drawn. The last is in front. */
  order?: number[];
  /** Top-level parts moved (by their place in the drawing), in the drawing's own units. */
  moves?: Record<number, { x: number; y: number }>;
  /** One part's own colours (by its place in the drawing): like colors, inside that part only (they win there). */
  partColors?: Record<number, Record<string, string>>;
  flipH: boolean;
  flipV: boolean;
  /** Quarter turns clockwise, 0-3. */
  turns: number;
  /** The whole picture's size, about its middle, inside its own frame (absent or 1: as drawn). */
  scale?: number;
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
const partsIn = (root: Element) => [...root.children].filter((el) => !NOT_A_PART.has(el.localName));

/** Every element's paint: its attributes, its style attribute, and the picture's style sheets (with which property). */
function eachPaint(doc: Document, visit: (value: string, set: (v: string) => void, prop: string) => void, within: Element = doc.documentElement): void {
  for (const el of [within, ...within.querySelectorAll('*')]) {
    for (const a of PAINT_ATTRS) {
      const v = el.getAttribute(a);
      if (v) visit(v, (nv) => el.setAttribute(a, nv), a);
    }
    const inCss = (text: string) => text.replace(PAINT_IN_CSS, (m, pre, prop, v) => {
      let out = m;
      visit(v, (nv) => (out = `${pre}${prop}:${nv}`), String(prop).toLowerCase());
      return out;
    });
    const style = el.getAttribute('style');
    if (style) el.setAttribute('style', inCss(style));
    if (el.localName === 'style' && el.textContent) el.textContent = inCss(el.textContent);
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

/** The colours one part uses (by its place in the drawing), most used first. */
export function partColorsOf(svg: string, part: number): string[] {
  const doc = parse(svg);
  const el = partsIn(doc.documentElement)[part];
  if (!el) return [];
  const count = new Map<string, number>();
  eachPaint(doc, (v) => {
    const c = norm(v);
    if (!NOT_A_COLOR.test(c)) count.set(c, (count.get(c) ?? 0) + 1);
  }, el);
  return [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** Whether it draws lines (so their width can change). */
export function hasLines(svg: string): boolean {
  return /stroke\s*(=\s*["']|:\s*)(?!none\b)[^"';}\s]/i.test(svg);
}

/** Its top-level parts, named as the drawing names them (id, class) or by what they are. */
export function partsOf(svg: string): string[] {
  return partsIn(parse(svg).documentElement).map((el, i) => el.getAttribute('id') || el.getAttribute('class')?.split(/\s+/)[0] || `${el.localName} ${i + 1}`);
}

/** A gradient as the picture's own paint (in its defs), for its fills and lines (also used by the AI's picture tool). */
export function paintServer(doc: Document, g: Gradient, id: string): void {
  const root = doc.documentElement;
  let defs = [...root.children].find((el) => el.localName === 'defs');
  if (!defs) {
    defs = doc.createElementNS(SVG_NS, 'defs');
    root.insertBefore(defs, root.firstChild);
  }
  const el = doc.createElementNS(SVG_NS, g.kind === 'radial' ? 'radialGradient' : 'linearGradient');
  el.setAttribute('id', id);
  if (g.kind !== 'radial') {
    // CSS angles: 0deg goes up, 90deg to the right; across the shape's own box
    const a = (g.angle * Math.PI) / 180;
    const dx = Math.sin(a) / 2;
    const dy = -Math.cos(a) / 2;
    for (const [k, v] of [['x1', 0.5 - dx], ['y1', 0.5 - dy], ['x2', 0.5 + dx], ['y2', 0.5 + dy]] as const) el.setAttribute(k, String(round(v)));
  }
  const at = positionsOf(g);
  g.stops.forEach((c, i) => {
    const stop = doc.createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', `${round(at[i])}%`);
    stop.setAttribute('stop-color', c);
    el.append(stop);
  });
  defs.append(el);
}

/** Colours swapped in the drawing or inside one part: a gradient becomes the picture's own paint (where a gradient cannot go, a stop's colour, its first colour does). */
function recolour(doc: Document, colors: Record<string, string>, within: Element, ids: { n: number }): void {
  const swap = new Map(Object.entries(colors).map(([k, v]) => [norm(k), v]));
  if (!swap.size) return;
  const servers = new Map<string, { url: string; first: string }>();
  for (const [k, v] of swap) {
    const g = parseGradient(v);
    if (!g) continue;
    const id = `ww-paint-${++ids.n}`;
    paintServer(doc, g, id);
    servers.set(k, { url: `url(#${id})`, first: g.stops[0] });
  }
  eachPaint(doc, (v, set, prop) => {
    const k = norm(v);
    const to = swap.get(k);
    if (!to) return;
    const server = servers.get(k);
    set(server ? (prop === 'fill' || prop === 'stroke' ? server.url : server.first) : to);
  }, within);
}

/** A marker on each part's outermost element (by its place in the drawing), for the dialog to know which was clicked. */
export const PART_MARK = 'data-ww-part';

/** The drawing with the edits made; mark: each part carries PART_MARK (for the editing dialog, never stored). */
export function applySvgEdits(svg: string, e: SvgEdits, mark = false): string {
  const doc = parse(svg);
  const root = doc.documentElement;
  const ids = { n: 0 };
  // each part's own colours first (they win inside it), then the whole drawing's
  const original = partsIn(root);
  for (const [i, colors] of Object.entries(e.partColors ?? {})) if (original[Number(i)]) recolour(doc, colors, original[Number(i)], ids);
  recolour(doc, e.colors, root, ids);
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

  // the parts: hidden, sized about their own middle, and stacked back to front
  const parts = partsIn(root);
  for (const i of e.hidden) parts[i]?.setAttribute('display', 'none');
  const placed = parts.map((el, i) => {
    let outer: Element = el;
    // its size (the same both ways) times its stretch (width and height apart), about its middle
    const k = e.sizes?.[i] && e.sizes[i] > 0 ? e.sizes[i] : 1;
    const st = e.stretch?.[i];
    const sx = round(k * (st && st.x > 0 ? st.x : 1));
    const sy = round(k * (st && st.y > 0 ? st.y : 1));
    if (sx !== 1 || sy !== 1) {
      const g = doc.createElementNS(SVG_NS, 'g');
      g.setAttribute('style', `transform-box:fill-box;transform-origin:center;transform:scale(${sx === sy ? sx : `${sx}, ${sy}`})`);
      root.replaceChild(g, outer);
      g.append(outer);
      outer = g;
    }
    const m = e.moves?.[i];
    if (m && (m.x || m.y)) {
      const g = doc.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', `translate(${round(m.x)} ${round(m.y)})`);
      root.replaceChild(g, outer);
      g.append(outer);
      outer = g;
    }
    if (mark) outer.setAttribute(PART_MARK, String(i));
    return outer;
  });
  if (e.order && e.order.length) {
    const seen = new Set<number>();
    const listed = e.order.filter((i) => placed[i] && !seen.has(i) && seen.add(i));
    // parts the order leaves out stay behind, as they were
    const order = [...placed.map((_, i) => i).filter((i) => !seen.has(i)), ...listed];
    for (const i of order) root.append(placed[i]);
  }

  const whole = e.scale && e.scale > 0 && e.scale !== 1 ? e.scale : 1;
  if (e.flipH || e.flipV || e.turns % 4 || whole !== 1) {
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
    // the whole picture's size, about its middle (its frame stays as it is)
    if (whole !== 1) {
      const k = round(whole);
      wrap(`matrix(${k} 0 0 ${k} ${round((x + w / 2) * (1 - whole))} ${round((y + h / 2) * (1 - whole))})`);
    }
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
  // base64 (a stored picture), or written out (an SVG in a design's CSS: "data:image/svg+xml,%3Csvg…" or "…,<svg…")
  const m = /^data:image\/svg\+xml(?:;charset=[^;,]+)?(;base64)?,([\s\S]+)$/i.exec(data.trim());
  if (!m) return null;
  try {
    return m[1] ? new TextDecoder().decode(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))) : decodeURIComponent(m[2]);
  } catch {
    return null;
  }
}
