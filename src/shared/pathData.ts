/**
 * An SVG path's data as a list of absolute segments, for editing it point by point (the admin's SVG studio; later the
 * extension's). Every command is read (relative ones made absolute; H and V become L, S and T become C and Q with their
 * reflected control points), so each segment is one of M, L, C, Q, A or Z, and written back as it is now.
 */
export type Seg =
  | { c: 'M' | 'L'; p: [number, number] }
  | { c: 'C'; p: [number, number, number, number, number, number] }
  | { c: 'Q'; p: [number, number, number, number] }
  | { c: 'A'; p: [number, number, number, number, number, number, number] }
  | { c: 'Z'; p: [] };

export interface Pt {
  x: number;
  y: number;
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** The path's segments; null when it cannot be read at all (an empty path is an empty list). */
export function parsePath(d: string): Seg[] | null {
  const out: Seg[] = [];
  let i = 0;
  const s = d.trim();
  const space = () => {
    while (i < s.length && /[\s,]/.test(s[i])) i++;
  };
  const number = (): number | null => {
    space();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  // arc flags may be written without anything between them ("a1 1 0 011 1")
  const flag = (): number | null => {
    space();
    if (s[i] === '0' || s[i] === '1') return Number(s[i++]);
    return null;
  };
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  /** The last control point, for S and T. */
  let lastC: Pt | null = null;
  let lastQ: Pt | null = null;
  let cmd = '';
  while (true) {
    space();
    if (i >= s.length) break;
    if (/[a-zA-Z]/.test(s[i])) cmd = s[i++];
    else if (!cmd) return null;
    const up = cmd.toUpperCase();
    const rel = cmd !== up;
    if (!(up in ARGS)) return null;
    if (up === 'Z') {
      out.push({ c: 'Z', p: [] });
      x = sx;
      y = sy;
      lastC = lastQ = null;
      cmd = '';
      continue;
    }
    const n: number[] = [];
    for (let k = 0; k < ARGS[up]; k++) {
      const v = up === 'A' && (k === 3 || k === 4) ? flag() : number();
      if (v === null) return out.length ? out : null;
      n.push(v);
    }
    const ax = (v: number) => (rel ? x + v : v);
    const ay = (v: number) => (rel ? y + v : v);
    let c: Pt | null = null;
    let q: Pt | null = null;
    switch (up) {
      case 'M':
        x = ax(n[0]);
        y = ay(n[1]);
        sx = x;
        sy = y;
        out.push({ c: 'M', p: [x, y] });
        // further pairs after a move are lines
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        x = ax(n[0]);
        y = ay(n[1]);
        out.push({ c: 'L', p: [x, y] });
        break;
      case 'H':
        x = rel ? x + n[0] : n[0];
        out.push({ c: 'L', p: [x, y] });
        break;
      case 'V':
        y = rel ? y + n[0] : n[0];
        out.push({ c: 'L', p: [x, y] });
        break;
      case 'C': {
        const p: [number, number, number, number, number, number] = [ax(n[0]), ay(n[1]), ax(n[2]), ay(n[3]), ax(n[4]), ay(n[5])];
        out.push({ c: 'C', p });
        c = { x: p[2], y: p[3] };
        [x, y] = [p[4], p[5]];
        break;
      }
      case 'S': {
        const r1: Pt = lastC ? { x: 2 * x - lastC.x, y: 2 * y - lastC.y } : { x, y };
        const p: [number, number, number, number, number, number] = [r1.x, r1.y, ax(n[0]), ay(n[1]), ax(n[2]), ay(n[3])];
        out.push({ c: 'C', p });
        c = { x: p[2], y: p[3] };
        [x, y] = [p[4], p[5]];
        break;
      }
      case 'Q': {
        const p: [number, number, number, number] = [ax(n[0]), ay(n[1]), ax(n[2]), ay(n[3])];
        out.push({ c: 'Q', p });
        q = { x: p[0], y: p[1] };
        [x, y] = [p[2], p[3]];
        break;
      }
      case 'T': {
        const r: Pt = lastQ ? { x: 2 * x - lastQ.x, y: 2 * y - lastQ.y } : { x, y };
        const p: [number, number, number, number] = [r.x, r.y, ax(n[0]), ay(n[1])];
        out.push({ c: 'Q', p });
        q = r;
        [x, y] = [p[2], p[3]];
        break;
      }
      case 'A': {
        const p: [number, number, number, number, number, number, number] = [Math.abs(n[0]), Math.abs(n[1]), n[2], n[3] ? 1 : 0, n[4] ? 1 : 0, ax(n[5]), ay(n[6])];
        out.push({ c: 'A', p });
        [x, y] = [p[5], p[6]];
        break;
      }
    }
    lastC = c;
    lastQ = q;
  }
  return out;
}

const num = (v: number): string => String(Math.round(v * 100) / 100);

/** The segments written as a path's data. */
export function writePath(segs: Seg[]): string {
  return segs.map((s) => s.c + s.p.map(num).join(' ')).join('');
}

/** Where each segment ends (Z: back at where its part began), and where it starts. */
export function ends(segs: Seg[]): { start: Pt; end: Pt }[] {
  let at: Pt = { x: 0, y: 0 };
  let begin: Pt = at;
  return segs.map((s) => {
    const start = at;
    if (s.c === 'Z') at = begin;
    else {
      const p = s.p as number[];
      at = { x: p[p.length - 2], y: p[p.length - 1] };
      if (s.c === 'M') begin = at;
    }
    return { start, end: at };
  });
}

/** A point of the path that can be moved: the end of a segment, or one of its control points. */
export interface Handle {
  seg: number;
  /** Which number of the segment's own is its x (the y is the next). */
  at: number;
  kind: 'anchor' | 'control';
}

export function handlesOf(segs: Seg[]): Handle[] {
  const out: Handle[] = [];
  segs.forEach((s, i) => {
    if (s.c === 'C') out.push({ seg: i, at: 0, kind: 'control' }, { seg: i, at: 2, kind: 'control' });
    if (s.c === 'Q') out.push({ seg: i, at: 0, kind: 'control' });
    if (s.c !== 'Z') out.push({ seg: i, at: s.p.length - 2, kind: 'anchor' });
  });
  return out;
}

export const pointOf = (segs: Seg[], h: Handle): Pt => ({ x: (segs[h.seg].p as number[])[h.at], y: (segs[h.seg].p as number[])[h.at + 1] });

/**
 * A point moved by (dx, dy). Moving where a segment ends brings the control points either side of it along (as drawing
 * programs do), so curves keep their shape at that point.
 */
export const movePoint = (segs: Seg[], h: Handle, dx: number, dy: number): Seg[] => moveHandles(segs, [h], dx, dy);

/**
 * Several points moved by (dx, dy) together: each number of the path moves once, however many of the picked points
 * bring it along (an end and its own control point picked together move as one).
 */
export function moveHandles(segs: Seg[], handles: Handle[], dx: number, dy: number): Seg[] {
  const out = segs.map((s) => ({ ...s, p: [...s.p] }) as Seg);
  const moving = new Set<string>();
  const add = (i: number, at: number) => {
    const p = out[i]?.p as number[] | undefined;
    if (p && at + 1 < p.length) moving.add(`${i}:${at}`);
  };
  for (const h of handles) {
    add(h.seg, h.at);
    if (h.kind === 'anchor') {
      if (out[h.seg].c === 'C') add(h.seg, 2);
      if (out[h.seg + 1]?.c === 'C') add(h.seg + 1, 0);
    }
  }
  for (const key of moving) {
    const [i, at] = key.split(':').map(Number);
    const p = out[i].p as number[];
    p[at] += dx;
    p[at + 1] += dy;
  }
  return out;
}

/** The point where a segment ends taken away: the segment goes (a part's start: the next point starts the part instead). */
export function removePoint(segs: Seg[], seg: number): Seg[] {
  const out = segs.map((s) => ({ ...s, p: [...s.p] }) as Seg);
  const s = out[seg];
  if (!s || s.c === 'Z') return out;
  if (s.c === 'M') {
    const next = out[seg + 1];
    if (next && next.c !== 'Z' && next.c !== 'M') {
      const p = next.p as number[];
      out[seg + 1] = { c: 'M', p: [p[p.length - 2], p[p.length - 1]] };
    } else if (next?.c === 'Z') out.splice(seg + 1, 1);
  }
  out.splice(seg, 1);
  return out;
}

const mid = (a: Pt, b: Pt, t = 0.5): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** A point added half way along a segment, without changing its shape (not on an arc: straighten or curve it first). */
export function splitSegment(segs: Seg[], seg: number): Seg[] | null {
  const s = segs[seg];
  const { start } = ends(segs)[seg] ?? {};
  if (!s || !start) return null;
  const out = segs.map((x) => ({ ...x, p: [...x.p] }) as Seg);
  if (s.c === 'L' || s.c === 'Z') {
    const end = ends(segs)[seg].end;
    const m = mid(start, end);
    out.splice(seg, 0, { c: 'L', p: [m.x, m.y] });
    return out;
  }
  if (s.c === 'C') {
    const [p1, p2, p3] = [{ x: s.p[0], y: s.p[1] }, { x: s.p[2], y: s.p[3] }, { x: s.p[4], y: s.p[5] }];
    const a = mid(start, p1);
    const b = mid(p1, p2);
    const c = mid(p2, p3);
    const ab = mid(a, b);
    const bc = mid(b, c);
    const m = mid(ab, bc);
    out.splice(seg, 1, { c: 'C', p: [a.x, a.y, ab.x, ab.y, m.x, m.y] }, { c: 'C', p: [bc.x, bc.y, c.x, c.y, p3.x, p3.y] });
    return out;
  }
  if (s.c === 'Q') {
    const [p1, p2] = [{ x: s.p[0], y: s.p[1] }, { x: s.p[2], y: s.p[3] }];
    const a = mid(start, p1);
    const b = mid(p1, p2);
    const m = mid(a, b);
    out.splice(seg, 1, { c: 'Q', p: [a.x, a.y, m.x, m.y] }, { c: 'Q', p: [b.x, b.y, p2.x, p2.y] });
    return out;
  }
  return null;
}

/** A segment made straight. */
export function straighten(segs: Seg[], seg: number): Seg[] {
  const s = segs[seg];
  if (!s || s.c === 'M' || s.c === 'Z' || s.c === 'L') return segs;
  const p = s.p as number[];
  return segs.map((x, i) => (i === seg ? { c: 'L', p: [p[p.length - 2], p[p.length - 1]] } : x));
}

/** A straight (or quadratic) segment made a curve with two control points, which can then be pulled. */
export function curve(segs: Seg[], seg: number): Seg[] {
  const s = segs[seg];
  const se = ends(segs)[seg];
  if (!s || !se) return segs;
  let p: [number, number, number, number, number, number] | null = null;
  if (s.c === 'L' || s.c === 'A') {
    const a = mid(se.start, se.end, 1 / 3);
    const b = mid(se.start, se.end, 2 / 3);
    p = [a.x, a.y, b.x, b.y, se.end.x, se.end.y];
  } else if (s.c === 'Q') {
    const q = { x: s.p[0], y: s.p[1] };
    const a = mid(se.start, q, 2 / 3);
    const b = mid(se.end, q, 2 / 3);
    p = [a.x, a.y, b.x, b.y, se.end.x, se.end.y];
  }
  return p ? segs.map((x, i) => (i === seg ? { c: 'C', p: p! } : x)) : segs;
}

/** Whether the part a segment is in is closed, and that changed. */
export function toggleClosed(segs: Seg[], seg: number): Seg[] {
  let from = seg;
  while (from > 0 && segs[from].c !== 'M') from--;
  let to = seg;
  while (to + 1 < segs.length && segs[to + 1].c !== 'M') to++;
  const out = [...segs];
  if (out[to].c === 'Z') out.splice(to, 1);
  else out.splice(to + 1, 0, { c: 'Z', p: [] });
  return out;
}

/** A plain shape's outline as path data (rect, circle, ellipse, line, polyline, polygon); null for anything else. */
export function shapeToPath(tag: string, a: (name: string) => number, points?: string): string | null {
  const k = 0.5522847498;
  switch (tag) {
    case 'rect': {
      const [x, y, w, h] = [a('x'), a('y'), a('width'), a('height')];
      let rx = a('rx');
      let ry = a('ry');
      if (!rx && ry) rx = ry;
      if (!ry && rx) ry = rx;
      rx = Math.min(rx, w / 2);
      ry = Math.min(ry, h / 2);
      if (!rx) return `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
      return `M${x + rx} ${y}L${x + w - rx} ${y}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}L${x + w} ${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}L${x + rx} ${y + h}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}L${x} ${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
    }
    case 'circle':
    case 'ellipse': {
      const [cx, cy] = [a('cx'), a('cy')];
      const rx = tag === 'circle' ? a('r') : a('rx');
      const ry = tag === 'circle' ? a('r') : a('ry');
      // four curves, so each quarter has points to pull
      const [ox, oy] = [rx * k, ry * k];
      return `M${cx + rx} ${cy}C${cx + rx} ${cy + oy} ${cx + ox} ${cy + ry} ${cx} ${cy + ry}C${cx - ox} ${cy + ry} ${cx - rx} ${cy + oy} ${cx - rx} ${cy}C${cx - rx} ${cy - oy} ${cx - ox} ${cy - ry} ${cx} ${cy - ry}C${cx + ox} ${cy - ry} ${cx + rx} ${cy - oy} ${cx + rx} ${cy}Z`;
    }
    case 'line':
      return `M${a('x1')} ${a('y1')}L${a('x2')} ${a('y2')}`;
    case 'polyline':
    case 'polygon': {
      const n = (points ?? '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
      if (n.length < 4) return null;
      let d = `M${n[0]} ${n[1]}`;
      for (let i = 2; i + 1 < n.length; i += 2) d += `L${n[i]} ${n[i + 1]}`;
      return tag === 'polygon' ? `${d}Z` : d;
    }
  }
  return null;
}
