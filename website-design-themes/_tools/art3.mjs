// Original motifs and scenes for the third set of collections (Fairy Garden, Sweet Bakery, Cloud Nine, Matcha Latte).
import { svgDoc } from './art.mjs';
import { at, dice, heartBody, sparkleBody } from './art2.mjs';

const f = (n) => Math.round(n * 10) / 10;

// ------------------------------------------------------------------------------------------ fairy garden
export const toadstoolBody = (cap = '#f06f86') => `<path d="M-8 0Q-10 -18 -6 -26H6Q10 -18 8 0Z" fill="#fff6ea"/><path d="M-6 -20Q0 -17 6 -20" fill="none" stroke="#e8d9c6" stroke-width="1.5"/><path d="M-26 -24C-26 -50 26 -50 26 -24Q0 -17 -26 -24Z" fill="${cap}"/><path d="M-22 -26C-20 -40 -6 -46 6 -44C-6 -40 -16 -34 -22 -26Z" fill="#ffffff" opacity=".25"/><circle cx="-12" cy="-34" r="4" fill="#fff"/><circle cx="4" cy="-40" r="3.2" fill="#fff"/><circle cx="14" cy="-30" r="3.6" fill="#fff"/><circle cx="-2" cy="-29" r="2.4" fill="#fff"/>`;
export const toadstools = () => svgDoc(90, 70, at(30, 66, 1.1, toadstoolBody()) + at(66, 68, 0.75, toadstoolBody('#c9a6f2')));
const FAIRY_DEFS = `<linearGradient id="fw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8ddff"/><stop offset="1" stop-color="#bfe8f0"/></linearGradient>`;
export const fairyBody = () => `<ellipse cx="-13" cy="-6" rx="11" ry="18" fill="url(#fw)" stroke="#c9b3f2" stroke-width="1.2" transform="rotate(-32 -13 -6)" opacity=".9"/><ellipse cx="13" cy="-6" rx="11" ry="18" fill="url(#fw)" stroke="#c9b3f2" stroke-width="1.2" transform="rotate(32 13 -6)" opacity=".9"/><ellipse cx="-11" cy="10" rx="7" ry="10" fill="url(#fw)" stroke="#c9b3f2" stroke-width="1" transform="rotate(30 -11 10)" opacity=".85"/><ellipse cx="11" cy="10" rx="7" ry="10" fill="url(#fw)" stroke="#c9b3f2" stroke-width="1" transform="rotate(-30 11 10)" opacity=".85"/><path d="M-4 28V36M4 28V36" stroke="#e7b9a0" stroke-width="2.4" stroke-linecap="round"/><path d="M-8 4L8 4L14 28L-14 28Z" fill="#f4a6bd"/><path d="M-14 28Q-7 24 0 28Q7 24 14 28" fill="none" stroke="#fff" stroke-width="1.6" opacity=".8"/><path d="M8 8L20 -2" stroke="#e7b9a0" stroke-width="2.2" stroke-linecap="round"/><path d="M20 -2L26 -10" stroke="#c9a06b" stroke-width="1.6" stroke-linecap="round"/>${at(27, -12, 0.45, sparkleBody('#ffd95a'))}<circle cy="-6" r="9" fill="#ffe2cf"/><path d="M-10 -5C-11 -19 11 -19 10 -5C8 -12 -7 -13 -10 -5Z" fill="#c98a5a"/><path d="M-10 -6Q-13 4 -9 8" fill="none" stroke="#c98a5a" stroke-width="3" stroke-linecap="round"/><circle cx="-3.2" cy="-5" r="1.3" fill="#4a2e2a"/><circle cx="3.2" cy="-5" r="1.3" fill="#4a2e2a"/><ellipse cx="-5.6" cy="-1.6" rx="2" ry="1.2" fill="#f7a8bd" opacity=".8"/><ellipse cx="5.6" cy="-1.6" rx="2" ry="1.2" fill="#f7a8bd" opacity=".8"/><path d="M-1.5 -1Q0 0.5 1.5 -1" fill="none" stroke="#4a2e2a" stroke-width="1"/>${[-6, 0, 6].map((x) => `<circle cx="${x}" cy="-14.5" r="1.8" fill="${x ? '#f4a6bd' : '#ffd95a'}"/>`).join('')}`;
export const fairy = () => svgDoc(64, 64, at(30, 30, 1, fairyBody()), FAIRY_DEFS);
export const flowerBody = (petal = '#f6b3c8', heart = '#ffd95a') => `${[0, 72, 144, 216, 288].map((r) => `<circle cx="0" cy="-7" r="6" fill="${petal}" transform="rotate(${r})"/>`).join('')}<circle r="4.2" fill="${heart}"/>`;
export const fernBody = (c = '#8fbf7a') => `<path d="M0 0Q4 -30 -4 -60" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>${[8, 16, 24, 32, 40, 48].map((y, i) => { const x = f(4 * Math.sin((y / 60) * 1.6) - y * 0.06); const l = 14 - i * 1.6; return `<ellipse cx="${f(x - l * 0.6)}" cy="${-y}" rx="${f(l * 0.62)}" ry="3" fill="${c}" transform="rotate(-24 ${f(x - l * 0.6)} ${-y})"/><ellipse cx="${f(x + l * 0.6)}" cy="${-y - 2}" rx="${f(l * 0.62)}" ry="3" fill="${c}" transform="rotate(24 ${f(x + l * 0.6)} ${-y - 2})"/>`; }).join('')}`;
const BULB_DEFS = `<radialGradient id="bulb"><stop offset="0" stop-color="#fff8c9"/><stop offset=".45" stop-color="#ffe58a" stop-opacity=".7"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient><radialGradient id="bulbp"><stop offset="0" stop-color="#fff1f6"/><stop offset=".45" stop-color="#ffb8d0" stop-opacity=".7"/><stop offset="1" stop-color="#ffb8d0" stop-opacity="0"/></radialGradient>`;
/** A swag of fairy lights; repeated sideways it strings along an edge. */
export const fairyLights = (w = 180) => {
  let out = `<path d="M0 4Q${w / 2} 30 ${w} 4" fill="none" stroke="#6f8f62" stroke-width="1.4"/>`;
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6;
    const x = t * w;
    const y = 4 + 26 * 4 * t * (1 - t) * 0.5 * 2 * 0.5;
    out += `<circle cx="${f(x)}" cy="${f(y + 6)}" r="9" fill="url(#${i % 2 ? 'bulbp' : 'bulb'})"/><circle cx="${f(x)}" cy="${f(y + 6)}" r="2.6" fill="${i % 2 ? '#ffd3e2' : '#fff6c4'}"/>`;
  }
  return svgDoc(w, 34, out, BULB_DEFS);
};
export const fairyDust = () => {
  const d = dice(17);
  let out = '';
  for (let i = 0; i < 12; i++) out += at(d.between(10, 410), d.between(10, 410), d.between(0.25, 0.7), sparkleBody(d.pick(['#fff6c4', '#ffffff', '#ffd3e2'])));
  return svgDoc(420, 420, out);
};
const GB_DEFS = `<linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc0d6"/><stop offset="1" stop-color="#c9b3f2"/></linearGradient>`;
export const gardenButterflyBody = () => `<ellipse cx="-12" cy="-8" rx="15" ry="11" fill="url(#gb)" transform="rotate(-25 -12 -8)"/><ellipse cx="12" cy="-8" rx="15" ry="11" fill="url(#gb)" transform="rotate(25 12 -8)"/><ellipse cx="-8" cy="8" rx="9" ry="7" fill="url(#gb)" transform="rotate(20 -8 8)" opacity=".9"/><ellipse cx="8" cy="8" rx="9" ry="7" fill="url(#gb)" transform="rotate(-20 8 8)" opacity=".9"/><circle cx="-14" cy="-9" r="3" fill="#fff" opacity=".8"/><circle cx="14" cy="-9" r="3" fill="#fff" opacity=".8"/><ellipse rx="2.4" ry="12" fill="#4a3a52"/><path d="M-1 -11Q-5 -19 -8 -20M1 -11Q5 -19 8 -20" fill="none" stroke="#4a3a52" stroke-width="1.3" stroke-linecap="round"/>`;
export const gardenButterfly = () => svgDoc(56, 46, at(28, 24, 1, gardenButterflyBody()), GB_DEFS);
export const petalDrift = () => svgDoc(640, 760, at(110, 140, 0.9, flowerBody('#f6b3c8')) + at(470, 320, 0.7, flowerBody('#d3c2f5')) + at(300, 600, 0.8, flowerBody('#ffffff')) + at(560, 660, 0.9, sparkleBody('#fff6c4')) + at(220, 400, 0.7, sparkleBody('#ffffff')) + at(80, 640, 0.6, gardenButterflyBody()), GB_DEFS);

