import { at, blur, circle, dice, down, glow, H, hills, line, oval, path, rect, svg, W } from './kit.mjs';

const INK = '#2f2b33';
const CREAM = '#fffaf0';

function leaf(x, y, length, turn, fill) {
  return `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0Q${length * 0.35} ${-length * 0.16} ${length} 0Q${length * 0.35} ${length * 0.13} 0 0Z" fill="${fill}"/>`;
}
function bamboo(d, x, top, bottom, width, [dark, mid, light], lean = 0) {
  let out = '';
  const joint = width * d.between(4, 5.4);
  for (let y = bottom; y > top; y -= joint) {
    const h = Math.min(joint, y - top);
    out += rect(x - width / 2, y - h + 2, width, h - 4, mid, `rx="${width * 0.22}"`) + rect(x - width * 0.36, y - h + 6, width * 0.22, h - 12, light, `rx="${width * 0.1}" opacity=".7"`) + rect(x + width * 0.18, y - h + 4, width * 0.28, h - 8, dark, `rx="${width * 0.1}" opacity=".35"`) + rect(x - width * 0.56, y - h - 3, width * 1.12, width * 0.2, dark, `rx="${width * 0.1}" opacity=".75"`);
    if (d.chance(0.5)) {
      const side = d.chance(0.5) ? 1 : -1;
      const n = Math.round(d.between(3, 6));
      for (let i = 0; i < n; i++) out += leaf(x + (side * width) / 2, y - h, width * d.between(2.6, 4.4), side > 0 ? d.between(-40, 62) : d.between(118, 220), d.pick([dark, mid, light]));
    }
  }
  return `<g transform="rotate(${lean} ${x} ${bottom})">${out}</g>`;
}
const FAR = ['#9cc193', '#b3d2a6', '#cbe2bd'];
const MID = ['#5d9560', '#7cb274', '#a3cf90'];
const NEAR = ['#2f6b45', '#4a8d55', '#7cb86c'];

function lantern(x, y, s) {
  return at(x, y, s, `${line('M0 -70V0', '#6b4a34', 5)}${circle(0, 60, 130, 'url(#lamp)')}${rect(-26, -6, 52, 16, '#6b3f2a', 'rx="6"')}${oval(0, 60, 64, 58, '#f2803d')}${oval(0, 60, 40, 58, '#f99a4c')}${oval(0, 60, 15, 58, '#ffc476')}${rect(-26, 110, 52, 14, '#6b3f2a', 'rx="6"')}${line('M0 124V160', '#e5533c', 5)}${line('M-7 150V182M0 150V190M7 150V182', '#e5533c', 5)}`);
}
function roof(x, y, w, h, fill, edge) {
  return path(`M${x - w / 2} ${y}Q${x - w / 2 - 30} ${y - 8} ${x - w / 2 - 56} ${y - 46}Q${x - w * 0.24} ${y - h * 0.3} ${x - w * 0.14} ${y - h}H${x + w * 0.14}Q${x + w * 0.24} ${y - h * 0.3} ${x + w / 2 + 56} ${y - 46}Q${x + w / 2 + 30} ${y - 8} ${x + w / 2} ${y}Z`, fill) + line(`M${x - w / 2 - 56} ${y - 46}Q${x - w / 2 - 30} ${y - 8} ${x - w / 2} ${y}H${x + w / 2}Q${x + w / 2 + 30} ${y - 8} ${x + w / 2 + 56} ${y - 46}`, edge, 9);
}
function shoji(x, y, w, h) {
  let out = rect(x, y, w, h, '#ffe2a0') + rect(x, y, w, h, 'url(#warm)');
  for (let i = 1; i < 4; i++) out += rect(x + (w * i) / 4 - 2, y, 4, h, '#7a5238');
  for (let i = 1; i < 4; i++) out += rect(x, y + (h * i) / 4 - 2, w, 4, '#7a5238');
  return out + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#6b4530" stroke-width="9"/>`;
}
const teaHouse = (x, y, s) => at(x, y, s, `${circle(0, -120, 460, 'url(#lamp)')}${rect(-330, 0, 660, 34, '#7d5539', 'rx="6"')}${rect(-300, 30, 26, 90, '#63422d')}${rect(-13, 30, 26, 90, '#63422d')}${rect(274, 30, 26, 90, '#63422d')}${rect(-260, -190, 520, 192, '#f5e3c3')}${shoji(-232, -164, 128, 164)}${shoji(104, -164, 128, 164)}${rect(-70, -176, 140, 178, '#5b3c2a')}${shoji(-58, -164, 116, 164)}${roof(0, -186, 640, 150, '#4d6b55', '#2f4a3b')}${rect(-150, -420, 300, 96, '#f5e3c3')}${shoji(-118, -404, 100, 78)}${shoji(18, -404, 100, 78)}${roof(0, -404, 400, 138, '#56775d', '#2f4a3b')}${circle(0, -548, 16, '#f2b24d')}${lantern(-286, -158, 0.42)}${lantern(286, -158, 0.42)}`);

