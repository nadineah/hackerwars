// Spring in Japan, in pastels, when the cherry trees are in blossom. The characters are drawn as Japanese stationery ones are:
// simple round shapes, a thin brown line, and a tiny face set low and wide.
import { at, blur, circle, dice, down, glow, H, line, oval, path, rect, star, svg, twinkle, W } from './kit.mjs';

const INK = '#7a5660';
const SHU = '#ea5f56'; // the red of shrine gates
const SHU_DARK = '#c94a4b';
const MILK = '#fffaf3';
const f = (n) => Math.round(n * 10) / 10;

/** A shape with the brown line round it. */
const inked = (d, fill, width = 6) => path(d, fill, `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`);
const inkedOval = (x, y, rx, ry, fill, turn = 0, width = 6) => oval(x, y, rx, ry, fill, turn, `stroke="${INK}" stroke-width="${width}"`);
/** Eyes far apart, a small mouth between them, and a blush. Happy ones are closed. */
function face(x, y, s, { happy = false, mouth = 'w' } = {}) {
  const eye = (side) => (happy ? line(`M${f(x + side * 34 * s - 10 * s)} ${f(y + 3 * s)}q${f(10 * s)} ${f(-12 * s)} ${f(20 * s)} 0`, INK, f(5 * s)) : oval(x + side * 34 * s, y, 5.5 * s, 7 * s, INK));
  const smile = mouth === 'w' ? line(`M${f(x - 10 * s)} ${f(y + 8 * s)}q${f(5 * s)} ${f(7 * s)} ${f(10 * s)} 0q${f(5 * s)} ${f(7 * s)} ${f(10 * s)} 0`, INK, f(4 * s)) : mouth === 'o' ? oval(x, y + 12 * s, 5 * s, 6 * s, '#e57f86', 0, `stroke="${INK}" stroke-width="${f(3.5 * s)}"`) : line(`M${f(x - 7 * s)} ${f(y + 9 * s)}q${f(7 * s)} ${f(7 * s)} ${f(14 * s)} 0`, INK, f(4 * s));
  return eye(-1) + eye(1) + smile + [-1, 1].map((side) => oval(x + side * 52 * s, y + 13 * s, 12 * s, 7 * s, '#ffb0b8', 0, 'opacity=".85"')).join('');
}

/** A cherry blossom: five petals, each with a notch. */
function blossom(x, y, r, turn, fill, heart = '#f08ba8') {
  let out = '';
  for (let i = 0; i < 5; i++) out += `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(turn + i * 72)}) scale(${f(r / 20)})" d="M0 0C-13 -6 -12 -20 -4 -22L0 -18L4 -22C12 -20 13 -6 0 0Z" fill="${fill}"/>`;
  return out + circle(x, y, r * 0.2, heart);
}
const petal = (x, y, s, turn, fill) => `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) scale(${f(s)})" d="M0 0C-8 -5 -8 -16 -3 -18L0 -15L3 -18C8 -16 8 -5 0 0Z" fill="${fill}"/>`;

/** A blossom as a sticker: five round petals with the line round them, and a yellow middle. */
function sticker(x, y, r, turn, fill) {
  const petals = (grow, colour) => [0, 1, 2, 3, 4].map((i) => circle(x + Math.cos(turn + i * 1.2566) * r * 0.58, y + Math.sin(turn + i * 1.2566) * r * 0.58, r * 0.44 + grow, colour)).join('');
  return petals(Math.max(1.6, r * 0.12), LEAF_LINE) + petals(0, fill) + circle(x, y, r * 0.3, fill) + circle(x, y, r * 0.2, '#f7cf6b');
}
const LEAF_LINE = '#c27a92';
/**
 * A heap of blossom, as flat and simple as the characters: one puffy shape with a line round it, a second pink along its
 * underside, a few pale dashes of light, and here and there a flower.
 */
