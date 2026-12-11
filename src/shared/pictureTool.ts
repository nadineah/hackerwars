/**
 * The AI's picture tool (docs/spec-picture-tool.md): a drawn picture is kept by the extension, and the AI changes it
 * with short commands on its named parts instead of writing the whole picture again. This module is the engine: it
 * names a picture's parts, describes them (the map the AI reads), gives one part's own SVG, and applies the commands.
 * Every command works on the picture as it is; the result is a new picture (the old one stays, for the design's history).
 *
 * Needs a DOM (DOMParser): it runs in the page's content script (and the tests), not in the background.
 */
import { parseGradient } from './gradient';
import { parsePath } from './pathData';
import { paintServer } from './svgEdit';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** What a part of the picture is not: its definitions, styles and descriptions. */
const NOT_A_PART = new Set(['defs', 'style', 'title', 'desc', 'metadata']);
const PAINT_ATTRS = ['fill', 'stroke', 'stop-color', 'flood-color', 'color'];
const PAINT_IN_CSS = /(^|[;{\s])(fill|stroke|stop-color|flood-color|color)\s*:\s*([^;}!]+)/gi;
const NOT_A_COLOR = /^(none|currentcolor|inherit|transparent|context-fill|context-stroke)$|^url\(/i;
/** Names the AI can use: letters, digits, hyphens and underscores, starting with a letter. */
const NAME = /^[A-Za-z][\w-]{0,39}$/;
/** Most parts listed in a map (top-level parts first, then named ones inside them). */
const MAX_LISTED = 60;
const MAX_EDITS = 40;

export type PictureEdit =
  | { do: 'replace'; part: string; svg: string }
  | { do: 'add'; svg: string; into?: string; before?: string }
  | { do: 'remove'; part: string }
  /** to: a colour, or a CSS linear-gradient(…) / radial-gradient(…), which becomes the picture's own gradient. */
  | { do: 'recolor'; from: string; to: string; part?: string }
  | { do: 'move'; part: string; x: number; y: number }
  | { do: 'scale'; part: string; by: number; y?: number }
  | { do: 'flip'; part: string; axis?: 'x' | 'y' }
  | { do: 'order'; part: string; to: 'front' | 'back' | 'forward' | 'backward' };

export interface PartInfo {
  name: string;
  /** What it is: g, path, circle, use… */
  kind: string;
  /** The name of the part it is inside (absent: a top-level part). */
  inside?: string;
  /** About where it is, in the whole picture's units: x, y, width, height (absent: it could not be worked out). */
  box?: [number, number, number, number];
  /** Its colours, most used first (at most four). */
  colors: string[];
}

export interface PictureMap {
  /** The picture's own frame: x, y, width, height. */
  viewBox: [number, number, number, number];
  parts: PartInfo[];
  /** Parts left out of the list (a very busy picture). */
  more: number;
}

const parse = (svg: string): Document => new DOMParser().parseFromString(svg, 'image/svg+xml');
const serialize = (doc: Document): string => new XMLSerializer().serializeToString(doc.documentElement);
const round = (n: number): number => Math.round(n * 100) / 100;
const partsIn = (el: Element): Element[] => [...el.children].filter((c) => !NOT_A_PART.has(c.localName));

/** A colour as written, made comparable: lowercase, and #abc as #aabbcc. */
export function normColor(c: string): string {
  const v = c.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : v;
}

/** A plain colour (#rgb, #rrggbb, rgb()) as hue 0-360, saturation and lightness 0-1; null for anything else. */
function hslOf(colour: string): [number, number, number] | null {
  const v = normColor(colour);
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(v);
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(v);
  const rgb = hex ? [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)] : fn ? [Number(fn[1]), Number(fn[2]), Number(fn[3])] : null;
  if (!rgb) return null;
  const [r, g, b] = rgb.map((x) => Math.min(255, x) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, sat, l];
}

/** White, black or a grey: a highlight, an outline or a shadow, which keeps its colour when a part is recoloured. */
const plain = (c: [number, number, number]): boolean => c[1] < 0.08 || c[2] > 0.96 || c[2] < 0.05;

function hexOf(h: number, sat: number, l: number): string {
  const a = sat * Math.min(l, 1 - l);
  const part = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}

function readable(svg: string): Document | null {
  const doc = parse(svg);
  const root = doc.documentElement;
  return root && root.localName === 'svg' && !doc.getElementsByTagName('parsererror').length ? doc : null;
}

