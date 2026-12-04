/**
 * Gradients in Edit Mode: wherever a colour can be picked and CSS can paint a gradient there (a background, text, a
 * border, an icon, a hover overlay), the colour can become a gradient of two to four colours, each placed where it
 * should sit along it.
 */

/** The most colours a gradient has here. */
export const MAX_STOPS = 4;

export interface Gradient {
  /** linear (at `angle`) or radial (from the centre). */
  kind: 'linear' | 'radial';
  angle: number;
  /** 2 to MAX_STOPS colours. */
  stops: string[];
  /** Where each colour sits along it (0–100%, in order, one per colour); absent: spread evenly. */
  at?: number[];
}

/** The directions offered, as [angle, name]; radial is its own choice. */
export const GRADIENT_DIRECTIONS: [number, string][] = [
  [90, 'Left to right'],
  [180, 'Top to bottom'],
  [135, 'Diagonal ↘'],
  [45, 'Diagonal ↗'],
  [270, 'Right to left'],
  [0, 'Bottom to top'],
];

export function gradientCss(g: Gradient): string {
  const at = placed(g);
  const stops = g.stops.map((c, i) => (at ? `${c} ${round1(at[i])}%` : c)).join(', ');
  return g.kind === 'radial' ? `radial-gradient(circle, ${stops})` : `linear-gradient(${Math.round(g.angle)}deg, ${stops})`;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const evenly = (n: number) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i * 100) / (n - 1)));

/** The positions when they are not simply even (null: spread evenly, which CSS does without them). */
function placed(g: Gradient): number[] | null {
  const at = g.at;
  if (!at || at.length !== g.stops.length) return null;
  const even = evenly(at.length);
  return at.every((p, i) => Math.abs(p - even[i]) < 0.05) ? null : at;
}

/** Where each colour sits (0–100%), also for a gradient spread evenly. */
export function positionsOf(g: Gradient): number[] {
  return g.at && g.at.length === g.stops.length ? g.at : evenly(g.stops.length);
}

