/**
 * The design runtime (spec §8): the model's JavaScript runs here, inside a QuickJS interpreter compiled to WebAssembly
 * (vm.ts), which itself runs in a Worker in the extension's sandbox page. The interpreter has the language and nothing
 * else: no page, no extension API, no network, no timers; its memory, its stack and its running time are capped from
 * outside. The code gets a frozen copy of the scene, the brief and the session's pictures, pure helpers, and a `draft`
 * that only writes down operations. What goes back is data: new pictures (SVG text) and a batch (ops.ts), both checked
 * again outside. The code is never kept.
 *
 * designRuntime is turned into text and evaluated in the interpreter, so it must stand alone: everything it uses is
 * inside it, and it uses nothing but the language itself.
 */

export interface DesignJob {
  code: string;
  scene: unknown;
  theme: unknown;
  /** The session's pictures: id, size, what they show; with their SVG when the code may read it. */
  assets: { id: string; w: number; h: number; about: string; parts: string; svg?: string }[];
  /** What the draft holds now (ids of decorations, styled groups), for the code to read. */
  draft: unknown;
  /** The next free picture number. */
  nextAsset: number;
  limits: { maxAssets: number; maxSvgChars: number; maxOps: number };
}

export interface DesignJobResult {
  ok: boolean;
  /** New pictures, in order (a4, a5, …). */
  assets?: { id: string; svg: string; about: string }[];
  batch?: unknown;
  /** What the code returned (small), and what it logged. */
  value?: string;
  logs?: string[];
  error?: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The runtime itself: the helpers, and one function that takes a job (as JSON text) and answers with its result (as
 * JSON text). It is evaluated INSIDE the interpreter (vm.ts), where nothing but the language exists: no page, no
 * worker, no network, no timers. Text in and text out is all that crosses.
 */
export function designRuntime(): (jobText: string) => string {
  const f = (n: number) => Math.round(n * 10) / 10;
  const finite = (n: unknown, usual = 0) => (typeof n === 'number' && Number.isFinite(n) ? n : usual);
  const deepFreeze = (o: any): any => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const k of Object.keys(o)) deepFreeze(o[k]);
    }
    return o;
  };

  /** The same "random" numbers every time for one seed (a number or a string). */
  const rand = (seed: number | string = 1) => {
    let s = 0;
    if (typeof seed === 'string') for (let i = 0; i < seed.length; i++) s = (Math.imul(s, 31) + seed.charCodeAt(i)) | 0;
    else s = Math.floor(finite(seed, 1));
    s >>>= 0;
    const next = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const between = (a: number, b: number) => a + next() * (b - a);
    const int = (a: number, b: number) => Math.floor(a + next() * (b - a + 1));
    const pick = (list: any[]) => list[Math.floor(next() * list.length)];
    const chance = (p = 0.5) => next() < p;
    // (the names a designer reaches for first are taken too: a failed run costs a whole rewrite of the picture)
    return { next, random: next, between, float: between, range: between, uniform: between, int, integer: int, pick, choice: pick, chance, bool: chance, shuffle: (list: any[]) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    } };
  };

  // ---- colour ---------------------------------------------------------------------------------------------------
  const parse = (c: string): [number, number, number, number] => {
    const s = String(c).trim().toLowerCase();
    let m = /^#([0-9a-f]{3,8})$/.exec(s);
    if (m) {
      let h = m[1];
      if (h.length <= 4) h = [...h].map((x) => x + x).join('');
      const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
      return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
    }
    m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      return [p[0] || 0, p[1] || 0, p[2] || 0, p[3] === undefined ? 1 : p[3]];
    }
    return [128, 128, 128, 1];
  };
  const hex = (r: number, g2: number, b: number, a = 1) => {
    const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g2)}${h(b)}${a < 1 ? h(a * 255) : ''}`;
  };
  const lum = (c: string) => {
    const [r, g2, b] = parse(c).map((v, i) => (i < 3 ? (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)) : v));
    return 0.2126 * r + 0.7152 * g2 + 0.0722 * b;
  };
  const toHsl = (c: string): [number, number, number] => {
    const [r0, g0, b0] = parse(c);
    const r = r0 / 255, g2 = g0 / 255, b = b0 / 255;
    const max = Math.max(r, g2, b), min = Math.min(r, g2, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g2 - b) / d + (g2 < b ? 6 : 0) : max === g2 ? (b - r) / d + 2 : (r - g2) / d + 4;
    return [h * 60, s, l];
  };
  const fromHsl = (h: number, s: number, l: number): string => {
    const k = (n: number) => (n + ((h % 360) + 360) % 360 / 30) % 12;
    const a = Math.min(1, Math.max(0, s)) * Math.min(l, 1 - l);
    const ch = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
    return hex(ch(0), ch(8), ch(4));
  };
  const color = {
    parse,
    hex,
    mix: (a: string, b: string, t = 0.5) => {
      const x = parse(a), y = parse(b);
      return hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t, x[3] + (y[3] - x[3]) * t);
    },
    lighten: (c: string, by = 0.1) => { const [h, s, l] = toHsl(c); return fromHsl(h, s, Math.min(1, l + by)); },
    darken: (c: string, by = 0.1) => { const [h, s, l] = toHsl(c); return fromHsl(h, s, Math.max(0, l - by)); },
    saturate: (c: string, by = 0.1) => { const [h, s, l] = toHsl(c); return fromHsl(h, Math.min(1, Math.max(0, s + by)), l); },
    rotate: (c: string, deg = 30) => { const [h, s, l] = toHsl(c); return fromHsl(h + deg, s, l); },
    alpha: (c: string, a = 0.5) => { const [r, g2, b] = parse(c); return `rgba(${Math.round(r)}, ${Math.round(g2)}, ${Math.round(b)}, ${Math.round(a * 100) / 100})`; },
    hsl: fromHsl,
    toHsl,
    luminance: lum,
    /** WCAG contrast ratio of two solid colours. */
    contrast: (a: string, b: string) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; },
    /** `text` moved lighter or darker until it reads on `bg` (4.5:1 unless told otherwise). */
    readable: (text: string, bg: string, ratio = 4.5) => {
      const dark = lum(bg) > 0.4;
      let [h, s, l] = toHsl(text);
      for (let i = 0; i < 40; i++) {
        const c = fromHsl(h, s, l);
        const x = lum(c), y = lum(bg);
        if ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= ratio) return c;
        l = dark ? Math.max(0, l - 0.03) : Math.min(1, l + 0.03);
      }
      return dark ? '#111111' : '#ffffff';
    },
    /** n colours stepping through the given ones. */
    scale: (stops: string[], n: number) => Array.from({ length: Math.max(1, n) }, (_v, i) => {
      if (stops.length < 2) return stops[0] ?? '#888888';
      const t = n <= 1 ? 0 : (i / (n - 1)) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(t));
      return color.mix(stops[k], stops[k + 1], t - k);
    }),
  };

  // ---- noise ----------------------------------------------------------------------------------------------------
  /** Smooth 2D noise in 0–1 for a seed: noise(seed)(x, y); .fbm(x, y, octaves) for layered detail. */
  const noise = (seed: number | string = 1) => {
    const r = rand(seed);
    const perm = r.shuffle(Array.from({ length: 256 }, (_v, i) => i));
    const at = (x: number, y: number) => perm[(perm[x & 255] + y) & 255] / 255;
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const n = (x: number, y: number) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const u = smooth(x - xi), v = smooth(y - yi);
      const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    (n as any).fbm = (x: number, y: number, octaves = 4) => {
      let sum = 0, amp = 0.5, total = 0;
      for (let i = 0; i < Math.min(8, octaves); i++) {
        sum += n(x, y) * amp;
        total += amp;
        x *= 2; y *= 2; amp /= 2;
      }
      return sum / total;
    };
    return n as ((x: number, y: number) => number) & { fbm: (x: number, y: number, octaves?: number) => number };
  };

  // ---- geometry -------------------------------------------------------------------------------------------------
  type Box = [number, number, number, number];
  const overlaps = (a: Box, b: Box, pad = 0) => a[0] < b[0] + b[2] + pad && a[0] + a[2] + pad > b[0] && a[1] < b[1] + b[3] + pad && a[1] + a[3] + pad > b[1];
  const geo = {
    overlaps,
    inset: (b: Box, n: number): Box => [b[0] + n, b[1] + n, Math.max(0, b[2] - 2 * n), Math.max(0, b[3] - 2 * n)],
    center: (b: Box) => ({ x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 }),
    polar: (cx: number, cy: number, r: number, deg: number) => ({ x: cx + r * Math.cos((deg * Math.PI) / 180), y: cy + r * Math.sin((deg * Math.PI) / 180) }),
    /** A rounded rectangle as path data (in the box's own coordinates unless at is given). */
    roundedRect: (w: number, h: number, r = 0, at: { x?: number; y?: number; offset?: number } = {}) => {
      const o = finite(at.offset), x = finite(at.x) - o, y = finite(at.y) - o;
      const W = w + 2 * o, H = h + 2 * o, R = Math.max(0, Math.min(r + o, W / 2, H / 2));
      return `M${f(x + R)} ${f(y)}H${f(x + W - R)}A${f(R)} ${f(R)} 0 0 1 ${f(x + W)} ${f(y + R)}V${f(y + H - R)}A${f(R)} ${f(R)} 0 0 1 ${f(x + W - R)} ${f(y + H)}H${f(x + R)}A${f(R)} ${f(R)} 0 0 1 ${f(x)} ${f(y + H - R)}V${f(y + R)}A${f(R)} ${f(R)} 0 0 1 ${f(x + R)} ${f(y)}Z`;
    },
    /** Points along a rounded rectangle's outline, evenly spaced, each with the angle the outline runs at (degrees). */
    alongRect: (w: number, h: number, opts: { r?: number; spacing?: number; offset?: number; x?: number; y?: number } = {}) => {
      const o = finite(opts.offset), x0 = finite(opts.x) - o, y0 = finite(opts.y) - o;
      const W = w + 2 * o, H = h + 2 * o, R = Math.max(0, Math.min(finite(opts.r) + o, W / 2, H / 2));
      const spacing = Math.max(2, finite(opts.spacing, 20));
      const segs: { len: number; at: (t: number) => { x: number; y: number; angle: number } }[] = [];
      const line = (ax: number, ay: number, bx: number, by: number, angle: number) => segs.push({ len: Math.hypot(bx - ax, by - ay), at: (t) => ({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, angle }) });
      const arc = (cx: number, cy: number, from: number) => segs.push({ len: (Math.PI / 2) * R, at: (t) => ({ x: cx + R * Math.cos(from + (t * Math.PI) / 2), y: cy + R * Math.sin(from + (t * Math.PI) / 2), angle: ((from + (t * Math.PI) / 2) * 180) / Math.PI + 90 }) });
      line(x0 + R, y0, x0 + W - R, y0, 0);
      if (R) arc(x0 + W - R, y0 + R, -Math.PI / 2);
      line(x0 + W, y0 + R, x0 + W, y0 + H - R, 90);
      if (R) arc(x0 + W - R, y0 + H - R, 0);
      line(x0 + W - R, y0 + H, x0 + R, y0 + H, 180);
      if (R) arc(x0 + R, y0 + H - R, Math.PI / 2);
      line(x0, y0 + H - R, x0, y0 + R, 270);
      if (R) arc(x0 + R, y0 + R, Math.PI);
      const total = segs.reduce((s, x) => s + x.len, 0);
      const count = Math.min(2000, Math.max(1, Math.round(total / spacing)));
      const out: { x: number; y: number; angle: number }[] = [];
      for (let i = 0; i < count; i++) {
        let d = (i / count) * total;
        for (const s of segs) {
          if (d <= s.len || s === segs[segs.length - 1]) {
            const p = s.at(s.len ? Math.min(1, d / s.len) : 0);
            out.push({ x: f(p.x), y: f(p.y), angle: f(p.angle) });
            break;
          }
          d -= s.len;
        }
      }
      return out;
    },
    /** Points along a line of points, evenly spaced, with the direction at each. */
    alongPoints: (points: [number, number][], spacing = 20) => {
      const out: { x: number; y: number; angle: number }[] = [];
      let carry = 0;
      for (let i = 0; i + 1 < points.length && out.length < 2000; i++) {
        const [ax, ay] = points[i], [bx, by] = points[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
        const step = Math.max(2, spacing);
        let d = carry;
        for (; d <= len; d += step) out.push({ x: f(ax + ((bx - ax) * d) / (len || 1)), y: f(ay + ((by - ay) * d) / (len || 1)), angle: f(angle) });
        carry = d - len;
      }
      return out;
    },
    /** A smooth curve through points, as path data. */
    smooth: (points: [number, number][], closed = false, tension = 0.5) => {
      const n = points.length;
      if (n < 2) return '';
      const p = (i: number) => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
      let d = `M${f(points[0][0])} ${f(points[0][1])}`;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
        const k = tension / 3 * 2;
        d += `C${f(p1[0] + (p2[0] - p0[0]) * k / 2)} ${f(p1[1] + (p2[1] - p0[1]) * k / 2)} ${f(p2[0] - (p3[0] - p1[0]) * k / 2)} ${f(p2[1] - (p3[1] - p1[1]) * k / 2)} ${f(p2[0])} ${f(p2[1])}`;
      }
      return closed ? `${d}Z` : d;
    },
    /** An organic closed shape around a centre (a leaf pad, a cloud, a stone), as path data. */
    blob: (cx: number, cy: number, r: number, opts: { points?: number; jitter?: number; seed?: number | string; squash?: number } = {}) => {
      const n = Math.max(3, Math.min(40, Math.round(finite(opts.points, 8))));
      const d = rand(opts.seed ?? 1);
      const pts: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = r * (1 + d.between(-1, 1) * finite(opts.jitter, 0.25));
        pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a) * finite(opts.squash, 1)]);
      }
      return geo.smooth(pts, true);
    },
    /** n points in a box, spread out (never closer than minDist when it fits), never inside the avoid boxes. */
    scatter: (box: Box, n: number, opts: { seed?: number | string; minDist?: number; avoid?: Box[]; pad?: number } = {}) => {
      const d = rand(opts.seed ?? 1);
      const out: { x: number; y: number }[] = [];
      const min = Math.max(0, finite(opts.minDist));
      const avoid = opts.avoid ?? [];
      const want = Math.min(3000, Math.max(0, Math.floor(n)));
      for (let tries = 0; out.length < want && tries < want * 30; tries++) {
        const x = box[0] + d.next() * box[2], y = box[1] + d.next() * box[3];
        if (avoid.some((a) => overlaps([x, y, 0, 0], a, finite(opts.pad, 4)))) continue;
        if (min && out.some((p) => Math.hypot(p.x - x, p.y - y) < min)) continue;
        out.push({ x: f(x), y: f(y) });
      }
      return out;
    },
    /** The largest empty rectangles of a box that the avoid boxes leave free (most room first). */
    freeSpace: (box: Box, avoid: Box[], opts: { minW?: number; minH?: number; cell?: number; max?: number } = {}) => {
      const cell = Math.max(8, finite(opts.cell, 24));
      const cols = Math.min(160, Math.floor(box[2] / cell)), rows = Math.min(160, Math.floor(box[3] / cell));
      const blocked: boolean[][] = Array.from({ length: rows }, (_r, y) => Array.from({ length: cols }, (_c, x) => avoid.some((a) => overlaps([box[0] + x * cell, box[1] + y * cell, cell, cell], a))));
      const found: Box[] = [];
      const heights = new Array(cols).fill(0);
      const best: { area: number; box: Box }[] = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) heights[x] = blocked[y][x] ? 0 : heights[x] + 1;
        const stack: number[] = [];
        for (let x = 0; x <= cols; x++) {
          const h = x === cols ? 0 : heights[x];
          while (stack.length && heights[stack[stack.length - 1]] >= h) {
            const top = stack.pop()!;
            const left = stack.length ? stack[stack.length - 1] + 1 : 0;
            const w = x - left, hh = heights[top];
            if (w * cell >= finite(opts.minW, 48) && hh * cell >= finite(opts.minH, 48)) best.push({ area: w * hh, box: [box[0] + left * cell, box[1] + (y - hh + 1) * cell, w * cell, hh * cell] });
          }
          stack.push(x);
        }
      }
      best.sort((a, b) => b.area - a.area);
      for (const b of best) {
        if (found.length >= Math.min(12, finite(opts.max, 6))) break;
        if (!found.some((k) => overlaps(k, b.box))) found.push(b.box);
      }
      return found;
    },
  };

  // ---- SVG ------------------------------------------------------------------------------------------------------
  const stops = (list: [number, string, number?][]) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
  // What a shape is given beside its numbers, as designers write it: a fill and extra attributes as text
  // ('opacity="0.6"'), or one object for both ({fill, stroke, strokeWidth, opacity}). A run that fails on the form of
  // an argument costs a whole rewrite of the picture, so every usual form is read.
  const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const attrs = (v: unknown, skip: string[] = []): string =>
    typeof v === 'string' ? v : v && typeof v === 'object' ? Object.entries(v as Record<string, unknown>).filter(([k, x]) => !skip.includes(k) && k !== 'turn' && (typeof x === 'string' || typeof x === 'number')).map(([k, x]) => `${kebab(k)}="${String(x).replace(/"/g, "'")}"`).join(' ') : '';
  const paint = (fill: unknown, more: unknown): { fill: string; more: string; turn: number } => {
    const own = fill && typeof fill === 'object' ? (fill as Record<string, unknown>) : null;
    const extra = more && typeof more === 'object' ? (more as Record<string, unknown>) : null;
    const colour = typeof fill === 'string' && fill ? fill : typeof own?.fill === 'string' ? own.fill : typeof extra?.fill === 'string' ? extra.fill : 'none';
    return { fill: colour, more: [own ? attrs(own, ['fill']) : '', attrs(more, ['fill'])].filter(Boolean).join(' '), turn: finite((own?.turn ?? extra?.turn) as number, 0) };
  };
  const str = (body: unknown): string => (Array.isArray(body) ? body.flat(4).map(String).join('') : String(body ?? ''));
  class Group {
    private body: string[] = [];
    constructor(private id: string, private more: string) {}
    add(...s: unknown[]) { this.body.push(str(s)); return this; }
    part(id: string, ...s: unknown[]) { this.body.push(`<g id="${String(id).replace(/[^\w-]/g, '-')}">${str(s)}</g>`); return this; }
    toString() { return `<g${this.id ? ` id="${String(this.id).replace(/[^\w-]/g, '-')}"` : ''} ${this.more}>${this.body.join('')}</g>`; }
  }
  /** Drawn content (a shape's text, a list of them, a group being built), as against a name or attributes. */
  const drawn = (v: unknown): boolean => Array.isArray(v) || v instanceof Group || (typeof v === 'string' && /^\s*</.test(v));
  const oval = (x: number, y: number, rx: number, ry: number, fill?: unknown, turn?: unknown, more?: unknown): string => {
    // (the turn in degrees, or left out with the extra attributes in its place)
    const p = paint(fill, typeof turn === 'number' ? more : (turn ?? more));
    const deg = typeof turn === 'number' ? turn : p.turn;
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${p.fill}" ${deg ? `transform="rotate(${f(deg)} ${f(x)} ${f(y)})"` : ''} ${p.more}/>`;
  };
  const el = {
    f,
    down: (id: string, s: [number, string, number?][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(s)}</linearGradient>`,
    across: (id: string, s: [number, string, number?][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${stops(s)}</linearGradient>`,
    glow: (id: string, s: [number, string, number?][]) => `<radialGradient id="${id}">${stops(s)}</radialGradient>`,
    // (the names designers reach for; a linear one runs down unless told 'across')
    radial: (id: string, s: [number, string, number?][]) => `<radialGradient id="${id}">${stops(s)}</radialGradient>`,
    radialGradient: (id: string, s: [number, string, number?][]) => `<radialGradient id="${id}">${stops(s)}</radialGradient>`,
    linear: (id: string, s: [number, string, number?][], way?: unknown) => `<linearGradient id="${id}" x1="0" y1="0" x2="${way === 'across' || way === 'horizontal' ? 1 : 0}" y2="${way === 'across' || way === 'horizontal' ? 0 : 1}">${stops(s)}</linearGradient>`,
    linearGradient: (id: string, s: [number, string, number?][], way?: unknown) => `<linearGradient id="${id}" x1="0" y1="0" x2="${way === 'across' || way === 'horizontal' ? 1 : 0}" y2="${way === 'across' || way === 'horizontal' ? 0 : 1}">${stops(s)}</linearGradient>`,
    blur: (id: string, n: number) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${n}"/></filter>`,
    rect: (x: number, y: number, w: number, h: number, fill?: unknown, more?: unknown) => { const p = paint(fill, more); return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${p.fill}" ${p.more}/>`; },
    circle: (x: number, y: number, r: number, fill?: unknown, more?: unknown) => { const p = paint(fill, more); return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${p.fill}" ${p.more}/>`; },
    oval,
    ellipse: oval,
    path: (d: string, fill?: unknown, more?: unknown) => { const p = paint(fill, more); return `<path d="${d}" fill="${p.fill}" ${p.more}/>`; },
    polygon: (points: unknown, fill?: unknown, more?: unknown) => { const p = paint(fill, more); return `<polygon points="${Array.isArray(points) ? points.map((q) => (Array.isArray(q) ? `${f(q[0])},${f(q[1])}` : String(q))).join(' ') : String(points)}" fill="${p.fill}" ${p.more}/>`; },
    text: (x: number, y: number, words: unknown, fill?: unknown, more?: unknown) => { const p = paint(fill, more); return `<text x="${f(x)}" y="${f(y)}" fill="${p.fill === 'none' ? 'currentColor' : p.fill}" ${p.more}>${String(words ?? '').replace(/[<>&]/g, (c) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;'))}</text>`; },
    line: (d: string, stroke: string, width: number, more?: unknown) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${finite(width, 1)}" stroke-linecap="round" stroke-linejoin="round" ${attrs(more, ['fill', 'stroke'])}/>`,
    at: (x: number, y: number, body: unknown, opts: { scale?: number; turn?: number } = {}) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(finite(opts.turn))}) scale(${finite(opts.scale, 1)})">${str(body)}</g>`,
    // (with no body: a group to add to, as art is; with one: the finished group. Every form designers write is read:
    // (id, body, more), (id, shape, shape, …), (shape, shape, …), ({attributes}, shape, …); a shape taken for the
    // name made a picture that could not be used at all)
    group: (...a: unknown[]): any => {
      const named = typeof a[0] === 'string' && !drawn(a[0]);
      const rest = named ? a.slice(1) : a;
      const body = rest.filter(drawn);
      const more = rest.filter((v) => v != null && !drawn(v)).map((v) => attrs(v)).filter(Boolean).join(' ');
      const id = named ? String(a[0]) : '';
      return body.length ? `<g${id ? ` id="${id.replace(/[^\w-]/g, '-')}"` : ''} ${more}>${str(body)}</g>` : new Group(id, more);
    },
    /** SVG text as it is (for what the helpers have no word for). */
    raw: (...s: unknown[]) => str(s),
    symbol: (id: string, body: string, viewBox = '') => `<symbol id="${id}" ${viewBox ? `viewBox="${viewBox}"` : ''} overflow="visible">${body}</symbol>`,
    use: (id: string, x: number, y: number, opts: { scale?: number; turn?: number; fill?: string; opacity?: number } = {}) => `<use href="#${id}" transform="translate(${f(x)} ${f(y)}) rotate(${f(finite(opts.turn))}) scale(${finite(opts.scale, 1)})"${opts.fill ? ` fill="${opts.fill}"` : ''}${opts.opacity !== undefined ? ` opacity="${opts.opacity}"` : ''}/>`,
  };
  class Art {
    w: number;
    h: number;
    private d: string[] = [];
    private body: string[] = [];
    constructor(w: number, h: number) {
      this.w = Math.max(1, Math.min(8000, finite(w, 300)));
      this.h = Math.max(1, Math.min(8000, finite(h, 300)));
    }
    defs(...s: string[]) { this.d.push(...s.map(String)); return this; }
    add(...s: unknown[]) { this.body.push(str(s)); return this; }
    /** A named part (the picture's parts can be changed by name later). */
    part(id: string, ...s: unknown[]) { this.body.push(`<g id="${String(id).replace(/[^\w-]/g, '-')}">${str(s)}</g>`); return this; }
    toString() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(this.w)} ${f(this.h)}"><defs>${this.d.join('')}</defs>${this.body.join('')}</svg>`; }
  }
  const svg = { ...el, create: (w: number, h: number) => new Art(w, h) };


  return (jobText: string): string => {
    const logs: string[] = [];
    let code = '';
    try {
      const job = JSON.parse(jobText);
      code = String(job.code ?? '');
      const limits = job.limits;
      const made: { id: string; svg: string; about: string }[] = [];
      const known = new Map<string, any>((job.assets ?? []).map((a: any) => [a.id, deepFreeze({ ...a })]));
      let next = job.nextAsset;
      const batch: any = { styles: [], attach: [], detach: [], assetEdits: [], layout: [] };
      let ops = 0;
      const count = () => {
        if (++ops > limits.maxOps) throw new Error(`Too many operations in one run (at most ${limits.maxOps}).`);
      };
      const scene = job.scene ?? {};
      const groups: any[] = scene.groups ?? [];
      const sceneApi = deepFreeze({
        ...scene,
        group: (gid: string) => groups.find((x) => x.id === gid) ?? null,
        byKind: (kind: string) => groups.filter((x) => x.kind === kind),
        find: (kind: string) => groups.find((x) => x.kind === kind) ?? null,
        /** The groups listed inside a group (its direct listed children). */
        inside: (gid: string) => groups.filter((x) => x.within === gid),
      });
      const assets = Object.freeze({
        /** Keeps a picture (an svg.create() drawing, or SVG text); returns its id (a4). */
        save: (art: any, about = '') => {
          const text = String(art);
          if (!/^\s*<svg[\s>]/.test(text)) throw new Error('assets.save takes a drawing from svg.create(), or SVG text that starts with <svg.');
          if (text.length > limits.maxSvgChars) throw new Error(`That picture is too large (${text.length} characters; at most ${limits.maxSvgChars}): draw fewer shapes, or repeat one with svg.symbol and svg.use.`);
          if (made.length >= limits.maxAssets) throw new Error(`At most ${limits.maxAssets} new pictures in one run.`);
          const aid = `a${next++}`;
          made.push({ id: aid, svg: text, about: String(about).slice(0, 120) });
          known.set(aid, Object.freeze({ id: aid, about: String(about).slice(0, 120), svg: text }));
          return aid;
        },
        get: (aid: string) => known.get(aid) ?? null,
        list: () => [...known.values()].map((a) => ({ id: a.id, w: a.w, h: a.h, about: a.about })),
      });
      /** One layout tool (layout.ts): written down like every operation, checked outside. */
      const lay = (what: string, target: string, more: Record<string, unknown> = {}) => {
        count();
        batch.layout.push({ ...more, do: what, target: String(target) });
      };
      const draft = Object.freeze({
        ...(job.draft ?? {}),
        style: (target: string, css: Record<string, string | null> | string, look = 'normal') => { count(); batch.styles.push({ target: String(target), look: String(look), css: typeof css === 'string' ? css : { ...css } }); },
        hover: (target: string, css: Record<string, string | null> | string) => { count(); batch.styles.push({ target: String(target), look: 'hover', css: typeof css === 'string' ? css : { ...css } }); },
        focus: (target: string, css: Record<string, string | null> | string) => { count(); batch.styles.push({ target: String(target), look: 'focus', css: typeof css === 'string' ? css : { ...css } }); },
        attach: (asset: string, target: string, placement: string, opts: Record<string, unknown> = {}) => { count(); batch.attach.push({ ...opts, asset: String(asset), target: String(target), placement: String(placement) }); },
        detach: (did: string) => { count(); batch.detach.push(String(did)); },
        editAsset: (aid: string, edits: unknown[]) => { count(); batch.assetEdits.push({ asset: String(aid), edits }); },
        css: (text: string, replace = false) => { batch.css = (batch.css && !replace ? `${batch.css}\n` : '') + String(text); if (replace) batch.replaceCss = true; },
        theme: (t: Record<string, unknown>) => { batch.theme = { ...(batch.theme ?? {}), ...t }; },
        // the layout tools (only when this turn's scope allows layout or hiding)
        layout: (op: Record<string, unknown>) => lay(String(op?.do), String(op?.target), { ...op }),
        move: (target: string, to: string, position = 'after') => lay('move', target, { to: String(to), position: String(position) }),
        reorder: (target: string, position: string | number) => lay('reorder', target, { position }),
        resize: (target: string, size: Record<string, unknown>) => lay('resize', target, { ...size }),
        hide: (target: string) => lay('hide', target),
        show: (target: string) => lay('show', target),
        arrange: (target: string, opts: Record<string, unknown>) => lay('arrange', target, { ...opts }),
        item: (target: string, opts: Record<string, unknown>) => lay('item', target, { ...opts }),
        space: (target: string, opts: Record<string, unknown>) => lay('space', target, { ...opts }),
        pin: (target: string, edge = 'top', offset?: string) => lay('pin', target, { edge: String(edge), ...(offset !== undefined ? { offset } : {}) }),
        shift: (target: string, opts: Record<string, unknown>) => lay('shift', target, { ...opts }),
        ungroup: (target: string) => lay('ungroup', target),
        clip: (target: string, overflow: string) => lay('clip', target, { overflow: String(overflow) }),
        wrap: (target: string, text: string, lines?: number) => lay('wrap', target, { text: String(text), ...(lines !== undefined ? { lines } : {}) }),
        resetLayout: (target: string) => lay('reset', target),
      });
      const log = (...parts: unknown[]) => {
        if (logs.length < 20) logs.push(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ').slice(0, 200));
      };
      // the code is a function body; the names of the runtime's own entry mean nothing inside it
      const run = new Function('scene', 'theme', 'svg', 'geo', 'color', 'noise', 'rand', 'assets', 'draft', 'log', 'globalThis', '__run', '__job', `"use strict";\n${String(job.code)}`);
      const out = run(sceneApi, deepFreeze(job.theme ?? {}), svg, geo, color, noise, rand, assets, draft, log);
      if (out && typeof out.then === 'function') throw new Error('The code must finish at once: no await, promises or timers.');
      let value = '';
      try {
        value = out === undefined ? '' : (typeof out === 'string' ? out : JSON.stringify(out) ?? '').slice(0, 1500);
      } catch {
        value = '(the returned value could not be written out)';
      }
      const text = JSON.stringify(batch);
      if (text.length > 300_000) throw new Error('The operations are too large: style groups, not single elements, and keep values short.');
      return JSON.stringify({ ok: true, assets: made, batch: JSON.parse(text), value, logs });
    } catch (err) {
      const stack = err instanceof Error && typeof err.stack === 'string' ? err.stack : '';
      // the first place in the stack that is the model's own code (the interpreter calls it <input> or <anonymous>)
      const where = /(?:<input>|<anonymous>|anonymous):(\d+)/.exec(stack) ?? [];
      // (three lines are ours: the two the interpreter opens a function with, and "use strict")
      const n = where[1] ? Math.max(1, Number(where[1]) - 3) : 0;
      // the line itself, so the designer sees what it called ("not a function" names nothing)
      const source = n ? (code.split('\n')[n - 1] ?? '').trim().slice(0, 150) : '';
      const line = n ? ` (line ${n}${source ? `: ${source}` : ''})` : '';
      const message = err instanceof Error ? err.message : String(err);
      const hint = /not a function|undefined/.test(message) ? ' Something on that line does not exist. There is: svg.rect, circle, ellipse, path, line, polygon, text, group, at, symbol, use; art.add, art.part, art.defs; rand(seed).next, between, int, pick, chance; geo.*, color.* (docs has every one).' : '';
      return JSON.stringify({ ok: false, error: `The code failed${line}: ${message}.${hint}`.slice(0, 700), logs });
    }
  };
}

/** The runtime as source text, for the interpreter: evaluating it leaves one function, __run(jobText) -> resultText. */
export const kitSource = (): string => `globalThis.__run = (${designRuntime.toString()})();`;
