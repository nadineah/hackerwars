// Small tools for drawing the homepage's worlds (build.mjs).
export const W = 2400;
export const H = 1350;

/** The same "random" numbers every time, so a drawing only changes when its code does. */
export function dice(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { between: (a, b) => a + next() * (b - a), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}
const f = (n) => Math.round(n * 10) / 10;

export const svg = (w, h, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
export const down = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
export const across = (id, stops) => down(id, stops).replace('x2="0" y2="1"', 'x2="1" y2="0"');
export const glow = (id, stops) => `<radialGradient id="${id}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</radialGradient>`;
export const blur = (id, n) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${n}"/></filter>`;
export const rect = (x, y, w, h, fill, more = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}" ${more}/>`;
export const circle = (x, y, r, fill, more = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${more}/>`;
export const oval = (x, y, rx, ry, fill, turn = 0, more = '') => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${fill}" ${turn ? `transform="rotate(${f(turn)} ${f(x)} ${f(y)})"` : ''} ${more}/>`;
export const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
export const line = (d, stroke, width, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const at = (x, y, scale, body, turn = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${turn}) scale(${scale})">${body}</g>`;

/** Rolling ground, from this height down. */
export function hills(d, y, rise, bumps, fill, w = W, h = H, more = '') {
  const step = w / bumps;
  let p = `M0 ${h}V${f(y + d.between(-rise, rise) / 2)}`;
  let last = y;
  for (let i = 0; i < bumps; i++) {
    const to = y + d.between(-rise, rise);
    p += `C${f((i + 0.4) * step)} ${f(last)} ${f((i + 0.6) * step)} ${f(to)} ${f((i + 1) * step)} ${f(to)}`;
    last = to;
  }
  return path(`${p}V${h}Z`, fill, more);
}

/** A bank of puffy cloud. */
export function puffs(d, x, y, w, size, fill, more = '', shade = '') {
  let out = '';
  for (let cx = x; cx < x + w; cx += size * d.between(0.5, 0.9)) {
    const edge = Math.min(1, Math.min(cx - x, x + w - cx) / (w * 0.25) + 0.35);
    out += circle(cx, y - d.between(0, size * 0.35) * edge, size * d.between(0.55, 1) * edge, fill);
  }
  return `<g ${more}>${out}${rect(x, y - size * 0.1, w, size * 0.75, fill, `rx="${f(size * 0.37)}"`)}${shade ? oval(x + w / 2, y + size * 0.42, w * 0.4, size * 0.16, shade, 0, 'opacity=".6"') : ''}</g>`;
}

export const star = (x, y, r, fill, points = 5, inner = 0.45, more = '') => {
  const p = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (Math.PI * i) / points - Math.PI / 2;
    const q = i % 2 ? r * inner : r;
    p.push(`${f(x + Math.cos(a) * q)},${f(y + Math.sin(a) * q)}`);
  }
  return `<polygon points="${p.join(' ')}" fill="${fill}" stroke="${fill}" stroke-linejoin="round" ${more}/>`;
};
/** A four-pointed twinkle. */
export const twinkle = (x, y, r, fill, more = '') => path(`M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z`, fill, more);
export const heart = (x, y, r, fill, more = '') => path(`M${f(x)} ${f(y + r * 0.9)}C${f(x - r * 1.7)} ${f(y - r * 0.1)} ${f(x - r)} ${f(y - r * 1.2)} ${f(x)} ${f(y - r * 0.35)}C${f(x + r)} ${f(y - r * 1.2)} ${f(x + r * 1.7)} ${f(y - r * 0.1)} ${f(x)} ${f(y + r * 0.9)}Z`, fill, more);
/** Sleepy or awake eyes, a mouth and rosy cheeks. */
export const face = (x, y, s, ink = '#4a3b4f', cheek = '#ff9fb8') => oval(x - 26 * s, y, 7 * s, 10 * s, ink) + oval(x + 26 * s, y, 7 * s, 10 * s, ink) + circle(x - 23.5 * s, y - 4 * s, 3 * s, '#fff') + circle(x + 28.5 * s, y - 4 * s, 3 * s, '#fff') + line(`M${f(x - 9 * s)} ${f(y + 11 * s)}q${f(4.5 * s)} ${f(6 * s)} ${f(9 * s)} 0q${f(4.5 * s)} ${f(6 * s)} ${f(9 * s)} 0`, ink, f(3 * s)) + oval(x - 44 * s, y + 13 * s, 11 * s, 7 * s, cheek, 0, 'opacity=".75"') + oval(x + 44 * s, y + 13 * s, 11 * s, 7 * s, cheek, 0, 'opacity=".75"');