const DEFS = down('sky', [[0, '#fdf6e6'], [0.45, '#eef4d9'], [1, '#c6dfb4']]) + glow('lamp', [[0, '#ffd27a', 0.75], [0.5, '#ffcf7a', 0.25], [1, '#ffcf7a', 0]]) + glow('sun', [[0, '#fff3c8'], [0.6, '#ffeab0', 0.8], [1, '#ffeab0', 0]]) + down('warm', [[0, '#ffb552', 0], [1, '#ffb552', 0.55]]) + down('mist', [[0, '#fbf7e6', 0], [1, '#fbf7e6', 0.75]]) + blur('soft', 22);

export function scene() {
  const d = dice(11);
  let far = '';
  for (let i = 0; i < 26; i++) far += bamboo(d, d.between(0, W), d.between(60, 260), 980, d.between(12, 20), FAR, d.between(-3, 3));
  let mid = '';
  for (let i = 0; i < 9; i++) mid += bamboo(d, d.between(-20, 560), -40, 1180, d.between(24, 36), MID, d.between(-3, 4)) + bamboo(d, d.between(1960, W + 20), -40, 1180, d.between(24, 36), MID, d.between(-4, 3));
  let near = '';
  for (const x of [40, 170, 300, 2110, 2230, 2360]) near += bamboo(d, x, -40, H + 20, d.between(44, 58), NEAR, d.between(-2.5, 2.5));
  let grass = '';
  for (let i = 0; i < 260; i++) grass += leaf(d.between(0, W), d.between(1230, H + 10), d.between(30, 80), d.between(-125, -55), d.pick(['#3c7a4b', '#57965a', '#2f6b45']));
  let stones = '';
  for (let i = 0; i < 7; i++) stones += oval(1290 + i * 34 + d.between(-16, 16) - i * i * 6, 1010 + i * 44, 44 + i * 9, 14 + i * 4, '#e9dfc9', 0, 'opacity=".95"');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + circle(820, 360, 420, 'url(#sun)') + circle(820, 360, 190, '#fff1c2') + hills(d, 640, 120, 5, '#d2e5c2') + `<g opacity=".75">${far}</g>` + hills(d, 800, 90, 6, '#b5d3a4') + rect(0, 520, W, 420, 'url(#mist)') + hills(d, 900, 60, 5, '#98c18a') + mid + teaHouse(1330, 900, 1.02) + hills(d, 1030, 34, 5, '#79ab70') + stones + hills(d, 1190, 40, 6, '#568f57') + near + grass, DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(11);
  let far = '';
  for (const x of [800, 960, 1440, 1600]) far += bamboo(d, x, 100, 1100, 18, FAR, d.between(-2, 2));
  let near = '';
  for (const [x, lean] of [[655, -2], [755, 1.5], [1655, -1.5], [1750, 2]]) near += bamboo(d, x, -40, H + 20, 46, NEAR, lean);
  let stones = '';
  for (let i = 0; i < 3; i++) stones += oval(1204 + i * 8, 1142 + i * 54, 52 + i * 14, 16 + i * 5, '#e9dfc9');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + circle(1200, 600, 420, 'url(#sun)') + circle(1200, 600, 220, '#fff1c2') + hills(d, 820, 80, 5, '#d2e5c2') + `<g opacity=".7">${far}</g>` + hills(d, 960, 50, 5, '#98c18a') + teaHouse(1200, 1090, 1.05) + hills(d, 1110, 24, 5, '#79ab70') + stones + hills(d, 1290, 26, 6, '#568f57') + near, DEFS);
}


