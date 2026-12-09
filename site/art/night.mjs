import { at, circle, dice, down, glow, H, line, oval, path, rect, svg, twinkle, W } from './kit.mjs';

function bloom(d, x, y, h, s, [petal, core, halo]) {
  const bend = d.between(-30, 30) * s;
  let out = line(`M${x} ${y}Q${x} ${y - h * 0.6} ${x + bend} ${y - h}`, '#1e6f78', 6 * s) + path(`M${x} ${y - h * 0.35}q${40 * s} ${-34 * s} ${70 * s} ${-14 * s}q${-30 * s} ${30 * s} ${-70 * s} ${14 * s}Z`, '#1b7f7a');
  const [cx, cy] = [x + bend, y - h];
  out += circle(cx, cy, 120 * s, `url(#${halo})`);
  for (let i = 0; i < 6; i++) out += oval(cx, cy - 26 * s, 15 * s, 30 * s, petal, 0, `transform="rotate(${i * 60 + bend} ${cx} ${cy})" opacity=".92"`);
  for (let i = 0; i < 6; i++) out += oval(cx, cy - 18 * s, 6 * s, 16 * s, '#fff', 0, `transform="rotate(${i * 60 + bend} ${cx} ${cy})" opacity=".4"`);
  return out + circle(cx, cy, 14 * s, core) + circle(cx, cy, 6 * s, '#fff');
}
function bell(x, y, s, c, halo) {
  return at(x, y, s, `${circle(0, 40, 90, `url(#${halo})`)}${path('M-24 0Q-30 50 -44 68Q-22 62 -14 74Q0 60 14 74Q22 62 44 68Q30 50 24 0Q0 -18 -24 0Z', c)}${path('M-10 4Q-14 40 -20 58Q-8 56 -4 62Q0 30 -2 0Z', '#fff', 'opacity=".4"')}${circle(0, 70, 8, '#fff8d0')}`);
}
function mushroom(x, y, s, cap, halo) {
  return at(x, y, s, `${circle(0, -70, 150, `url(#${halo})`)}${path('M-18 0Q-10 -50 -16 -80H16Q10 -50 18 0Z', '#d9f4ff')}${path('M-84 -66Q-76 -150 0 -152Q76 -150 84 -66Q0 -44 -84 -66Z', cap)}${oval(0, -64, 82, 14, '#e8fbff', 0, 'opacity=".85"')}${circle(-34, -104, 11, '#fff', 'opacity=".75"')}${circle(12, -124, 9, '#fff', 'opacity=".75"')}${circle(40, -96, 8, '#fff', 'opacity=".75"')}`);
}
const HALOS = glow('hv', [[0, '#c58bff', 0.75], [0.4, '#9a6bff', 0.28], [1, '#9a6bff', 0]]) + glow('ht', [[0, '#8ff5ee', 0.75], [0.4, '#45d6d6', 0.26], [1, '#45d6d6', 0]]) + glow('hp', [[0, '#ff9fe0', 0.75], [0.4, '#ff7fd0', 0.26], [1, '#ff7fd0', 0]]) + glow('hg', [[0, '#fff6b0', 0.9], [0.4, '#ffe58a', 0.3], [1, '#ffe58a', 0]]) + glow('hb', [[0, '#9fd0ff', 0.8], [0.4, '#6aa8ff', 0.28], [1, '#6aa8ff', 0]]);
const BLOOMS = [['#d7a6ff', '#fff0b8', 'hv'], ['#8ef0ea', '#fff8c9', 'ht'], ['#ffa8e4', '#fff0b8', 'hp'], ['#a6c8ff', '#fff8c9', 'hb']];
const DEFS = HALOS + down('bend', [[0, '#fff', 0.95], [0.3, '#fff', 0.7], [1, '#fff', 0]]) + down('sky', [[0, '#0d0a30'], [0.35, '#241457'], [0.62, '#34307c'], [0.82, '#1c5c7d'], [1, '#0d4f5e']]) + glow('moon', [[0, '#fdfaff'], [0.25, '#dcd2ff', 0.85], [0.55, '#9a86ff', 0.3], [1, '#9a86ff', 0]]) + down('fall', [[0, '#e8fbff', 0.95], [0.5, '#9fe2ff', 0.9], [1, '#7fb8ff', 0.75]]) + down('rock', [[0, '#514eb0'], [0.3, '#38368e'], [1, '#1e2064']]) + down('bank', [[0, '#1d5c7c'], [1, '#123a63']]) + down('ground', [[0, '#1d3a78'], [1, '#102a5a']]) + glow('shine', [[0, '#e6fcff', 0.85], [0.5, '#a9efff', 0.4], [1, '#a9efff', 0]]) + glow('pool', [[0, '#8fe9ff'], [0.4, '#4fb4e6'], [0.66, '#2f7fc4', 0.9], [0.84, '#23589a', 0.5], [1, '#1a3f7c', 0]]) + down('fog', [[0, '#7f8bff', 0], [0.6, '#7fb6ff', 0.2], [1, '#7fe0ff', 0]]);

const both = (half) => `${half}<g transform="translate(${W} 0) scale(-1 1)">${half}</g>`;

/** A tree standing at (x, y): a trunk that forks into one round crown, darker underneath. It can be drawn out taller. */
function tree(x, y, s, tall, [trunk, shade, leaf, lit]) {
  const puffs = [[-168, 34, 104], [-104, -62, 118], [26, -104, 132], [146, -38, 116], [178, 48, 92], [78, 60, 106], [-46, 66, 112]];
  const crown = (fill, dy, k) => puffs.map(([px, py, r]) => circle(px, py + dy, r * k, fill)).join('') + oval(0, dy, 170, 100, fill);
  const shine = [[-104, -62, 118], [26, -104, 132], [146, -38, 116]].map(([px, py, r]) => line(`M${px - r * 0.66} ${py - r * 0.2}A${r * 0.69} ${r * 0.69} 0 0 1 ${px - r * 0.06} ${py - r * 0.68}`, lit, 9)).join('');
  return at(x, y, s, `<g transform="scale(1 ${tall})">${path('M-84 0C-44 -8 -34 -50 -30 -150C-27 -240 -40 -300 -104 -420L-72 -440C-34 -372 -12 -334 4 -310C22 -340 54 -376 88 -440L118 -422C56 -312 34 -240 34 -150C36 -50 48 -8 92 0Z', trunk)}</g><g transform="translate(0 ${-500 * tall})">${crown(shade, 30, 1)}${crown(leaf, 0, 1)}${shine}</g>`);
}
const NEAR = ['#14123f', '#1b1952', '#292874', '#3b3a94'];
const MID = ['#211e60', '#2a2874', '#383791', '#4b4ab0'];
const FARTHER = ['#2a2770', '#2f2d7c', '#37358c', '#4442a0'];
/** Tree tops far off: a row of them, all one. */
function canopy(d, y, size, fill) {
  let out = rect(0, y, W, 1100 - y, fill);
  for (let x = -40; x < W + 60; x += size * 0.9) out += circle(x, y + d.between(-0.5, 0.35) * size, size * d.between(0.75, 1.15), fill);
  return out;
}

// the cliff (its left half): boulders, one in front of another
const CLIFF = ['M1122 702C1116 676 1088 666 1060 678C1012 698 985 742 975 800V1180H1210V702Z', 'M1050 1180C1062 1040 1054 940 1044 876C1034 816 1004 792 970 792C916 792 878 830 866 892V1180Z', 'M942 1180C952 1080 946 1004 934 954C922 904 888 880 850 882C790 886 744 920 730 972V1180Z', 'M806 1180C810 1090 792 1004 752 978C690 952 612 984 588 1060C576 1100 572 1140 570 1180Z'].map((m) => path(m, 'url(#rock)')).join('');
// the waterfall: it bends over the edge, and spreads as it comes down, in wavering strands that thin out at their ends
const strand = (k, top, bottom, w, fill, o) => {
  const edge = (side) => Array.from({ length: 41 }, (_, i) => {
    const u = (side > 0 ? i : 40 - i) / 40;
    const y = top + (bottom - top) * u;
    const x = 1200 + k * (84 + 40 * Math.max(0, (y - 690) / 430) ** 1.5) + Math.sin(y / 62 + k * 9) * (2 + 7 * u);
    return `${(x + side * w * Math.sin(Math.PI * u) ** 0.6 * (0.8 + 0.35 * Math.sin(y / 38 + k * 14))).toFixed(1)} ${y.toFixed(1)}`;
  });
  return path(`M${[...edge(1), ...edge(-1)].join('L')}Z`, fill, `opacity="${o}"`);
};
const DEEP = '#62a9ee';
const FALLING = 'M1112 730C1112 704 1126 692 1150 691Q1200 687 1250 691C1274 692 1288 704 1288 730C1290 800 1300 850 1308 920C1316 1000 1322 1060 1334 1124H1066C1078 1060 1084 1000 1092 920C1100 850 1110 800 1112 730Z';
const FALL = path(FALLING, 'url(#fall)') + `<clipPath id="falling"><path d="${FALLING}"/></clipPath><g clip-path="url(#falling)">`
  + [[-0.76, 730, 960, 9], [-0.66, 900, 1130, 12], [-0.2, 720, 900, 10], [-0.1, 850, 1130, 13], [0.36, 740, 1010, 11], [0.48, 960, 1130, 12], [0.84, 760, 1000, 8]].map(([k, a, b, w]) => strand(k, a, b, w, DEEP, 0.4)).join('')
  + [[-0.5, 712, 930, 7], [-0.42, 880, 1120, 9], [-0.88, 820, 1110, 6], [0.1, 712, 1000, 8], [0.2, 930, 1130, 8], [0.66, 716, 900, 7], [0.72, 850, 1120, 9], [-0.26, 960, 1100, 6]].map(([k, a, b, w]) => strand(k, a, b, w, '#fff', 0.6)).join('')
  // the light on it, where it bends
  + rect(1100, 680, 200, 130, 'url(#bend)') + '</g>';
let FOAM = '';
for (const [x, y, r] of [[1062, 1122, 26], [1100, 1112, 32], [1148, 1120, 30], [1200, 1112, 34], [1252, 1120, 30], [1300, 1112, 32], [1338, 1122, 26]]) FOAM += circle(x, y, r, '#eefcff');

/** A ring on the water, broken here and there, each piece drawn out thin at its ends. */
function ring(cx, cy, rx, ry, pieces, thick, o) {
  return pieces.map(([from, to]) => {
    const edge = (k) => Array.from({ length: 33 }, (_, i) => {
      const u = k > 0 ? i / 32 : 1 - i / 32;
      const a = ((from + (to - from) * u) * Math.PI) / 180;
      const t = k * thick * Math.sin(Math.PI * u);
      return `${(cx + Math.cos(a) * (rx + t)).toFixed(1)} ${(cy + Math.sin(a) * (ry + t * 0.8)).toFixed(1)}`;
    });
    return path(`M${[...edge(1), ...edge(-1)].join('L')}Z`, '#e8fdff', `opacity="${o}"`);
  }).join('');
}
/** Rings going out from under the waterfall, fainter as they go, and the moon here and there between them. */
function ripples(cx, cy, s) {
  const rings = [[180, 30, [[8, 80], [96, 172]], 3.6, 0.75], [270, 54, [[-6, 46], [58, 122], [136, 186]], 3.4, 0.55], [375, 84, [[-4, 30], [44, 98], [112, 150], [162, 184]], 3, 0.4], [490, 118, [[6, 40], [60, 112], [130, 170]], 2.8, 0.28], [615, 154, [[22, 58], [78, 104], [124, 158]], 2.6, 0.18]];
  const glints = [[-120, 46, 34], [60, 62, 46], [170, 34, 26], [-250, 78, 38], [250, 92, 34], [-40, 100, 52], [-160, 124, 30], [110, 132, 38]];
  return at(cx, cy, s, rings.map(([rx, ry, pieces, t, o]) => ring(0, 0, rx, ry, pieces, t, o)).join('') + glints.map(([x, y, w]) => path(`M${x - w} ${y}Q${x - w * 0.5} ${y - 7} ${x} ${y}T${x + w} ${y}Q${x + w * 0.5} ${y + 10} ${x} ${y + 4}T${x - w} ${y}Z`, '#fff', 'opacity=".5"')).join(''));
}

const rock = (x, y, k) => at(x, y, k, oval(0, 10, 66, 30, '#0c1c4c', 0, 'opacity=".6"') + path('M-58 14C-66 -22 -30 -44 4 -40C42 -38 66 -14 56 14Q0 26 -58 14Z', '#333a86') + path('M-40 -10C-30 -34 4 -40 28 -28C10 -14 -20 -6 -40 -10Z', '#5560b8'));

export function scene() {
  const d = dice(77);
  let stars = '';
  for (let i = 0; i < 150; i++) stars += d.chance(0.14) ? twinkle(d.between(0, W), d.between(0, 560), d.between(7, 16), '#e9e4ff', `opacity="${d.between(0.5, 1)}"`) : circle(d.between(0, W), d.between(0, 600), d.between(0.9, 3), '#fff', `opacity="${d.between(0.35, 1)}"`);
  const moon = circle(1700, 290, 460, 'url(#moon)') + circle(1700, 290, 128, '#f6f1ff') + circle(1660, 262, 24, '#ddd3f5') + circle(1738, 322, 32, '#e1d8f7') + circle(1722, 240, 14, '#ddd3f5');
  // the waterfall, which is drawn for phones, larger and higher up
  const falls = (body) => `<g transform="translate(1200 560) scale(1.1) translate(-1200 -690)">${body}</g>`;
  const ground = path(`M0 1010Q300 985 520 1034H1880Q2100 985 ${W} 1010V${H}H0Z`, 'url(#ground)');
  // the pool has no edge: it fades into the ground
  const pool = `<clipPath id="low">${rect(0, 1034, W, 400, '#000')}</clipPath><g clip-path="url(#low)">${oval(1200, 1070, 860, 250, 'url(#pool)')}${oval(1200, 1046, 420, 110, 'url(#shine)')}${ripples(1200, 1044, 1.16)}</g>`;
  const rocks = rock(790, 1076, 0.8) + rock(716, 1108, 1.1) + rock(1620, 1078, 0.9) + rock(1700, 1118, 1.15) + rock(830, 1196, 0.8) + rock(1560, 1206, 0.75);
  const mid = tree(250, 1080, 0.52, 1.2, FARTHER) + tree(450, 1120, 0.72, 1.25, MID);
  const near = tree(30, 1370, 1.2, 1.8, NEAR);
  const bank = path('M0 1150Q360 1090 640 1180T900 1360H0Z', 'url(#bank)');
  const blooms = [];
  for (let i = 0; i < 38; i++) {
    // (evenly along either side, some nearer than others)
    const n = i % 19;
    blooms.push([(i < 19 ? 30 : 1550) + n * 45 + d.between(-12, 12), 1248 + ((n * 2) % 5) * 25 + d.between(-8, 8), 0.62 + ((n * 3) % 4) * 0.12, BLOOMS[(n * 3 + (i < 19 ? 0 : 1)) % 4]]);
  }
  blooms.sort((a, b) => a[1] - b[1]);
  let flowers = '';
  for (const [x, y, k, kind] of blooms) flowers += bloom(d, x, y, d.between(85, 150) * k, k, kind);
  let shrooms = '';
  for (const [x, y, k, c, h] of [[410, 1262, 0.8, '#8f7bff', 'hv'], [500, 1290, 0.5, '#57d4dd', 'ht'], [1890, 1262, 0.85, '#57b4ff', 'hb'], [1985, 1288, 0.5, '#d48bff', 'hv'], [770, 1312, 0.55, '#ff8fd8', 'hp']]) shrooms += mushroom(x, y, k, c, h);
  let flies = '';
  for (let i = 0; i < 46; i++) {
    const [x, y, k] = [d.chance(0.5) ? d.between(0, 1020) : d.between(1380, W), d.between(560, 1230), d.between(2.5, 5)];
    flies += circle(x, y, k * 6, 'url(#hg)') + circle(x, y, k * 0.7, '#fffbe0');
  }
  let grass = '';
  for (let i = 0; i < 240; i++) {
    const x = d.between(0, W);
    const k = 0.35 + 0.65 * Math.min(1, Math.abs(x - 1200) / 700);
    grass += line(`M${x} ${H + 10}q${d.between(-16, 16)} ${-45 * k} ${d.between(-30, 30)} ${-d.between(60, 125) * k}`, d.pick(['#0f4a60', '#12596a', '#0c3a55']), d.between(4, 7));
  }
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + stars + moon + canopy(d, 640, 92, '#2e2a78') + canopy(d, 760, 76, '#282569') + rect(0, 620, W, 420, 'url(#fog)') + falls(both(CLIFF)) + circle(1200, 800, 360, 'url(#hb)') + falls(FALL) + ground + pool + falls(FOAM) + both(mid) + both(bank) + rocks + both(near) + flowers + shrooms + grass + flies, DEFS);
}

/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(77);
  let stars = '';
  for (const [x, y, r] of [[900, 290, 15], [985, 420, 10], [1420, 270, 12], [1490, 400, 16], [1370, 590, 9], [880, 620, 11], [1545, 640, 9]]) stars += twinkle(x, y, r, '#efeaff');
  for (let i = 0; i < 26; i++) stars += circle(d.between(820, 1580), d.between(210, 700), d.between(1.8, 3.2), '#fff', `opacity="${d.between(0.4, 0.9)}"`);
  const water = rect(0, 1100, W, 260, 'url(#pond)') + `<g clip-path="url(#wet)">${oval(1200, 1140, 420, 120, 'url(#shine)')}${ripples(1200, 1140, 0.78)}</g>` + FOAM;
  // the banks: they come down to the water, and round it
  const edge = 'M560 1085C700 1080 800 1105 850 1150C890 1190 900 1230 960 1262C1010 1290 1050 1310 1070 1360';
  // (soft where they meet it)
  const bank = [70, 46, 24].map((w) => line(edge, '#1d5c7c', w, 'opacity=".28"')).join('') + path(`${edge}H560Z`, 'url(#bank)');
  const boulders = rock(905, 1176, 0.8) + rock(992, 1268, 0.55);
  let flowers = '';
  for (let x = 690; x < 1720; x += 14) if (Math.abs(x - 1200) > 190) flowers += line(`M${x} ${H + 4}q${d.between(-8, 8)} -24 ${d.between(-16, 16)} ${-d.between(34, 66)}`, d.pick(['#146073', '#12596a', '#0f4a60']), 5);
  for (const [i, [x, h, k]] of [[672, 230, 1], [738, 130, 0.9], [812, 190, 0.8], [880, 110, 0.72], [948, 62, 0.6], [1728, 220, 1], [1662, 140, 0.9], [1588, 180, 0.8], [1520, 105, 0.72], [1452, 66, 0.6]].entries()) flowers += bloom(d, x, 1352, h, k, BLOOMS[(i * 3 + (i > 4 ? 1 : 0)) % 4]);
  flowers += mushroom(782, 1340, 0.56, '#8f7bff', 'hv') + mushroom(846, 1346, 0.36, '#ff8fd8', 'hp') + mushroom(1622, 1340, 0.56, '#57b4ff', 'hb') + mushroom(1556, 1346, 0.36, '#57d4dd', 'ht');
  let flies = '';
  for (const [x, y] of [[840, 1030], [960, 960], [1010, 1080], [1400, 900], [1450, 1060], [1570, 990]]) flies += circle(x, y, 36, 'url(#hg)') + circle(x, y, 5, '#fffbe0');
  const defs = `<clipPath id="wet">${rect(0, 1100, W, 260, '#000')}</clipPath>` + down('pond', [[0, '#7fe0fa'], [0.45, '#3f93d8'], [1, '#274fa6']]) + down('dusk', [[0, '#1a1150'], [0.45, '#3a2a86'], [0.8, '#5c57b8'], [1, '#5f7ccb']]);
  const moon = circle(1200, 500, 430, 'url(#moon)') + circle(1200, 500, 150, '#f8f4ff') + circle(1150, 460, 26, '#e3daf8') + circle(1252, 530, 34, '#e6def9') + circle(1180, 560, 15, '#e3daf8') + circle(1240, 430, 13, '#e6def9');
  return svg(W, H, rect(0, 0, W, 1120, 'url(#dusk)') + stars + moon + both(CLIFF) + circle(1200, 900, 300, 'url(#hb)') + FALL + water + both(boulders + bank) + both(tree(668, 1370, 0.95, 1.85, NEAR)) + flowers + flies, DEFS + defs);
}


function wing(flip, a, b) {
  return `<g transform="scale(${flip} 1)">${path('M6 -10C40 -120 150 -140 168 -84C180 -30 96 14 8 10Z', `url(#${a})`)}${path('M8 8C70 14 124 56 100 104C74 138 20 84 6 22Z', `url(#${b})`)}${line('M10 -6C60 -60 110 -90 150 -92M10 0C60 -22 110 -40 152 -50', '#fff', 3, 'opacity=".55"')}${circle(138, -86, 12, '#fff', 'opacity=".75"')}${circle(86, 88, 8, '#fff', 'opacity=".7"')}</g>`;
}
/** Hanging flowers; or ones that come out of the dark. */
function vine(dark) {
  const d = dice(19);
  let out = '';
  for (const [x, len, sway] of [[70, 640, 30], [160, 480, -26], [250, 700, 22]]) {
    // (where the vine is at some height)
    const on = (y) => {
      const t = y / len;
      return x + 3 * (1 - t) ** 2 * t * sway - 3 * (1 - t) * t * t * sway + t ** 3 * sway * 0.4;
    };
    out += line(`M${x} 0C${x + sway} ${len * 0.33} ${x - sway} ${len * 0.66} ${x + sway * 0.4} ${len}`, '#1d6a70', 6);
    let side = 1;
    for (let y = 30; y < len - 30; y += 46) out += path('M0 0Q16 -20 46 -6Q26 16 0 0Z', d.pick(['#1f8580', '#2aa093', '#176672']), `transform="translate(${on(y).toFixed(1)} ${y}) scale(${(side = -side)} 1) rotate(24)"`);
    for (let y = 110; y < len - 90; y += 170) out += bell(on(y), y, d.between(0.5, 0.7), ...d.pick([['#c99bff', 'hv'], ['#8ef0ea', 'ht'], ['#ffa8e4', 'hp']]));
    out += bell(on(len), len - 6, 0.85, ...d.pick([['#a6c8ff', 'hb'], ['#c99bff', 'hv']]));
  }
  if (!dark) return svg(400, 840, `<g transform="translate(40 0)">${out}</g>`, HALOS);
  return svg(400, 840, `<mask id="in"><rect width="400" height="840" fill="url(#fade)"/></mask><g mask="url(#in)"><g transform="translate(40 0)">${out}</g></g>`, HALOS + down('fade', [[0, '#fff', 0], [0.1, '#fff', 0.12], [0.38, '#fff']]));
}
export const sprites = {
  butterfly: [440, 360, () => svg(440, 360, `${circle(220, 180, 180, 'url(#hb)')}${at(220, 190, 0.98, `${wing(1, 'w1', 'w2')}${wing(-1, 'w1', 'w2')}${oval(0, 20, 8, 46, '#1d1a55')}${line('M-3 -22q-14 -34 -34 -40M3 -22q14 -34 34 -40', '#e8e4ff', 4)}`)}`, HALOS + down('w1', [[0, '#b9a6ff'], [0.6, '#7fd8ff'], [1, '#e8fbff']]) + down('w2', [[0, '#8fe9ff'], [1, '#c48bff']]))],
  vine: [400, 840, () => vine(false)],
  vine2: [400, 840, () => vine(true)],
  owl: [300, 320, () => {
    const eye = (k) => circle(150 + k * 38, 122, 42, '#efe9ff') + circle(150 + k * 35, 124, 25, '#1d1a55') + circle(150 + k * 35 + 8, 115, 9, '#fff') + circle(150 + k * 35 - 8, 133, 4, '#fff');
    const foot = (x) => [-16, 0, 16].map((dx) => oval(x + dx, 300, 9, 15, '#f3c069')).join('');
    return svg(300, 320, circle(150, 170, 150, 'url(#hv)') + path('M64 150C58 90 60 54 70 30C96 50 122 58 150 58C178 58 204 50 230 30C240 54 242 90 236 150Z', '#6f60d0') + oval(150, 184, 96, 116, '#6f60d0') + oval(150, 226, 60, 68, '#cabff8') + [[118, 206], [150, 206], [182, 206], [134, 236], [166, 236], [150, 264]].map(([x, y]) => line(`M${x - 10} ${y}q10 11 20 0`, '#9a8be6', 6)).join('') + path('M58 150C32 190 34 252 70 278C88 240 88 190 78 150Z', '#5446ad') + path('M242 150C268 190 266 252 230 278C212 240 212 190 222 150Z', '#5446ad') + eye(-1) + eye(1) + path('M138 146Q150 138 162 146L150 170Z', '#f3c069') + foot(114) + foot(186), HALOS);
  }],
  flowers: [760, 560, () => {
    const d = dice(3);
    let out = '';
    for (let i = 0; i < 13; i++) out += bloom(d, 100 + i * 46, 560, [170, 330, 250, 390, 210][i % 5] + d.between(-14, 14), [0.95, 1.1, 0.85][i % 3], BLOOMS[(i * 3) % 4]);
    for (let i = 0; i < 46; i++) out += line(`M${d.between(20, 740)} 570q${d.between(-16, 16)} -60 ${d.between(-30, 30)} ${-d.between(70, 170)}`, d.pick(['#15636f', '#1b7f7a', '#124a63']), 7);
    return svg(760, 560, out + mushroom(200, 552, 1, '#8f7bff', 'hv') + mushroom(560, 556, 0.8, '#57b4ff', 'hb'), HALOS);
  }],
  firefly: [80, 80, () => svg(80, 80, circle(40, 40, 40, 'url(#hg)') + circle(40, 40, 6, '#fffbe0'), HALOS)],
};
