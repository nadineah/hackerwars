import { at, blur, circle, dice, down, face, glow, H, heart, line, oval, path, puffs, rect, star, svg, twinkle, W } from './kit.mjs';

const PASTEL = ['#ffb9d6', '#ffd8a8', '#fff2a8', '#b9ecc8', '#b3dcff', '#d7c4ff'];
const INK = '#6b4a63';

function rainbow(x, y, r, width) {
  return ['#ff9fc0', '#ffc48f', '#fff0a0', '#a9e8bd', '#a6d4ff', '#cdb6ff'].map((c, i) => `<circle cx="${x}" cy="${y}" r="${r - i * width}" fill="none" stroke="${c}" stroke-width="${width + 1}"/>`).join('');
}
const castle = (x, y, s) => {
  const tower = (tx, w, h, c, r) => rect(tx - w / 2, -h, w, h + 40, c, 'rx="14"') + rect(tx + w * 0.14, -h, w * 0.36, h + 40, '#fff', 'rx="14" opacity=".35"') + path(`M${tx - w * 0.72} ${-h + 8}Q${tx - w * 0.2} ${-h - 40} ${tx} ${-h - 120}Q${tx + w * 0.2} ${-h - 40} ${tx + w * 0.72} ${-h + 8}Q${tx} ${-h + 30} ${tx - w * 0.72} ${-h + 8}Z`, r) + heart(tx, -h - 134, 17, '#ff7fae') + heart(tx, -h + 66, 15, '#fff');
  return at(x, y, s, `${tower(-180, 104, 180, '#ffd0e4', '#c9b2ff')}${tower(180, 104, 180, '#ffd0e4', '#c9b2ff')}${rect(-190, -130, 380, 190, '#ffe3ef', 'rx="20"')}${tower(-76, 96, 280, '#e6dbff', '#ff9fc6')}${tower(76, 96, 280, '#e6dbff', '#ff9fc6')}${tower(0, 130, 350, '#fff0f7', '#a9d8ff')}${path('M-52 60V-10Q0 -78 52 -10V60Z', '#ff9fc6')}${path('M-32 60V0Q0 -48 32 0V60Z', '#ffc9de')}${[-150, -100, 100, 150].map((bx) => circle(bx, -126, 20, '#fff')).join('')}`);
};
const DEFS = down('sky', [[0, '#d9c8ff'], [0.34, '#ffd3ea'], [0.68, '#ffe6f1'], [1, '#d6eeff']]) + glow('shine', [[0, '#fff', 0.95], [1, '#fff', 0]]) + blur('soft', 16) + down('puff', [[0, '#ffffff'], [1, '#ffdcec']]) + down('puff2', [[0, '#fff4fa'], [1, '#e4d3ff']]) + down('lolly', [[0, '#c9f0d8'], [1, '#a8e0c2']]);
const lolly = (x, y, s, a, b) => at(x, y, s, `${rect(-7, 0, 14, 210, '#fff', 'rx="7"')}${circle(0, -20, 74, a)}${line('M0 -20m-4 0a4 4 0 1 1 8 0a14 14 0 1 1 -28 0a26 26 0 1 1 52 0a40 40 0 1 1 -80 0a54 54 0 1 1 108 0', b, 13)}${circle(-26, -48, 13, '#fff', 'opacity=".7"')}`);

