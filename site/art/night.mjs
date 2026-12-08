import { at, blur, circle, dice, down, glow, H, hills, line, oval, path, rect, svg, twinkle, W } from './kit.mjs';

/** A tree with a bending trunk, boughs and a crown of leaves. */
function tree(d, x, y, h, trunk, leaves) {
  const lean = d.between(-60, 60);
  const w = h * 0.075;
  let out = path(`M${x - w} ${y}Q${x - w * 0.4} ${y - h * 0.3} ${x + lean - w * 0.35} ${y - h * 0.72}H${x + lean + w * 0.35}Q${x + w * 0.5} ${y - h * 0.3} ${x + w * 1.1} ${y}Q${x + w * 1.8} ${y + 10} ${x + w * 2.4} ${y + 24}H${x - w * 2.4}Q${x - w * 1.6} ${y + 8} ${x - w} ${y}Z`, trunk);
  for (const s of [-1, 1]) out += line(`M${x + lean * 0.7} ${y - h * 0.5}Q${x + s * h * 0.1} ${y - h * 0.62} ${x + s * h * 0.24} ${y - h * 0.7}`, trunk, w * 0.5);
  for (let i = 0; i < 34; i++) {
    const a = d.between(0, Math.PI * 2);
    const r = Math.sqrt(d.between(0, 1));
    out += circle(x + lean + Math.cos(a) * r * h * 0.36, y - h * 0.8 + Math.sin(a) * r * h * 0.2, h * d.between(0.05, 0.1), d.pick(leaves));
  }
  return out;
}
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
const DEFS = HALOS + down('sky', [[0, '#0d0a30'], [0.35, '#241457'], [0.62, '#34307c'], [0.82, '#1c5c7d'], [1, '#0d4f5e']]) + glow('moon', [[0, '#fdfaff'], [0.25, '#dcd2ff', 0.85], [0.55, '#9a86ff', 0.3], [1, '#9a86ff', 0]]) + down('fall', [[0, '#e8fbff', 0.95], [0.5, '#9fe2ff', 0.9], [1, '#7fb8ff', 0.75]]) + down('pool', [[0, '#8fe9ff'], [1, '#24509a']]) + blur('soft', 26) + blur('tiny', 7) + down('fog', [[0, '#7f8bff', 0], [0.6, '#7fb6ff', 0.4], [1, '#7fe0ff', 0]]);

