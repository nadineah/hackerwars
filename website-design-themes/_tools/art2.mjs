// Original motifs and scenes for the second set of collections (Coquette Bows, Strawberry Milk, Mermaid Lagoon, Y2K Sparkle).
// Each motif is a drawing at its own origin ("…Body"), so it can be placed in a scene or wrapped as a sprite on its own.
import { svgDoc } from './art.mjs';

const f = (n) => Math.round(n * 10) / 10;
/** A drawing placed at (x, y), turned and scaled. */
export const at = (x, y, s, body, turn = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) scale(${Math.round(s * 1000) / 1000})">${body}</g>`;
/** The same "random" numbers every time. */
export function dice(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { between: (a, b) => a + next() * (b - a), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}
const starPath = (n, R, r) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rad = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${f(Math.cos(a) * rad)} ${f(Math.sin(a) * rad)}`;
  }
  return `${d}Z`;
};
export const sparkleBody = (fill, s = 1) => `<path transform="scale(${s})" d="M0 -10Q1.4 -1.4 10 0Q1.4 1.4 0 10Q-1.4 1.4 -10 0Q-1.4 -1.4 0 -10Z" fill="${fill}"/>`;
export const heartBody = (fill, more = '') => `<path d="M0 9C-10 2 -12 -4 -8.5 -7.5C-5.5 -10.5 -1.5 -9.5 0 -6.5C1.5 -9.5 5.5 -10.5 8.5 -7.5C12 -4 10 2 0 9Z" fill="${fill}" ${more}/>`;

// ------------------------------------------------------------------------------------------ coquette
/** A satin bow, about 108 wide, its knot at the origin. colors: [satin, shadow, shine] */
export const bowBody = ([main, dark, light]) => `<path d="M-4 2C-10 18 -20 32 -30 46L-18 44L-14 50C-8 34 -2 18 4 4Z" fill="${main}"/><path d="M4 2C10 18 20 32 30 46L18 44L14 50C8 34 2 18 -4 4Z" fill="${dark}"/><path d="M0 -2C-20 -30 -54 -28 -50 -4C-48 16 -20 14 0 -2Z" fill="${main}"/><path d="M0 -2C20 -30 54 -28 50 -4C48 16 20 14 0 -2Z" fill="${main}"/><path d="M0 -2C-12 -10 -30 -12 -40 -6C-30 -2 -14 4 0 -2Z" fill="${dark}" opacity=".45"/><path d="M0 -2C12 -10 30 -12 40 -6C30 -2 14 4 0 -2Z" fill="${dark}" opacity=".45"/><path d="M-44 -12C-38 -22 -24 -24 -14 -16" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round" opacity=".85"/><path d="M44 -12C38 -22 24 -24 14 -16" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round" opacity=".85"/><rect x="-9" y="-11" width="18" height="18" rx="6" fill="${dark}"/><rect x="-6" y="-9" width="9" height="6" rx="3" fill="${light}" opacity=".7"/>`;
export const PINK_BOW = ['#f4a9bd', '#d97a97', '#fff2f5'];
export const IVORY_BOW = ['#fff6f2', '#e9c3cc', '#ffffff'];
export const ROSE_BOW = ['#d9708f', '#ad4a6a', '#f8c3d2'];
export const bow = (colors = PINK_BOW) => svgDoc(120, 84, at(60, 30, 1, bowBody(colors)));

const PEARL_DEFS = `<radialGradient id="pe" cx=".35" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f7eee9"/><stop offset="1" stop-color="#d9c6c1"/></radialGradient>`;
const pearlBody = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#pe)"/><circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.28)}" fill="#fff" opacity=".9"/>`;
/** A swag of pearls; repeated sideways it hangs in scallops. */
export const pearlSwag = (w = 160, drop = 18) => {
  let out = `<path d="M0 6Q${w / 2} ${6 + drop * 2} ${w} 6" fill="none" stroke="#e7d6d0" stroke-width="1.2"/>`;
  for (let x = 6; x < w; x += 10) out += pearlBody(x, 6 + drop * Math.sin((Math.PI * x) / w), 4.4);
  return svgDoc(w, drop + 14, out, PEARL_DEFS);
};
/** Lace trim: scallops with eyelets, to repeat along an edge. */
export const lace = (fill = '#ffffff', hole = '#f3c6d3') => svgDoc(40, 16, `<path d="M0 0H40V6Q30 17 20 6Q10 17 0 6Z" fill="${fill}"/><circle cx="10" cy="7.5" r="2" fill="${hole}"/><circle cx="30" cy="7.5" r="2" fill="${hole}"/><circle cx="5" cy="3" r=".9" fill="${hole}"/><circle cx="15" cy="3" r=".9" fill="${hole}"/><circle cx="25" cy="3" r=".9" fill="${hole}"/><circle cx="35" cy="3" r=".9" fill="${hole}"/>`);
export const roseBody = (c = ['#ee93ad', '#c9607f', '#fbd3de'], leaf = '#9cc595') => `<path d="M-6 8C-22 14 -30 4 -26 -2C-18 0 -10 2 -6 8Z" fill="${leaf}"/><path d="M6 8C22 14 30 4 26 -2C18 0 10 2 6 8Z" fill="${leaf}"/><circle r="14" fill="${c[0]}"/><path d="M-9 -3C-8 -11 4 -13 8 -5C10 2 2 7 -4 4C-8 1 -5 -5 0 -5C4 -5 4 0 1 0" fill="none" stroke="${c[1]}" stroke-width="2.4" stroke-linecap="round"/><path d="M-12 4C-10 11 0 14 9 10" fill="none" stroke="${c[1]}" stroke-width="2" stroke-linecap="round" opacity=".7"/><ellipse cx="-5" cy="-8" rx="4" ry="2.5" fill="${c[2]}" opacity=".7"/>`;
export const rose = () => svgDoc(64, 40, at(32, 18, 1, roseBody()));
export const cherriesBody = () => `<path d="M-14 50Q-8 16 0 0M12 52Q4 20 0 0" fill="none" stroke="#6f8a3e" stroke-width="3" stroke-linecap="round"/><circle cx="-16" cy="54" r="14" fill="#d8344f"/><circle cx="12" cy="56" r="14" fill="#c62a45"/><ellipse cx="-21" cy="48" rx="4" ry="2.8" fill="#fff" opacity=".7" transform="rotate(-30 -21 48)"/><ellipse cx="7" cy="50" rx="4" ry="2.8" fill="#fff" opacity=".7" transform="rotate(-30 7 50)"/>${at(0, 2, 0.36, bowBody(PINK_BOW))}`;
export const cherries = () => svgDoc(70, 90, at(36, 16, 1, cherriesBody()));
/** A bunny with a bow on one ear, peeking up from the bottom edge. */
export const bunnyPeek = (ink = '#6b3d4b') => svgDoc(140, 100, `<g stroke="${ink}" stroke-width="3" stroke-linejoin="round"><ellipse cx="50" cy="30" rx="11" ry="30" fill="#fffafb" transform="rotate(-12 50 30)"/><ellipse cx="90" cy="30" rx="11" ry="30" fill="#fffafb" transform="rotate(12 90 30)"/></g><ellipse cx="50" cy="32" rx="5" ry="20" fill="#f8c3d1" transform="rotate(-12 50 32)"/><ellipse cx="90" cy="32" rx="5" ry="20" fill="#f8c3d1" transform="rotate(12 90 32)"/><ellipse cx="70" cy="76" rx="44" ry="34" fill="#fffafb" stroke="${ink}" stroke-width="3"/><ellipse cx="56" cy="74" rx="3.6" ry="4.4" fill="${ink}"/><ellipse cx="84" cy="74" rx="3.6" ry="4.4" fill="${ink}"/><circle cx="57.2" cy="72.6" r="1.2" fill="#fff"/><circle cx="85.2" cy="72.6" r="1.2" fill="#fff"/><ellipse cx="46" cy="84" rx="7" ry="4" fill="#f7a8bd" opacity=".75"/><ellipse cx="94" cy="84" rx="7" ry="4" fill="#f7a8bd" opacity=".75"/><path d="M67 80Q70 83 73 80" fill="#f48aa7" stroke="${ink}" stroke-width="1.6"/><path d="M70 83Q66 88 63 85M70 83Q74 88 77 85" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>${at(98, 14, 0.36, bowBody(ROSE_BOW), 18)}<g stroke="${ink}" stroke-width="3"><ellipse cx="44" cy="100" rx="13" ry="9" fill="#fffafb"/><ellipse cx="96" cy="100" rx="13" ry="9" fill="#fffafb"/></g>`);
/** Bows, hearts and pearls drifting, far apart: a tile for a slow fall. */
export const bowRain = () => svgDoc(640, 760, at(110, 120, 0.42, bowBody(PINK_BOW), -16) + at(470, 300, 0.32, bowBody(IVORY_BOW), 20) + at(300, 560, 0.38, bowBody(ROSE_BOW), 8) + at(560, 640, 1.1, heartBody('#f6b3c5')) + at(220, 380, 0.9, heartBody('#fbd0dc')) + at(80, 640, 0.8, sparkleBody('#ffffff')) + at(400, 80, 0.7, sparkleBody('#fff0f5')), PEARL_DEFS);

export function coquetteScene() {
  const W = 2400;
  const H = 1350;
  const d = dice(7);
  let out = `<rect width="${W}" height="${H}" fill="#fbe2e8"/>`;
  for (let x = 0; x < W; x += 80) out += `<rect x="${x}" width="40" height="${H}" fill="#f7d1dc" opacity=".55"/>`;
  out += `<rect width="${W}" height="${H}" fill="url(#glow)"/>`;
  // pearls along the top in swags, lace above
  for (let k = 0; k < W / 200; k++) {
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      out += pearlBody(k * 200 + t * 200, 46 + 70 * Math.sin(Math.PI * t), 8.5);
    }
  }
  for (let x = 0; x < W; x += 60) out += `<path d="M${x} 0H${x + 60}V20Q${x + 45} 44 ${x + 30} 20Q${x + 15} 44 ${x} 20Z" fill="#fffafa"/><circle cx="${x + 15}" cy="22" r="3.5" fill="#f3c6d3"/><circle cx="${x + 45}" cy="22" r="3.5" fill="#f3c6d3"/>`;
  // bows, large and small
  for (const [x, y, s, r, c] of [[260, 420, 2.6, -14, PINK_BOW], [2140, 380, 2.8, 12, PINK_BOW], [1180, 300, 1.7, -4, IVORY_BOW], [660, 1020, 2.1, 10, ROSE_BOW], [1820, 980, 2.2, -10, IVORY_BOW], [1500, 640, 1.4, 16, PINK_BOW], [900, 620, 1.2, -18, ROSE_BOW]]) out += at(x, y, s, bowBody(c), r);
  // roses gathered in the bottom corners
  for (const [x, y, s] of [[90, 1250, 4.2], [250, 1300, 3.4], [40, 1080, 3], [380, 1250, 2.6], [2310, 1250, 4.2], [2150, 1300, 3.4], [2360, 1080, 3], [2020, 1250, 2.6]]) out += at(x, y, s, roseBody());
  out += at(1050, 1180, 2.4, cherriesBody(), -8) + at(1700, 260, 1.6, cherriesBody(), 10);
  for (let i = 0; i < 60; i++) out += d.chance(0.5) ? at(d.between(0, W), d.between(120, H), d.between(1.2, 2.6), heartBody(d.pick(['#f6b3c5', '#fbd0dc', '#ffffff']))) : at(d.between(0, W), d.between(120, H), d.between(0.6, 1.6), sparkleBody('#ffffff'));
  return svgDoc(W, H, out, PEARL_DEFS + `<radialGradient id="glow" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="#fff8fa" stop-opacity=".8"/><stop offset="1" stop-color="#fff8fa" stop-opacity="0"/></radialGradient>`);
}

