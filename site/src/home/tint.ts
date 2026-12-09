import { fit, type Theme } from './themes';

/**
 * The colour picked in "Make it yours", washed through everything. How far a colour moves depends on what it is: those near
 * the theme's own colour go most of the way, others a little, and white, grey and black hardly at all. How light it is stays.
 */
type Lab = [number, number, number];
/** The colour that is each theme's already: picking it puts the theme back as it was. */
const OWN: Record<string, string> = { panda: '#8fd4a4', storybook: '#f5b75a', kawaii: '#ff8fba', night: '#b39bff' };
export const ownColor = (t: Theme | null): string | undefined => t?.id && OWN[t.id];
/** What each theme is mostly the colour of. */
const MAIN: Record<string, string> = { panda: '#6bb58a', storybook: '#f2b04a', kawaii: '#f58fae', night: '#6f5ce0' };
const MOST = 0.62;
const LEAST = 0.1;
/** Some of what dresses the page is meant to be noticed, and takes more of it. */
const BOLD: Record<string, number> = { '--m-bar': 0.6, '--m-b': 0.55, '--m-a': 0.6, '--t-2': 0.65, '--t-accent': 0.6, '--t-sky': 0.6, '--t-glow': 0.62 };
/** With no theme on, all there is to colour is cream and grey. */
const PLAIN: Record<string, number> = { '--m-page': 0.16, '--m-bar': 0.4, '--m-card': 0.06, '--m-edge': 0.4, '--m-accent': 0.8, '--m-chip': 0.35, '--m-a': 0.45, '--m-b': 0.6, '--m-c': 0.75, '--m-ink': 0.12, '--m-soft': 0.2 };

let tint: string | null = null;
export const tinted = (): string | null => tint;
export const setTint = (color: string | null): void => void (tint = color);

// ------------------------------------------------------------------------------------------ colours (OKLab)

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));

