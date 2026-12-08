import { at, blur, circle, dice, down, glow, H, hills, line, oval, path, puffs, rect, svg, twinkle, W } from './kit.mjs';

const GOLD = '#d9a441';

/** A range: jagged, lit from the sun's side, with snow on the tops. */
function range(d, base, height, peaks, [shade, lit, snow]) {
  const step = W / peaks;
  let out = '';
  const tops = [];
  for (let i = -1; i <= peaks; i++) tops.push([i * step + d.between(0.2, 0.8) * step, base - height * d.between(0.55, 1), step * d.between(0.75, 1.1)]);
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
function pine(x, y, h, fill) {
  let out = rect(x - h * 0.03, y - h * 0.14, h * 0.06, h * 0.14, '#1b2346');
  for (let i = 0; i < 4; i++) {
    const t = y - h * (0.1 + i * 0.2);
    const w = h * (0.3 - i * 0.058);
    out += path(`M${x - w} ${t}Q${x - w * 0.3} ${t - h * 0.1} ${x} ${t - h * 0.34}Q${x + w * 0.3} ${t - h * 0.1} ${x + w} ${t}Q${x} ${t + h * 0.04} ${x - w} ${t}Z`, fill);
  }
  return out;
}
const castle = (x, y, s) => {
  const tower = (tx, w, h, roof) => rect(tx - w / 2, -h, w, h, '#5d5f8f') + rect(tx, -h, w / 2, h, '#8483ad', 'opacity=".7"') + path(`M${tx - w * 0.68} ${-h}L${tx} ${-h - roof}L${tx + w * 0.68} ${-h}Z`, '#b3462f') + path(`M${tx} ${-h - roof}L${tx + w * 0.68} ${-h}H${tx}Z`, '#e07a4a') + rect(tx - 5, -h + 20, 10, 20, '#ffe08a', 'rx="5"') + line(`M${tx} ${-h - roof}v-34`, '#3b3f6d', 3) + path(`M${tx} ${-h - roof - 34}l30 10l-30 10Z`, GOLD);
  return at(x, y, s, `${tower(-84, 44, 130, 74)}${tower(88, 44, 148, 78)}${rect(-100, -84, 200, 84, '#5d5f8f')}${rect(0, -84, 100, 84, '#8483ad', 'opacity=".6"')}${tower(-30, 54, 190, 92)}${tower(34, 42, 158, 70)}${path('M-20 0V-34Q0 -56 20 -34V0Z', '#2c2f59')}${rect(-72, -56, 10, 18, '#ffe08a', 'rx="5"')}${rect(58, -56, 10, 18, '#ffe08a', 'rx="5"')}`);
};
const DEFS = down('sky', [[0, '#6f8fc4'], [0.26, '#a9a9d2'], [0.46, '#eab3ac'], [0.62, '#fbc988'], [1, '#ffe7a8']]) + glow('sun', [[0, '#fffbe6'], [0.18, '#fff0b8', 0.95], [0.5, '#ffd98a', 0.4], [1, '#ffd98a', 0]]) + down('river', [[0, '#fff4c9'], [1, '#f2b25c']]) + blur('soft', 14) + down('haze', [[0, '#ffd9a0', 0], [1, '#ffd9a0', 0.7]]) + down('cloud', [[0, '#fff6e4'], [1, '#f4b9a4']]);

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
  for (const [x, y, w, s] of [[90, 330, 460, 56], [1780, 290, 520, 62], [640, 200, 300, 36], [1420, 170, 260, 32], [2050, 520, 420, 44], [-120, 540, 420, 48]]) clouds += puffs(d, x, y, w, s, '#fff0dc', 'opacity=".94"', '#f4b9a4') + line(`M${x + 30} ${y + s * 0.62}H${x + w - 30}`, GOLD, 4, 'opacity=".55"');
  let front = '';
  for (let i = 0; i < 46; i++) front += pine(d.between(-20, 900) ** 1 * (d.chance(0.5) ? 1 : 0) || d.between(1520, W + 20), d.between(1170, 1260), d.between(120, 240), d.pick(['#27335f', '#1f2a52', '#2f3d6d']));
  let near = '';
  for (const x of [-10, 90, 210, 330, 2080, 2190, 2300, 2400]) near += pine(x, H + d.between(0, 30), d.between(330, 520), '#151d3f');
  let birds = '';
  for (const [x, y, s] of [[860, 420, 1], [930, 380, 0.8], [980, 440, 0.65], [1560, 400, 0.9], [1620, 440, 0.6]]) birds += at(x, y, s, line('M-34 0q18 -20 34 0q16 -20 34 0', '#4a4f82', 6));
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + rays + stars + circle(1200, 800, 620, 'url(#sun)') + circle(1200, 790, 150, '#fff7d6') + clouds + range(d, 860, 420, 5, ['#9aa4d0', '#d7bcc8', '#fff3e0']) + range(d, 930, 330, 7, ['#7584ba', '#c79cac', '#ffeacb']) + rect(0, 640, W, 420, 'url(#haze)') + birds + range(d, 1010, 250, 8, ['#54649c', '#a67b94', '']) + castle(720, 930, 1.3) + hills(d, 1010, 46, 5, '#46548a') + path('M1170 985Q1330 1030 1180 1075T1090 1190T1330 1290T1180 1360H1560Q1660 1290 1450 1220T1330 1120T1300 1040T1230 985Z', 'url(#river)') + `<g style="mix-blend-mode:normal">${hills(d, 1180, 46, 5, '#33406f', W, H, 'opacity=".0"')}</g>` + path('M0 1120Q420 1040 860 1150T1130 1360H0Z', '#33406f') + path(`M${W} 1110Q1980 1040 1640 1140T1440 1360H${W}Z`, '#33406f') + front + path('M0 1260Q360 1200 760 1290T1000 1360H0Z', '#1c2549') + path(`M${W} 1250Q2060 1200 1720 1290T1560 1360H${W}Z`, '#1c2549') + near, DEFS);
}
/** For phones: the same place with much less in it, and what matters in the middle (build.mjs cuts out a square). */
export function phone() {
  const d = dice(8);
  let rays = '';
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 14;
    const ray = (k) => `${1200 + Math.cos(a + k * 0.045) * 2000} ${860 + Math.sin(a + k * 0.045) * 2000}`;
    rays += path(`M1200 860L${ray(-1)}L${ray(1)}Z`, '#fff3c4', 'opacity=".16"');
  }
  let clouds = '';
  for (const [x, y, w, s] of [[600, 520, 330, 44], [1500, 470, 330, 46]]) clouds += puffs(d, x, y, w, s, '#fff0dc', 'opacity=".94"', '#f4b9a4');
  let pines = '';
  for (const [x, h] of [[640, 330], [745, 240], [1660, 250], [1760, 340]]) pines += pine(x, H + 10, h, '#1f2a52');
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + rays + circle(1200, 860, 560, 'url(#sun)') + circle(1200, 800, 190, '#fff7d6') + clouds + range(d, 1000, 330, 5, ['#a7b0d6', '#dcc0ca', '#fff3e0']) + range(d, 1040, 230, 7, ['#8391c2', '#c5a3b5', '#ffeacb']) + rect(0, 760, W, 300, 'url(#haze)') + hills(d, 1010, 40, 5, '#6373ab') + castle(1200, 1120, 1.45) + hills(d, 1120, 34, 5, '#46548a') + path('M1188 1118C1196 1170 1120 1180 1110 1230C1102 1280 1150 1300 1090 1360H1390C1400 1300 1280 1290 1268 1235C1258 1190 1236 1170 1216 1118Z', 'url(#river)') + path('M0 1230Q420 1160 820 1230T1100 1360H0Z', '#33406f') + path(`M${W} 1220Q1980 1160 1600 1230T1390 1360H${W}Z`, '#33406f') + pines, DEFS);
}