export function scene() {
  const d = dice(77);
  let stars = '';
  for (let i = 0; i < 190; i++) stars += d.chance(0.14) ? twinkle(d.between(0, W), d.between(0, 640), d.between(7, 18), '#e9e4ff', `opacity="${d.between(0.5, 1)}"`) : circle(d.between(0, W), d.between(0, 680), d.between(0.9, 3), '#fff', `opacity="${d.between(0.35, 1)}"`);
  let far = '';
  for (let i = 0; i < 20; i++) far += tree(d, d.between(0, W), 900, d.between(380, 560), '#2d2a72', ['#34327f', '#3b3a8c', '#2f2d78']);
  let mid = '';
  for (const x of [80, 330, 560, 1960, 2160, 2350]) mid += tree(d, x, 1080, d.between(640, 860), '#1d1a55', ['#232064', '#2a2873', '#1f2a6b', '#263a7d']);
  let near = '';
  for (const x of [-30, 2420]) near += tree(d, x, 1330, 1330, '#0c0a2c', ['#100e38', '#141244', '#12204f']);
  const strand = (x, w, top, bottom) => path(`M${x - w / 2} ${top}Q${x - w * 0.62} ${(top + bottom) / 2} ${x - w * 0.66} ${bottom}H${x + w * 0.66}Q${x + w * 0.62} ${(top + bottom) / 2} ${x + w / 2} ${top}Z`, 'url(#fall)');
  let threads = '';
  for (let i = 0; i < 26; i++) {
    const x = d.between(1085, 1305);
    threads += line(`M${x} ${d.between(520, 620)}V${d.between(800, 1000)}`, '#fff', d.between(2, 5), `opacity="${d.between(0.25, 0.7)}"`);
  }
  let flowers = '';
  for (let i = 0; i < 58; i++) {
    const x = d.chance(0.5) ? d.between(0, 900) : d.between(1500, W);
    const s = d.between(0.5, 1.15);
    flowers += bloom(d, x, d.between(1240, 1370), d.between(60, 190) * s, s, d.pick(BLOOMS));
  }
  let shrooms = '';
  for (const [x, y, s, c, h] of [[420, 1240, 0.9, '#8f7bff', 'hv'], [520, 1270, 0.6, '#57d4dd', 'ht'], [1880, 1230, 1, '#57b4ff', 'hb'], [1990, 1264, 0.6, '#d48bff', 'hv'], [760, 1310, 0.7, '#ff8fd8', 'hp']]) shrooms += mushroom(x, y, s, c, h);
  let flies = '';
  for (let i = 0; i < 70; i++) {
    const [x, y, r] = [d.between(0, W), d.between(480, 1250), d.between(2.5, 6)];
    flies += circle(x, y, r * 6, 'url(#hg)') + circle(x, y, r * 0.7, '#fffbe0');
  }
  let grass = '';
  for (let i = 0; i < 240; i++) grass += line(`M${d.between(0, W)} ${H + 10}q${d.between(-16, 16)} ${-d.between(30, 60)} ${d.between(-30, 30)} ${-d.between(60, 130)}`, d.pick(['#0c3d52', '#0f4d5c', '#0a2f47']), d.between(4, 8));
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + stars + circle(1700, 290, 460, 'url(#moon)') + circle(1700, 290, 128, '#f6f1ff') + circle(1660, 262, 24, '#ddd3f5') + circle(1738, 322, 32, '#e1d8f7') + circle(1722, 240, 14, '#ddd3f5') + far + rect(0, 560, W, 420, 'url(#fog)') + path('M420 1100L520 900L610 860L690 700L800 660L860 540L980 500L1110 520V1100Z', '#1b1a57') + path('M1990 1100L1880 920L1790 870L1720 710L1600 660L1540 560L1420 505L1285 520V1100Z', '#1b1a57') + path('M690 700L800 660L860 540L980 500L940 640L860 720L830 900L740 960L760 800Z', '#2c2b80', 'opacity=".8"') + path('M1720 710L1600 660L1540 560L1420 505L1470 650L1540 730L1570 900L1650 950L1640 800Z', '#252470', 'opacity=".8"') + circle(1195, 760, 330, 'url(#hb)') + strand(1195, 200, 520, 985) + threads + oval(1195, 990, 330, 46, '#dff8ff', 0, 'opacity=".55" filter="url(#tiny)"') + hills(d, 1010, 40, 5, '#17205f') + oval(1200, 1120, 520, 110, 'url(#pool)') + oval(1200, 1104, 400, 66, '#b9f3ff', 0, 'opacity=".4" filter="url(#tiny)"') + [0, 1, 2, 3].map((i) => line(`M${960 + i * 40} ${1090 + i * 34}h${400 - i * 60}`, '#e8fdff', 4, 'opacity=".5"')).join('') + mid + path(`M0 1150Q360 1080 720 1170T980 1360H0Z`, '#0f2a56') + path(`M${W} 1140Q2060 1080 1700 1170T1440 1360H${W}Z`, '#0f2a56') + shrooms + flowers + grass + near + flies, DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(77);
  let stars = '';
  for (let i = 0; i < 46; i++) stars += circle(d.between(620, 1780), d.between(150, 760), d.between(1.6, 3.6), '#fff', `opacity="${d.between(0.4, 1)}"`);
  let trees = '';
  for (const x of [520, 1880]) trees += tree(d, x, 1330, 1150, '#0c0a2c', ['#151345', '#1a1853', '#17265c']);
  let flowers = '';
  for (const [i, [x, h, s]] of [[690, 190, 1.25], [800, 130, 1.1], [900, 80, 0.9], [1500, 80, 0.9], [1600, 130, 1.1], [1710, 190, 1.25]].entries()) flowers += bloom(d, x, 1350, h, s, BLOOMS[i % BLOOMS.length]);
  let flies = '';
  for (const [x, y] of [[820, 900], [950, 1060], [1010, 840], [1420, 870], [1500, 1040], [1610, 930]]) flies += circle(x, y, 34, 'url(#hg)') + circle(x, y, 4, '#fffbe0');
  const fall = path('M1110 660Q1098 900 1090 1090H1300Q1292 900 1280 660Z', 'url(#fall)') + [1140, 1180, 1215, 1250].map((x, i) => line(`M${x} ${690 + i * 22}V${960 + (i % 2) * 80}`, '#fff', 4, 'opacity=".5"')).join('');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + stars + circle(1195, 500, 420, 'url(#moon)') + circle(1195, 500, 140, '#f6f1ff') + circle(1150, 470, 24, '#ddd3f5') + circle(1240, 535, 32, '#e1d8f7') + path('M420 1200L620 960L760 900L860 760L1000 690L1115 660V1200Z', '#1b1a57') + path('M1990 1200L1780 960L1640 900L1540 760L1400 690L1275 660V1200Z', '#1b1a57') + path('M760 900L860 760L1000 690L960 820L900 1060L800 1080Z', '#2c2b80', 'opacity=".8"') + path('M1640 900L1540 760L1400 690L1440 820L1500 1060L1600 1080Z', '#252470', 'opacity=".8"') + circle(1195, 900, 300, 'url(#hb)') + fall + rect(0, 1090, W, 300, '#12235a') + oval(1195, 1180, 470, 110, 'url(#pool)') + oval(1195, 1100, 220, 34, '#dff8ff', 0, 'opacity=".55" filter="url(#tiny)"') + [0, 1, 2].map((i) => line(`M${1035 + i * 30} ${1150 + i * 34}h${320 - i * 60}`, '#e8fdff', 4, 'opacity=".5"')).join('') + path('M0 1180Q520 1140 840 1230T1080 1360H0Z', '#0f2a56') + path(`M${W} 1180Q1880 1140 1560 1230T1320 1360H${W}Z`, '#0f2a56') + trees + flowers + flies, DEFS);
}