function lab(r8: number, g8: number, b8: number): Lab {
  const [r, g, b] = [linear(r8 / 255), linear(g8 / 255), linear(b8 / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function rgb([L, a, b]: Lab): Lab {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
const parse = (hex: string): Lab => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Lab;
const smooth = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** One colour on its way to another: what is half way between pink and green would be grey, so it is kept as vivid. */
function blend([a, b]: [number, number], [ta, tb]: [number, number], how: number): [number, number] {
  const [x, y] = [a + (ta - a) * how, b + (tb - b) * how];
  const vivid = 0.9 * (Math.hypot(a, b) * (1 - how) + Math.hypot(ta, tb) * how);
  const now = Math.hypot(x, y);
  const k = now > 1e-6 ? Math.min(5, Math.max(1, vivid / now)) : 1;
  return [x * k, y * k];
}

/** What becomes of a colour, in a theme that is mainly `main`. */
function shifter(main: string, to: string): (c: Lab) => Lab {
  const [, ma, mb] = lab(...parse(main));
  const [, ta, tb] = lab(...parse(to));
  const tc = Math.hypot(ta, tb);
  const mainHue = Math.atan2(mb, ma);
  return (c) => {
    const [L, a, b] = lab(...c);
    const chroma = Math.hypot(a, b);
    const apart = Math.abs(Math.atan2(Math.sin(Math.atan2(b, a) - mainHue), Math.cos(Math.atan2(b, a) - mainHue)));
    // what is bright and bold (a red gate, a lantern), shining, or in the dark keeps more of its own
    const bold = smooth(0.07, 0.17, chroma) * smooth(0.42, 0.6, L);
    const own = 1 - 0.6 * Math.max(bold, smooth(0.88, 0.95, L)) - 0.4 * (1 - smooth(0.2, 0.4, L));
    const how = (MOST - (MOST - LEAST) * smooth(0.25, 1.3, apart)) * smooth(0.004, 0.04, chroma) * own;
    const breath = 0.006 * Math.sin(Math.PI * Math.min(1, Math.max(0, L)));
    const [na, nb] = blend([a, b], [(ta / tc) * chroma, (tb / tc) * chroma], how);
    return rgb([L, na + (ta / tc) * breath, nb + (tb / tc) * breath]);
  };
}
/** So much of the way to it. */
const toward = (to: string, how: number) => (c: Lab): Lab => {
  const [L, a, b] = lab(...c);
  const [, ta, tb] = lab(...parse(to));
  return rgb([L, ...blend([a, b], [ta, tb], how)]);
};

// ------------------------------------------------------------------------------------------ what dresses the page

const eachColor = (css: string, f: (c: Lab) => Lab): string =>
  css
    .replace(/#([0-9a-f]{6})([0-9a-f]{2})?\b/gi, (_, hex: string, alpha = '') => `#${f(parse(`#${hex}`)).map((v) => v.toString(16).padStart(2, '0')).join('')}${alpha}`)
    .replace(/rgba\((\d+), ?(\d+), ?(\d+), ?([\d.]+)\)/g, (_, r, g, b, alpha) => `rgba(${f([+r, +g, +b]).join(', ')}, ${alpha})`);

/** Custom properties, tinted. */
export function tintProps(props: Record<string, string>, t: Theme | null): Record<string, string> {
  const to = tint;
  if (!to) return props;
  const rest = t && shifter(MAIN[t.id], to);
  return Object.fromEntries(Object.entries(props).map(([k, v]) => {
    const how = (t ? BOLD : PLAIN)[k];
    const f = how ? toward(to, how) : rest;
    return [k, f ? eachColor(v, f) : v];
  }));
}
export const tintCss = (css: string, t: Theme): string => (tint ? eachColor(css, shifter(MAIN[t.id], tint)) : css);

// ------------------------------------------------------------------------------------------ pictures

const painted = new Map<string, Promise<string>>();
const done = new Map<string, string>();
const key = (src: string): string => `${tint} ${src}`;
/** A picture as it is to be shown now. */
export const pic = (src: string): string => done.get(key(src)) ?? src;

/** How every colour changes, worked out once (6 bits of each channel): a picture then only looks its own up. */
const tables = new Map<string, Int16Array>();
function table(main: string, to: string): Int16Array {
  const k = main + to;
  let out = tables.get(k);
  if (!out) {
    out = new Int16Array(64 * 64 * 64 * 3);
    const f = shifter(main, to);
    for (let i = 0; i < 64 * 64 * 64; i++) {
      const c: Lab = [(i >> 12) * 4 + 2, ((i >> 6) & 63) * 4 + 2, (i & 63) * 4 + 2];
      const n = f(c);
      for (let j = 0; j < 3; j++) out[i * 3 + j] = n[j] - c[j];
    }
    tables.set(k, out);
  }
  return out;
}

async function paint(src: string, to: string): Promise<string> {
  const main = MAIN[/worlds\/(\w+)/.exec(src)?.[1] ?? ''];
  if (!main) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [img.naturalWidth, img.naturalHeight];
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const [px, by] = [data.data, table(main, to)];
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const at = (((px[i] >> 2) << 12) | ((px[i + 1] >> 2) << 6) | (px[i + 2] >> 2)) * 3;
    px[i] += by[at];
    px[i + 1] += by[at + 1];
    px[i + 2] += by[at + 2];
  }
  ctx.putImageData(data, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.9));
  if (!blob) return src;
  const url = URL.createObjectURL(blob);
  const ready = new Image();
  ready.src = url;
  await ready.decode();
  return url;
}

/** Paints all of a theme's pictures in the colour picked, if one is. */
export async function paintAll(t: Theme | null): Promise<void> {
  const to = tint;
  if (!t || !to) return;
  const look = fit(t);
  const srcs = new Set([look.scene, look.outside ?? look.scene, look.thumb, ...[...look.mockSprites, ...look.perch, ...look.around].map((s) => s.src), t.trim ?? look.scene]);
  for (const src of srcs) {
    const k = `${to} ${src}`;
    if (!painted.has(k)) painted.set(k, paint(src, to).catch(() => src).then((url) => (done.set(k, url), url)));
    await painted.get(k);
    if (tint !== to) return;
  }
}