// ------------------------------------------------------------------------------------------ strawberry milk
const SB_DEFS = `<linearGradient id="sb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7d8f"/><stop offset="1" stop-color="#df3c58"/></linearGradient>`;
/** A strawberry about 50 wide, its middle at the origin, with or without a face. */
export const strawberryBody = (face = true, ink = '#5a2533') => `<path d="M0 -24C17 -26 27 -14 23 2C19 19 7 30 0 32C-7 30 -19 19 -23 2C-27 -14 -17 -26 0 -24Z" fill="url(#sb)"/>${[[-12, -10], [0, -14], [12, -10], [-16, 4], [16, 4], [-8, 16], [8, 16], [0, 24], [-4, 2], [6, -2]].filter(([x, y]) => !face || Math.abs(y - 2) > 6 || Math.abs(x) > 11).map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.4" ry="2.2" fill="#ffe6a3"/>`).join('')}<path d="M0 -22L-10 -30L-2 -27L0 -35L3 -27L11 -31L5 -23L14 -22L0 -18L-14 -22L-5 -23Z" fill="#5aa867"/>${face ? `<circle cx="-7" cy="2" r="2.6" fill="${ink}"/><circle cx="7" cy="2" r="2.6" fill="${ink}"/><circle cx="-6" cy="1" r=".9" fill="#fff"/><circle cx="8" cy="1" r=".9" fill="#fff"/><path d="M-3 8Q0 11 3 8" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="-12" cy="8" rx="3.4" ry="2" fill="#ffb3c1" opacity=".85"/><ellipse cx="12" cy="8" rx="3.4" ry="2" fill="#ffb3c1" opacity=".85"/>` : ''}`;
export const strawberry = (face = true) => svgDoc(56, 72, at(28, 37, 1, strawberryBody(face)), SB_DEFS);
export const gingham = (band = '#ff8fa3', base = '#fff6f4', a = 0.42) => svgDoc(24, 24, `<rect width="24" height="24" fill="${base}"/><rect width="12" height="24" fill="${band}" opacity="${a}"/><rect width="24" height="12" fill="${band}" opacity="${a}"/>`);
export const daisyBody = () => `${[0, 45, 90, 135, 180, 225, 270, 315].map((r) => `<ellipse cx="0" cy="-9" rx="4.6" ry="9" fill="#ffffff" transform="rotate(${r})"/>`).join('')}<circle r="5.5" fill="#ffd25a"/><circle cx="-1.5" cy="-1.5" r="2" fill="#fff0a8"/>`;
export const daisy = () => svgDoc(40, 40, at(20, 20, 1, daisyBody()));
/** A strawberry-milk carton with a face. */
export const milkCartonBody = (ink = '#5a2533') => `<g stroke="${ink}" stroke-width="3" stroke-linejoin="round"><path d="M-30 -30L-18 -52H18L30 -30Z" fill="#ffc6d0"/><rect x="-14" y="-62" width="28" height="11" rx="2" fill="#ffd9df"/><rect x="-30" y="-30" width="60" height="76" rx="6" fill="#ffffff"/></g><rect x="-24" y="-4" width="48" height="42" rx="8" fill="#ff9fb1"/>${at(0, 18, 0.5, strawberryBody(false))}<circle cx="-10" cy="-16" r="3" fill="${ink}"/><circle cx="10" cy="-16" r="3" fill="${ink}"/><path d="M-4 -10Q0 -6 4 -10" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round"/><ellipse cx="-17" cy="-10" rx="4" ry="2.4" fill="#ffb3c1"/><ellipse cx="17" cy="-10" rx="4" ry="2.4" fill="#ffb3c1"/>`;
export const milkCarton = () => svgDoc(76, 116, at(38, 66, 1, milkCartonBody()), SB_DEFS);
export const bunting = (w = 240, colors = ['#ff8fa3', '#ffffff', '#ffc6d0']) => {
  let out = `<path d="M0 4Q${w / 2} 22 ${w} 4" fill="none" stroke="#c9707f" stroke-width="2"/>`;
  const n = 6;
  for (let i = 0; i < n; i++) {
    const x = (w / n) * (i + 0.5);
    const y = 4 + 18 * Math.sin((Math.PI * x) / w);
    out += `<path d="M${f(x - 14)} ${f(y - 1)}L${f(x + 14)} ${f(y - 1)}L${f(x)} ${f(y + 26)}Z" fill="${colors[i % colors.length]}" stroke="#e7a3b0" stroke-width="1"/>`;
  }
  return svgDoc(w, 50, out);
};
export const berryRain = () => svgDoc(640, 760, at(110, 120, 0.7, strawberryBody(false), -16) + at(470, 300, 0.55, strawberryBody(false), 24) + at(320, 560, 0.62, strawberryBody(false), 6) + at(560, 640, 1.3, daisyBody()) + at(230, 380, 1.1, daisyBody()) + at(80, 620, 1.2, heartBody('#ffc6d0')), SB_DEFS);

