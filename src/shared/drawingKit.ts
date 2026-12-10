/**
 * The drawing vocabulary of the picture tool (docs/spec-picture-tool.md): a few tags the AI can write inside its SVG,
 * which are worked out here into plain SVG before the picture is cleaned. They give a drawing what is costly to write
 * by hand: many copies of a shape, each a little different, and terrain from a few numbers. Nothing runs: each tag is
 * read as numbers and colours, with limits, and the same tag always gives the same picture (its seed).
 *
 *   <ww-scatter href="#flower" count="40" x="0" y="700" width="1600" height="150" size="0.6-1.2" turn="-20-20"
 *               fill="#f6b9c2|#fff6e6" flip="0.5" opacity="0.8-1" seed="3"/>
 *   <ww-hills y="700" rise="60" bumps="5" fill="#9db77a" seed="2"/>             rolling ground to the bottom
 *   <ww-ridge y="520" rise="220" peaks="6" fill="#b1a8c7" snow="#fff" seed="4"/>  mountains (snow: caps, optional)
 *   <ww-grass x="0" y="880" width="1600" height="30" count="300" fill="#4a6a3f" seed="5"/>  blades in one path
 *   <ww-dots count="120" x="0" y="0" width="1600" height="400" size="0.6-2" fill="#fff" opacity="0.4-1" seed="6"/>
 *
 * Each becomes a group, keeping the tag's id (so the tool's edits can name it).
 *
 * Needs a DOM (DOMParser): it runs in the page's content script (and the tests).
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
/** Most shapes the tags of one picture may make, all together. */
export const MAX_MADE = 4000;
const TAGS = ['ww-scatter', 'ww-hills', 'ww-ridge', 'ww-grass', 'ww-dots'];