export function fairyScene() {
  const W = 2400;
  const H = 1350;
  const d = dice(23);
  let out = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="420" cy="180" r="520" fill="url(#sun)"/>`;
  for (let i = 0; i < 9; i++) {
    const x = 60 + i * 300 + d.between(-40, 40);
    out += `<ellipse cx="${f(x)}" cy="${f(d.between(640, 700))}" rx="${f(d.between(160, 240))}" ry="${f(d.between(150, 230))}" fill="#bcdcab" opacity=".55"/>`;
  }
  out += `<path d="M0 820C400 760 800 800 1200 780C1600 760 2000 820 2400 790V1350H0Z" fill="#a9d396"/><path d="M0 960C500 920 900 990 1300 960C1700 930 2100 1000 2400 960V1350H0Z" fill="#90c47e"/>`;
  // fairy lights across the top
  for (let k = 0; k < 6; k++) {
    const x0 = k * 400;
    out += `<path d="M${x0} 20Q${x0 + 200} 140 ${x0 + 400} 20" fill="none" stroke="#6f8f62" stroke-width="3"/>`;
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 6;
      const y = 20 + 60 * 4 * t * (1 - t);
      out += `<circle cx="${f(x0 + t * 400)}" cy="${f(y + 12)}" r="26" fill="url(#${i % 2 ? 'bulbp' : 'bulb'})"/><circle cx="${f(x0 + t * 400)}" cy="${f(y + 12)}" r="6" fill="${i % 2 ? '#ffd3e2' : '#fff6c4'}"/>`;
    }
  }
  for (const [x, s] of [[70, 4.2], [190, 3.4], [2330, 4.2], [2200, 3.4]]) out += at(x, 1350, s, fernBody(d.pick(['#6fae68', '#8fbf7a'])));
  for (let i = 0; i < 110; i++) out += at(d.between(0, W), d.between(880, H), d.between(1.2, 2.4), flowerBody(d.pick(['#f6b3c8', '#d3c2f5', '#ffffff', '#ffd3e2']), d.pick(['#ffd95a', '#fff2a8'])));
  for (const [x, y, s, c] of [[420, 1200, 4.2, '#f06f86'], [580, 1220, 2.8, '#c9a6f2'], [1880, 1190, 4.4, '#f06f86'], [2050, 1220, 3, '#ffb38a'], [1180, 1250, 2.6, '#f06f86']]) out += at(x, y, s, toadstoolBody(c));
  out += at(430, 960, 4.2, fairyBody());
  for (const [x, y, s, r] of [[900, 420, 2.2, -14], [1600, 340, 1.8, 18], [1300, 640, 1.4, -6]]) out += at(x, y, s, gardenButterflyBody(), r);
  for (let i = 0; i < 70; i++) out += at(d.between(0, W), d.between(100, 1100), d.between(0.6, 1.6), sparkleBody(d.pick(['#fff6c4', '#ffffff'])));
  return svgDoc(W, H, out, FAIRY_DEFS + BULB_DEFS + GB_DEFS + `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf6ea"/><stop offset=".55" stop-color="#e6f3da"/><stop offset="1" stop-color="#cfe8c0"/></linearGradient><radialGradient id="sun"><stop offset="0" stop-color="#fff6d6" stop-opacity=".9"/><stop offset="1" stop-color="#fff6d6" stop-opacity="0"/></radialGradient>`);
}