let heaps = 0;
function bloom(d, x, y, rx, ry, { fill = '#ffcfdd', under = '#f9b4c9', flowers = 9, apart = [] } = {}) {
  const id = `bloom${++heaps}`;
  const puffs = [];
  const n = Math.round(9 + rx / 50);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2;
    puffs.push([x + Math.cos(a) * rx * 0.8, y + Math.sin(a) * ry * 0.74, Math.min(rx, ry) * d.between(0.36, 0.5)]);
  }
  const shape = (grow, colour, dx = 0, dy = 0) => oval(x + dx, y + dy, rx * 0.76 + grow, ry * 0.74 + grow, colour) + puffs.map(([px, py, pr]) => circle(px + dx, py + dy, pr + grow, colour)).join('');
  let out = shape(7, LEAF_LINE) + `<defs><clipPath id="${id}">${shape(0, '#000')}</clipPath></defs><g clip-path="url(#${id})">${shape(0, under)}${shape(0, fill, -ry * 0.06, -ry * 0.26)}</g>`;
  // light along the top of each puff that faces it: an arc just inside the puff's own edge, and a dot where it ends
  for (const [px, py, pr] of puffs) {
    const out2 = Math.atan2((py - y) / ry, (px - x) / rx);
    if (out2 > -0.5 || out2 < -2.9) continue;
    const q = pr * 0.76;
    const on = (a) => `${f(px + Math.cos(a) * q)} ${f(py + Math.sin(a) * q)}`;
    out += line(`M${on(out2 - 0.62)}A${f(q)} ${f(q)} 0 0 1 ${on(out2 + 0.08)}`, '#fff0f4', f(Math.max(5, pr * 0.13))) + circle(...on(out2 + 0.42).split(' ').map(Number), Math.max(2.6, pr * 0.066), '#fff0f4');
  }
  // (each with room of its own, from those of the other heaps as well)
  for (let i = 0, tries = 0; i < flowers && tries < 400; tries++) {
    const a = d.between(0, Math.PI * 2);
    const q = Math.sqrt(d.between(0, 1)) * 0.86;
    const [fx, fy] = [x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q];
    if (apart.some(([ox, oy]) => Math.hypot(ox - fx, oy - fy) < 74)) continue;
    apart.push([fx, fy]);
    i++;
    out += sticker(fx, fy, d.between(15, 22), d.between(0, 6), d.pick(['#fffafb', '#fff0f4', '#ffe1e9']));
  }
  return out;
}
/** An old cherry tree at the left edge of the picture, leaning in over it. */
function sakura(seed) {
  const d = dice(seed);
  const apart = [];
  const far = { fill: '#f9bccf', under: '#f1a3bc', flowers: 3, apart };
  const trunk = 'M-70 1370C10 1330 30 1200 24 1080C18 960 60 880 110 800C96 700 60 640 20 560L52 548C90 610 130 660 150 720C190 660 240 620 300 590L314 612C262 650 220 700 200 760C240 730 300 720 360 716L362 738C290 748 230 780 190 830C140 900 128 980 138 1080C150 1200 170 1320 250 1370Z';
  return [
    bloom(d, 340, 590, 220, 140, far), bloom(d, 20, 410, 230, 150, far), bloom(d, 470, 480, 180, 120, far), bloom(d, 310, 360, 190, 120, far),
    inked(trunk, '#a37a82', 8), path('M138 1080C150 1200 170 1320 250 1370H120C110 1290 96 1190 98 1080C100 980 130 900 186 826C142 900 128 980 138 1080Z', '#8d6670'), line('M60 1130q14 26 8 56M44 1220q16 30 10 60M78 990q10 22 4 44', '#8d6670', 7),
    bloom(d, -20, 620, 200, 150, { apart }), bloom(d, 190, 460, 260, 168, { flowers: 14, apart }), bloom(d, 440, 640, 190, 120, { apart }), bloom(d, 30, 795, 150, 94, { flowers: 7, apart }), bloom(d, 270, 756, 146, 90, { flowers: 7, apart }),
  ].join('');
}

/**
 * A summer cloud, as in an animated film: one smooth silhouette of big soft domes, white above, blushing below, melting
 * away at its foot. Light and shade are soft shapes inside it.
 */