const curl = (d, w = 12) => line(d, GOLD, w);
export const sprites = {
  flourish: [460, 460, () => svg(460, 460, `${curl('M20 440V120Q20 20 120 20H440', 10)}${curl('M48 440V150Q48 48 150 48H440', 4)}${curl('M60 60Q160 70 190 150Q205 210 150 222Q100 226 104 180Q112 148 146 160')}${curl('M190 150Q250 118 300 150Q336 182 300 208Q266 220 262 188')}${curl('M150 190Q118 250 150 300Q182 336 208 300Q220 266 188 262')}${[[330, 100, 20], [100, 330, 20], [230, 230, 26]].map(([x, y, r]) => twinkle(x, y, r, '#f0c869')).join('')}${path('M62 62q44 -14 70 26q-46 14 -70 -26Z', '#f0c869')}${circle(52, 52, 18, GOLD)}${circle(47, 47, 7, '#fff0c0')}`)],
  cloud: [560, 240, () => svg(560, 240, puffs(dice(3), 50, 150, 460, 78, '#fff6e8', '', '#f4b9a4') + curl('M120 206H440', 5) + curl('M180 222H360', 3), down('c', [[0, '#fffaf0'], [1, '#f7c6ae']]))],
  balloon: [320, 480, () => svg(320, 480, `${line('M112 296L136 392M208 296L184 392', '#7a5238', 5)}${path('M160 20C60 20 24 104 34 172C44 238 112 292 130 318H190C208 292 276 238 286 172C296 104 260 20 160 20Z', '#c8553d')}${path('M160 20C116 40 96 110 102 176C106 240 136 292 146 318H174C184 292 214 240 218 176C224 110 204 40 160 20Z', '#f3c15f')}${path('M160 20C142 60 138 120 139 178C140 240 152 292 156 318H164C168 292 180 240 181 178C182 120 178 60 160 20Z', '#fff1cf')}${line('M38 190Q160 236 282 190', GOLD, 9)}${rect(128, 388, 64, 54, '#8a5d3b', 'rx="12"')}${line('M128 406H192M128 424H192', '#6b4530', 4)}${rect(122, 382, 76, 14, GOLD, 'rx="7"')}${oval(112, 110, 22, 44, '#fff', 18, 'opacity=".28"')}`)],
};