/** [r, g, b] of #rgb, #rrggbb, rgb() or rgba() (null: not one of those). */
function rgbOf(c: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join('') : hex[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(c);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** The colour the gradient shows at a position (for a colour added there): its neighbours, mixed. */
export function colourAt(g: Gradient, pct: number): string {
  const at = positionsOf(g);
  let i = at.findIndex((p) => p >= pct);
  if (i <= 0) return g.stops[i === 0 ? 0 : g.stops.length - 1];
  const [a, b] = [rgbOf(g.stops[i - 1]), rgbOf(g.stops[i])];
  if (!a || !b) return g.stops[i];
  const t = at[i] === at[i - 1] ? 0 : (pct - at[i - 1]) / (at[i] - at[i - 1]);
  return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** A colour added at a position (in order); null when the gradient has as many as it can. */
export function addStop(g: Gradient, pct: number): Gradient | null {
  if (g.stops.length >= MAX_STOPS) return null;
  const at = positionsOf(g);
  const i = at.filter((p) => p <= pct).length;
  return { ...g, stops: [...g.stops.slice(0, i), colourAt(g, pct), ...g.stops.slice(i)], at: [...at.slice(0, i), pct, ...at.slice(i)] };
}

/** Takes a colour away; null when only two are left (a gradient needs two). */
export function removeStop(g: Gradient, i: number): Gradient | null {
  if (g.stops.length <= 2) return null;
  const at = positionsOf(g);
  return { ...g, stops: g.stops.filter((_, j) => j !== i), at: at.filter((_, j) => j !== i) };
}

/** Moves one colour, kept between its neighbours (two at the same spot make a sharp edge). */
export function moveStop(g: Gradient, i: number, pct: number): Gradient {
  const at = [...positionsOf(g)];
  at[i] = Math.min(at[i + 1] ?? 100, Math.max(at[i - 1] ?? 0, Math.min(100, Math.max(0, pct))));
  return { ...g, at };
}

/** The colours in the other order, each where its mirror was. */
export function reverseGradient(g: Gradient): Gradient {
  return { ...g, stops: [...g.stops].reverse(), at: positionsOf(g).map((p) => 100 - p).reverse() };
}

/** Splits at commas that are not inside brackets (rgb(1, 2, 3) is one part). */
function topLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const SIDE_ANGLE: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 };

/**
 * The gradient a CSS value paints (as written by Edit Mode, or a simple one a site has), or null: not a gradient, or
 * one too elaborate to edit here (several layers, repeating, positioned stops beyond a percentage).
 */
export function parseGradient(value: string | undefined | null): Gradient | null {
  if (!value) return null;
  const m = /^\s*(linear|radial)-gradient\(([\s\S]*)\)(\s*\d+)?\s*$/i.exec(value);
  if (!m) return null;
  const parts = topLevel(m[2]);
  if (parts.length < 2) return null;
  const kind = m[1].toLowerCase() as Gradient['kind'];
  let angle = 180;
  const first = parts[0].toLowerCase();
  const deg = /^(-?[\d.]+)(deg|turn)$/.exec(first);
  if (kind === 'linear' && deg) {
    angle = deg[2] === 'turn' ? Number(deg[1]) * 360 : Number(deg[1]);
    parts.shift();
  } else if (kind === 'linear' && first.startsWith('to ')) {
    angle = SIDE_ANGLE[first.slice(3).trim()] ?? 180;
    parts.shift();
  } else if (kind === 'radial' && /\b(circle|ellipse|closest-\w+|farthest-\w+|at)\b/.test(first)) {
    parts.shift(); // its shape and size: radial ones are always edited as a circle from the centre
  }
  // a stop is a colour, optionally with one position. % positions are kept, and stops without one are placed as CSS
  // places them; a length (px) cannot be placed on this bar, so a gradient with one is spread evenly
  const stops: string[] = [];
  const at: (number | null)[] = [];
  let lengths = false;
  for (const p of parts) {
    const pos = /\s+(-?[\d.]+)(%|px)?\s*$/.exec(p);
    const c = (pos ? p.slice(0, pos.index) : p).trim();
    if (!c || /\s/.test(c.replace(/\([^)]*\)/g, ''))) return null;
    stops.push(c);
    const pct = pos && (pos[2] === '%' || (!pos[2] && Number(pos[1]) === 0)) ? Math.min(100, Math.max(0, Number(pos[1]))) : null;
    if (pos && pct === null) lengths = true;
    at.push(pct);
  }
  if (stops.length < 2 || stops.length > 6) return null;
  const g: Gradient = { kind, angle: ((angle % 360) + 360) % 360, stops: stops.slice(0, MAX_STOPS) };
  if (!lengths && at.some((p) => p !== null)) {
    g.at = cssPositions(at).slice(0, MAX_STOPS);
    if (!placed(g)) delete g.at; // evenly spread: written without positions, as before
  }
  return g;
}

/**
 * Every stop's position, the way CSS works them out: without one, the first is at 0% and the last at 100%; one before
 * an earlier position is moved up to it; a run without positions is spread evenly between its neighbours.
 */
function cssPositions(at: (number | null)[]): number[] {
  const out = [...at];
  if (out[0] === null) out[0] = 0;
  if (out[out.length - 1] === null) out[out.length - 1] = 100;
  let max = 0;
  for (let i = 0; i < out.length; i++) {
    if (out[i] === null) continue;
    out[i] = Math.max(out[i]!, max);
    max = out[i]!;
  }
  for (let i = 1; i < out.length; i++) {
    if (out[i] !== null) continue;
    let j = i;
    while (out[j] === null) j++;
    const a = out[i - 1]!;
    const b = out[j]!;
    for (let k = i; k < j; k++) out[k] = round1(a + ((b - a) * (k - i + 1)) / (j - i + 1));
    i = j;
  }
  return out as number[];
}

/** Where a gradient goes: an element's background, its text, its border. */
export type GradientUse = 'background' | 'text' | 'border';

const TEXT_KEYS = ['background-image', '-webkit-background-clip', 'background-clip', '-webkit-text-fill-color'];

/** A background-image's layers: its top-level comma-separated parts (commas inside brackets or quotes stay). */
export function layersOf(v: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ',' && !depth) {
      out.push(v.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(v.slice(start).trim());
  return out.filter((p) => p && p !== 'none');
}

/** The picture layers of a background-image (url()s), whole; none from a value cut short (the page's long ones). */
export const pictureLayers = (v: string | undefined): string[] => (!v || v.endsWith('…') ? [] : layersOf(v).filter((p) => /^url\(/i.test(p)));
/** The gradient layers of a background-image. */
export const gradientLayers = (v: string | undefined): string[] => (!v ? [] : layersOf(v).filter((p) => /gradient\(/i.test(p)));

/**
 * The declarations that paint `g` as that use (null: take the gradient away). A border gradient takes the element's
 * fill (`fill`, its background colour now) into the edit: with it, the gradient is drawn round the corners (see
 * roundGradientBorder in edits.ts). A background's pictures (`under`: its background-image now) stay on top: the
 * gradient is the box's background behind them, like its colour.
 */
export function gradientPatch(use: GradientUse, g: Gradient | null, fill?: string, under?: string): Record<string, string | null> {
  // no gradient: none, not just the edit's own taken out (the site or a design may draw one there: a fade's gradient)
  if (use === 'background') {
    const layers = [...pictureLayers(under), ...(g ? [gradientCss(g)] : [])];
    return { 'background-image': layers.length ? layers.join(', ') : 'none' };
  }
  if (use === 'border') return g ? { 'border-image': `${gradientCss(g)} 1`, ...(fill && !clear(fill) ? { 'background-color': fill } : {}) } : { 'border-image': null };
  if (!g) return Object.fromEntries(TEXT_KEYS.map((k) => [k, null]));
  // the text shows the background through itself; its colour stays as the first stop (selection, copied text)
  return { 'background-image': gradientCss(g), '-webkit-background-clip': 'text', 'background-clip': 'text', '-webkit-text-fill-color': 'transparent', color: g.stops[0] };
}

const clear = (v: string) => /^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/i.test(v.trim());

/**
 * What fills the inside of a gradient border, so it can follow the corners: the element's background colour, or for a
 * see-through element the colour seen behind it (`backdrop-color`, measured by the page).
 */
export const borderFill = (val: (p: string) => string): string => (clear(val('background-color') || 'transparent') ? val('backdrop-color') : val('background-color'));

/** The gradient an element shows as that use, read through `val` (its edit first, then what the page computes). */
export function currentGradient(use: GradientUse, val: (p: string) => string): Gradient | null {
  const textFill = clear(val('-webkit-text-fill-color') || '');
  if (use === 'border') return parseGradient(val('border-image') || val('border-image-source'));
  if (use === 'text') return textFill ? parseGradient(val('background-image')) : null;
  // a gradient behind a picture: its own layer
  if (textFill) return null;
  for (const layer of gradientLayers(val('background-image'))) {
    const g = parseGradient(layer);
    if (g) return g;
  }
  return null;
}

/** A second colour to start a gradient from one colour: lighter for a dark one, darker for a light one. */
export function partnerOf(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const light = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 > 140;
  const out = rgb.map((c) => Math.round(light ? c * 0.55 : c + (255 - c) * 0.55));
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}