let clouds = 0;
function cloud(d, x, y, w, tall = 0.42, { top = '#ffffff', low = '#ffdbe6', shade = '#f3b9d3', opacity = 1 } = {}) {
  const id = `cloud${++clouds}`;
  const h = w * tall;
  const domes = [];
  const n = Math.max(6, Math.round(w / 62));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rise = Math.sin(Math.PI * t) ** 0.8;
    const r = h * (0.16 + 0.22 * rise) * d.between(0.85, 1.15);
    domes.push([x - w / 2 + r + (w - 2 * r) * t, y - r * 0.5 - (h - r * 1.5) * rise * d.between(0.5, 0.82), r]);
  }
  // the crown
  for (const [dx, k] of [[d.between(-0.16, -0.06), 0.3], [d.between(0.06, 0.16), 0.25], [d.between(-0.03, 0.04), 0.34]]) domes.push([x + dx * w, y - h * d.between(0.56, 0.66), h * k]);
  const shape = domes.map(([cx, cy, cr]) => circle(cx, cy, cr, '#000')).join('') + oval(x, y - h * 0.2, w * 0.45, h * 0.24, '#000');
  const inside = domes.map(([cx, cy, cr], i) => (i % 2 ? oval(cx + cr * 0.2, cy + cr * 0.75, cr * 0.9, cr * 0.5, shade, 0, 'opacity=".5"') : oval(cx - cr * 0.2, cy - cr * 0.35, cr * 0.7, cr * 0.5, '#fff', 0, 'opacity=".95"'))).join('');
  return `<defs><clipPath id="${id}">${shape}</clipPath><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${f(y - h)}" y2="${f(y + h * 0.06)}"><stop offset="0" stop-color="${top}"/><stop offset=".55" stop-color="${top}"/><stop offset=".85" stop-color="${low}"/><stop offset="1" stop-color="${low}" stop-opacity="0"/></linearGradient><linearGradient id="${id}m" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${f(y - h)}" y2="${f(y + h * 0.06)}"><stop offset="0" stop-color="#fff"/><stop offset=".68" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="${id}k" maskUnits="userSpaceOnUse" x="${f(x - w)}" y="${f(y - h * 1.4)}" width="${f(w * 2)}" height="${f(h * 2)}"><rect x="${f(x - w)}" y="${f(y - h * 1.4)}" width="${f(w * 2)}" height="${f(h * 2)}" fill="url(#${id}m)"/></mask></defs><g opacity="${opacity}" mask="url(#${id}k)"><g clip-path="url(#${id})">${rect(x - w, y - h * 1.4, w * 2, h * 2, `url(#${id}g)`)}<g filter="url(#puff)">${inside}</g></g></g>`;
}
/** A thin high cloud, drawn out by the wind. */
const wisp = (x, y, w, opacity) => `<g filter="url(#wisp)" opacity="${opacity}">${oval(x, y, w / 2, w * 0.018, '#fff')}${oval(x + w * 0.16, y - w * 0.03, w * 0.3, w * 0.013, '#fff')}${oval(x - w * 0.2, y + w * 0.028, w * 0.26, w * 0.012, '#fff')}</g>`;

/** One outline for all of it: white at the top, and the rock begins below the edge of the snow. */
const fuji = (x, y) => {
  const c = (...n) => n.map((v, k) => v + (k % 2 ? y : x)).join(' ');
  const outline = `M${c(-980, 540)}C${c(-560, 450, -300, 210, -112, 6)}Q${c(-60, -14, -24, -2)}T${c(40, -6)}T${c(112, 6)}C${c(300, 210, 560, 450, 980, 540)}Z`;
  const snowline = [[226, 176, 214, 150, 194, 162], [172, 176, 176, 222, 154, 222], [134, 222, 136, 172, 108, 172], [80, 172, 84, 250, 56, 250], [30, 250, 36, 182, 6, 180], [-24, 180, -20, 236, -46, 236], [-72, 236, -66, 170, -94, 170], [-122, 170, -118, 222, -146, 222], [-170, 222, -168, 166, -194, 160], [-216, 152, -226, 176, -300, 164]].map((n) => `C${c(...n)}`).join('');
  const rock = `M${c(300, 164)}${snowline}L${c(-1000, 164)}L${c(-1000, 560)}L${c(1000, 560)}L${c(1000, 164)}Z`;
  return `<defs><clipPath id="fujiSnow">${rect(x - 400, y - 40, 800, 292, '#000')}</clipPath><clipPath id="fujiRock">${path(rock, '#000')}</clipPath></defs><g clip-path="url(#fujiSnow)">${path(outline, '#fffdfd')}</g><g clip-path="url(#fujiRock)">${path(outline, 'url(#fuji)')}</g>`;
};

/**
 * A gate at a shrine, seen from the road in front of it: pillars that lean in, lit from the left and round in shadow on
 * the right, standing on stone; a tie beam behind them; and the lintel, whose underside shows because it is overhead.
 */