/** Pandas: the head, then each one's body round it. */
function head(x, y, s, asleep = false) {
  const eye = (side) => oval(side * 46, 4, 33, 40, INK, side * 24) + (asleep ? line(`M${side * 46 - 15} 6q15 14 30 0`, CREAM, 6) : circle(side * 42, 4, 14, '#fff') + circle(side * 42 + 2, 6, 9, '#1c191f') + circle(side * 42 + 6, 1, 4, '#fff'));
  return at(x, y, s, `${circle(-92, -88, 44, INK)}${circle(92, -88, 44, INK)}${circle(-92, -86, 20, '#5a525f')}${circle(92, -86, 20, '#5a525f')}${oval(0, 0, 132, 116, CREAM)}${oval(0, 62, 112, 48, '#f3e9da', 0, 'opacity=".7"')}${eye(-1)}${eye(1)}${oval(0, 40, 17, 12, INK)}${line('M0 52v8M-18 60q9 12 18 0q9 12 18 0', INK, 6)}${oval(-80, 46, 22, 13, '#ffb3a6', 0, 'opacity=".8"')}${oval(80, 46, 22, 13, '#ffb3a6', 0, 'opacity=".8"')}`);
}
export const sprites = {
  sit: [460, 520, () => svg(460, 520, `${oval(230, 488, 170, 24, '#274a34', 0, 'opacity=".22"')}${oval(230, 376, 150, 128, CREAM)}${path('M96 330Q230 252 364 330Q372 372 350 396Q230 330 110 396Q88 372 96 330Z', INK)}${oval(116, 462, 70, 48, INK, -16)}${oval(344, 462, 70, 48, INK, 16)}${oval(104, 468, 30, 24, '#6a606f', -16)}${oval(356, 468, 30, 24, '#6a606f', 16)}${head(230, 190, 1.2)}${path('M178 352H282Q288 420 230 424Q172 420 178 352Z', '#e9f0dc')}${line('M282 370q36 2 30 32q-6 22 -38 16', '#e9f0dc', 12)}${oval(230, 352, 52, 12, '#9fc48a')}${oval(230, 424, 44, 9, '#c9d8b8')}${line('M212 330q-14 -18 0 -34t0 -34M248 330q14 -18 0 -34', '#fff', 7, 'opacity=".75"')}${oval(168, 388, 40, 32, INK, 30)}${oval(292, 388, 40, 32, INK, -30)}`)],
  sleep: [560, 330, () => svg(560, 330, `${oval(290, 300, 250, 22, '#274a34', 0, 'opacity=".22"')}${oval(350, 210, 190, 98, CREAM)}${path('M232 130Q290 104 330 124Q352 210 318 300Q250 304 226 270Z', INK)}${oval(486, 268, 62, 44, INK, 20)}${oval(500, 276, 28, 22, '#6a606f', 20)}${head(158, 190, 0.96, true)}${oval(190, 282, 78, 28, INK, 4)}${`<text x="300" y="72" font-family="Georgia" font-style="italic" font-weight="700" font-size="54" fill="#5d9560">z</text><text x="342" y="40" font-family="Georgia" font-style="italic" font-weight="700" font-size="38" fill="#7cb274">z</text>`}`)],
  peek: [420, 250, () => svg(420, 250, `${head(210, 176, 1.28)}${oval(62, 232, 46, 36, INK)}${oval(358, 232, 46, 36, INK)}`)],
  lantern: [260, 420, () => svg(260, 420, lantern(130, 150, 1.12), glow('lamp', [[0, '#ffd27a', 0.8], [0.5, '#ffcf7a', 0.28], [1, '#ffcf7a', 0]]))],
  bamboo: [520, 1100, () => {
    const d = dice(21);
    return svg(520, 1100, bamboo(d, 90, -30, 1130, 50, NEAR, -1) + bamboo(d, 220, 120, 1130, 36, MID, 2) + bamboo(d, 20, 60, 1130, 40, MID, -2));
  }],
};