/** The same "random" numbers every time for one seed. */
export function dice(seed: number): { next: () => number; between: (a: number, b: number) => number; pick: <T>(list: T[]) => T; chance: (p: number) => boolean } {
  let s = Math.floor(seed) >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, between: (a, b) => a + next() * (b - a), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
/** A number attribute, kept within limits (or its default). */
function num(el: Element, name: string, dflt: number, lo: number, hi: number): number {
  const v = Number(el.getAttribute(name));
  return el.hasAttribute(name) && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
}
/** A range attribute: "0.6-1.2" (or "-20-20", or one number), kept within limits. */
function range(el: Element, name: string, dflt: [number, number], lo: number, hi: number): [number, number] {
  const m = /^\s*(-?[\d.]+)\s*(?:-\s*(-?[\d.]+))?\s*$/.exec(el.getAttribute(name) ?? '');
  if (!m) return dflt;
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return dflt;
  const clamp = (n: number) => Math.min(hi, Math.max(lo, n));
  return [clamp(Math.min(a, b)), clamp(Math.max(a, b))];
}
/** Colours to choose from: "#a|#b|#c" (only plain colours and the picture's own url(#…) paint). */
function colours(el: Element, name: string): string[] {
  return (el.getAttribute(name) ?? '')
    .split('|')
    .map((c) => c.trim())
    .filter((c) => /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|url\(#[\w-]+\))$/i.test(c))
    .slice(0, 12);
}

/** The picture's frame (for tags that run to its edges). */
function frame(root: Element): { x: number; y: number; w: number; h: number } {
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  return { x: 0, y: 0, w: parseFloat(root.getAttribute('width') ?? '') || 300, h: parseFloat(root.getAttribute('height') ?? '') || 300 };
}

/**
 * Works out every vocabulary tag in an SVG into plain SVG. Returns the SVG unchanged when it has none (or cannot be
 * read), and says what could not be made in `problems`.
 */
export function expandDrawing(svg: string): { svg: string; made: number; problems: string[] } {
  if (!/<ww-/.test(svg)) return { svg, made: 0, problems: [] };
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return { svg, made: 0, problems: ['The picture could not be read.'] };
  const box = frame(root);
  const problems: string[] = [];
  let made = 0;
  let auto = 0;
  const el = (name: string, attrs: Record<string, string | number>) => {
    const e = doc.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const tags = [...root.querySelectorAll('*')].filter((e) => TAGS.includes(e.localName));
  let full = false;
  for (const tag of tags) {
    const kind = tag.localName;
    // past the limit, the rest of the vocabulary is left out (said once)
    if (made >= MAX_MADE) {
      if (!full) problems.push(`The picture reached ${MAX_MADE} made shapes: the rest of its ww- tags were left out.`);
      full = true;
      tag.remove();
      continue;
    }
    const g = el('g', {});
    const id = tag.getAttribute('id');
    if (id) g.setAttribute('id', id);
    // the tag's own look (a transform, a filter, …) stays on its group (opacity is each copy's own)
    for (const a of ['transform', 'filter', 'clip-path', 'mask', 'style']) if (tag.hasAttribute(a)) g.setAttribute(a, tag.getAttribute(a)!);
    const d = dice(num(tag, 'seed', ++auto, 0, 1e9));
    const room = MAX_MADE - made;
    const x = num(tag, 'x', box.x, -1e5, 1e5);
    const y = num(tag, 'y', box.y, -1e5, 1e5);
    const w = num(tag, 'width', box.w, 0, 1e5);
    const h = num(tag, 'height', box.h, 0, 1e5);
    const fills = colours(tag, 'fill');
    if (kind === 'ww-scatter') {
      const ref = (tag.getAttribute('href') ?? tag.getAttributeNS(XLINK, 'href') ?? '').trim();
      if (!/^#[\w-]+$/.test(ref) || !doc.getElementById(ref.slice(1))) {
        problems.push(`ww-scatter${id ? ` "${id}"` : ''}: href must name a shape in the picture (#its-id).`);
        tag.remove();
        continue;
      }
      const count = Math.min(num(tag, 'count', 20, 0, 1000), room);
      const size = range(tag, 'size', [1, 1], 0.02, 20);
      const turn = range(tag, 'turn', [0, 0], -360, 360);
      const alpha = range(tag, 'opacity', [1, 1], 0, 1);
      const flip = num(tag, 'flip', 0, 0, 1);
      // back to front by height, so lower copies (nearer) are drawn over higher ones
      const spots = Array.from({ length: count }, () => ({ px: x + d.next() * w, py: y + d.next() * h, k: d.between(size[0], size[1]), t: d.between(turn[0], turn[1]), f: d.chance(flip), a: d.between(alpha[0], alpha[1]), c: fills.length ? d.pick(fills) : '' })).sort((p, q) => p.py - q.py);
      for (const s of spots) {
        const use = el('use', { href: ref, transform: `translate(${r1(s.px)} ${r1(s.py)}) rotate(${r1(s.t)}) scale(${s.f ? -r2(s.k) : r2(s.k)} ${r2(s.k)})` });
        if (s.c) use.setAttribute('fill', s.c);
        if (s.a < 1) use.setAttribute('opacity', String(r2(s.a)));
        g.append(use);
      }
      made += count;
    } else if (kind === 'ww-hills' || kind === 'ww-ridge') {
      const base = num(tag, 'y', box.y + box.h * 0.7, -1e5, 1e5);
      const rise = num(tag, 'rise', kind === 'ww-hills' ? 60 : 200, 0, 1e4);
      const n = Math.round(num(tag, kind === 'ww-hills' ? 'bumps' : 'peaks', kind === 'ww-hills' ? 5 : 6, 1, 60));
      const [left, right, bottom] = [box.x, box.x + box.w, box.y + box.h];
      const step = box.w / n;
      const fill = fills[0] ?? (kind === 'ww-hills' ? '#8fae6f' : '#b1a8c7');
      if (kind === 'ww-hills') {
        let last = base + d.between(-rise, rise) / 2;
        let p = `M${r1(left)} ${r1(bottom)}V${r1(last)}`;
        for (let i = 0; i < n; i++) {
          const to = base + d.between(-rise, rise) / 2;
          p += `C${r1(left + (i + 0.4) * step)} ${r1(last)} ${r1(left + (i + 0.6) * step)} ${r1(to)} ${r1(left + (i + 1) * step)} ${r1(to)}`;
          last = to;
        }
        g.append(el('path', { d: `${p}V${r1(bottom)}Z`, fill }));
      } else {
        // peaks and valleys, with a little unevenness on each slope
        const pts: [number, number][] = [[left, base]];
        for (let i = 0; i < n; i++) {
          const px = left + (i + d.between(0.3, 0.7)) * step;
          const top = base - rise * d.between(0.45, 1);
          pts.push([px - step * 0.22, base - (base - top) * d.between(0.45, 0.62)], [px, top], [px + step * 0.24, base - (base - top) * d.between(0.4, 0.58)], [left + (i + 1) * step, base - rise * d.between(0, 0.18)]);
        }
        g.append(el('path', { d: `M${r1(left)} ${r1(bottom)}${pts.map(([a, b]) => `L${r1(a)} ${r1(b)}`).join('')}L${r1(right)} ${r1(bottom)}Z`, fill }));
        const snow = colours(tag, 'snow')[0];
        if (snow) {
          // a cap on each peak, down a quarter of its height, with a ragged lower edge
          let caps = '';
          for (let i = 1; i < pts.length - 1; i += 4) {
            const [ax, ay] = pts[i];
            const [px, py] = pts[i + 1];
            const [bx, by] = pts[i + 2];
            const k = 0.3;
            const [lx, ly] = [px + (ax - px) * k, py + (ay - py) * k];
            const [rx, ry] = [px + (bx - px) * k, py + (by - py) * k];
            caps += `M${r1(px)} ${r1(py)}L${r1(lx)} ${r1(ly)}L${r1(lx + (px - lx) * 0.35)} ${r1(ly - 4)}L${r1(px)} ${r1(ly + 6)}L${r1(rx - (rx - px) * 0.35)} ${r1(ry - 4)}L${r1(rx)} ${r1(ry)}Z`;
          }
          g.append(el('path', { d: caps, fill: snow }));
        }
      }
      made += 1;
    } else if (kind === 'ww-grass') {
      const count = Math.min(num(tag, 'count', 200, 0, 3000), room * 4);
      let p = '';
      for (let i = 0; i < count; i++) {
        const bx = x + d.next() * w;
        const bh = h * d.between(0.5, 1);
        const lean = d.between(-0.5, 0.5) * bh;
        const by = y + h;
        p += `M${r1(bx - 1.6)} ${r1(by)}Q${r1(bx + lean * 0.3)} ${r1(by - bh * 0.6)} ${r1(bx + lean)} ${r1(by - bh)}Q${r1(bx + lean * 0.3 + 1)} ${r1(by - bh * 0.5)} ${r1(bx + 1.6)} ${r1(by)}Z`;
      }
      g.append(el('path', { d: p, fill: fills[0] ?? '#4a6a3f' }));
      made += Math.ceil(count / 4);
    } else if (kind === 'ww-dots') {
      const count = Math.min(num(tag, 'count', 60, 0, 2000), room);
      const size = range(tag, 'size', [1, 2], 0.1, 200);
      const alpha = range(tag, 'opacity', [1, 1], 0, 1);
      for (let i = 0; i < count; i++) {
        const c = el('circle', { cx: r1(x + d.next() * w), cy: r1(y + d.next() * h), r: r2(d.between(size[0], size[1])), fill: fills.length ? d.pick(fills) : '#ffffff' });
        const a = d.between(alpha[0], alpha[1]);
        if (a < 1) c.setAttribute('opacity', String(r2(a)));
        g.append(c);
      }
      made += count;
    }
    tag.replaceWith(g);
  }
  if (made >= MAX_MADE) problems.push(`The tags made as many shapes as one picture may have (${MAX_MADE}); some were left out.`);
  return { svg: new XMLSerializer().serializeToString(root), made, problems };
}
