import { at, blur, circle, dice, down, glow, H, hills, line, oval, path, rect, svg, W } from './kit.mjs';

const INK = '#2f2b33';
const CREAM = '#fffaf0';

function leaf(x, y, length, turn, fill) {
  return `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0Q${length * 0.32} ${-length * 0.15} ${length} 0Q${length * 0.32} ${length * 0.12} 0 0Z" fill="${fill}"/>`;
}
/** A twig with a neat fan of leaves, to one side (1 or -1). */
function spray(d, x, y, size, side, [dark, mid, light]) {
  const [tx, ty] = [x + side * size * 0.9, y - size * 0.45];
  let out = line(`M${x} ${y}Q${x + side * size * 0.5} ${y - size * 0.45} ${tx} ${ty}`, dark, size * 0.11);
  const turn = d.between(-6, 6);
  for (const [a, long, fill] of [[-24, 2.3, mid], [62, 2.2, dark], [34, 2.9, mid], [5, 3.1, light]]) out += leaf(tx, ty, size * long, side > 0 ? a + turn : 180 - a - turn, fill);
  return out;
}
function bamboo(d, x, top, bottom, width, shades, lean = 0, leafy = 0.42) {
  const [dark, mid, light] = shades;
  let out = '';
  let sprays = '';
  let side = d.chance(0.5) ? 1 : -1;
  const joint = width * d.between(4, 5.4);
  for (let y = bottom; y > top; y -= joint) {
    const h = Math.min(joint, y - top);
    out += rect(x - width / 2, y - h + 2, width, h - 4, mid, `rx="${width * 0.22}"`) + rect(x - width * 0.36, y - h + 6, width * 0.22, Math.max(0, h - 12), light, `rx="${width * 0.1}" opacity=".7"`) + rect(x + width * 0.18, y - h + 4, width * 0.28, Math.max(0, h - 8), dark, `rx="${width * 0.1}" opacity=".35"`) + rect(x - width * 0.56, y - h - 3, width * 1.12, width * 0.2, dark, `rx="${width * 0.1}" opacity=".75"`);
    // (none near the ground)
    if (y - h < bottom - 260 && d.chance(leafy)) sprays += spray(d, x + (side * width) / 2, y - h, width, (side = -side) * -1, shades);
  }
  // one that ends in sight ends in leaves
  if (top > 0) sprays += spray(d, x, top, width, 1, shades) + spray(d, x, top, width, -1, shades);
  return `<g transform="rotate(${lean} ${x} ${bottom})">${out}${sprays}</g>`;
}
const FAR = ['#9cc193', '#b3d2a6', '#cbe2bd'];
const MID = ['#5d9560', '#7cb274', '#a3cf90'];
const NEAR = ['#2f6b45', '#4a8d55', '#7cb86c'];