export function strawberryScene() {
  const W = 2400;
  const H = 1350;
  const d = dice(11);
  const cloud = (x, y, w) => `<g transform="translate(${x} ${y}) scale(${f(w / 200)})"><path d="M30 80C2 80 0 48 27 45C24 17 62 8 78 25C92 -5 142 -2 149 30C178 24 200 44 192 63C189 75 180 80 168 80Z" fill="#ffffff"/></g>`;
  let out = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  out += cloud(120, 160, 360) + cloud(860, 90, 280) + cloud(1560, 180, 400) + cloud(2050, 90, 260);
  out += `<path d="M0 820C400 700 800 760 1200 800C1600 840 2000 700 2400 760V1350H0Z" fill="#cfeac2"/><path d="M0 930C500 860 900 960 1300 920C1700 880 2100 980 2400 900V1350H0Z" fill="#aedb9c"/>`;
  for (let i = 0; i < 90; i++) out += at(d.between(0, W), d.between(900, H), d.between(1.2, 2.2), daisyBody());
  // the picnic blanket, gingham in perspective
  out += `<path d="M640 1350L900 1010H1500L1760 1350Z" fill="url(#gg)"/><path d="M640 1350L900 1010H1500L1760 1350" fill="none" stroke="#ffffff" stroke-width="10"/>`;
  // basket, carton and berries on it
  out += `<g transform="translate(1040 1120)"><path d="M-110 -40A110 90 0 0 1 110 -40" fill="none" stroke="#b07a4a" stroke-width="14"/><path d="M-130 -40H130L110 60H-110Z" fill="#d79c63"/><path d="M-120 -10H120M-115 20H115M-80 -40L-70 60M-30 -40L-25 60M20 -40L22 60M70 -40L68 60" stroke="#b07a4a" stroke-width="6"/></g>`;
  for (const [x, y, s, r] of [[960, 1060, 1.4, -10], [1040, 1050, 1.5, 6], [1110, 1066, 1.3, 18]]) out += at(x, y, s, strawberryBody(false), r);
  out += at(1330, 1150, 1.5, milkCartonBody()) + at(820, 1260, 2.6, strawberryBody(true), -8) + at(1600, 1270, 2.3, strawberryBody(true), 10);
  // bunting across the sky
  for (let k = 0; k < 6; k++) {
    const x0 = k * 400;
    out += `<path d="M${x0} 30Q${x0 + 200} 120 ${x0 + 400} 30" fill="none" stroke="#c9707f" stroke-width="4"/>`;
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      const x = x0 + t * 400;
      const y = 30 + 90 * 4 * t * (1 - t) * 0.5 * 2 * 0.5 + 0;
      const yy = 30 + 45 * 4 * t * (1 - t);
      out += `<path d="M${f(x - 24)} ${f(yy)}L${f(x + 24)} ${f(yy)}L${f(x)} ${f(yy + 52)}Z" fill="${['#ff8fa3', '#ffffff', '#ffc6d0'][i % 3]}"/>`;
      void y;
    }
  }
  return svgDoc(W, H, out, SB_DEFS + `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe0e8"/><stop offset=".6" stop-color="#fff3ee"/></linearGradient><pattern id="gg" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="60" height="60" fill="#ffffff"/><rect width="30" height="60" fill="#ff8fa3" opacity=".55"/><rect width="60" height="30" fill="#ff8fa3" opacity=".55"/></pattern>`);
}