export function scene() {
  const d = dice(31);
  let sky = '';
  for (let i = 0; i < 70; i++) sky += d.chance(0.5) ? twinkle(d.between(0, W), d.between(0, 700), d.between(6, 22), '#fff', `opacity="${d.between(0.5, 1)}"`) : d.chance(0.5) ? heart(d.between(0, W), d.between(0, 760), d.between(6, 15), d.pick(['#ff9fc6', '#ffb9d6', '#c9b2ff']), `opacity="${d.between(0.5, 0.9)}"`) : circle(d.between(0, W), d.between(0, 760), d.between(3, 8), d.pick(PASTEL));
  let clouds = '';
  for (const [x, y, w, s] of [[120, 260, 380, 66], [1860, 200, 440, 74], [900, 160, 260, 44], [1500, 420, 300, 50], [-100, 560, 360, 60], [2160, 560, 360, 60]]) clouds += puffs(d, x, y, w, s, '#fff', 'opacity=".95"', '#ffdcec');
  let drips = '';
  for (let x = -40; x < W + 80; x += 120) drips += circle(x, 1010, 74, '#fff');
  let dots = '';
  for (let i = 0; i < 160; i++) dots += rect(d.between(0, W), d.between(1050, H), 24, 8, d.pick(PASTEL), `rx="4" transform="rotate(${d.between(0, 180)} ${d.between(0, W)} 1200)"`);
  let blooms = '';
  for (let i = 0; i < 40; i++) {
    const [x, y, r] = [d.between(0, W), d.between(1190, 1330), d.between(10, 20)];
    const c = d.pick(['#fff', '#ffb9d6', '#fff2a8', '#d7c4ff']);
    for (let p = 0; p < 5; p++) blooms += circle(x + Math.cos((p * 2 * Math.PI) / 5) * r, y + Math.sin((p * 2 * Math.PI) / 5) * r, r * 0.72, c);
    blooms += circle(x, y, r * 0.6, '#ffd166');
  }
  return svg(W, H, rect(0, 0, W, H, 'url(#sky)') + circle(1250, 520, 700, 'url(#shine)') + `<g opacity=".8">${rainbow(640, 1120, 640, 40)}</g>` + sky + clouds + castle(1480, 950, 1.3) + puffs(d, 1010, 1010, 980, 120, '#fff') + puffs(d, -60, 1040, 640, 130, '#fbeefc') + puffs(d, 1980, 1030, 520, 130, '#fbeefc') + drips + rect(0, 1010, W, H, '#fff') + path(`M0 1090Q300 1010 640 1080T1300 1070T1900 1060T${W} 1090V${H}H0Z`, '#ffd0e4') + lolly(250, 1080, 1.1, '#ff9fc6', '#fff') + lolly(420, 1130, 0.8, '#a6d4ff', '#fff') + lolly(2110, 1080, 1.1, '#c9b2ff', '#fff') + lolly(1960, 1140, 0.76, '#ffd28f', '#fff') + path(`M0 1200Q420 1110 900 1190T1780 1180T${W} 1170V${H}H0Z`, '#b9ecc8') + path(`M0 1270Q500 1210 1100 1280T${W} 1250V${H}H0Z`, '#a3e0b8') + blooms, DEFS);
}

