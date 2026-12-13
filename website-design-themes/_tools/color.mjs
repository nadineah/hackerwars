// Colour arithmetic for recolouring: OKLab lightness and hue, mixing, and printing.
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const unlin = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));

export function oklab([r, g, b]) {
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [unlin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), unlin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), unlin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/** Lightness 0..1, chroma, hue in degrees. */
export function lch(rgb) {
  const [L, a, b] = oklab(rgb);
  return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}
export const fromLch = ([L, C, H]) => fromOklab([L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]);

export function parse(hex) {
  if (Array.isArray(hex)) return hex;
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}
/** The shortest way to write it. */
export function print([r, g, b], a = 1) {
  if (a >= 0.995) {
    const hex = [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    return '#' + (/^(.)\1(.)\2(.)\3$/.test(hex) ? hex[0] + hex[2] + hex[4] : hex);
  }
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${String(Math.round(a * 100) / 100).replace(/^0\./, '.')})`;
}
/** Between two colours, in OKLab (t = 0 gives a). */
export function mix(a, b, t) {
  const [x, y] = [oklab(parse(a)), oklab(parse(b))];
  return fromOklab(x.map((v, i) => v + (y[i] - v) * t));
}
/** Along a list of [position, colour] stops. */
export function along(stops, t) {
  if (t <= stops[0][0]) return parse(stops[0][1]);
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return parse(stops.at(-1)[1]);
}
export const piecewise = (points, x) => {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (x <= points[i][0]) return points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * (x - points[i - 1][0])) / (points[i][0] - points[i - 1][0]);
  return points.at(-1)[1];
};
/** Contrast ratio (WCAG) between two colours. */
export function contrast(a, b) {
  const lum = (c) => { const [r, g, bb] = parse(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const hexa = (hex, a) => print(parse(hex), a);