// ------------------------------------------------------------------------------------------ mermaid lagoon
const SEA_DEFS = `<linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9ef"/><stop offset="1" stop-color="#f4a3bb"/></linearGradient><linearGradient id="tail" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2fb5b8"/><stop offset=".55" stop-color="#6fc9e6"/><stop offset="1" stop-color="#b79cf0"/></linearGradient>` + PEARL_DEFS;
export const shellBody = (fill = 'url(#sh)', rib = '#e78aa5') => `<path d="M0 22L-25 -4C-27 -16 -14 -23 0 -23C14 -23 27 -16 25 -4Z" fill="${fill}"/>${[-0.8, -0.4, 0, 0.4, 0.8].map((t) => `<path d="M0 20L${f(t * 24)} ${f(-20 + Math.abs(t) * 10)}" stroke="${rib}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`).join('')}<path d="M-8 22H8L5 27H-5Z" fill="${rib}"/>`;
export const shell = () => svgDoc(60, 54, at(30, 26, 1, shellBody()), SEA_DEFS);
export const starfishBody = (fill = '#ffb07c') => `<path d="${starPath(5, 22, 9)}" fill="${fill}" stroke="${fill}" stroke-width="6" stroke-linejoin="round"/>${[[0, -12], [11, -4], [7, 9], [-7, 9], [-11, -4], [0, 0]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#ffe2c9"/>`).join('')}`;
export const bubbleBody = (r = 10, line = '#ffffff') => `<circle r="${r}" fill="${line}" fill-opacity=".14" stroke="${line}" stroke-opacity=".8" stroke-width="${f(Math.max(1, r / 8))}"/><path d="M${f(-r * 0.55)} ${f(-r * 0.2)}A${f(r * 0.6)} ${f(r * 0.6)} 0 0 1 ${f(-r * 0.1)} ${f(-r * 0.62)}" fill="none" stroke="#fff" stroke-width="${f(Math.max(1, r / 7))}" stroke-linecap="round"/>`;
/** Bubbles, far apart: a tile that rises. */
export const bubbles = (line = '#ffffff') => svgDoc(520, 700, at(80, 120, 1, bubbleBody(14, line)) + at(110, 160, 1, bubbleBody(7, line)) + at(400, 260, 1, bubbleBody(18, line)) + at(380, 310, 1, bubbleBody(8, line)) + at(240, 520, 1, bubbleBody(11, line)) + at(470, 600, 1, bubbleBody(6, line)) + at(40, 470, 1, bubbleBody(9, line)));
export const fishBody = (fill = '#ff9fbd', fin = '#ffd1df') => `<path d="M-20 0L-34 -11L-31 0L-34 11Z" fill="${fin}"/><ellipse rx="22" ry="12" fill="${fill}"/><path d="M-4 -10Q2 -20 8 -11Z" fill="${fin}"/><path d="M-6 2Q0 8 6 3" fill="none" stroke="${fin}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="-3" r="3.2" fill="#fff"/><circle cx="13" cy="-3" r="1.7" fill="#17404f"/>`;
export const fish = (fill, fin) => svgDoc(72, 32, at(38, 16, 1, fishBody(fill, fin)));
/** A mermaid's tail flicking up out of the water. */
export const mermaidTail = () => svgDoc(100, 130, `<path d="M38 130C36 100 42 78 50 62C58 78 64 100 62 130Z" fill="url(#tail)"/><path d="M50 64C42 46 26 32 6 28C14 46 30 58 50 64Z" fill="url(#tail)"/><path d="M50 64C58 46 74 32 94 28C86 46 70 58 50 64Z" fill="url(#tail)"/>${[[44, 120], [56, 120], [50, 110], [44, 100], [56, 100], [50, 90], [46, 80], [54, 80]].map(([x, y]) => `<path d="M${x - 5} ${y}Q${x} ${y + 6} ${x + 5} ${y}" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".55"/>`).join('')}<path d="M16 34Q30 40 44 56M84 34Q70 40 56 56" fill="none" stroke="#ffffff" stroke-width="1.6" opacity=".5"/>`, SEA_DEFS);
export const clamPearl = () => svgDoc(80, 60, `<path d="M6 34C6 54 74 54 74 34Z" fill="#f4a3bb"/><path d="M8 30C8 6 72 6 72 30Z" fill="url(#sh)"/>${pearlBody(40, 34, 10)}`, SEA_DEFS);
/** Waves along the bottom of a bar, to repeat sideways. */
export const wave = (fill = '#ffffff', a = 0.9) => svgDoc(80, 14, `<path d="M0 0H80V6Q70 14 60 6Q50 -2 40 6Q30 14 20 6Q10 -2 0 6Z" fill="${fill}" opacity="${a}"/>`);
const seaweed = (x, base, h, sway, c) => `<path d="M${x} ${base}Q${x + sway} ${base - h * 0.25} ${x} ${base - h * 0.5}T${x} ${base - h}" fill="none" stroke="${c}" stroke-width="30" stroke-linecap="round"/><path d="M${x} ${base}Q${x + sway} ${base - h * 0.25} ${x} ${base - h * 0.5}T${x} ${base - h}" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="9" stroke-linecap="round"/>`;
const coral = (x, y, s, c) => at(x, y, s, `<path d="M0 0C0 -40 -20 -50 -24 -80M0 -30C14 -46 26 -54 30 -84M-12 -50C-26 -60 -34 -64 -40 -76M14 -56C6 -70 6 -80 10 -96M-24 -80C-30 -90 -28 -98 -22 -106" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>`);