// ------------------------------------------------------------------------------------------ sweet bakery
export const macaronBody = (c = '#f7b6c8', cream = '#fff8f0') => `<ellipse cx="0" cy="-8" rx="22" ry="10" fill="${c}"/><path d="M-22 -4Q0 2 22 -4V-1Q0 5 -22 -1Z" fill="${c}" opacity=".7"/><rect x="-21" y="-2" width="42" height="6" rx="3" fill="${cream}"/><path d="M-22 6Q0 12 22 6V3Q0 9 -22 3Z" fill="${c}" opacity=".7"/><ellipse cx="0" cy="10" rx="22" ry="8" fill="${c}"/><ellipse cx="-8" cy="-12" rx="7" ry="2.6" fill="#fff" opacity=".45"/>`;
export const macarons = () => svgDoc(64, 70, at(32, 52, 1, macaronBody('#bfe8d8')) + at(32, 22, 1, macaronBody('#f7b6c8')));
export const cupcakeBody = (frost = '#f9c6d6') => `<path d="M-20 4L-14 34H14L20 4Z" fill="#fff0c8"/>${[-12, -4, 4, 12].map((x) => `<path d="M${x} 4L${f(x * 0.7)} 34" stroke="#f3cf87" stroke-width="3"/>`).join('')}<ellipse cx="0" cy="2" rx="24" ry="9" fill="${frost}"/><ellipse cx="0" cy="-8" rx="19" ry="9" fill="${frost}"/><ellipse cx="0" cy="-17" rx="13" ry="8" fill="${frost}"/><ellipse cx="-7" cy="-11" rx="6" ry="2.4" fill="#fff" opacity=".5"/><circle cx="2" cy="-28" r="6" fill="#e33f5a"/><circle cx="0" cy="-30" r="1.8" fill="#fff" opacity=".7"/><path d="M2 -33Q6 -40 10 -40" fill="none" stroke="#6f8a3e" stroke-width="1.8" stroke-linecap="round"/>${[[-12, -2, '#8fd3ff'], [10, -6, '#ffd95a'], [-4, -18, '#9fe0bf'], [14, 2, '#c9a6f2'], [-16, 4, '#ffd95a']].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="5" height="1.8" rx=".9" fill="${c}" transform="rotate(${x * 3} ${x} ${y})"/>`).join('')}`;
export const cupcake = (frost) => svgDoc(56, 84, at(28, 46, 1, cupcakeBody(frost)));
export const donutBody = (glaze = '#f7b6c8') => `<circle r="22" fill="#e8b98a"/><path d="M-20 -6C-18 -20 18 -22 21 -6C22 4 16 8 12 4C8 12 0 8 -4 12C-8 6 -16 10 -20 -6Z" fill="${glaze}"/><circle r="7" fill="#fff8f0"/>${[[-12, -10, '#8fd3ff', 20], [0, -16, '#ffd95a', -30], [12, -10, '#9fe0bf', 60], [14, 0, '#c9a6f2', -10], [-14, 0, '#ffffff', 40]].map(([x, y, c, r]) => `<rect x="${x}" y="${y}" width="6" height="2" rx="1" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`).join('')}`;
export const donut = (glaze) => svgDoc(50, 50, at(25, 25, 1, donutBody(glaze)));
/** A striped bakery awning with a scalloped hem, to repeat sideways. */
export const awning = (a = '#f7a9c0', b = '#ffffff') => svgDoc(60, 34, `<rect width="15" height="22" fill="${a}"/><rect x="15" width="15" height="22" fill="${b}"/><rect x="30" width="15" height="22" fill="${a}"/><rect x="45" width="15" height="22" fill="${b}"/><path d="M0 22A7.5 7.5 0 0 0 15 22Z" fill="${a}"/><path d="M15 22A7.5 7.5 0 0 0 30 22Z" fill="${b}"/><path d="M30 22A7.5 7.5 0 0 0 45 22Z" fill="${a}"/><path d="M45 22A7.5 7.5 0 0 0 60 22Z" fill="${b}"/><path d="M0 22A7.5 7.5 0 0 0 15 22A7.5 7.5 0 0 0 30 22A7.5 7.5 0 0 0 45 22A7.5 7.5 0 0 0 60 22" fill="none" stroke="#e48aa6" stroke-width="1"/>`);
export const sprinkles = () => {
  const d = dice(29);
  let out = '';
  for (let i = 0; i < 22; i++) out += `<rect x="${f(d.between(4, 196))}" y="${f(d.between(4, 196))}" width="7" height="2.4" rx="1.2" fill="${d.pick(['#f7a9c0', '#8fd3ff', '#ffd95a', '#9fe0bf', '#c9a6f2'])}" transform="rotate(${f(d.between(0, 180))} ${f(d.between(4, 196))} ${f(d.between(4, 196))})"/>`;
  return svgDoc(200, 200, out);
};
export const treatRain = () => svgDoc(640, 760, at(110, 140, 0.8, macaronBody('#f7b6c8')) + at(470, 330, 0.7, donutBody('#bfe8d8')) + at(300, 600, 0.6, cupcakeBody('#d9c7f5')) + at(560, 650, 0.7, macaronBody('#ffe7a3')) + at(220, 420, 1, heartBody('#ffc6d6')));

export function bakeryScene() {
  const W = 2400;
  const H = 1350;
  const d = dice(31);
  let out = `<rect width="${W}" height="${H}" fill="#fde3ea"/>`;
  for (let y = 40; y < 900; y += 70) for (let x = (y / 70) % 2 ? 35 : 0; x < W; x += 70) out += `<circle cx="${x}" cy="${y}" r="9" fill="#ffffff" opacity=".55"/>`;
  // awning
  for (let x = 0; x < W; x += 120) out += `<rect x="${x}" width="60" height="120" fill="#f7a9c0"/><rect x="${x + 60}" width="60" height="120" fill="#ffffff"/><path d="M${x} 120A30 30 0 0 0 ${x + 60} 120Z" fill="#f7a9c0"/><path d="M${x + 60} 120A30 30 0 0 0 ${x + 120} 120Z" fill="#ffffff"/>`;
  // shelves with treats
  for (const y of [560, 900]) out += `<rect x="0" y="${y}" width="${W}" height="26" rx="6" fill="#f3d9b6"/><rect x="0" y="${y + 26}" width="${W}" height="10" fill="#e5c193"/>`;
  for (let x = 150; x < W; x += 300) {
    const k = Math.round(x / 300) % 4;
    if (k === 0) out += at(x, 470, 3.8, cupcakeBody(d.pick(['#f9c6d6', '#d9c7f5', '#bfe8d8'])));
    else if (k === 1) out += at(x, 520, 3.2, macaronBody('#bfe8d8')) + at(x, 434, 3.2, macaronBody('#f7b6c8'));
    else if (k === 2) out += at(x, 482, 3.2, donutBody(d.pick(['#f7b6c8', '#ffe7a3', '#d9c7f5'])));
    else out += at(x, 470, 3.8, cupcakeBody('#ffe7a3'));
    out += at(x + 150, 820, 3.4, d.chance(0.5) ? cupcakeBody(d.pick(['#f9c6d6', '#bfe8d8'])) : macaronBody(d.pick(['#ffe7a3', '#d9c7f5'])));
  }
  // counter
  out += `<rect y="1120" width="${W}" height="230" fill="#fff4ea"/><rect y="1110" width="${W}" height="18" fill="#f7a9c0"/>`;
  for (let x = 0; x < W; x += 80) out += `<rect x="${x}" y="1150" width="40" height="200" fill="#ffe1ea" opacity=".6"/>`;
  // cake stand with a cake
  out += `<g transform="translate(1200 1110)"><rect x="-8" y="-60" width="16" height="60" fill="#ffffff"/><ellipse cx="0" cy="-60" rx="150" ry="16" fill="#ffffff"/><rect x="-110" y="-200" width="220" height="140" rx="16" fill="#f9c6d6"/><rect x="-110" y="-140" width="220" height="16" fill="#ffffff"/><path d="M-110 -196Q-90 -170 -70 -196Q-50 -170 -30 -196Q-10 -170 10 -196Q30 -170 50 -196Q70 -170 90 -196Q100 -180 110 -196V-206H-110Z" fill="#ffffff"/>${[-80, -40, 0, 40, 80].map((x) => `<circle cx="${x}" cy="-214" r="11" fill="#e33f5a"/>`).join('')}</g>`;
  return svgDoc(W, H, out);
}

// ------------------------------------------------------------------------------------------ cloud nine
export const cloudFaceBody = (face = true) => `<path d="M-40 14C-56 14 -58 -6 -42 -8C-44 -26 -20 -34 -10 -20C-4 -40 30 -40 32 -16C48 -22 60 -6 50 8C48 13 44 14 40 14Z" fill="#ffffff"/><path d="M-40 14H40C44 14 48 12 50 8C40 12 -30 12 -48 6C-50 11 -46 14 -40 14Z" fill="#dfe6ff" opacity=".8"/>${face ? '<circle cx="-8" cy="-2" r="2.4" fill="#3a3f6b"/><circle cx="10" cy="-2" r="2.4" fill="#3a3f6b"/><path d="M-2 3Q1 6 4 3" fill="none" stroke="#3a3f6b" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="-16" cy="3" rx="4" ry="2.4" fill="#ffc6e0"/><ellipse cx="18" cy="3" rx="4" ry="2.4" fill="#ffc6e0"/>' : ''}`;
export const cloudFace = () => svgDoc(120, 64, at(58, 38, 1, cloudFaceBody()));
export const rainbowBody = () => `${['#ffb3c9', '#ffd3a8', '#fff1a8', '#bfe8c8', '#b8dcff', '#d3c2ff'].map((c, i) => `<path d="M${-90 + i * 10} 0A${90 - i * 10} ${90 - i * 10} 0 0 1 ${90 - i * 10} 0" fill="none" stroke="${c}" stroke-width="10.5"/>`).join('')}${at(-80, 4, 0.55, cloudFaceBody(false))}${at(80, 4, 0.55, cloudFaceBody(false))}`;
export const rainbow = () => svgDoc(220, 112, at(110, 98, 1, rainbowBody()));
export const softStarBody = (c = '#fff1a8') => `<path d="M0 -12L3.5 -4L12 -3.5L5.5 2.5L7.5 11L0 6.5L-7.5 11L-5.5 2.5L-12 -3.5L-3.5 -4Z" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`;
export const heartBalloonBody = (c = '#ffb3c9') => `<path d="M0 24Q-4 40 2 56" fill="none" stroke="#b9a6d6" stroke-width="1.4"/>${at(0, 6, 2.2, heartBody(c))}<path d="M-18 -1Q-18 -9 -11 -12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>`;
export const heartBalloon = (c) => svgDoc(56, 92, at(28, 26, 1, heartBalloonBody(c)));
export const starfield = () => {
  const d = dice(37);
  let out = '';
  for (let i = 0; i < 10; i++) out += at(d.between(10, 390), d.between(10, 390), d.between(0.3, 0.7), d.chance(0.5) ? softStarBody(d.pick(['#fff1a8', '#ffd3e6', '#d9ccff'])) : sparkleBody('#ffffff'));
  return svgDoc(400, 400, out);
};
// a classic cloud, no face: round puffs on top and sides, soft scallops underneath, a faint lilac edge
export const fluffyCloud = (edge = '#d3c9ff', base = '#f9f8ff') => svgDoc(180, 76, `<path d="M30 64C12 64 6 50 18 42C10 30 24 18 38 24C44 8 70 4 82 16C92 2 122 4 128 18C142 10 164 20 158 36C174 40 174 62 156 64C152 71 134 72 128 66C122 72 102 73 96 66C90 73 70 72 64 66C58 72 36 71 30 64Z" fill="url(#fc)" stroke="${edge}" stroke-width="1.6"/>`, `<linearGradient id="fc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${base}"/></linearGradient>`);
export const cloudDrift = () => svgDoc(1400, 260, at(160, 90, 1.6, cloudFaceBody(false)) + at(720, 170, 1.2, cloudFaceBody(false)) + at(1200, 80, 1.9, cloudFaceBody(false)));