function lantern(x, y, s) {
  return at(x, y, s, `${line('M0 -70V0', '#6b4a34', 5)}${circle(0, 60, 130, 'url(#lamp)')}${rect(-26, -6, 52, 16, '#6b3f2a', 'rx="6"')}${oval(0, 60, 64, 58, '#f2803d')}${oval(0, 60, 40, 58, '#f99a4c')}${oval(0, 60, 15, 58, '#ffc476')}${rect(-26, 110, 52, 14, '#6b3f2a', 'rx="6"')}${line('M0 124V160', '#e5533c', 5)}${line('M-7 150V182M0 150V190M7 150V182', '#e5533c', 5)}`);
}
/** A roof with its eaves turned up: how far out they reach, how wide the ridge is, how high it is. */
function roof(y, reach, ridge, h, fill, edge) {
  const top = y - h;
  const slope = (k) => `Q${k * (ridge + (reach - ridge) * 0.3)} ${y - h * 0.36} `;
  let tiles = '';
  for (let i = -5; i <= 5; i++) tiles += line(`M${(ridge * i) / 5.6} ${top + 8}Q${((ridge + (reach - ridge) * 0.3) * i) / 5.6} ${y - h * 0.36} ${(reach * i) / 5.6} ${y - 8}`, edge, 3.5, 'opacity=".3"');
  return path(`M${-reach + 30} ${y}Q${-reach - 14} ${y - 4} ${-reach - 44} ${y - 36}${slope(-1)}${-ridge} ${top}H${ridge}${slope(1)}${reach + 44} ${y - 36}Q${reach + 14} ${y - 4} ${reach - 30} ${y}Z`, fill) + tiles + line(`M${-reach - 44} ${y - 36}Q${-reach - 14} ${y - 4} ${-reach + 30} ${y}H${reach - 30}Q${reach + 14} ${y - 4} ${reach + 44} ${y - 36}`, edge, 10) + rect(-ridge - 10, top - 9, ridge * 2 + 20, 16, edge, 'rx="8"');
}
function shoji(x, y, w, h, across = 4, down = 4) {
  let out = rect(x, y, w, h, '#ffe2a0') + rect(x, y, w, h, 'url(#warm)');
  for (let i = 1; i < across; i++) out += rect(x + (w * i) / across - 1.5, y, 3, h, '#7a5238');
  for (let i = 1; i < down; i++) out += rect(x, y + (h * i) / down - 1.5, w, 3, '#7a5238');
  return out + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#6b4530" stroke-width="5"/>`;
}
/** Its veranda is at y; it stands on the ground 80 lower. */
const teaHouse = (x, y, s) => {
  const ground = oval(0, 80, 400, 22, '#3d6f46', 0, 'opacity=".4"') + rect(-292, 20, 584, 60, '#4b3a2c') + [-300, -150, 124, 274].map((px) => rect(px, 24, 26, 58, '#63422d')).join('');
  const steps = rect(-84, 30, 168, 22, '#946a47', 'rx="4"') + rect(-84, 46, 168, 8, '#6f4b32') + rect(-104, 56, 208, 24, '#a2764f', 'rx="4"') + rect(-104, 74, 208, 8, '#7a5238');
  const below = rect(-260, -190, 520, 192, '#f5e3c3') + rect(-260, -190, 520, 30, '#cbb48c', 'opacity=".55"') + shoji(-234, -158, 124, 158) + shoji(110, -158, 124, 158) + rect(-68, -166, 136, 168, '#5b3c2a') + shoji(-60, -158, 120, 158) + [-266, 252, -96, 82].map((px) => rect(px + 3, -186, 8, 188, '#6b4530')).join('');
  const above = rect(-156, -400, 312, 112, '#f5e3c3') + rect(-156, -400, 312, 26, '#cbb48c', 'opacity=".55"') + [-155, -52, 51].map((px) => shoji(px + 17, -371, 70, 78, 2, 2)).join('') + [-162, -59, 45, 148].map((px) => rect(px + 3, -400, 8, 112, '#6b4530')).join('');
  const tip = rect(-4, -548, 8, 44, '#c98a35', 'rx="4"') + circle(0, -520, 13, '#f2b24d') + circle(0, -545, 8, '#f2b24d');
  return at(x, y, s, `${circle(0, -150, 470, 'url(#lamp)')}${ground}${rect(-336, 0, 672, 30, '#8a5f40', 'rx="6"')}${rect(-336, 22, 672, 8, '#63422d', 'rx="4"')}${steps}${below}${above}${roof(-180, 336, 200, 106, '#4d6b55', '#2f4a3b')}${tip}${roof(-390, 222, 70, 108, '#56775d', '#2f4a3b')}${lantern(-310, -152, 0.42)}${lantern(310, -152, 0.42)}`);
};
/** Stepping stones down from the house, larger the nearer they are. */
function stones(x, y, n, s = 1) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const [cx, cy, rx, ry] = [x + (i % 2 ? 1 : -1) * (6 + i * 5) * s, y + (i * 32 + i * i * 6) * s, (46 + i * 13) * s, (10 + i * 4) * s];
    out += oval(cx, cy + ry * 0.36, rx * 1.03, ry, '#3d6f46', 0, 'opacity=".5"') + oval(cx, cy + ry * 0.22, rx, ry, '#b9ae96') + oval(cx, cy, rx, ry, '#e6ddc8') + oval(cx - rx * 0.16, cy - ry * 0.22, rx * 0.6, ry * 0.45, '#f3ecdb');
  }
  return out;
}
/** A shrub, to settle the house into the lawn. */
const shrub = (x, y, s) => at(x, y, s, oval(0, 4, 120, 10, '#3d6f46', 0, 'opacity=".4"') + path('M-96 6C-128 6 -126 -50 -84 -52C-76 -82 -44 -84 -34 -72C-16 -112 38 -108 48 -70C72 -78 92 -60 90 -44C124 -42 124 6 96 6Z', '#4c8a52') + path('M-84 -18C-82 -48 -60 -62 -38 -54C-22 -92 24 -92 36 -56C56 -62 72 -50 72 -36C40 -50 10 -36 -8 -20C-34 -36 -62 -34 -84 -18Z', '#62a161'));
function tuft(d, x, y, s) {
  let out = '';
  for (const a of [-128, -52, -108, -72, -90]) out += leaf(x, y, s * d.between(0.75, 1.05), a + d.between(-6, 6), d.pick(['#3c7a4b', '#4b8c54', '#68a661']));
  return out;
}