export function mermaidScene(dark = false) {
  const W = 2400;
  const H = 1350;
  const d = dice(5);
  const sea = dark ? ['#0a2638', '#0e3a54', '#0a2132'] : ['#cdf5f2', '#86d5da', '#4aa3c0'];
  let out = `<rect width="${W}" height="${H}" fill="url(#sea)"/>`;
  for (let i = 0; i < 9; i++) {
    const x = 120 + i * 270 + d.between(-40, 40);
    const w = d.between(40, 90);
    out += `<path d="M${f(x)} 0H${f(x + w)}L${f(x + w * 3)} ${H}H${f(x - w)}Z" fill="${dark ? '#7fe8ff' : '#ffffff'}" opacity="${dark ? 0.05 : 0.14}"/>`;
  }
  out += `<path d="M0 860C300 780 500 820 760 760C1000 700 1200 800 1500 760C1800 720 2100 820 2400 780V1350H0Z" fill="${dark ? '#123f57' : '#69c0cb'}" opacity=".55"/>`;
  out += `<path d="M0 1130C300 1090 700 1150 1100 1120C1500 1090 1900 1160 2400 1110V1350H0Z" fill="${dark ? '#173d4c' : '#f6e3c6'}"/>`;
  for (const [x, h, sw, c] of [[80, 520, 40, '#3fae8a'], [150, 420, -30, '#58c19a'], [2300, 560, -40, '#3fae8a'], [2230, 430, 34, '#58c19a'], [620, 300, 24, '#58c19a'], [1780, 340, -26, '#3fae8a']]) out += seaweed(x, 1170, h, sw, dark ? '#2b8f7a' : c);
  for (const [x, y, s, c] of [[300, 1150, 2.2, '#f59ab8'], [420, 1170, 1.6, '#b9a3ef'], [1980, 1150, 2.3, '#ffb38a'], [2100, 1170, 1.7, '#f59ab8'], [1200, 1160, 1.4, '#b9a3ef']]) out += coral(x, y, s, c);
  for (const [x, y, s, r] of [[700, 1180, 2.2, -10], [1500, 1200, 2, 14], [1000, 1230, 1.6, 4]]) out += at(x, y, s, shellBody(), r);
  for (const [x, y, s, r, c] of [[900, 1170, 1.8, 12, '#ffb07c'], [1700, 1240, 1.5, -20, '#f59ab8'], [520, 1260, 1.4, 30, '#ffcf7c']]) out += at(x, y, s, starfishBody(c), r);
  out += `<g transform="translate(1280 1190) scale(2)"><path d="M-34 4C-34 24 34 24 34 4Z" fill="#f4a3bb"/><path d="M-32 0C-32 -24 32 -24 32 0Z" fill="url(#sh)"/>${pearlBody(0, 4, 10)}</g>`;
  for (const [x, y, s, c, fin, flip] of [[500, 520, 4.4, '#ff9fbd', '#ffd1df', 1], [1900, 420, 3.6, '#b9a3ef', '#e2d6ff', -1], [1450, 300, 2.8, '#ffcf7c', '#fff0c4', 1], [820, 330, 2.4, '#7fd6ff', '#d3f1ff', -1]]) out += `<g transform="translate(${x} ${y}) scale(${s * flip} ${s})">${fishBody(c, fin)}</g>`;
  for (let i = 0; i < 70; i++) out += at(d.between(0, W), d.between(80, 1100), 1, bubbleBody(d.between(4, 18), dark ? '#9ff2ff' : '#ffffff'));
  if (dark) for (let i = 0; i < 90; i++) out += `<circle cx="${f(d.between(0, W))}" cy="${f(d.between(0, H))}" r="${f(d.between(1.5, 4))}" fill="${d.pick(['#7ff6ff', '#ff9fe0', '#c9a6ff'])}" opacity="${f(d.between(0.4, 0.9))}"/>`;
  return svgDoc(W, H, out, SEA_DEFS + `<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sea[0]}"/><stop offset=".5" stop-color="${sea[1]}"/><stop offset="1" stop-color="${sea[2]}"/></linearGradient>`);
}