function wing(flip, a, b) {
  return `<g transform="scale(${flip} 1)">${path('M6 -10C40 -120 150 -140 168 -84C180 -30 96 14 8 10Z', `url(#${a})`)}${path('M8 8C70 14 124 56 100 104C74 138 20 84 6 22Z', `url(#${b})`)}${line('M10 -6C60 -60 110 -90 150 -92M10 0C60 -22 110 -40 152 -50', '#fff', 3, 'opacity=".55"')}${circle(138, -86, 12, '#fff', 'opacity=".75"')}${circle(86, 88, 8, '#fff', 'opacity=".7"')}</g>`;
}
export const sprites = {
  butterfly: [440, 360, () => svg(440, 360, `${circle(220, 180, 180, 'url(#hb)')}${at(220, 190, 0.98, `${wing(1, 'w1', 'w2')}${wing(-1, 'w1', 'w2')}${oval(0, 20, 8, 46, '#1d1a55')}${line('M-3 -22q-14 -34 -34 -40M3 -22q14 -34 34 -40', '#e8e4ff', 4)}`)}`, HALOS + down('w1', [[0, '#b9a6ff'], [0.6, '#7fd8ff'], [1, '#e8fbff']]) + down('w2', [[0, '#8fe9ff'], [1, '#c48bff']]))],
  vine: [400, 840, () => {
    const d = dice(19);
    let out = '';
    for (const [x, len, sway] of [[70, 640, 30], [160, 480, -26], [250, 700, 22]]) {
      out += line(`M${x} -10C${x + sway} ${len * 0.3} ${x - sway} ${len * 0.65} ${x + sway * 0.4} ${len}`, '#1d6a70', 7);
      for (let y = 40; y < len; y += 54) out += path(`M${x} ${y}q${d.pick([-1, 1]) * 34} -16 ${d.pick([-1, 1]) * 50} 12q-30 18 -50 -12Z`, d.pick(['#1f8580', '#2aa093', '#176672']));
      for (let y = 110; y < len; y += 170) out += bell(x + d.between(-14, 14), y, d.between(0.5, 0.75), ...d.pick([['#c99bff', 'hv'], ['#8ef0ea', 'ht'], ['#ffa8e4', 'hp']]));
      out += bell(x + sway * 0.4, len - 6, 0.85, ...d.pick([['#a6c8ff', 'hb'], ['#c99bff', 'hv']]));
    }
    return svg(400, 840, `<g transform="translate(40 0)">${out}</g>`, HALOS);
  }],
  flowers: [760, 560, () => {
    const d = dice(3);
    let out = '';
    for (let i = 0; i < 15; i++) out += bloom(d, d.between(90, 670), 560, d.between(120, 380), d.between(0.75, 1.25), d.pick(BLOOMS));
    for (let i = 0; i < 46; i++) out += line(`M${d.between(20, 740)} 570q${d.between(-16, 16)} -60 ${d.between(-30, 30)} ${-d.between(70, 170)}`, d.pick(['#15636f', '#1b7f7a', '#124a63']), 7);
    return svg(760, 560, out + mushroom(200, 552, 1, '#8f7bff', 'hv') + mushroom(560, 556, 0.8, '#57b4ff', 'hb'), HALOS);
  }],
  firefly: [80, 80, () => svg(80, 80, circle(40, 40, 40, 'url(#hg)') + circle(40, 40, 6, '#fffbe0'), HALOS)],
};