export function cloudScene({ calmTopLeft = false, faces = true } = {}) {
  const W = 2400;
  const H = 1350;
  const d = dice(41);
  let out = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  out += `<g transform="translate(1200 900) scale(6.4)" opacity=".85">${rainbowBody()}</g>`;
  for (const [x, y, s, face] of [[260, 300, 3.2, !calmTopLeft], [2100, 260, 3.6, true], [900, 180, 2.2, false], [1650, 520, 2.4, false], [450, 760, 2.8, false], [1950, 820, 3, true]]) out += at(x, y, s, cloudFaceBody(faces && face));
  for (let i = 0; i < 9; i++) out += at(i * 300 + d.between(-40, 40), 1240 + d.between(-30, 30), d.between(4.5, 6.5), cloudFaceBody(false));
  for (const [x, y, c] of [[640, 560, '#ffb3c9'], [1500, 320, '#d3c2ff'], [1780, 430, '#b8dcff']]) out += at(x, y, 2.6, heartBalloonBody(c));
  for (let i = 0; i < 70; i++) out += at(d.between(0, W), d.between(0, 1100), d.between(0.8, 2.2), d.chance(0.5) ? softStarBody(d.pick(['#fff1a8', '#ffd3e6', '#ffffff'])) : sparkleBody('#ffffff'));
  return svgDoc(W, H, out, `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe3ff"/><stop offset=".55" stop-color="#e6dcff"/><stop offset="1" stop-color="#ffd9ec"/></linearGradient>`);
}