// ------------------------------------------------------------------------------------------ y2k sparkle
const Y2K_DEFS = `<linearGradient id="ch" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".28" stop-color="#ffd9f2"/><stop offset=".5" stop-color="#c7b2f0"/><stop offset=".72" stop-color="#fde4f6"/><stop offset="1" stop-color="#a99bd6"/></linearGradient><linearGradient id="bw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8fd0"/><stop offset="1" stop-color="#b98cff"/></linearGradient><linearGradient id="bw2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fd8ff"/><stop offset="1" stop-color="#c79bff"/></linearGradient>`;
export const chromeHeartBody = () => `<path d="M0 26C-30 6 -36 -12 -25.5 -22.5C-16.5 -31.5 -4.5 -28.5 0 -19.5C4.5 -28.5 16.5 -31.5 25.5 -22.5C36 -12 30 6 0 26Z" fill="url(#ch)" stroke="#ffffff" stroke-width="2.4"/><path d="M-22 -16C-18 -24 -10 -24 -6 -18" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".95"/><circle cx="16" cy="-12" r="3" fill="#ffffff" opacity=".8"/>`;
export const chromeHeart = () => svgDoc(76, 64, at(38, 32, 1, chromeHeartBody()), Y2K_DEFS);
export const butterflyBody = (g = 'url(#bw)') => `<ellipse cx="-14" cy="-10" rx="20" ry="15" fill="${g}" transform="rotate(-25 -14 -10)"/><ellipse cx="14" cy="-10" rx="20" ry="15" fill="${g}" transform="rotate(25 14 -10)"/><ellipse cx="-10" cy="10" rx="12" ry="10" fill="${g}" transform="rotate(20 -10 10)" opacity=".9"/><ellipse cx="10" cy="10" rx="12" ry="10" fill="${g}" transform="rotate(-20 10 10)" opacity=".9"/><circle cx="-18" cy="-12" r="4" fill="#fff" opacity=".8"/><circle cx="18" cy="-12" r="4" fill="#fff" opacity=".8"/><circle cx="-11" cy="11" r="2.6" fill="#fff" opacity=".7"/><circle cx="11" cy="11" r="2.6" fill="#fff" opacity=".7"/><ellipse rx="3" ry="15" fill="#4a2a63"/><path d="M-1 -14Q-6 -24 -10 -26M1 -14Q6 -24 10 -26" fill="none" stroke="#4a2a63" stroke-width="1.6" stroke-linecap="round"/>`;
export const butterfly = (g) => svgDoc(76, 64, at(38, 34, 1, butterflyBody(g)), Y2K_DEFS);
export const chromeStarBody = () => `<path d="${starPath(5, 24, 10)}" fill="url(#ch)" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/>`;
/** Sparkles of three sizes, scattered: a tile that twinkles. */
export const glitter = (colors = ['#ffffff', '#ffd2f0', '#d9c4ff']) => {
  const d = dice(3);
  let out = '';
  for (let i = 0; i < 14; i++) out += at(d.between(10, 390), d.between(10, 390), d.between(0.3, 0.9), sparkleBody(d.pick(colors)));
  return svgDoc(400, 400, out);
};
export const flutter = () => svgDoc(640, 760, at(110, 140, 0.9, butterflyBody()) + at(480, 360, 0.7, butterflyBody('url(#bw2)')) + at(300, 620, 0.6, chromeHeartBody()) + at(560, 120, 1.2, sparkleBody('#ffffff')) + at(80, 520, 1, sparkleBody('#ffd2f0')), Y2K_DEFS);

