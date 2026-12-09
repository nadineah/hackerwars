import { at, circle, dice, down, glow, H, line, oval, path, rect, svg, twinkle, W } from './kit.mjs';

const GOLD = '#d9a441';

/** Mountains: the top of each, and how far it reaches to either side. (No top is where the snow of one behind it ends.) */
const FARTHEST = [[-200, 489, 510], [221, 574, 439], [823, 615, 401], [1263, 465, 371], [1776, 509, 442], [2016, 469, 465], [2755, 477, 381]];
const MIDDLE = [[-259, 606, 273], [124, 705, 263], [469, 744, 331], [801, 708, 337], [1286, 662, 301], [1589, 741, 333], [1826, 747, 278], [2292, 699, 333], [2561, 638, 315]];
const NEAREST = [[-195, 811, 295], [245, 806, 260], [417, 822, 300], [687, 790, 296], [1037, 851, 273], [1363, 854, 245], [1710, 806, 300], [2028, 812, 240], [2460, 822, 250]];
/** A range of them: jagged, lit from the sun's side, with snow on the tops. */
function range(tops, base, [shade, lit, snow]) {
  let out = '';
  for (const [x, y, w] of tops) {
    const lean = x < 1200 ? 1 : -1; // the sun is in the middle
    const l = x - w;
    const r = x + w;
    const cap = (base - y) * 0.3;
    const at2 = (side, k) => x + side * w * k;
    out += path(`M${l} ${base + 400}L${x - w * 0.52} ${y + (base - y) * 0.48}L${x - w * 0.34} ${y + (base - y) * 0.4}L${x} ${y}L${x + w * 0.3} ${y + (base - y) * 0.34}L${x + w * 0.48} ${y + (base - y) * 0.42}L${r} ${base + 400}Z`, shade);
    const s = lean;
    out += path(`M${x} ${y}L${at2(s, 0.3)} ${y + (base - y) * 0.36}L${at2(s, 0.48)} ${y + (base - y) * 0.44}L${at2(s, 1)} ${base + 400}H${at2(s, 0.2)}L${at2(s, 0.1)} ${y + (base - y) * 0.7}L${at2(s, 0.17)} ${y + (base - y) * 0.4}L${at2(s, 0.03)} ${y + (base - y) * 0.2}Z`, lit, 'opacity=".75"');
    if (snow) out += path(`M${x} ${y}L${x + w * 0.265} ${y + cap}L${x + w * 0.17} ${y + cap * 0.82}L${x + w * 0.1} ${y + cap * 1.3}L${x} ${y + cap * 0.85}L${x - w * 0.09} ${y + cap * 1.25}L${x - w * 0.17} ${y + cap * 0.86}L${x - w * 0.27} ${y + cap * 1.02}Z`, snow, 'opacity=".92"');
  }
  return out;
}
/** Its trunk stands at (x, y). */
function pine(x, y, h, fill) {
  let out = oval(x, y, h * 0.24, h * 0.028, '#141b3a', 0, 'opacity=".4"') + rect(x - h * 0.03, y - h * 0.16, h * 0.06, h * 0.16, '#161d3c');
  for (let i = 0; i < 4; i++) {
    const t = y - h * (0.1 + i * 0.2);
    const w = h * (0.28 - i * 0.055);
    out += path(`M${x - w} ${t}Q${x - w * 0.3} ${t - h * 0.1} ${x} ${t - h * 0.34}Q${x + w * 0.3} ${t - h * 0.1} ${x + w} ${t}Q${x} ${t + h * 0.04} ${x - w} ${t}Z`, fill);
  }
  return out;
}
/** A wood: [x, how high up its ground is, height, colour], the nearest in front. */
const wood = (trees) => trees.sort((a, b) => a[1] - b[1]).map((t) => pine(...t)).join('');
/** Ground, with its top edge where the function says. */
function land(top, from = 0, to = W) {
  let p = `M${from} ${H}`;
  for (let x = from; x <= to; x += 20) p += `L${x} ${Math.round(top(x) * 10) / 10}`;
  return `${p}L${to} ${H}Z`;
}
const ground = (top, fill, from, to) => path(land(top, from, to), fill);
/** Only what is on that ground: a road over the top of it goes out of sight. */
const on = (id, top, body) => `<clipPath id="${id}"><path d="${land(top)}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;
/** A road lying flat on the ground along these curves (as in an SVG path: each is three places), wider the nearer it is. */
function road(from, curves, width) {
  let out = '';
  let a = from;
  for (const [b, c, d] of curves) {
    for (let n = 0; n < 220; n++) {
      const t = n / 220;
      const at3 = (k) => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k];
      const w = width(at3(1));
      out += `<ellipse cx="${at3(0).toFixed(2)}" cy="${at3(1).toFixed(2)}" rx="${w.toFixed(2)}" ry="${(w * 0.34).toFixed(2)}" fill="url(#road)"/>`;
    }
    a = d;
  }
  return out;
}
/** Bushes round the foot of the castle, which is this far to either side of x. */
function bushes(x, y, reach, fill) {
  let out = '';
  for (const [k, r] of [[-1.16, 15], [-0.98, 24], [-0.76, 19], [-0.52, 15], [0.52, 15], [0.76, 20], [0.98, 24], [1.16, 15]]) out += circle(x + k * reach, y(x + k * reach) + 4, r, fill);
  return out;
}
/** A cloud this wide, blushing underneath. */
const cloud = (x, y, w, flip = false) => `<g transform="translate(${flip ? x + w : x} ${y}) scale(${(flip ? -w : w) / 200} ${w / 200})">${path('M30 80C2 80 0 48 27 45C24 17 62 8 78 25C92 -5 142 -2 149 30C178 24 200 44 192 63C189 75 180 80 168 80Z', 'url(#cloud)')}</g>`;
const castle = (x, y, s) => {
  const tower = (tx, w, h, roof) => rect(tx - w / 2, -h, w, h, '#5d5f8f') + rect(tx, -h, w / 2, h, '#8483ad', 'opacity=".7"') + path(`M${tx - w * 0.68} ${-h}L${tx} ${-h - roof}L${tx + w * 0.68} ${-h}Z`, '#b3462f') + path(`M${tx} ${-h - roof}L${tx + w * 0.68} ${-h}H${tx}Z`, '#e07a4a') + rect(tx - 5, -h + 20, 10, 20, '#ffe08a', 'rx="5"') + line(`M${tx} ${-h - roof}v-34`, '#3b3f6d', 3) + path(`M${tx} ${-h - roof - 34}l30 10l-30 10Z`, GOLD);
  return at(x, y, s, `${tower(-84, 44, 130, 74)}${tower(88, 44, 148, 78)}${rect(-100, -84, 200, 84, '#5d5f8f')}${rect(0, -84, 100, 84, '#8483ad', 'opacity=".6"')}${rect(-4, -84, 18, 84, '#7878a4')}${tower(-30, 54, 190, 92)}${tower(34, 42, 158, 70)}${path('M-20 0V-34Q0 -56 20 -34V0Z', '#2c2f59')}${rect(-72, -56, 10, 18, '#ffe08a', 'rx="5"')}${rect(58, -56, 10, 18, '#ffe08a', 'rx="5"')}`);
};
const CLOUD = down('cloud', [[0, '#fffaf0'], [0.55, '#fff1df'], [1, '#f6cdb6']]);
const DEFS = down('sky', [[0, '#6f8fc4'], [0.26, '#a9a9d2'], [0.46, '#eab3ac'], [0.62, '#fbc988'], [1, '#ffe7a8']]) + glow('sun', [[0, '#fffbe6'], [0.18, '#fff0b8', 0.95], [0.5, '#ffd98a', 0.4], [1, '#ffd98a', 0]]) + down('road', [[0, '#fff0c0'], [1, '#f0b25f']]).replace('x1="0" y1="0" x2="0" y2="1"', `gradientUnits="userSpaceOnUse" x1="0" y1="980" x2="0" y2="${H}"`) + down('haze', [[0, '#ffd9a0', 0], [1, '#ffd9a0', 0.7]]) + CLOUD;

export function scene() {
  const d = dice(8);
  let rays = '';
  for (let i = 0; i < 26; i++) {
    const a = (Math.PI * (i + 0.5)) / 26 + Math.PI;
    const spread = 0.028 + (i % 2) * 0.014;
    rays += path(`M1200 800L${1200 + Math.cos(a - spread) * 2000} ${800 + Math.sin(a - spread) * 2000}L${1200 + Math.cos(a + spread) * 2000} ${800 + Math.sin(a + spread) * 2000}Z`, '#fff3c4', `opacity="${i % 2 ? 0.2 : 0.12}"`);
  }
  let stars = '';
  for (let i = 0; i < 60; i++) stars += twinkle(d.between(0, W), d.between(0, 330), d.between(3, 13), '#fff6dc', `opacity="${d.between(0.4, 0.95)}"`);
  let clouds = '';
  [[110, 270, 330], [1850, 250, 380], [690, 150, 210], [1440, 130, 180], [2130, 470, 290], [-90, 500, 300]].forEach(([x, y, w], i) => (clouds += cloud(x, y, w, i % 2 === 1)));
  // the ground: up to the castle, half way, and in front at the sides
  const far = (x) => 985 + 14 * Math.sin(x / 260 + 1) - 46 * Math.exp(-(((x - 720) / 260) ** 4));
  const mid = (x) => 1130 + 18 * Math.sin(x / 330 + 0.5) - 34 * Math.exp(-(((x - 1230) / 330) ** 2));
  const left = (x) => 1235 + 130 * (x / 1000) ** 2;
  const right = (x) => left(W - x);
  const back = [];
  for (const x of [40, 120, 160, 205, 290, 335, 380, 470, 540, 620, 1480, 1550, 1590, 1640, 1680, 1770, 1860, 1950, 2035, 2120, 2205, 2290, 2370]) back.push([x, mid(x) + d.between(10, 70), d.between(120, 200), d.pick(['#27335f', '#1f2a52', '#2c3968'])]);
  const farther = [];
  for (let i = 0; i < 46; i++) {
    const x = i < 14 ? 20 + i * 42 + d.between(-12, 12) : 1360 + (i - 14) * 33 + d.between(-10, 10);
    farther.push([x, far(x) + d.between(12, 70), d.between(55, 95), d.pick(['#35427a', '#2f3b6d', '#3a4779'])]);
  }
  const front = [];
  for (const [x, h] of [[70, 350], [215, 280], [345, 220], [455, 250], [560, 170], [1850, 180], [1955, 240], [2060, 210], [2190, 290], [2335, 360]]) front.push([x, (x < 1200 ? left(x) : right(x)) + 50, h, '#151d3f']);
  let birds = '';
  for (const [x, y, s] of [[860, 420, 1], [930, 380, 0.8], [980, 440, 0.65], [1560, 400, 0.9], [1620, 440, 0.6]]) birds += at(x, y, s, line('M-34 0q18 -20 34 0q16 -20 34 0', '#4a4f82', 6));
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + rays + stars + circle(1200, 800, 620, 'url(#sun)') + circle(1200, 790, 150, '#fff7d6') + clouds + range(FARTHEST, 860, ['#9aa4d0', '#d7bcc8', '#fff3e0']) + range(MIDDLE, 930, ['#7584ba', '#c79cac', '#ffeacb']) + rect(0, 640, W, 420, 'url(#haze)') + birds + range(NEAREST, 1010, ['#54649c', '#a67b94', '']) + castle(720, far(720) + 14, 1.3) + bushes(720, far, 140, '#3a4779') + ground(far, '#46548a') + road([720, far(720)], [[[726, 1004], [850, 1000], [960, 1018]], [[1060, 1035], [1124, 1060], [1110, 1140]]], (y) => 6 + Math.max(0, y - 950) * 0.17) + wood(farther) + ground(mid, '#3b4878') + ground(left, '#232d57', 0, 1000) + ground(right, '#232d57', 1400) + on('over', mid, road([1262, 1066], [[[1272, 1150], [1010, 1170], [1010, 1280]], [[1010, 1350], [1090, 1390], [1150, 1430]]], (y) => 25 + Math.max(0, y - 1072) * 0.3)) + wood([...back, ...front]), DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  let rays = '';
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 14;
    const ray = (k) => `${1200 + Math.cos(a + k * 0.045) * 2000} ${860 + Math.sin(a + k * 0.045) * 2000}`;
    rays += path(`M1200 860L${ray(-1)}L${ray(1)}Z`, '#fff3c4', 'opacity=".16"');
  }
  let clouds = '';
  [[735, 600, 210], [1490, 540, 190]].forEach(([x, y, w], i) => (clouds += cloud(x, y, w, i === 1)));
  const far = (x) => 1124 - 10 * Math.cos((x - 1200) / 260);
  const near = (x) => 1206 - 24 * Math.exp(-(((x - 1250) / 200) ** 2));
  const farther = [[690, 80], [740, 100], [790, 76], [850, 92], [905, 74], [950, 88], [1000, 70], [1395, 72], [1440, 78], [1490, 96], [1550, 80], [1610, 104], [1690, 84]].map(([x, h]) => [x, 1178 + (x % 3) * 8, h, '#35427a']);
  const pines = [[700, 1318, 300], [770, 1262, 190], [835, 1300, 230], [915, 1268, 150], [980, 1322, 170], [1480, 1268, 150], [1415, 1326, 160], [1560, 1300, 220], [1630, 1262, 190], [1705, 1318, 310]].map(([x, y, h]) => [x, y, h, '#1f2a52']);
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + rays + circle(1200, 860, 560, 'url(#sun)') + circle(1200, 800, 190, '#fff7d6') + clouds + range([[560, 760, 250], [880, 700, 260], [1240, 780, 200], [1560, 690, 270], [1860, 760, 250]], 1000, ['#a7b0d6', '#dcc0ca', '#fff3e0']) + range([[690, 880, 190], [1010, 900, 190], [1390, 890, 200], [1730, 870, 200]], 1040, ['#8391c2', '#c5a3b5', '#ffeacb']) + rect(0, 760, W, 300, 'url(#haze)') + ground((x) => 1010 + 16 * Math.sin(x / 210), '#6373ab') + castle(1200, 1124, 1.45) + bushes(1200, far, 154, '#3a4779') + ground(far, '#46548a') + road([1200, 1116], [[[1202, 1138], [1226, 1148], [1220, 1225]]], (y) => 9 + Math.max(0, y - 1116) * 0.2) + wood(farther) + ground(near, '#3b4878') + on('over', near, road([1300, 1166], [[[1308, 1226], [1130, 1230], [1140, 1290]], [[1146, 1330], [1200, 1360], [1230, 1420]]], (y) => 26 + Math.max(0, y - 1170) * 0.42)) + wood(pines), DEFS);
}


function balloon(one, other) {
  const shape = 'M160 20C238 20 290 76 290 148C290 222 226 262 184 316H136C94 262 30 222 30 148C30 76 82 20 160 20Z';
  // (each stripe is the whole of it, narrower)
  const stripe = (k, fill) => `<g transform="translate(160 0) scale(${k} 1) translate(-160 0)">${path(shape, fill)}</g>`;
  const basket = line('M140 324L134 384M152 324L150 384M168 324L170 384M180 324L186 384', '#7a5238', 4) + path('M128 382H192L186 426Q185 436 174 436H146Q135 436 134 426Z', '#8f6656') + line('M133 402H187M135 418H185', '#745044', 4) + rect(122, 376, 76, 13, '#a97d66', 'rx="6.5"');
  return svg(320, 460, `${basket}${stripe(1, one)}${stripe(0.76, other)}${stripe(0.46, one)}${stripe(0.16, other)}${rect(132, 310, 56, 14, '#d9a441', 'rx="7"')}`);
}
export const sprites = {
  // the corner of a frame: the same both ways from it
  flourish: [460, 460, () => {
    const half = line('M440 22H112Q22 22 22 112', GOLD, 11) + line('M400 50H130Q88 50 72 72', GOLD, 5) + circle(440, 22, 13, GOLD) + circle(400, 50, 8, GOLD) + line('M78 78C120 138 214 152 252 112C276 84 250 60 228 72C214 82 222 100 236 96', GOLD, 10);
    return svg(460, 460, `${half}<g transform="matrix(0 1 1 0 0 0)">${half}</g>${path('M78 78Q148 100 168 168Q100 148 78 78Z', '#f0c869')}${circle(74, 74, 17, GOLD)}${twinkle(206, 206, 24, '#f0c869')}`);
  }],
  cloud: [560, 240, () => svg(560, 240, cloud(10, 10, 540), CLOUD)],
  balloon: [320, 460, () => balloon('#b9573f', '#f3cd97')],
  balloon2: [320, 460, () => balloon('#6373ab', '#f6dfcc')],
};