const torii = (x, y, s, tall = 0) => {
  const foot = (fx) => `${path(`M${fx - 25} -4C${fx - 25 + fx * 0.02} 30 ${fx - 33 + fx * 0.1} 70 ${fx - 36 + fx * 0.16} 112H${fx + 36 + fx * 0.16}C${fx + 33 + fx * 0.1} 70 ${fx + 25 + fx * 0.02} 30 ${fx + 25} -4Z`, 'url(#cast)')}${oval(fx, 1, 36, 8, '#54793f', 0, 'opacity=".42"')}${path(`M${fx - 27} -20V-2Q${fx} 11 ${fx + 27} -2V-20Z`, '#5d4650')}${oval(fx, -20, 27, 7, '#7b6270')}`;
  const pillar = (k) => {
    const at2 = (low, high) => `M${k * 168 + low} -17L${k * 157 + high} ${-324 - tall}`;
    return `${path(`${at2(-19, -16)}H${k * 157 + 16}L${k * 168 + 19} -17Q${k * 168} -10 ${k * 168 - 19} -17Z`, SHU)}${path(`${at2(7, 5)}H${k * 157 + 16}L${k * 168 + 19} -17Z`, SHU_DARK)}${path(`${at2(-13, -11)}H${k * 157 - 5}L${k * 168 - 6} -17Z`, '#f58a82')}`;
  };
  return at(x, y, s, `${foot(-168)}${foot(168)}<g transform="translate(0 ${-tall})">${rect(-214, -258, 428, 32, SHU)}${rect(-214, -232, 428, 8, SHU_DARK)}${rect(-14, -322, 28, 70, SHU)}</g>${pillar(-1)}${pillar(1)}<g transform="translate(0 ${-tall})">${rect(-26, -324, 52, 48, '#ffe2a6', `rx="5" stroke="${SHU_DARK}" stroke-width="6"`)}${circle(0, -300, 8, SHU)}${path('M-224 -330Q0 -313 224 -330L213 -318Q0 -303 -213 -318Z', SHU_DARK)}${path('M-240 -361Q0 -334 240 -361L225 -328Q0 -309 -225 -328Z', SHU)}${path('M-270 -396Q0 -354 270 -396L251 -357Q0 -330 -251 -357Z', '#5d4650')}${line('M-265 -392Q0 -351 265 -392', '#80656f', 6)}</g>`);
};

/** A paper lantern on its string. */
const chochin = (x, y, s, fill = '#f4736d') => at(x, y, s, `${circle(0, 62, 120, 'url(#lamp)')}${line('M0 -60V0', INK, 4)}${rect(-26, -4, 52, 14, '#5d4650', 'rx="5"')}${oval(0, 62, 60, 60, fill)}${oval(-16, 62, 26, 58, '#fff', 0, 'opacity=".2"')}${[26, 44, 62, 80, 98].map((dy) => line(`M${f(-Math.sqrt(Math.max(0, 1 - ((dy - 62) / 60) ** 2)) * 60)} ${dy}q${f(Math.sqrt(Math.max(0, 1 - ((dy - 62) / 60) ** 2)) * 60)} 7 ${f(Math.sqrt(Math.max(0, 1 - ((dy - 62) / 60) ** 2)) * 120)} 0`, '#c94a4b', 2.5, 'opacity=".5"')).join('')}${rect(-26, 114, 52, 14, '#5d4650', 'rx="5"')}${line('M0 128V150M-6 146V166M6 146V166M0 148V172', '#f2c14e', 4)}`);

/** A road of planks going away: where its middle is and how wide it is at each height, with the planks closing up as they go. */
function road(from, to, middle, half) {
  // (its edges are thinner further off, like the rest of it: a wider road of their colour, under it)
  const ribbon = (more) => {
    const left = [];
    const right = [];
    for (let y = from; y >= to; y -= 2) {
      const [x, w] = [middle(y), half(Math.max(to, y)) * more];
      left.push(`${f(x - w)} ${y}`);
      right.unshift(`${f(x + w)} ${y}`);
    }
    return `M${left.join('L')}L${right.join('L')}Z`;
  };
  let planks = '';
  for (let y = from - 22; y > to + 2; y -= Math.max(2.6, (y - to) * 0.105)) planks += line(`M${f(middle(y) - half(y))} ${f(y)}H${f(middle(y) + half(y))}`, '#ead0c2', f(Math.max(0.9, (y - to) * 0.017)));
  return path(ribbon(1.035), '#e6c5b8') + path(ribbon(1), 'url(#path)') + planks;
}
/** A stone lantern. */
const toro = (x, y, s) => at(x, y, s, `${oval(0, 2, 58, 10, '#54793f', 0, 'opacity=".32"')}${rect(-44, -18, 88, 20, '#b7a7b5', 'rx="5"')}${rect(-16, -92, 32, 78, '#c8bac6')}${rect(-38, -108, 76, 18, '#b7a7b5', 'rx="5"')}${rect(-28, -154, 56, 48, '#d5c8d2')}${rect(-14, -144, 28, 30, '#ffd98c', 'rx="4"')}${path('M-62 -152Q-30 -164 -14 -196H14Q30 -164 62 -152Z', '#a796a6')}${circle(0, -204, 12, '#b7a7b5')}`);

