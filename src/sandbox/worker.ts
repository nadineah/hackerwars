/**
 * The sandboxed picture generator's worker (docs/spec-picture-tool.md): the AI writes a short JavaScript function body
 * that returns an SVG string, and it runs here, inside a Worker inside the extension's sandbox page, where there is no
 * page, no extension API and no network (the sandbox's policy allows none). Only the SVG string comes back; it is then
 * cleaned like any drawn picture. The code itself is never kept.
 *
 * generatorWorker is turned into text to start the Worker, so it must stand alone: everything it uses is inside it.
 */

/** How long a script may run, and how long its picture may be. */
export const GENERATE_LIMITS = { ms: 4000, chars: 1_500_000, codeChars: 40_000 };

/* eslint-disable @typescript-eslint/no-explicit-any */
export function generatorWorker(): void {
  const f = (n: number) => Math.round(n * 10) / 10;
  /** The same "random" numbers every time for one seed. */
  const dice = (seed: number) => {
    let s = Math.floor(seed) >>> 0;
    const next = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return { next, between: (a: number, b: number) => a + next() * (b - a), pick: (list: any[]) => list[Math.floor(next() * list.length)], chance: (p: number) => next() < p };
  };
  const stops = (list: [number, string, number?][]) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
  /** The kit the script gets: the same small helpers the homepage's own pictures are drawn with (site/art/kit.mjs). */
  const kit = {
    W: 1600,
    H: 900,
    f,
    dice,
    svg: (w: number, h: number, body: string, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`,
    down: (id: string, s: [number, string, number?][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(s)}</linearGradient>`,
    across: (id: string, s: [number, string, number?][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${stops(s)}</linearGradient>`,
    glow: (id: string, s: [number, string, number?][]) => `<radialGradient id="${id}">${stops(s)}</radialGradient>`,
    blur: (id: string, n: number) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${n}"/></filter>`,
    rect: (x: number, y: number, w: number, h: number, fill: string, more = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}" ${more}/>`,
    circle: (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${more}/>`,
    oval: (x: number, y: number, rx: number, ry: number, fill: string, turn = 0, more = '') => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${turn ? `transform="rotate(${f(turn)} ${f(x)} ${f(y)})"` : ''} ${more}/>`,
    path: (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`,
    line: (d: string, stroke: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`,
    at: (x: number, y: number, scale: number, body: string, turn = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${turn}) scale(${scale})">${body}</g>`,
    group: (id: string, body: string, more = '') => `<g id="${id}" ${more}>${body}</g>`,
    /** Rolling ground from height y down to h (rise: how far it goes up and down; bumps: how many). */
    hills: (d: ReturnType<typeof dice>, y: number, rise: number, bumps: number, fill: string, w = 1600, h = 900, more = '') => {
      const step = w / bumps;
      let last = y + d.between(-rise, rise) / 2;
      let p = `M0 ${h}V${f(last)}`;
      for (let i = 0; i < bumps; i++) {
        const to = y + d.between(-rise, rise) / 2;
        p += `C${f((i + 0.4) * step)} ${f(last)} ${f((i + 0.6) * step)} ${f(to)} ${f((i + 1) * step)} ${f(to)}`;
        last = to;
      }
      return `<path d="${p}V${h}Z" fill="${fill}" ${more}/>`;
    },
  };
  const post = (self as any).postMessage.bind(self);
  (self as any).onmessage = (e: MessageEvent) => {
    const { id, code } = (e.data ?? {}) as { id: number; code: string };
    try {
      // the script is a function body that gets the kit and returns the SVG
      const run = new Function('kit', `"use strict";\n${String(code)}`);
      const out = run(kit);
      if (typeof out !== 'string' || !/^\s*<svg[\s>]/.test(out)) post({ id, ok: false, error: 'The script must return the picture: an SVG string that starts with <svg.' });
      else post({ id, ok: true, svg: out });
    } catch (err) {
      post({ id, ok: false, error: `The script failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400) });
    }
  };
}