// ------------------------------------------------------------------------------------------ matcha latte
const MATCHA_DEFS = `<linearGradient id="ml" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb36a"/><stop offset=".45" stop-color="#a9c784"/><stop offset=".6" stop-color="#e9efd8"/><stop offset="1" stop-color="#f6efe2"/></linearGradient>`;
export const icedMatchaBody = () => `<path d="M8 -46L20 -64" stroke="#7fa05a" stroke-width="5" stroke-linecap="round"/><path d="M-22 -40H22L18 34Q0 40 -18 34Z" fill="url(#ml)" opacity=".95"/><path d="M-22 -40H22L18 34Q0 40 -18 34Z" fill="none" stroke="#ffffff" stroke-width="2.6" opacity=".9"/><rect x="-14" y="-30" width="11" height="11" rx="2.5" fill="#ffffff" opacity=".45" transform="rotate(-10 -8 -24)"/><rect x="2" y="-24" width="10" height="10" rx="2.5" fill="#ffffff" opacity=".4" transform="rotate(12 7 -19)"/><path d="M-17 -36Q-14 -10 -15 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>`;
export const icedMatcha = () => svgDoc(56, 110, at(28, 70, 1, icedMatchaBody()), MATCHA_DEFS);
export const matchaBowlBody = () => `<path d="M-30 -6Q-28 22 0 24Q28 22 30 -6Z" fill="#e9dcc6"/><path d="M-26 6Q0 14 26 6" fill="none" stroke="#d6c4a6" stroke-width="2"/><ellipse cx="0" cy="-6" rx="30" ry="8" fill="#9fbf74"/><ellipse cx="-4" cy="-7" rx="14" ry="3.4" fill="#c9dca6" opacity=".7"/><ellipse cx="0" cy="24" rx="14" ry="3" fill="#d6c4a6"/>`;
export const whiskBody = () => `<rect x="-3.5" y="-44" width="7" height="30" rx="3" fill="#d8b98a"/>${[-12, -8, -4, 0, 4, 8, 12].map((x) => `<path d="M0 -14Q${x * 1.4} 6 ${x} 22" fill="none" stroke="#e7cfa3" stroke-width="1.6"/>`).join('')}`;
export const bowlWhisk = () => svgDoc(100, 76, at(40, 46, 1, matchaBowlBody()) + at(84, 50, 0.9, whiskBody(), 14));
export const teaLeafBody = (c = '#8fb36a') => `<path d="M0 0C-12 -10 -12 -30 0 -40C12 -30 12 -10 0 0Z" fill="${c}"/><path d="M0 -2V-36" stroke="#ffffff" stroke-width="1.4" opacity=".45"/>`;
export const teaLeaves = () => svgDoc(60, 50, at(22, 46, 1, teaLeafBody(), -24) + at(40, 46, 0.8, teaLeafBody('#a9c784'), 26));
export const leafDrift = () => svgDoc(640, 760, at(110, 140, 1, teaLeafBody(), -30) + at(470, 330, 0.8, teaLeafBody('#a9c784'), 40) + at(300, 600, 0.9, teaLeafBody(), 10) + at(560, 660, 0.7, teaLeafBody('#c9dca6'), -60));