const DEFS = down('sky', [[0, '#fdf6e6'], [0.45, '#eef4d9'], [1, '#c6dfb4']]) + glow('lamp', [[0, '#ffd27a', 0.75], [0.5, '#ffcf7a', 0.25], [1, '#ffcf7a', 0]]) + glow('sun', [[0, '#fff3c8'], [0.6, '#ffeab0', 0.8], [1, '#ffeab0', 0]]) + down('warm', [[0, '#ffb552', 0], [1, '#ffb552', 0.55]]) + down('mist', [[0, '#fbf7e6', 0], [1, '#fbf7e6', 0.75]]) + blur('soft', 22);

export function scene() {
  const d = dice(11);
  let far = '';
  for (let i = 0; i < 24; i++) far += bamboo(d, i * 104 + d.between(-30, 30), d.between(60, 260), 980, d.between(12, 20), FAR, d.between(-3, 3));
  let mid = '';
  for (let i = 0; i < 9; i++) mid += bamboo(d, d.between(-20, 560), -40, 1180, d.between(24, 36), MID, d.between(-3, 4)) + bamboo(d, d.between(1960, W + 20), -40, 1180, d.between(24, 36), MID, d.between(-4, 3));
  let near = '';
  for (const x of [40, 170, 300, 2110, 2230, 2360]) near += bamboo(d, x, -40, H + 20, d.between(44, 58), NEAR, d.between(-2.5, 2.5));
  let grass = '';
  let flowers = '';
  for (let i = 0; i < 64; i++) {
    const [x, y] = [(i % 16) * 152 + d.between(0, 140), 1224 + Math.floor(i / 16) * 42 + d.between(0, 24)];
    // (the stones lie in the middle)
    if (Math.abs(x - 1200) < 190) continue;
    grass += tuft(d, x, y, d.between(34, 58));
    if (d.chance(0.16) && y < H - 20) flowers += circle(x + 34, y - 6, 8, '#fff6dc') + circle(x + 34, y - 6, 3, '#f2b24d');
  }
  const lawn = path(`M0 1040C400 1000 800 1012 1200 1012S2000 1002 ${W} 1046V${H}H0Z`, '#79ab70');
  const front = path(`M0 1196C300 1160 700 1216 1200 1198S2000 1166 ${W} 1200V${H}H0Z`, '#5f9a5d');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + circle(1200, 400, 480, 'url(#sun)') + circle(1200, 400, 250, '#fff1c2') + hills(d, 640, 120, 5, '#d2e5c2') + `<g opacity=".75">${far}</g>` + hills(d, 800, 90, 6, '#b5d3a4') + rect(0, 520, W, 420, 'url(#mist)') + hills(d, 900, 60, 5, '#98c18a') + mid + lawn + shrub(850, 1034, 0.9) + shrub(1550, 1034, 0.9) + teaHouse(1200, 946, 1.02) + shrub(770, 1058, 0.65) + shrub(1634, 1058, 0.65) + front + stones(1200, 1060, 5) + near + grass + flowers, DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(11);
  let far = '';
  for (const [x, top] of [[820, 300], [900, 420], [985, 340], [1415, 360], [1505, 430], [1585, 310]]) far += bamboo(d, x, top, 1100, 18, FAR, d.between(-2, 2));
  let near = '';
  // (their leaves are put where they are clear of the house)
  for (const [x, w, lean, leaves] of [[668, 40, -1, [[520, 1], [1010, -1]]], [748, 48, 1, [[330, 1], [760, -1]]], [1652, 48, -1, [[420, -1], [880, 1]]], [1732, 40, 1, [[300, -1], [640, 1]]]]) near += bamboo(d, x, -40, H + 20, w, NEAR, lean, 0) + leaves.map(([y, side]) => spray(d, x + (side * w) / 2 + lean * (H - y) * 0.0175, y, w * 0.9, side, NEAR)).join('');
  let grass = '';
  for (const [i, [x, y]] of [[840, 1318], [905, 1338], [975, 1312], [1040, 1344], [1385, 1340], [1440, 1314], [1500, 1342], [1565, 1320]].entries()) grass += tuft(d, x, y, 46) + (i % 3 === 1 ? circle(x + 30, y - 10, 9, '#fff6dc') + circle(x + 30, y - 10, 3.5, '#f2b24d') : '');
  const lawn = path(`M0 1140C400 1110 800 1116 1200 1116S2000 1110 ${W} 1140V${H}H0Z`, '#79ab70');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + circle(1200, 600, 420, 'url(#sun)') + circle(1200, 600, 220, '#fff1c2') + hills(d, 820, 80, 5, '#d2e5c2') + `<g opacity=".7">${far}</g>` + hills(d, 960, 50, 5, '#98c18a') + lawn + shrub(856, 1146, 0.8) + shrub(1544, 1146, 0.8) + teaHouse(1200, 1052, 1) + path(`M0 1296C500 1270 900 1296 1300 1284S2000 1276 ${W} 1290V${H}H0Z`, '#5f9a5d') + stones(1200, 1164, 4, 0.94) + grass + near, DEFS);
}


