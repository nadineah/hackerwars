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

/** Leaves in a heap, scalloped, with the moon on top of them. */
function heap(x, y, rx, ry, [leaf, shade, lit]) {
  const n = Math.round((rx + ry) / 26);
  const puffs = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * rx * 0.8, y + Math.sin(a) * ry * 0.76, ((rx + ry) / 2) * (i % 2 ? 0.34 : 0.4), a];
  });
  const all = (fill, dy) => oval(x, y + dy, rx * 0.86, ry * 0.86, fill) + puffs.map(([px, py, r]) => circle(px, py + dy, r, fill)).join('');
  const light = puffs.filter(([, , , a]) => Math.sin(a) < -0.3).map(([px, py, r, a]) => {
    const on = (b) => `${px + Math.cos(b) * r * 0.74} ${py + Math.sin(b) * r * 0.74}`;
    return line(`M${on(a - 0.5)}A${r * 0.74} ${r * 0.74} 0 0 1 ${on(a + 0.4)}`, lit, 6, 'opacity=".8"');
  });
  return all(shade, 14) + all(leaf, 0) + light.join('');
}

/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(77);
  const both = (half) => `${half}<g transform="translate(${W} 0) scale(-1 1)">${half}</g>`;
  let stars = '';
  for (const [x, y, r] of [[900, 290, 15], [985, 420, 10], [1420, 270, 12], [1490, 400, 16], [1370, 590, 9], [880, 620, 11], [1545, 640, 9]]) stars += twinkle(x, y, r, '#efeaff');
  for (let i = 0; i < 26; i++) stars += circle(d.between(820, 1580), d.between(210, 700), d.between(1.8, 3.2), '#fff', `opacity="${d.between(0.4, 0.9)}"`);
  // the cliff, in rounded steps, each with moss along its top
  const steps = ['M1120 690C1040 686 1000 720 985 790C930 782 880 815 868 880C800 876 742 905 728 965C680 962 630 985 600 1030', 'M985 790C1015 794 1035 808 1044 832', 'M868 880C905 884 926 900 936 926'];
  const cliff = path(`${steps[0]}V1180H1210V690Z`, 'url(#rock)') + path('M985 790C1015 794 1040 815 1046 850C1052 950 1030 1040 1040 1140H900C950 1040 940 960 936 926C926 900 905 884 868 880C880 815 930 782 985 790Z', '#1d1c5c', 'opacity=".5"') + steps.map((m) => line(m, '#5a62c8', 12)).join('');
  // the waterfall: ribbons of it, lighter and deeper, between its edges
  const ribbon = (a, b, w1, w2, fill, o) => path(`M${a - w1} 690C${a - w1} 850 ${b - w2} 980 ${b - w2} 1120H${b + w2}C${b + w2} 980 ${a + w1} 850 ${a + w1} 690Z`, fill, `opacity="${o}"`);
  const fall = path('M1108 692Q1200 668 1292 692C1298 850 1322 1000 1330 1120H1070C1078 1000 1102 850 1108 692Z', 'url(#fall)') + ribbon(1135, 1112, 9, 14, '#fff', 0.5) + ribbon(1172, 1162, 14, 20, '#6cb4f2', 0.4) + ribbon(1207, 1210, 8, 13, '#fff', 0.6) + ribbon(1238, 1254, 13, 19, '#6cb4f2', 0.4) + ribbon(1268, 1296, 7, 11, '#fff', 0.5) + line('M1108 694Q1200 670 1292 694', '#fff', 10);
  let foam = '';
  for (const [x, y, r] of [[1062, 1122, 26], [1100, 1112, 32], [1148, 1120, 30], [1200, 1112, 34], [1252, 1120, 30], [1300, 1112, 32], [1338, 1122, 26]]) foam += circle(x, y, r, '#eefcff');
  const ripples = [[190, 34, 0.7], [290, 64, 0.45], [400, 100, 0.28]].map(([rx, ry, o]) => `<ellipse cx="1200" cy="1140" rx="${rx}" ry="${ry}" fill="none" stroke="#e8fdff" stroke-width="5" opacity="${o}"/>`).join('');
  const water = rect(0, 1100, W, 260, 'url(#pond)') + `<g clip-path="url(#wet)">${oval(1200, 1140, 420, 120, 'url(#shine)')}${ripples}</g>` + foam;
  // the banks: they come down to the water, and round it
  const edge = 'M560 1085C700 1080 800 1105 850 1150C890 1190 900 1230 960 1262C1010 1290 1050 1310 1070 1360';
  const bank = path(`${edge}H560Z`, 'url(#bank)') + line(edge, '#3fa0a6', 9);
  const boulders = oval(905, 1172, 54, 34, '#39408f') + oval(896, 1160, 36, 17, '#5560b8') + oval(978, 1262, 38, 24, '#333a86') + oval(972, 1253, 25, 12, '#5560b8');
  // a tree at either side, reaching over
  const LEAVES = [['#262569', '#1a194f', '#4f51b0'], ['#302f80', '#211f61', '#6365c8']];
  const tree2 = path('M560 1360C640 1200 640 960 610 760C600 680 620 600 700 520L728 548C668 620 668 690 678 770C700 960 690 1200 730 1360Z', '#14123f') + line('M655 700C700 640 740 620 790 600', '#14123f', 26) + heap(650, 300, 170, 120, LEAVES[0]) + heap(760, 400, 130, 86, LEAVES[0]) + heap(650, 520, 170, 110, LEAVES[1]) + heap(782, 570, 88, 58, LEAVES[1]);
  let flowers = mushroom(806, 1250, 0.62, '#8f7bff', 'hv') + mushroom(1612, 1262, 0.5, '#57b4ff', 'hb');
  for (const [i, [x, h, k]] of [[700, 200, 1.2], [885, 70, 0.75], [770, 92, 1], [1700, 210, 1.2], [1520, 70, 0.75], [1650, 88, 1]].entries()) flowers += bloom(d, x, 1352, h, k, BLOOMS[i % BLOOMS.length]);
  let flies = '';
  for (const [x, y] of [[840, 1030], [960, 960], [1010, 1080], [1400, 900], [1450, 1060], [1570, 990]]) flies += circle(x, y, 36, 'url(#hg)') + circle(x, y, 5, '#fffbe0');
  const defs = `<clipPath id="wet">${rect(0, 1100, W, 260, '#000')}</clipPath>` + down('rock', [[0, '#4643a0'], [0.5, '#302e80'], [1, '#1f2266']]) + down('pond', [[0, '#7fe0fa'], [0.45, '#3f93d8'], [1, '#274fa6']]) + down('bank', [[0, '#1d5c7c'], [1, '#123a63']]) + glow('shine', [[0, '#e6fcff', 0.85], [0.5, '#a9efff', 0.4], [1, '#a9efff', 0]]) + down('dusk', [[0, '#1a1150'], [0.45, '#3a2a86'], [0.8, '#5c57b8'], [1, '#5f7ccb']]);
  const moon = circle(1200, 500, 430, 'url(#moon)') + circle(1200, 500, 150, '#f8f4ff') + circle(1150, 460, 26, '#e3daf8') + circle(1252, 530, 34, '#e6def9') + circle(1180, 560, 15, '#e3daf8') + circle(1240, 430, 13, '#e6def9');
  return svg(W, H, rect(0, 0, W, 1120, 'url(#dusk)') + stars + moon + both(cliff) + circle(1200, 900, 300, 'url(#hb)') + fall + water + both(boulders + bank) + both(tree2) + flowers + flies, DEFS + defs);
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