export function matchaScene(dark = false) {
  const W = 2400;
  const H = 1350;
  const bg = dark ? '#1c241c' : '#f6efe2';
  const blob = dark ? ['#26332a', '#2d3d31', '#34473a'] : ['#e6ecd2', '#d8e4bd', '#efe4cf'];
  let out = `<rect width="${W}" height="${H}" fill="${bg}"/>`;
  out += `<path d="M-100 300C200 120 500 380 820 240C1100 120 1300 300 1200 520C1080 760 600 700 300 820C0 940 -200 700 -100 300Z" fill="${blob[0]}"/>`;
  out += `<path d="M1500 -60C1800 -100 2300 40 2460 300C2600 560 2300 700 2020 620C1760 540 1600 680 1420 520C1240 360 1260 -20 1500 -60Z" fill="${blob[1]}"/>`;
  out += `<path d="M900 1450C980 1160 1300 1040 1620 1120C1920 1200 2200 1060 2500 1200V1450Z" fill="${blob[2]}"/>`;
  out += `<path d="M-100 1450C0 1220 260 1140 520 1200C760 1260 860 1180 960 1450Z" fill="${blob[1]}"/>`;
  // a café table edge, a latte, a bowl and whisk, leaves
  out += at(620, 960, 6.2, icedMatchaBody()) + at(1660, 1060, 5.6, matchaBowlBody()) + at(2010, 1060, 5.2, whiskBody(), 14);
  for (const [x, y, s, r, c] of [[260, 1220, 4.6, -30, '#8fb36a'], [400, 1240, 3.6, 20, '#a9c784'], [2120, 340, 4.2, 40, '#8fb36a'], [2260, 420, 3.2, -20, '#c9dca6'], [1180, 300, 2.8, 10, '#a9c784']]) out += at(x, y, s, teaLeafBody(dark ? c : c), r);
  if (dark) for (let i = 0; i < 40; i++) { const dd = dice(50 + i); out += `<circle cx="${f(dd.between(0, W))}" cy="${f(dd.between(0, H))}" r="${f(dd.between(1, 3))}" fill="#e9efd8" opacity=".35"/>`; }
  return svgDoc(W, H, out, MATCHA_DEFS);
}
export { FAIRY_DEFS, BULB_DEFS, GB_DEFS, MATCHA_DEFS };