/** Pandas: the head, then each one's body round it. */
function head(x, y, s, asleep = false) {
  const eye = (side) => oval(side * 52, 8, 31, 41, INK, side * -24) + (asleep ? line(`M${side * 50 - 15} 10q15 14 30 0`, CREAM, 6) : circle(side * 49, 6, 18, '#584a50') + circle(side * 49, 6, 14, '#1c191f') + circle(side * 49 + 5, 0, 6.5, '#fff') + circle(side * 49 - 5, 11, 3, '#fff'));
  const ear = (side) => circle(side * 98, -82, 43, INK) + circle(side * 96, -78, 20, '#5a525f');
  return at(x, y, s, `${ear(-1)}${ear(1)}${path('M0 -114C86 -114 142 -60 142 8C142 78 80 110 0 110C-80 110 -142 78 -142 8C-142 -60 -86 -114 0 -114Z', CREAM)}${path('M-140 26C-126 84 -72 110 0 110C72 110 126 84 140 26C114 76 64 94 0 94C-64 94 -114 76 -140 26Z', '#efe3d0')}${eye(-1)}${eye(1)}${oval(0, 38, 17, 12, INK)}${oval(-4, 34, 6, 3, '#6a606f')}${line('M0 50v7M-18 57q9 12 18 0q9 12 18 0', INK, 6)}${oval(-94, 50, 22, 13, '#ffb3a6', 0, 'opacity=".8"')}${oval(94, 50, 22, 13, '#ffb3a6', 0, 'opacity=".8"')}`);
}
const clip = (id, d) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
const SIT = 'M230 236C334 236 374 322 374 404C374 468 312 492 230 492C148 492 86 468 86 404C86 322 126 236 230 236Z';
const LIE = 'M130 300C130 180 226 104 352 104C468 104 534 178 534 246C534 286 512 300 476 300Z';
/** The sole of a foot. */
const foot = (x, y, turn) => `<g transform="rotate(${turn} ${x} ${y})">${oval(x, y, 56, 60, INK)}${oval(x, y + 16, 27, 22, '#73687a')}${[-27, 0, 27].map((dx) => circle(x + dx, y - (dx ? 18 : 27), 10, '#73687a')).join('')}</g>`;
export const sprites = {
  sit: [460, 520, () => svg(460, 520, `${oval(230, 494, 190, 20, '#274a34', 0, 'opacity=".22"')}${path(SIT, CREAM)}<g clip-path="url(#sit)">${rect(60, 220, 340, 196, INK)}${oval(230, 440, 106, 92, CREAM)}${path('M80 440Q230 500 380 440V500H80Z', '#efe3d0')}</g>${path('M180 368H280L272 430Q270 446 252 446H208Q190 446 188 430Z', '#8fbf82')}${path('M184 396H276L274 412H186Z', '#fffaf0', 'opacity=".55"')}${oval(230, 368, 50, 12, '#b9d9a9')}${oval(230, 369, 41, 8, '#c98f4a')}${line('M214 350q-9 -11 0 -22t0 -20M246 350q9 -11 0 -22t0 -20', '#fff', 6, 'opacity=".7"')}${oval(168, 398, 48, 33, INK, 14)}${oval(292, 398, 48, 33, INK, -14)}${foot(104, 448, -16)}${foot(356, 448, 16)}${head(230, 164, 1.12)}`, clip('sit', SIT))],
  sleep: [560, 330, () => svg(560, 330, `${oval(300, 302, 244, 18, '#274a34', 0, 'opacity=".22"')}${circle(530, 222, 22, CREAM)}${path(LIE, CREAM)}<g clip-path="url(#lie)">${path('M280 286Q420 296 540 256V310H280Z', '#efe3d0')}${path('M100 90H318Q388 190 340 310H100Z', INK)}</g>${line('M392 262C388 206 428 176 474 186', '#e3d6c0', 6)}${path('M372 302C356 302 352 268 384 264H446C478 264 490 302 462 302Z', INK)}${head(172, 186, 0.96, true)}${oval(106, 288, 56, 23, INK, -4)}${oval(238, 288, 56, 23, INK, 4)}`, clip('lie', LIE))],
  peek: [420, 250, () => svg(420, 250, `${head(210, 168, 1.2)}${oval(62, 232, 46, 36, INK)}${oval(358, 232, 46, 36, INK)}`)],
  lantern: [260, 420, () => svg(260, 420, lantern(130, 150, 1.12), glow('lamp', [[0, '#ffd27a', 0.8], [0.5, '#ffcf7a', 0.28], [1, '#ffcf7a', 0]]))],
  // (it grows from the bottom of the page, up its side)
  bamboo: [420, 1500, () => {
    const d = dice(21);
    return svg(420, 1500, bamboo(d, 176, 160, 1520, 34, MID, -1.5) + bamboo(d, 262, 250, 1520, 30, MID, 2) + bamboo(d, 218, 60, 1520, 46, NEAR, 0.5));
  }],
};