const DEFS = down('sky', [[0, '#bfb4e6'], [0.24, '#dcbfe4'], [0.48, '#f8c6d9'], [0.72, '#ffd9d3'], [1, '#ffeadb']]) + glow('lamp', [[0, '#ffdf9e', 0.7], [0.5, '#ffd28a', 0.2], [1, '#ffd28a', 0]]) + glow('halo', [[0, '#fff6ea', 0.95], [0.5, '#ffeee6', 0.5], [1, '#ffeee6', 0]]) + down('fuji', [[0, '#bfaede'], [0.35, '#cdb2dc'], [0.7, '#ecc3d8'], [1, '#fadbe0']]) + down('mist', [[0, '#fff1ec', 0], [0.6, '#fff1ec', 0.75], [1, '#fff1ec', 0]]) + blur('puff', 15) + blur('wisp', 5) + down('sun', [[0, '#fff8ef'], [1, '#ffdcd4']]) + down('cast', [[0, '#557c41', 0.42], [0.5, '#557c41', 0.16], [1, '#557c41', 0]]) + down('hill1', [[0, '#e3eee6'], [0.2, '#d9e9da'], [1, '#d0e4cb']]) + down('hill2', [[0, '#dcedc9'], [0.2, '#cfe6ba'], [1, '#c4dfac']]) + down('hill3', [[0, '#b4d793'], [0.25, '#a8ce88'], [1, '#97be7d']]) + down('road', [[0, '#fdeeea'], [1, '#f6e2d4']]) + down('grass', [[0, '#cfe0b4'], [1, '#a9c690']]) + down('path', [[0, '#f6e2d4'], [1, '#fdf2e6']]);

/**
 * Websites cover most of it (the demonstration's cards leave the middle, the sides and the bottom), so what matters is in
 * the middle, narrow enough to be seen whole: the sun, the mountain, the gate, the road. Round it, hills roll away into the clouds.
 */