/** The picture's frame from its viewBox (or its width and height). */
function frameOf(root: Element): [number, number, number, number] {
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return vb as [number, number, number, number];
  return [0, 0, parseFloat(root.getAttribute('width') ?? '') || 300, parseFloat(root.getAttribute('height') ?? '') || 300];
}

/**
 * Every top-level part gets a name, so the AI can say which one it means: its own id when it has one, otherwise what
 * it is and its place ("path-3"). Names already taken are never given twice.
 */
export function nameParts(svg: string): string {
  const doc = readable(svg);
  if (!doc) return svg;
  const taken = new Set([...doc.querySelectorAll('[id]')].map((el) => el.getAttribute('id')!));
  partsIn(doc.documentElement).forEach((el, i) => {
    if (el.getAttribute('id')) return;
    let name = `${el.localName}-${i + 1}`;
    for (let k = 2; taken.has(name); k++) name = `${el.localName}-${i + 1}-${k}`;
    el.setAttribute('id', name);
    taken.add(name);
  });
  return serialize(doc);
}

// ---- where a part is (worked out from its shapes and transforms, without drawing it) ----

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
/** An SVG transform attribute as one matrix (translate, scale, rotate, skewX, skewY, matrix). */
export function matrixOf(transform: string | null): Matrix {
  let m = IDENTITY;
  for (const [, fn, args] of (transform ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = args.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (!a.every(Number.isFinite)) continue;
    let t: Matrix = IDENTITY;
    if (fn === 'translate') t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (fn === 'scale') t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (fn === 'matrix' && a.length === 6) t = a as Matrix;
    else if (fn === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      t = multiply(multiply([1, 0, 0, 1, cx, cy], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (fn === 'skewX') t = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (fn === 'skewY') t = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = multiply(m, t);
  }
  return m;
}
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The points that bound one shape, in its own units (control points included: a little generous for curves). */
function shapePoints(el: Element): [number, number][] {
  const n = (a: string) => parseFloat(el.getAttribute(a) ?? '') || 0;
  switch (el.localName) {
    case 'rect': return [[n('x'), n('y')], [n('x') + n('width'), n('y') + n('height')]];
    case 'circle': return [[n('cx') - n('r'), n('cy') - n('r')], [n('cx') + n('r'), n('cy') + n('r')]];
    case 'ellipse': return [[n('cx') - n('rx'), n('cy') - n('ry')], [n('cx') + n('rx'), n('cy') + n('ry')]];
    case 'line': return [[n('x1'), n('y1')], [n('x2'), n('y2')]];
    case 'polygon':
    case 'polyline': {
      const v = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      const out: [number, number][] = [];
      for (let i = 0; i + 1 < v.length; i += 2) if (Number.isFinite(v[i]) && Number.isFinite(v[i + 1])) out.push([v[i], v[i + 1]]);
      return out;
    }
    case 'path': {
      const segs = parsePath(el.getAttribute('d') ?? '') ?? [];
      const out: [number, number][] = [];
      for (const s of segs) {
        if (s.c === 'A') out.push([s.p[5], s.p[6]]);
        else for (let i = 0; i + 1 < s.p.length; i += 2) out.push([s.p[i], s.p[i + 1]]);
      }
      return out;
    }
    case 'text': return [[n('x'), n('y') - 12], [n('x') + 40, n('y')]];
    default: return [];
  }
}

/**
 * About where an element is (its own transform included): in the coordinates of the element it sits in, or with
 * inPicture, in the whole picture's (the transforms of the groups around it too).
 */
export function boxOf(el: Element, inPicture = false): [number, number, number, number] | undefined {
  const doc = el.ownerDocument;
  let outer = IDENTITY;
  if (inPicture) for (let p = el.parentElement; p && p !== doc.documentElement; p = p.parentElement) outer = multiply(matrixOf(p.getAttribute('transform')), outer);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (node: Element, m: Matrix, depth: number) => {
    if (depth > 12 || NOT_A_PART.has(node.localName) || node.getAttribute('display') === 'none') return;
    const here = multiply(m, matrixOf(node.getAttribute('transform')));
    if (node.localName === 'use') {
      const ref = (node.getAttribute('href') ?? node.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '').replace(/^#/, '');
      const target = ref ? doc.getElementById(ref) : null;
      const n = (a: string) => parseFloat(node.getAttribute(a) ?? '') || 0;
      if (target) visit(target.localName === 'symbol' ? groupLike(target) : target, multiply(here, [1, 0, 0, 1, n('x'), n('y')]), depth + 1);
      return;
    }
    for (const [px, py] of shapePoints(node)) {
      const [x, y] = apply(here, px, py);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    for (const c of node.children) visit(c, here, depth + 1);
  };
  visit(el, outer, 0);
  return Number.isFinite(x0) ? [round(x0), round(y0), round(x1 - x0), round(y1 - y0)] : undefined;
}
/** A symbol read as a group (its own transform-free children), for working out where a use of it is. */
function groupLike(symbol: Element): Element {
  const g = symbol.ownerDocument.createElementNS(SVG_NS, 'g');
  for (const c of symbol.children) g.append(c.cloneNode(true));
  return g;
}

/** Every element's paint inside one element: attributes, style attributes and style sheets. */
function eachPaint(within: Element, visit: (value: string, set: (v: string) => void, prop: string) => void): void {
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
function colorsIn(el: Element): string[] {
  const count = new Map<string, number>();
  eachPaint(el, (v) => {
    const c = normColor(v);
    if (!NOT_A_COLOR.test(c)) count.set(c, (count.get(c) ?? 0) + 1);
  });
  return [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** The picture described for the AI: its frame, and its parts with where they are and their colours. */
export function pictureMap(svg: string): PictureMap | null {
  const doc = readable(svg);
  if (!doc) return null;
  const root = doc.documentElement;
  const parts: PartInfo[] = [];
  let more = 0;
  const list = (el: Element, inside?: string) => {
    const name = el.getAttribute('id');
    if (!name) return;
    if (parts.length >= MAX_LISTED) {
      more++;
      return;
    }
    parts.push({ name, kind: el.localName, ...(inside ? { inside } : {}), ...(boxOf(el, true) ? { box: boxOf(el, true) } : {}), colors: colorsIn(el).slice(0, 4) });
  };
  const top = partsIn(root);
  for (const el of top) list(el);
  // named parts inside them, a few levels down
  const inner = (el: Element, owner: string, depth: number) => {
    if (depth > 3) return;
    for (const c of partsIn(el)) {
      if (c.getAttribute('id')) list(c, owner);
      inner(c, c.getAttribute('id') ?? owner, depth + 1);
    }
  };
  for (const el of top) if (el.getAttribute('id')) inner(el, el.getAttribute('id')!, 1);
  return { viewBox: frameOf(root), parts, more };
}

/** The map as the AI reads it: one line a part. */
export function mapText(map: PictureMap): string {
  const lines = map.parts.map((p) => `${p.inside ? '  ' : ''}${p.name} (${p.kind}${p.inside ? ` in ${p.inside}` : ''})${p.box ? ` at ${p.box[0]},${p.box[1]} size ${p.box[2]}x${p.box[3]}` : ''}${p.colors.length ? ` colours ${p.colors.join(' ')}` : ''}`);
  return [`viewBox ${map.viewBox.join(' ')}`, ...lines, map.more ? `(${map.more} more named parts not listed)` : ''].filter(Boolean).join('\n');
}

/** One part's own SVG, to rewrite it; null when there is no part by that name. */
export function partSource(svg: string, name: string): string | null {
  const doc = readable(svg);
  const el = doc && NAME.test(name) ? doc.getElementById(name) : null;
  return el ? new XMLSerializer().serializeToString(el).replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, '') : null;
}

/** SVG written by the AI (one or more elements) as elements of this picture; null when it cannot be read. */
function fragment(doc: Document, text: string): Element[] | null {
  const wrapped = parse(`<svg xmlns="${SVG_NS}" xmlns:xlink="http://www.w3.org/1999/xlink">${text}</svg>`);
  if (wrapped.getElementsByTagName('parsererror').length) return null;
  const els = [...wrapped.documentElement.children].map((c) => doc.importNode(c, true) as Element);
  return els.length ? els : null;
}

/** Ids in new SVG that the picture already uses elsewhere (they would clash). */
function clashes(doc: Document, els: Element[], except?: Element): string[] {
  const out: string[] = [];
  for (const el of els) for (const x of [el, ...el.querySelectorAll('[id]')]) {
    const id = x.getAttribute('id');
    const there = id ? doc.getElementById(id) : null;
    if (there && there !== except && !except?.contains(there)) out.push(id!);
  }
  return out;
}

/** A transform put in front of an element's own (so it moves, sizes or flips as it is drawn now). */
const prepend = (el: Element, t: string) => el.setAttribute('transform', `${t}${el.getAttribute('transform') ? ` ${el.getAttribute('transform')}` : ''}`);
const num = (v: unknown, lo: number, hi: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

/**
 * The commands, one after another, on the picture as it is. Each one that cannot be done is said in `problems` (with
 * what the AI can use instead); the rest are done. The result keeps every part's name.
 */
export function applyPictureEdits(svg: string, edits: unknown): { svg: string; done: number; problems: string[] } {
  const doc = readable(svg);
  if (!doc) return { svg, done: 0, problems: ['The picture could not be read.'] };
  const root = doc.documentElement;
  const problems: string[] = [];
  let done = 0;
  const list = Array.isArray(edits) ? edits.slice(0, MAX_EDITS) : [];
  if (!list.length) problems.push('No edits were given: edits is a list of commands.');
  const names = () => [...root.querySelectorAll('[id]')].filter((el) => !el.closest('defs')).map((el) => el.getAttribute('id')).slice(0, 30).join(', ');
  /** The parts a name means: the one with that id, or else those whose ids hold the word (cup: cup_outer, cup_rim). */
  const partsNamed = (name: unknown): Element[] => {
    if (typeof name !== 'string' || !name.trim()) return [];
    const exact = NAME.test(name) ? doc.getElementById(name) : null;
    if (exact && exact !== root) return [exact];
    const word = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (word.length < 3) return [];
    const all = [...root.querySelectorAll('[id]')].filter((el) => (el.getAttribute('id') ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '').includes(word));
    // (a part inside one that is taken already is changed with it)
    return all.filter((el) => !all.some((o) => o !== el && o.contains(el))).slice(0, 12);
  };
  const find = (name: unknown, i: number): Element | null => {
    const el = typeof name === 'string' && NAME.test(name) ? doc.getElementById(name) : null;
    if (!el || el === root) problems.push(`Edit ${i + 1}: no part named "${String(name).slice(0, 40)}". Parts are: ${names()}.`);
    return el && el !== root ? el : null;
  };
  list.forEach((raw, i) => {
    const e = raw as Record<string, unknown>;
    switch (e?.do) {
      case 'replace': {
        const el = find(e.part, i);
        const els = el ? fragment(doc, String(e.svg ?? '')) : null;
        if (el && !els) problems.push(`Edit ${i + 1}: the new SVG could not be read.`);
        if (!el || !els) return;
        const clash = clashes(doc, els, el);
        if (clash.length) return void problems.push(`Edit ${i + 1}: the new SVG uses names already in the picture (${clash.join(', ')}).`);
        // the part keeps its name: a single new element takes it, several are wrapped in a group that has it
        const name = el.getAttribute('id')!;
        let put: Element;
        if (els.length === 1) put = els[0];
        else {
          put = doc.createElementNS(SVG_NS, 'g');
          put.append(...els);
        }
        put.setAttribute('id', name);
        el.replaceWith(put);
        done++;
        return;
      }
      case 'add': {
        const into = e.into === undefined ? root : find(e.into, i);
        const before = e.before === undefined ? null : find(e.before, i);
        const els = fragment(doc, String(e.svg ?? ''));
        if (!els) problems.push(`Edit ${i + 1}: the new SVG could not be read.`);
        if (!into || (e.before !== undefined && !before) || !els) return;
        const clash = clashes(doc, els);
        if (clash.length) return void problems.push(`Edit ${i + 1}: the new SVG uses names already in the picture (${clash.join(', ')}).`);
        if (before) before.before(...els);
        else into.append(...els);
        done++;
        return;
      }
      case 'remove': {
        const el = find(e.part, i);
        if (!el) return;
        el.remove();
        done++;
        return;
      }
      case 'recolor': {
        const from = typeof e.from === 'string' ? normColor(e.from) : '';
        const to = typeof e.to === 'string' ? e.to.trim() : '';
        // "make the cup red": no colour to change from is named. The part (or the parts whose names hold that word:
        // cup -> cup_outer, cup_rim) takes the new colour, every tone of it keeping its place between light and dark
        const target = !from ? hslOf(to) : null;
        if (!from && target) {
          const parts = e.part === undefined ? [root] : partsNamed(e.part);
          if (!parts.length) return void problems.push(`Edit ${i + 1}: no part named "${String(e.part).slice(0, 40)}". Parts are: ${names()}.`);
          const tones: number[] = [];
          for (const p of parts) eachPaint(p, (v) => { const c = hslOf(normColor(v)); if (c && !plain(c)) tones.push(c[2]); });
          if (!tones.length) return void problems.push(`Edit ${i + 1}: ${e.part === undefined ? 'the picture' : String(e.part)} has no colour to change.`);
          tones.sort((x, y) => x - y);
          const mid = tones[Math.floor(tones.length / 2)];
          let n = 0;
          for (const p of parts) eachPaint(p, (v, set) => {
            const c = hslOf(normColor(v));
            // (white highlights, black outlines and greys stay what they are)
            if (!c || plain(c)) return;
            set(hexOf(target[0], target[1], Math.min(0.95, Math.max(0.06, target[2] + (c[2] - mid)))));
            n++;
          });
          if (n) done++;
          return;
        }
        const gradient = parseGradient(to);
        if (!from || (!gradient && !/^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|url\(#[\w-]+\))$/i.test(to))) return void problems.push(`Edit ${i + 1}: recolor needs from (a colour in the picture) and to (a colour, or a linear-gradient(…) or radial-gradient(…)).`);
        const within = e.part === undefined ? root : find(e.part, i);
        if (!within) return;
        // a gradient becomes the picture's own paint; where a gradient cannot go (a stop's colour), its first colour does
        let paint = to;
        let first = to;
        let made: string | null = null;
        if (gradient) {
          made = 'ww-gradient-1';
          for (let k = 2; doc.getElementById(made); k++) made = `ww-gradient-${k}`;
          paintServer(doc, gradient, made);
          paint = `url(#${made})`;
          first = gradient.stops[0];
        }
        let n = 0;
        eachPaint(within, (v, set, prop) => {
          if (normColor(v) === from) {
            set(prop === 'fill' || prop === 'stroke' ? paint : first);
            n++;
          }
        });
        if (!n && made) doc.getElementById(made)?.remove();
        if (!n) return void problems.push(`Edit ${i + 1}: ${from} is not used ${e.part === undefined ? 'in the picture' : `in ${String(e.part)}`}. Its colours are: ${colorsIn(within).slice(0, 12).join(' ')}.`);
        done++;
        return;
      }
      case 'move': {
        const el = find(e.part, i);
        const x = num(e.x ?? 0, -1e5, 1e5);
        const y = num(e.y ?? 0, -1e5, 1e5);
        if (!el) return;
        if (x === null || y === null) return void problems.push(`Edit ${i + 1}: move needs x and y (how far, in the picture's units).`);
        prepend(el, `translate(${round(x)} ${round(y)})`);
        done++;
        return;
      }
      case 'scale':
      case 'flip': {
        const el = find(e.part, i);
        if (!el) return;
        const box = boxOf(el);
        if (!box) return void problems.push(`Edit ${i + 1}: where ${String(e.part)} is could not be worked out, so it cannot be ${e.do === 'scale' ? 'sized' : 'flipped'} about its middle. Use replace.`);
        let sx = 1;
        let sy = 1;
        if (e.do === 'scale') {
          const by = num(e.by, 0.05, 20);
          const byY = e.y === undefined ? by : num(e.y, 0.05, 20);
          if (by === null || byY === null) return void problems.push(`Edit ${i + 1}: scale needs by (a size multiple, 0.05 to 20).`);
          [sx, sy] = [by, byY];
        } else if (e.axis === 'y') sy = -1;
        else sx = -1;
        // about its middle, in the coordinates it sits in
        const [cx, cy] = [box[0] + box[2] / 2, box[1] + box[3] / 2];
        prepend(el, `translate(${round(cx)} ${round(cy)}) scale(${round(sx)} ${round(sy)}) translate(${round(-cx)} ${round(-cy)})`);
        done++;
        return;
      }
      case 'order': {
        const el = find(e.part, i);
        if (!el) return;
        const parent = el.parentElement!;
        const sibs = partsIn(parent);
        const at = sibs.indexOf(el);
        if (e.to === 'front') parent.append(el);
        else if (e.to === 'back') (sibs[0] && sibs[0] !== el ? sibs[0].before(el) : null);
        else if (e.to === 'forward') sibs[at + 1]?.after(el);
        else if (e.to === 'backward') sibs[at - 1]?.before(el);
        else return void problems.push(`Edit ${i + 1}: order needs to: front, back, forward or backward.`);
        done++;
        return;
      }
      default:
        problems.push(`Edit ${i + 1}: "${String(e?.do).slice(0, 20)}" is not a command. Commands: replace, add, remove, recolor, move, scale, flip, order.`);
    }
  });
  return { svg: serialize(doc), done, problems };
}