export function y2kScene() {
  const W = 2400;
  const H = 1350;
  const d = dice(13);
  let out = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  for (const [x, y, r, c] of [[300, 300, 380, '#ff8fd0'], [1900, 260, 420, '#9fd8ff'], [1200, 900, 460, '#c79bff'], [2200, 1100, 300, '#ff8fd0'], [200, 1150, 320, '#9fd8ff']]) out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".5" filter="url(#au)"/>`;
  // a soft grid floor
  for (let i = -16; i <= 16; i++) out += `<path d="M1200 860L${1200 + i * 220} ${H}" stroke="#ffffff" stroke-opacity=".35" stroke-width="2"/>`;
  for (let k = 0; k < 8; k++) {
    const y = 860 + (H - 860) * (k / 8) ** 1.7;
    out += `<path d="M0 ${f(y)}H${W}" stroke="#ffffff" stroke-opacity=".3" stroke-width="2"/>`;
  }
  for (const [x, y, s, r] of [[340, 520, 4.4, -12], [2060, 560, 5, 10], [1180, 260, 2.4, 4], [820, 1060, 3, 14], [1640, 1050, 3.4, -8]]) out += at(x, y, s, chromeHeartBody(), r);
  for (const [x, y, s, r, g] of [[620, 240, 3, -14, 'url(#bw)'], [1700, 300, 2.6, 18, 'url(#bw2)'], [1460, 760, 2, -6, 'url(#bw)'], [980, 620, 1.7, 22, 'url(#bw2)']]) out += at(x, y, s, butterflyBody(g), r);
  for (const [x, y, s] of [[160, 160, 2.4], [2280, 180, 2.2], [1000, 140, 1.6], [1400, 1200, 2]]) out += at(x, y, s, chromeStarBody());
  for (let i = 0; i < 120; i++) out += at(d.between(0, W), d.between(0, H), d.between(0.4, 2.2), sparkleBody(d.pick(['#ffffff', '#ffffff', '#ffe2f6', '#e6d8ff'])));
  return svgDoc(W, H, out, Y2K_DEFS + `<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd6f1"/><stop offset=".5" stop-color="#e6d2ff"/><stop offset="1" stop-color="#cdeeff"/></linearGradient><filter id="au" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="90"/></filter>`);
}
export { PEARL_DEFS, SB_DEFS, SEA_DEFS, Y2K_DEFS };