export function scene(gate = true) {
  const d = dice(2024);
  let sky = '';
  for (let i = 0; i < 70; i++) sky += twinkle(d.between(0, W), d.between(0, 560), d.between(5, 19), '#fffdf5', `opacity="${f(d.between(0.5, 1))}"`);
  for (let i = 0; i < 18; i++) {
    const [x, y] = [d.between(40, W - 40), d.between(30, 430)];
    if (Math.abs(x - 1200) > 330) sky += `<g transform="rotate(${f(d.between(-20, 20))} ${f(x)} ${f(y)})">${star(x, y, d.between(7, 14), d.pick(['#fff3c4', '#ffeab0', '#fff']), 5, 0.52, 'stroke-width="6"')}</g>`;
  }
  for (let i = 0; i < 60; i++) sky += circle(d.between(0, W), d.between(0, 560), d.between(1.5, 3.5), '#fff', `opacity="${f(d.between(0.5, 1))}"`);
  const soft = { top: '#fff7fb', low: '#f9cfe0', shade: '#e9b3d2', opacity: 0.85 };
  const high = wisp(620, 90, 620, 0.7) + wisp(1780, 70, 700, 0.6) + wisp(1200, 190, 520, 0.45) + wisp(260, 400, 420, 0.5) + wisp(2160, 420, 460, 0.5);
  const back = cloud(d, 760, 430, 420, 0.34, soft) + cloud(d, 1660, 410, 440, 0.34, soft) + cloud(d, 60, 480, 380, 0.4, soft) + cloud(d, 2350, 470, 380, 0.4, soft);
  const front = cloud(d, 330, 330, 620, 0.46) + cloud(d, 2060, 320, 660, 0.46) + cloud(d, 720, 190, 300, 0.36) + cloud(d, 1700, 170, 320, 0.36);
  // the sea of cloud that the mountain stands in
  const sea = cloud(d, 640, 800, 760, 0.3, { low: '#ffe3e6', shade: '#f6c6d6' }) + cloud(d, 1770, 800, 780, 0.3, { low: '#ffe3e6', shade: '#f6c6d6' }) + cloud(d, 900, 862, 360, 0.26, { low: '#ffe9e6', shade: '#f8d0da' }) + cloud(d, 1500, 862, 360, 0.26, { low: '#ffe9e6', shade: '#f8d0da' });
  // hills that roll away into the clouds
  const hill1 = path(`M0 900C200 800 420 800 640 880C840 950 980 920 1090 880C1200 842 1320 862 1440 896C1600 940 1660 800 1860 820C2080 842 2180 900 ${W} 850V${H}H0Z`, 'url(#hill1)');
  const hill2 = path(`M0 960C260 1010 440 880 760 930C920 954 1030 1000 1180 966C1330 932 1400 930 1500 936C1600 942 1640 970 1760 960C1980 940 2160 1010 ${W} 930V${H}H0Z`, 'url(#hill2)');
  const crest = 'M0 1080C240 1000 520 1000 800 1066C940 1098 1040 1040 1200 1032C1360 1026 1460 1096 1620 1066C1900 1006 2180 1000 2400 1076';
  const hill3 = path(`${crest}V${H}H0Z`, 'url(#hill3)') + line(crest, '#d9efbd', 7);
  // the road: in perspective to the gate, easing to the left beyond it, over the top of the hill, and smaller on the next
  const past = (y) => Math.max(0, (1140 - y) / 110);
  const over = (y) => Math.max(0, (1050 - y) / 22);
  const near = road(1364, 1028, (y) => 1200 - 22 * past(y) ** 2, (y) => 0.46 * (y - 942) * (1 - 0.2 * over(y) ** 2));
  const far = road(1046, 962, (y) => 1178 + 17 * (1 - Math.cos((Math.max(0, 1034 - y) / 72) * Math.PI)), (y) => 5 + 0.25 * (y - 962));
  const land = hill1 + hill2 + far + hill3 + near;
  // flowers and grass, each with room of its own: closer together further off
  let lawn = '';
  const planted = [];
  for (let tries = 0; tries < 2600; tries++) {
    const x = d.between(0, W);
    const y = d.between(1130, 1344);
    const near = (y - 1060) / 290;
    if (Math.abs(x - 1200) < 30 + 0.46 * (y - 942) + 24) continue;
    const flower = planted.length % 5 < 3;
    if (planted.some(([px, py]) => Math.hypot(px - x, (py - y) * 1.9) < 34 + near * 52)) continue;
    planted.push([x, y]);
    if (flower) lawn += blossom(x, y, d.between(9, 12) * (0.45 + near * 0.6), d.between(0, 72), d.pick(['#fff', '#ffe3eb', '#fff3c4', '#f3e6ff']), '#f2c56e');
    else lawn += line(`M${f(x)} ${f(y)}q${f(-3 * near)} ${f(-12 * near)} ${f(-7 * near)} ${f(-18 * near)}M${f(x)} ${f(y)}q${f(4 * near)} ${f(-11 * near)} ${f(8 * near)} ${f(-15 * near)}`, d.pick(['#8db873', '#86b06c']), f(3.2 * near));
  }
  return svg(W, H, `${rect(0, 0, W, H, 'url(#sky)')}${circle(1200, 430, 520, 'url(#halo)')}${circle(1200, 430, 196, 'url(#sun)')}${sky}${high}${back}<g transform="translate(456 148) scale(.62 .8)">${fuji(1200, 400)}</g>${front}${sea}${rect(0, 740, W, 200, 'url(#mist)')}${land}${toro(985, 1184, 0.54)}${toro(1415, 1184, 0.54)}${gate ? torii(1200, 1168, 0.84, 172) : ''}${lawn}${sakura(7)}<g transform="translate(${W} 0) scale(-1 1)">${sakura(19)}</g>`, DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(5);
  const soft = { low: '#ffe3e6', shade: '#f6c6d6' };
  const hill = 'M0 1080C240 1000 520 1000 800 1066C940 1098 1040 1040 1200 1032C1360 1026 1460 1096 1620 1066C1900 1006 2180 1000 2400 1076';
  const way = road(1364, 1028, (y) => 1200 - 22 * Math.max(0, (1140 - y) / 110) ** 2, (y) => 0.46 * (y - 942) * (1 - 0.2 * Math.max(0, (1050 - y) / 22) ** 2));
  const stars = [[780, 330], [1010, 270], [1420, 300], [1640, 380]].map(([x, y]) => twinkle(x, y, 16, '#fffdf5')).join('');
  const lawn = [[770, 1262], [880, 1306], [955, 1226], [690, 1320], [1445, 1226], [1525, 1306], [1700, 1250], [1480, 1326]].map(([x, y], i) => blossom(x, y, 15, i * 17, ['#fff', '#ffe3eb', '#fff3c4'][i % 3], '#f2c56e')).join('');
  // (far enough in that its trunk shows, with grass round the foot of it)
  const tree = `<g transform="translate(676 370) scale(.6)">${sakura(7)}</g>${oval(730, 1200, 140, 24, '#a5cb87')}`;
  const trees = `${tree}<g transform="translate(${W} 0) scale(-1 1)">${tree}</g>`;
  return svg(W, H, `${rect(0, 0, W, H, 'url(#sky)')}${circle(1200, 560, 440, 'url(#halo)')}${circle(1200, 560, 190, 'url(#sun)')}${stars}<g transform="translate(456 240) scale(.62 .72)">${fuji(1200, 400)}</g>${cloud(d, 760, 900, 560, 0.3, soft)}${cloud(d, 1650, 900, 560, 0.3, soft)}${path(`M0 960C400 880 800 900 1200 960S2000 900 2400 950V${H}H0Z`, 'url(#hill2)')}${path(`${hill}V${H}H0Z`, 'url(#hill3)')}${line(hill, '#d9efbd', 7)}${trees}${way}${torii(1200, 1180, 1.05, 10)}${lawn}`, DEFS);
}


/** Round the page, where a card would hide all of the gate but its legs. */
export const outside = () => scene(false);

// ---------------------------------------------------------------------------------------------- the characters

/** A cat's ears, on a head whose top is at y: they cover its outline where they grow out of it. */
const ears = (y) => [-1, 1].map((k) => {
  const at2 = (dx, dy) => `${220 + k * dx} ${y + dy}`;
  const sides = `M${at2(55, 6)}L${at2(106, -52)}Q${at2(123, -70)} ${at2(129, -46)}L${at2(138, 66)}`;
  return path(`${sides}L${at2(96, 96)}L${at2(50, 40)}Z`, MILK) + line(sides, INK, 7) + path(`M${at2(90, 4)}L${at2(112, -26)}L${at2(121, 28)}Q${at2(106, 14)} ${at2(90, 4)}Z`, '#f4a09c', 'stroke="#f4a09c" stroke-width="8" stroke-linejoin="round"');
}).join('');
/** The cat that beckons good luck in. Its raised arm grows out from behind its shoulder, the paw tipped forward. */
function neko() {
  // one short, plump arm, with the paw at the end of it
  const raised = `${inked('M318 446C372 446 416 412 428 358C432 338 438 318 438 296C438 258 412 240 388 246C362 252 356 284 364 308C370 328 362 346 342 356C326 364 312 368 300 372Z', MILK, 7)}${line('M388 252V270M410 253V271', INK, 5)}`;
  return svg(470, 540, `${oval(222, 522, 158, 13, '#8a5a6a', 0, 'opacity=".2"')}${line('M352 486C404 492 428 460 412 432', INK, 40)}${line('M352 486C404 492 428 460 412 432', '#f5c58d', 27)}${raised}${inked('M96 416C84 486 116 520 220 520C324 520 356 486 344 416C336 344 296 306 220 306C144 306 104 344 96 416Z', MILK, 7)}${path('M290 326C322 346 338 380 341 416C345 452 338 480 322 496C296 460 286 392 290 326Z', '#f5c58d')}${path('M142 310Q220 350 298 310L300 328Q220 368 140 328Z', SHU, `stroke="${INK}" stroke-width="6" stroke-linejoin="round"`)}${inked('M220 92C326 92 374 152 370 224C366 296 306 328 220 328C134 328 74 296 70 224C66 152 114 92 220 92Z', MILK, 7)}${ears(92)}${path('M222 96C284 94 330 116 354 160C328 178 286 164 262 136C250 122 234 108 222 96Z', '#f5c58d')}${path('M74 198C76 172 88 146 108 128C132 142 134 178 114 202C102 214 86 212 74 198Z', '#8a6d72')}${face(220, 224, 1.7, { happy: true })}${circle(220, 354, 20, '#f6c653', `stroke="${INK}" stroke-width="6"`)}${line('M204 352H236M220 358V368', INK, 4)}${inked('M180 414C180 396 260 396 260 414V478C260 496 180 496 180 478Z', '#f8d472', 6)}${line('M205 422H235M220 422V470M203 446H237', '#c78f2c', 7)}${inkedOval(162, 438, 32, 26, MILK, -18, 7)}${line('M172 428l9 -2M175 440l9 1', INK, 4)}${inkedOval(148, 506, 48, 22, MILK, 0, 7)}${inkedOval(292, 506, 48, 22, MILK, 0, 7)}`);
}
/** The same cat, looking over the edge of something. */
const peek = svg(420, 260, `<g transform="translate(-10 40)">${inked('M220 52C328 52 378 110 374 182C372 214 360 240 340 260H100C80 240 68 214 66 182C62 110 112 52 220 52Z', MILK, 7)}${ears(52)}${path('M222 56C286 54 334 76 358 120C330 138 286 124 262 96C250 82 234 68 222 56Z', '#f5c58d')}${path('M70 156C72 130 84 104 106 86C130 100 132 136 112 160C100 172 82 170 70 156Z', '#6b5660')}${face(220, 170, 1.6)}${inked('M66 222C66 190 130 190 130 222V230H66Z', MILK, 7)}${inked('M310 222C310 190 374 190 374 222V230H310Z', MILK, 7)}</g>`);
/** A rice ball, out for a walk. */
const onigiri = svg(380, 380, `${oval(190, 364, 110, 11, '#8a5a6a', 0, 'opacity=".22"')}${inkedOval(140, 346, 26, 18, MILK)}${inkedOval(240, 346, 26, 18, MILK)}${inkedOval(52, 250, 22, 30, MILK, 30)}${inkedOval(328, 230, 22, 30, MILK, -40)}${inked('M190 24C232 24 252 70 290 140C326 206 356 258 340 296C326 332 270 340 190 340C110 340 54 332 40 296C24 258 54 206 90 140C128 70 148 24 190 24Z', '#fffdf9', 7)}${inked('M130 262H250V340Q190 344 130 340Z', '#54464f', 6)}${[[150, 92], [226, 110], [120, 168], [262, 178], [186, 70]].map(([x, y]) => oval(x, y, 4, 7, '#efe3da', 30)).join('')}${face(190, 206, 1.45)}`);
/** Three dumplings on a stick. */
const dango = svg(220, 480, `${line('M110 20V466', '#c9a06b', 14)}${line('M110 20V466', '#e3c08d', 6)}${[['#b9d49a', 330, true, 'u'], ['#fffaf3', 212, false, 'o'], ['#f9b4c8', 94, false, 'w']].map(([c, y, happy, mouth]) => `${inkedOval(110, y, 82, 72, c, 0, 7)}${oval(82, y - 40, 22, 10, '#fff', -24, 'opacity=".65"')}${face(110, y + 4, 1.08, { happy, mouth })}`).join('')}`);
const starry = svg(320, 320, `${star(160, 168, 112, '#ffe394', 5, 0.6, `stroke-width="46"`).replaceAll('stroke="#ffe394"', `stroke="${INK}"`)}${star(160, 168, 112, '#ffe394', 5, 0.6, 'stroke-width="34"')}${oval(118, 104, 10, 22, '#fff', 36, 'opacity=".8"')}${face(160, 178, 1.12, { happy: true })}`);
/** A spray of cherry blossom, growing in from the left edge. */
function branch() {
  const twigs = ['M-20 40C80 44 170 74 270 66S450 96 560 84', 'M170 66C210 110 260 128 310 190', 'M330 70C370 44 410 40 450 20'];
  let out = twigs.map((t, i) => line(t, INK, i ? 18 : 28)).join('') + twigs.map((t, i) => line(t, '#a37a82', i ? 8 : 17)).join('');
  for (const [x, y, r, c] of [[70, 34, 30, 0], [120, 78, 24, 1], [196, 50, 34, 2], [238, 106, 24, 0], [284, 74, 30, 1], [312, 194, 34, 0], [280, 148, 22, 2], [372, 60, 26, 2], [452, 22, 32, 0], [430, 92, 34, 1], [500, 74, 24, 0], [560, 88, 34, 2]]) out += sticker(x, y, r, x / 40, ['#fffafb', '#ffd6e2', '#ffe6ed'][c]);
  return svg(640, 300, `<g transform="translate(0 36)">${out}</g>`);
}

export const sprites = {
  neko: [470, 540, neko],
  peek: [420, 260, () => peek],
  onigiri: [380, 380, () => onigiri],
  dango: [220, 480, () => dango],
  star: [320, 320, () => starry],
  lantern: [260, 420, () => svg(260, 420, chochin(130, 150, 1.12), glow('lamp', [[0, '#ffdf9e', 0.8], [0.5, '#ffd28a', 0.25], [1, '#ffd28a', 0]]))],
  branch: [640, 300, branch],
  petal: [60, 60, () => svg(60, 60, petal(30, 54, 2.5, 0, '#ffc4d4') + line('M30 48V26', '#f49db6', 2.5))],
};