const bow = (x, y, s, c = '#ff8fba', dark = '#f0709f') => at(x, y, s, `${path('M0 0Q-34 120 -78 150L-46 152L-40 182Q10 110 10 20Z', dark)}${path('M0 0Q34 120 78 150L46 152L40 182Q-10 110 -10 20Z', dark)}${path('M0 0C-50 -90 -170 -100 -176 -10C-178 84 -60 70 0 0Z', c)}${path('M0 0C50 -90 170 -100 176 -10C178 84 60 70 0 0Z', c)}${path('M-30 -6C-70 -54 -136 -56 -140 -10C-140 26 -80 30 -30 -6Z', dark, 'opacity=".55"')}${path('M30 -6C70 -54 136 -56 140 -10C140 26 80 30 30 -6Z', dark, 'opacity=".55"')}${rect(-32, -34, 64, 70, c, 'rx="24"')}${oval(-10, -14, 9, 14, '#fff', 0, 'opacity=".6"')}`);
export const sprites = {
  bunny: [440, 560, () => svg(440, 560, `${oval(220, 530, 150, 20, '#b86a92', 0, 'opacity=".2"')}${oval(150, 118, 46, 112, '#fff', -8)}${oval(290, 118, 46, 112, '#fff', 8)}${oval(152, 128, 22, 78, '#ffc2d8', -8)}${oval(288, 128, 22, 78, '#ffc2d8', 8)}${oval(220, 438, 116, 100, '#fff')}${oval(220, 456, 70, 70, '#fff0f6')}${oval(150, 518, 54, 30, '#fff')}${oval(290, 518, 54, 30, '#fff')}${oval(150, 522, 26, 14, '#ffc2d8')}${oval(290, 522, 26, 14, '#ffc2d8')}${oval(220, 272, 148, 124, '#fff')}${face(220, 278, 1.55, INK, '#ffa3c2')}${heart(220, 420, 52, '#ff8fba')}${circle(204, 404, 11, '#fff', 'opacity=".65"')}${oval(150, 424, 46, 28, '#fff', 34)}${oval(290, 424, 46, 28, '#fff', -34)}${bow(318, 180, 0.42)}`)],
  cloud: [480, 320, () => svg(480, 320, `${puffs(dice(9), 60, 200, 360, 96, '#fff', '', '#dfe4ff')}${circle(190, 124, 84, '#fff')}${circle(296, 136, 74, '#fff')}${face(240, 176, 1.25, INK, '#ffa3c2')}`, down('p', [[0, '#ffffff'], [1, '#e8ecff']]))],
  bow: [460, 330, () => svg(460, 330, bow(230, 120, 1.15))],
  star: [300, 300, () => svg(300, 300, star(150, 154, 118, '#ffe07a', 5, 0.58, 'stroke-width="36"') + oval(112, 96, 18, 28, '#fff', 34, 'opacity=".65"') + face(150, 162, 0.95, '#8a5a2b', '#ff9f9f'))],
  kitty: [440, 460, () => svg(440, 460, `${oval(220, 434, 140, 18, '#8a6ab8', 0, 'opacity=".2"')}${line('M330 400q84 -10 70 -96q-6 -34 -34 -30', '#e6dbff', 34)}${path('M92 150L84 44Q88 28 104 38L186 96Z', '#e6dbff')}${path('M348 150L356 44Q352 28 336 38L254 96Z', '#e6dbff')}${path('M108 122L104 70L150 102Z', '#ffc2d8')}${path('M332 122L336 70L290 102Z', '#ffc2d8')}${oval(220, 356, 112, 88, '#e6dbff')}${oval(220, 372, 66, 60, '#f6f0ff')}${oval(220, 208, 154, 124, '#e6dbff')}${path('M206 88h28l-8 46h-12ZM168 94l22 36l-12 8l-26 -30ZM272 94l-22 36l12 8l26 -30Z', '#cdbcf5')}${face(220, 216, 1.5, '#5a4a78', '#ff9fc0')}${line('M66 214l46 8M64 250l48 -6M374 214l-46 8M376 250l-48 -6', '#b8a3e6', 6)}${oval(168, 426, 42, 24, '#f6f0ff')}${oval(272, 426, 42, 24, '#f6f0ff')}${bow(120, 106, 0.4, '#a6d4ff', '#7fbcf5')}`)],
  berry: [300, 330, () => svg(300, 330, `${path('M150 318C60 280 22 190 46 128C64 84 120 84 150 96C180 84 236 84 254 128C278 190 240 280 150 318Z', '#ff7f9f')}${[[96, 160], [204, 160], [120, 250], [180, 250], [150, 280], [80, 204], [220, 204]].map(([x, y]) => oval(x, y, 5, 9, '#fff3b0')).join('')}${path('M150 100L96 60L128 76L140 22L156 70L196 44L176 80L220 78L150 100Z', '#7fd39b', 'stroke="#7fd39b" stroke-width="16" stroke-linejoin="round"')}${face(150, 196, 0.95, '#7a2f47', '#ffb9c9')}`)],
};
