// Storybook Sunrise: an illustrated fairytale. Warm cream paper, gold trim, muted peach and dusty blue; a book's serif type.
import fs from 'node:fs';
import path from 'node:path';
import { scenePng, sprite, svgDoc } from '../art.mjs';
import { DOCS_POLISH } from './_storybook-docs-polish.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { roblox } from '../kits/roblox.mjs';
import { spotify } from '../kits/spotify.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';

const INK = '#2b3358';
const PAGE = '#fcf6e6';
const PAPER = '#fffaf0';
const GOLD = '#d9a441';
const NAVY = '#2b3560';
const RUST = '#b5533c';
const PEACH = '#f3c9a8';
const DUSTY = '#7f93c4';

const palette = { dark: false, accent: RUST, link: '#3f5aa8', ramp: [[0, INK], [0.35, '#4a5278'], [0.5, '#737a9c'], [0.75, '#d6bd86'], [0.87, '#e8d6ab'], [0.93, '#f2e5c4'], [0.965, '#f8efd9'], [1, PAGE]] };
/** The same site in the navy of the book's cover (for a header). */
const cover = { accent: '#e9b949', link: '#ffe2a0', ramp: [[0, '#fff3d6'], [0.35, '#e6dcc6'], [0.5, '#c2bfcf'], [0.75, '#6d77a4'], [0.87, '#4f5a8c'], [0.93, '#3f4a7c'], [0.965, '#35406f'], [1, NAVY]] };
/** The hour before sunrise, for a site that is always dark. */
const dusk = { dark: true, accent: '#e9b949', link: '#ffd98a', ramp: [[0, '#fff3d6'], [0.25, '#e4dccf'], [0.45, '#b3b1c9'], [0.75, '#5c6592'], [0.87, '#3c4577'], [0.93, '#2c3464'], [0.965, '#232a56'], [0.985, '#1a2048'], [1, '#12173a']] };

// ---------------------------------------------------------------------------------------------- drawings
const star4 = (x, y, s, fill, o = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10Q1.4 -1.4 10 0Q1.4 1.4 0 10Q-1.4 1.4 -10 0Q-1.4 -1.4 0 -10Z" fill="${fill}" opacity="${o}"/>`;
/** A small ornament for the middle of a rule: a diamond between two flicks. */
const ornament = (fill = GOLD) => svgDoc(120, 16, `<path d="M0 8H44M76 8H120" stroke="${fill}" stroke-width="1.5"/><path d="M60 1L67 8L60 15L53 8Z" fill="${fill}"/><circle cx="47" cy="8" r="2" fill="${fill}"/><circle cx="73" cy="8" r="2" fill="${fill}"/>`);
/** The crest on the rule under the header: a small gilt half-sun rising on the line (Storybook Sunrise), with short fine rays. Kept small and plain on purpose. 40 x 10, the line at y 9.6. */
const crest = () => {
  const cx = 20, base = 9.6;
  let rays = '';
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (Math.PI * (i + 1)) / 8, long = i % 2 === 0;
    const p = (r) => [(cx + r * Math.cos(a)).toFixed(2), (base + r * Math.sin(a)).toFixed(2)];
    const [x1, y1] = p(5.4), [x2, y2] = p(long ? 8.8 : 7.4);
    rays += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#d9a441" stroke-width="${long ? 0.9 : 0.7}" stroke-linecap="round" opacity="${long ? 0.95 : 0.75}"/>`;
  }
  return svgDoc(40, 10, `${rays}<path d="M${cx - 4} ${base}A4 4 0 0 1 ${cx + 4} ${base}Z" fill="url(#sg)"/>`, `<linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8e19a"/><stop offset="1" stop-color="#d9a441"/></linearGradient>`);
};
/**
 * Glitter scattered loosely round the whole of a pill button (Calendar's Today, 90 x 40, drawn 14px past it each side: 118 x 68):
 * fine gold specks and a few tiny stars along its outline, over the top, round both ends and under it, dealt into `groups` layers.
 */
const glitterCloud = ({ group = 0, groups = 1 } = {}) => {
  let seed = 29;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // the pill in the box: 90 x 40 from (14, 14), ends round (radius 20). A point along its outline (t 0..1) and the way out from it.
  const straight = 50, arc = Math.PI * 20, total = 2 * straight + 2 * arc;
  const along = (t) => {
    let d = t * total;
    if (d < straight) return [34 + d, 14, 0, -1];
    d -= straight;
    if (d < arc) { const a = -Math.PI / 2 + d / 20; return [84 + 20 * Math.cos(a), 34 + 20 * Math.sin(a), Math.cos(a), Math.sin(a)]; }
    d -= arc;
    if (d < straight) return [84 - d, 54, 0, 1];
    d -= straight;
    const a = Math.PI / 2 + d / 20; return [34 + 20 * Math.cos(a), 34 + 20 * Math.sin(a), Math.cos(a), Math.sin(a)];
  };
  const golds = ['#d9a441', '#c9952f', '#e3ad45', '#e9c877'];
  const pieces = [];
  // 14 specks and 4 tiny stars, spaced round the whole outline with a little jitter, each 2-10px out from the edge
  const n = 18;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.15 + rnd() * 0.7) / n, out = 2 + rnd() * 8;
    const [px, py, nx, ny] = along(t), x = px + nx * out, y = py + ny * out;
    if (i % 5 === 2) pieces.push(star4(x.toFixed(1), y.toFixed(1), (0.13 + rnd() * 0.09).toFixed(2), '#d9a441', 0.9));
    else pieces.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.35 + rnd() * 0.55).toFixed(2)}" fill="${golds[i % 4]}" opacity="${(0.4 + rnd() * 0.5).toFixed(2)}"/>`);
  }
  return svgDoc(118, 68, pieces.filter((_, i) => i % groups === group).join(''));
};
/** Pixie dust: three very small gold sparkles and two specks, for a hover. `rich`: deeper golds that show on a light page (the pale ones vanish on cream). */
const pixieDust = ({ group = 0, groups = 1, rich = false } = {}) => {
  const [a, b, c] = rich ? ['#d9a441', '#c9952f', '#e3ad45'] : ['#f2cf72', '#f8e19a', '#fff3d6'];
  return svgDoc(34, 26, [star4(8, 18, rich ? 0.36 : 0.3, a), `<circle cx="15" cy="12" r="${rich ? 1.1 : 0.9}" fill="${b}" opacity=".85"/>`, star4(22, 7, rich ? 0.26 : 0.2, c), `<circle cx="30" cy="16" r="${rich ? 0.9 : 0.7}" fill="${a}" opacity=".8"/>`, ...(rich ? [star4(29, 4, 0.16, b)] : [])].filter((_, i) => i % groups === group).join(''));
};
/** A faint sprinkle of stars for a dawn sky band (tiles sideways): tiny specks and a few four-point stars, densest at the top. */
const dawnStars = () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  let out = '';
  for (let i = 0; i < 34; i++) {
    const x = (rnd() * 480).toFixed(1), y = (Math.pow(rnd(), 1.6) * 230).toFixed(1);
    out += `<circle cx="${x}" cy="${y}" r="${(0.5 + rnd() * 0.8).toFixed(2)}" fill="${rnd() < 0.5 ? '#fff3d6' : '#f8e19a'}" opacity="${(0.25 + rnd() * 0.5).toFixed(2)}"/>`;
  }
  for (const [x, y, s, o] of [[64, 34, 0.32, 0.7], [212, 18, 0.22, 0.55], [351, 58, 0.28, 0.6], [433, 22, 0.18, 0.5], [150, 96, 0.16, 0.4]]) out += star4(x, y, s, '#f8e19a', o);
  return svgDoc(480, 256, out);
};
/** Pixie dust over the top of a card's picture (drawn over the card's top square): a loose, uneven sprinkle along the picture's top curve, densest over the crown. [angle (-90 = top), distance from the middle, size/radius, colour, opacity] */
const pixieRing = ({ edge = 46.5, spread = 0.6, grow = 1, group = 0, groups = 1, square = false } = {}) => {
  // the picture's edge is at about 46 (8px inside the card); the dust sits 1-6px outside it, so the crown stays inside the card.
  // For a smaller box (the big play button): `edge` = the button's edge, `spread` and `grow` keep the same distances and sizes in pixels.
  // `square`: a square cover; the same sprinkle laid along its top edge (the arc's angles spread left to right) instead of round a circle.
  const at = (deg, r0) => {
    const off = (r0 - 46.5) * spread;
    if (square) return [4 + ((deg + 160) / 145) * 92, 50 - edge - off].map((v) => v.toFixed(1));
    const r = edge + off;
    return [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)].map((v) => v.toFixed(1));
  };
  const stars = [[-128, 51, 0.09, '#f2cf72', 1], [-96, 48.5, 0.06, '#fff3d6', 0.85], [-66, 52, 0.1, '#e9b949', 1], [-34, 49, 0.065, '#f8e19a', 0.85]];
  const specks = [[-148, 48, 0.28, 0.6], [-112, 53.5, 0.3, 0.75], [-80, 47.5, 0.22, 0.6], [-50, 53, 0.28, 0.7]];
  // every piece in order along the arc, dealt out to `groups` layers in turn, so neighbours glint at different moments
  const pieces = [
    ...stars.map(([d, r, s, c, o]) => [d, () => { const [x, y] = at(d, r); return star4(x, y, s * grow, c, o); }]),
    ...specks.map(([d, r, rad, o]) => [d, () => { const [x, y] = at(d, r); return `<circle cx="${x}" cy="${y}" r="${(rad * grow).toFixed(2)}" fill="#f8e19a" opacity="${o}"/>`; }]),
  ].sort((a, b) => a[0] - b[0]);
  return svgDoc(100, 100, pieces.filter((_, i) => i % groups === group).map(([, draw]) => draw()).join(''));
};
/** Pixie dust round a round button (the button is the middle 60% of the box, radius 30): clumps, not an arc; a cluster at the top right, a pair at the top left, strays further out, some nearly touching the button. [x, y, size or radius, colour, opacity] */
const pixieCloud = ({ group = 0, groups = 1 } = {}) => {
  const stars = [[74, 16, 0.34, '#f2cf72', 1], [26, 18, 0.24, '#fff3d6', 0.85], [90, 46, 0.18, '#f8e19a', 0.8], [56, 9, 0.16, '#fff3d6', 0.75]];
  const specks = [[84, 24, 1, 0.8], [36, 12, 0.8, 0.65], [12, 50, 0.7, 0.5], [66, 6, 0.7, 0.55]];
  const pieces = [
    ...stars.map(([x, y, s, c, o]) => [Math.atan2(y - 50, x - 50), star4(x, y, s, c, o)]),
    ...specks.map(([x, y, r, o]) => [Math.atan2(y - 50, x - 50), `<circle cx="${x}" cy="${y}" r="${r}" fill="#f8e19a" opacity="${o}"/>`]),
  ].sort((a, b) => a[0] - b[0]);
  return svgDoc(100, 100, pieces.filter((_, i) => i % groups === group).map((p) => p[1]).join(''));
};
/**
 * Pixie dust in several layers that glint in and out at their own moments: `slots` = [the pseudo-element, the same when pointed at,
 * delay s, duration s] per layer (each one positioned against the box it should surround, `inset` outside it).
 */
const dustLayers = (x, name, slots, inset, opts, draw = pixieRing) => slots.map(([sel, hover, delay, dur], g) => `${sel}{content:"";position:absolute;inset:${inset};background:${x.svg(`${name}-${g}`, draw({ ...opts, group: g, groups: slots.length }))} center/100% 100% no-repeat;opacity:0;pointer-events:none;z-index:2}
${hover}{animation:ww-dust ${dur}s ease-out ${delay}s 1 both}`).join('\n') + `
@media (prefers-reduced-motion:reduce){${slots.map((s) => s[1]).join(',')}{animation:none}}`;
const sparkles = () => svgDoc(44, 24, star4(10, 13, 0.85, '#e9b949') + star4(27, 7, 0.5, '#f3d58a') + star4(34, 18, 0.38, '#fff3d6'));
/** Clouds, far apart, for a wide strip that drifts sideways. */
const clouds = () => {
  const c = (x, y, w) => `<g transform="translate(${x} ${y}) scale(${w / 200})"><path d="M30 80C2 80 0 48 27 45C24 17 62 8 78 25C92 -5 142 -2 149 30C178 24 200 44 192 63C189 75 180 80 168 80Z" fill="url(#c)"/></g>`;
  return svgDoc(1400, 300, c(60, 40, 220) + c(640, 150, 160) + c(1080, 20, 260), `<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".6" stop-color="#fff1df"/><stop offset="1" stop-color="#f6cdb6"/></linearGradient>`);
};

// ---------------------------------------------------------------------------------------------- shared pieces
const SERIF = `"Palatino Linotype","Book Antiqua",Palatino,"Iowan Old Style","Georgia Pro",Georgia,"Times New Roman",serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#e3cf9c', lineDeep: '#d9b96a', hover: '#f6ebcf', active: '#f0dfb4', muted: '#5a628a',
  accent: RUST, accentHover: '#c7654d', accentDeep: '#8f3d2a', accentInk: '#fff8e8', soft: '#f5e9cc', softHover: '#eedcae', shade: '#2b2540', link: '#3f5aa8',
  chipOn: NAVY, chipOnInk: '#ffe9b0', scroll: GOLD, tooltip: NAVY, tooltipInk: '#ffe9b0',
  font: SERIF, titleFont: SERIF, r: { card: 10, chip: 8, btn: 8, thumb: 6, menu: 10 },
  progress: `linear-gradient(90deg,${RUST},${GOLD})`,
  header: { palette: cover, bg: `linear-gradient(#323d6e,#262f58)`, ink: '#fff3d6', edge: GOLD, search: '#fff8e6', searchInk: INK, searchLine: '#e9c877', searchBtn: '#e9c877', searchBtnHover: '#f2d795', logoFilter: 'brightness(0) invert(1) sepia(.25)' },
};
/** A storybook display serif for headings only (Sitka ships with Windows; the rest are its stand-ins elsewhere). Small text stays in the site's own sans. */
const DISPLAY = `"Sitka Heading","Sitka Display","Sitka","Iowan Old Style","Cambria","Palatino Linotype",Georgia,serif`;
/** Gilt: a warm gold gradient, light at the top left like leaf catching light. */
const GILT = 'linear-gradient(135deg,#f8e19a 0%,#ecc35a 38%,#d9a441 62%,#b8862c 100%)';
/** The same shapes in the colours of the hour before sunrise (Spotify is always dark): the deepest midnight around the edges, lifted navy panels. */
const D = {
  ink: '#fff3d6', page: '#12173a', paper: '#1c2350', line: '#343d72', lineDeep: '#0d1130', hover: '#272f60', active: '#313a70',
  accent: '#e9b949', accentHover: '#f2cb6a', accentDeep: '#b98a26', accentInk: '#241c3a', soft: '#252d5c', softHover: '#2e3768', shade: '#05071a',
  scroll: '#6f6440', tooltip: '#f3dfa8', tooltipInk: '#1c2350', menu: '#222a58',
  r: { card: 10, chip: 8, btn: 8, thumb: 6, menu: 10 },
  progress: 'linear-gradient(90deg,#c99530,#f2cf72)',
  mainGlow: `linear-gradient(${hexa('#f0a868', 0.2)},${hexa('#e9b949', 0.06)} 55%,transparent)`,
};
const KEYFRAMES = `
@keyframes ww-voyage{0%{transform:translate(-8vw,26vh) rotate(-2deg)}25%{transform:translate(22vw,13vh) rotate(2deg)}50%{transform:translate(52vw,21vh) rotate(-2deg)}75%{transform:translate(80vw,9vh) rotate(2deg)}100%{transform:translate(108vw,17vh) rotate(-2deg)}}
@keyframes ww-float{0%,100%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-12px) rotate(1.5deg)}}
@keyframes ww-clouds{from{transform:translate3d(0,0,0)}to{transform:translate3d(-1400px,0,0)}}
@keyframes ww-dawn{0%,100%{opacity:.55}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
/** A framed picture: paper, then a gold line. */
const frame = `box-shadow:0 0 0 3px ${PAPER},0 0 0 4.5px ${GOLD},0 10px 22px ${hexa('#2b2540', 0.18)}`;

// ---------------------------------------------------------------------------------------------- Spotify, Subtle
const spotifySubtle = {
  site: 'spotify',
  intensity: 'subtle',
  title: 'Storybook Sunrise for Spotify · Subtle',
  description: 'Spotify in the hour before sunrise: deep midnight navy instead of black, panels with a faint gilded edge and a dawn glow at the top, parchment-cream words, storybook serif headings, and gold for what you can press. The search bar takes a gilded ring when you type in it.',
  url: 'https://open.spotify.com/',
  palette: dusk,
  compatNotes: "Checked signed in on the Spotify web player's home and a section page. Colours, type and corners, plus a pinch of gold pixie dust that glints and fades when you point at a card or Home (left out when your device asks for reduced motion): nothing is moved or hidden. Small text keeps Spotify's own font; headings use Sitka (part of Windows), or a close serif elsewhere.",
  css: (x) => `
${spotify(x, D, 1)}
/* headings in the storybook serif, a touch lighter and more open than Spotify's heavy sans titles */
#main-view h1,#main-view h2,#Desktop_LeftSidebar_Id h1,#Desktop_PanelContainer_Id h1,#Desktop_PanelContainer_Id h2{font-family:${DISPLAY}!important;font-weight:600!important;letter-spacing:.005em!important}
#main-view h2 a{font-family:inherit!important;font-weight:inherit!important}
/* Your Library: Spotify sets it at 16px, which reads small in a serif; a little larger, a heading of its own */
#Desktop_LeftSidebar_Id h1{font-size:20px!important;line-height:1.2!important;letter-spacing:.01em!important}
/* panels lifted off the midnight with a faint gilded edge; the main one with the first light of dawn along its top */
#main-view,#Desktop_LeftSidebar_Id>div,#Desktop_PanelContainer_Id{outline:1px solid ${hexa('#e9b949', 0.13)};outline-offset:-1px}
#main-view{background-image:radial-gradient(120% 340px at 50% -40px,${hexa('#f0a868', 0.13)},${hexa('#e9b949', 0.04)} 55%,transparent 80%)!important}
/* the band at the top of the home page: Spotify tints it from what's featured and darkens it with black; here a dawn sky instead,
   a peach-gold glow rising on the left, a lilac one on the right, a faint sprinkle of stars, fading into the panel's navy */
.main-view-container__scroll-node-child>main>div:first-child>div[style*="background-color"]:first-child{background:${x.svg('dawn-stars', dawnStars())} 0 0/480px 256px repeat-x,radial-gradient(55% 130% at 12% 0%,${hexa('#f0a868', 0.3)},transparent 70%),radial-gradient(50% 120% at 88% 0%,${hexa('#b48ce6', 0.24)},transparent 70%),linear-gradient(#2b3070,${D.paper})!important;background-color:${D.paper}!important}
/* the black box Spotify keeps around the player bar (a thin black seam above it): midnight like the rest */
div:has(>[data-testid="now-playing-bar"]){background-color:${D.page}!important}
/* search: a quiet gold hairline at rest, a gilded ring and a soft glow while you type */
[data-testid="search-input"]{border:1.5px solid transparent!important;background:linear-gradient(#232b5c,#232b5c) padding-box,linear-gradient(${hexa('#e9b949', 0.22)},${hexa('#e9b949', 0.22)}) border-box!important;box-shadow:none!important;transition:box-shadow .25s ease}
[data-testid="search-input"]:hover{background:linear-gradient(#283163,#283163) padding-box,linear-gradient(${hexa('#e9b949', 0.4)},${hexa('#e9b949', 0.4)}) border-box!important}
[data-testid="search-input"]:focus,[data-testid="search-input"]:focus-visible{outline:none!important;background:linear-gradient(#1a2048,#1a2048) padding-box,${GILT} border-box!important;box-shadow:0 0 0 3px ${hexa('#e9b949', 0.12)},0 0 26px ${hexa('#e9b949', 0.2)}!important}
form:has([data-testid="search-input"]:focus) svg{color:#f2cf72!important;fill:#f2cf72!important}
/* pixie dust: each time a card (or Home) is pointed at, tiny gold sparkles scattered around its picture glint in and quickly fade, right where they are (opacity only: no size change, no drift). Once per hover; nothing stays. */
@keyframes ww-dust{0%{opacity:0}30%{opacity:1}100%{opacity:0}}
/* four layers around the picture: its frame (relative, round for artists) and the box just inside it, two pseudo-elements each, all placed against the frame */
${[['pixie-ring', '[aria-labelledby*=":artist:"]', { edge: 42.4 }], ['pixie-top', ':not([aria-labelledby*=":artist:"])', { edge: 42.4, square: true }]].map(([name, kind, opts]) => dustLayers(x, name, [
  [`[data-encore-id="card"]${kind} div:has(>div>[data-testid="card-image"])::before`, `[data-encore-id="card"]${kind}:hover div:has(>div>[data-testid="card-image"])::before`, 0, 0.45],
  [`[data-encore-id="card"]${kind} div:has(>[data-testid="card-image"])::before`, `[data-encore-id="card"]${kind}:hover div:has(>[data-testid="card-image"])::before`, 0.12, 0.5],
  [`[data-encore-id="card"]${kind} div:has(>div>[data-testid="card-image"])::after`, `[data-encore-id="card"]${kind}:hover div:has(>div>[data-testid="card-image"])::after`, 0.24, 0.4],
  [`[data-encore-id="card"]${kind} div:has(>[data-testid="card-image"])::after`, `[data-encore-id="card"]${kind}:hover div:has(>[data-testid="card-image"])::after`, 0.06, 0.55],
], '-9%', opts)).join('\n')}
/* track rows: a faint warm wash when pointed at, lifted navy with a fine gold edge when chosen (Spotify's 30% white turned the row a flat grey-blue, its time hard to read) */
[data-testid="tracklist-row"]:hover{background-color:${hexa('#fff3d6', 0.07)}!important}
[role="row"][aria-selected="true"]>[data-testid="tracklist-row"],[role="row"][aria-selected="true"]>[data-testid="tracklist-row"]:hover{background-color:#2a3266!important;box-shadow:inset 0 0 0 1px ${hexa('#e9b949', 0.38)}!important}
/* "Skip to main content" (shows only for the keyboard): a gold label, not navy on navy */
a[class*="skip-link"] [class*="skip-link__text"]{background:#d9a13a!important;color:#141a3e!important}
/* scrollbars: a slim, softly see-through gold that brightens when pointed at (not the muddy olive) */
.os-scrollbar-handle{background:linear-gradient(180deg,#f2cf72,#c99530)!important;opacity:.3!important;border-radius:8px!important;transition:opacity .2s ease}
.os-scrollbar:hover .os-scrollbar-handle,.os-scrollbar-handle.active{opacity:.7!important}
[data-testid="home-button"]::before,[data-testid="home-button"]::after{content:"";position:absolute;right:-4px;top:-2px;width:20px;height:16px;background-position:center;background-size:contain;background-repeat:no-repeat;opacity:0;pointer-events:none}
[data-testid="home-button"]::before{background-image:${x.svg('pixie-dust-0', pixieDust({ group: 0, groups: 2 }))}}
[data-testid="home-button"]::after{background-image:${x.svg('pixie-dust-1', pixieDust({ group: 1, groups: 2 }))}}
[data-testid="home-button"]:hover::before{animation:ww-dust .45s ease-out 1 both}
[data-testid="home-button"]:hover::after{animation:ww-dust .45s ease-out .15s 1 both}
@media (prefers-reduced-motion:reduce){[data-testid="home-button"]:hover::before,[data-testid="home-button"]:hover::after{animation:none}}
/* Home: the house turns gold when pointed at */
[data-testid="home-button"] svg{transition:color .2s ease,fill .2s ease}
[data-testid="home-button"]:hover svg{color:#f2cf72!important;fill:#f2cf72!important}
[data-testid="search-input"]::placeholder{color:${hexa('#fff3d6', 0.55)}!important}
/* gold you can press: gilt, with midnight words */
[data-testid="upgrade-button"]>span{background:${GILT}!important;color:#241c3a!important}
[data-testid="upgrade-button"]:hover>span{filter:brightness(1.06)}
/* play and pause: rich gold with a gentle gradient inside (not the pale cream or flat yellow Spotify's colours turn into), midnight icon; no ring, halo or shadow around it */
:is([data-testid="play-button"],[data-testid="control-button-playpause"])>[class*="button-primary__inner"]{background:linear-gradient(160deg,#f3cd6a,#d9a13a 58%,#c08a2b)!important;color:#141a3e!important;box-shadow:none!important}
:is([data-testid="play-button"],[data-testid="control-button-playpause"]):hover>[class*="button-primary__inner"]{background:linear-gradient(160deg,#f7d77c,#e2ad45 58%,#c9932f)!important}
[data-testid="play-button"]>span,[data-testid="control-button-playpause"]{box-shadow:none!important}
/* the big play button on a playlist, album or artist: pixie dust around its top when pointed at */
${dustLayers(x, 'pixie-halo', [
  [':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]::after', ':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]:hover::after', 0, 0.45],
  [':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]>[class*="button-primary__inner"]::before', ':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]:hover>[class*="button-primary__inner"]::before', 0.14, 0.5],
  [':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]>[class*="button-primary__inner"]::after', ':is([data-testid="action-bar-row"],[data-testid="action-bar"]) [data-testid="play-button"]:hover>[class*="button-primary__inner"]::after', 0.26, 0.4],
], '-18px', {}, pixieCloud)}
/* the song's time line and the volume line: the gold gradient fitted to the filled part (Spotify slides a full-width strip; sizing the gradient by its own --progress-bar-transform keeps the whole dark-to-light sweep in view) */
[data-testid="progress-bar-background"]>div>div:nth-child(2)>div{background:linear-gradient(90deg,#b8862c,#e9b949 55%,#f8e19a) right/var(--progress-bar-transform,100%) 100% no-repeat!important}
[data-testid="progress-bar-background"]>div>div:nth-child(1)>div{background:linear-gradient(90deg,#b8862c,#e9b949 55%,#f8e19a) right/var(--hover-bar-transform,100%) 100% no-repeat!important}
/* cards: no frame on every picture, a soft shadow instead; a warm wash and a gilded edge when pointed at */
[data-testid="card-image"]{box-shadow:0 8px 22px ${hexa('#05071a', 0.45)}!important}
[data-testid="component-shelf"] [data-encore-id="card"]:hover,[data-encore-id="card"]:hover{background:${hexa('#fff3d6', 0.05)}!important;box-shadow:inset 0 0 0 1px ${hexa('#e9b949', 0.2)}}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Themed
const calendarThemed = {
  site: 'calendar',
  intensity: 'themed',
  title: 'Storybook Sunrise for Google Calendar · Themed',
  description: 'Your month as a page from a storybook: the calendar set on a gilt-edged card on parchment, days headed in a book serif, a sunrise glow and a cloud-strewn sky behind it, flourished corners, and a hot air balloon resting by your calendars.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: "Checked signed in on the month, week and year views, the Create menu and the event editor, with Calendar's dark mode on (its light mode uses the same colours but was not looked at). The balloon, clouds and flourishes never take a click; nothing is animated, and your own event colours are kept.",
  css: (x) => `
${calendar(x, { ...T, font: undefined }, 2, { pageBg: `${x.svg('clouds', clouds())} 40px 70px/1100px auto no-repeat fixed,radial-gradient(900px 420px at 50% 108%,${hexa('#ffd98a', 0.75)},transparent 70%) fixed,linear-gradient(#dfe6f4,#f7ead2 38%,${PAGE}) fixed` })}
/* the month on one gilt-edged card: a single gold border all round and a soft shadow, held 10px off the header and the window foot (Google keeps 16px of its own below, hence bottom -6px), off the
   panel's edges (flush, the header's line fused with its top and the panel clipped a second ring at the top and sides only) */
[role="main"]{border:1.5px solid ${GOLD}!important;box-shadow:0 10px 26px ${hexa('#2b2540', 0.14)},0 2px 6px ${hexa('#2b2540', 0.06)}!important;top:10px!important;bottom:-6px!important;left:4px!important;right:8px!important}
[role="main"]::before,[role="main"]::after{content:"";position:absolute;bottom:2px;width:64px;height:64px;background:${x.svg('flourish', sprite('storybook', 'flourish'))} center/contain no-repeat;pointer-events:none;z-index:5;opacity:.9}
[role="main"]::before{left:2px;transform:scaleY(-1)}
[role="main"]::after{right:2px;transform:scale(-1,-1)}
/* the book serif for headings only (weekday names, date numbers, the wordmark, the month); events and lists keep Google's clean sans */
[role="columnheader"],h2[data-datekey],header#gb [role="heading"],header#gb :is(.UyW9db,.XuJrye){font-family:${SERIF}!important}
[role="columnheader"]{color:${RUST}!important;font-variant:small-caps;text-transform:none!important;letter-spacing:.1em!important;font-weight:700}
/* the days a little larger to read: weekday names 11 -> 13px (a deeper rust), date numbers 12 -> 14px */
[role="columnheader"] .EeuFAf{font-size:13px!important;font-weight:700!important;color:#9a4430!important}
h2[data-datekey]{font-size:14px!important}
h2[data-datekey],[role="heading"]{font-weight:700!important}
header#gb :is(.UyW9db,.XuJrye){font-weight:600!important;letter-spacing:.01em}
/* the header: a gilt double rule along its foot, as under a storybook's running head: a fine gold line brightening toward the middle
   and fading out at both ends, a fainter hairline just under it. Held clear of the card (which sits 10px lower). */
header#gb{border-bottom:0!important;box-shadow:none!important;background:linear-gradient(${hexa(PAPER, 0.92)},${hexa(PAPER, 0.75)})!important}
/* the rule runs unbroken along the bar's foot (its 2px line centred on the edge, the hairline just under it), and a gilt crest
   stands on it in the middle, rising into the cream bar. Box: 14px above the foot to 5px below; the sun drawn at 56 x 14. */
header#gb::after{content:"";position:absolute;left:0;right:0;bottom:-5px;height:19px;background:${x.svg('crest', crest())} center 0/56px 14px no-repeat,linear-gradient(90deg,transparent 1%,#d9a441 18%,#f0c860 50%,#d9a441 82%,transparent 99%) 0 13px/100% 2px no-repeat,linear-gradient(90deg,transparent 6%,${hexa(GOLD, 0.55)} 26%,${hexa(GOLD, 0.7)} 50%,${hexa(GOLD, 0.55)} 74%,transparent 94%) 0 17px/100% 1px no-repeat;pointer-events:none;z-index:3}
#drawerMiniMonthNavigator{background:${hexa(PAPER, 0.8)};border:1px solid ${T.line};border-radius:10px}
/* the balloon, resting by your calendars near the foot of the side panel: a little see-through, behind the panel's words and buttons
   (drawn from <body>, not the header: the header is its own layer at z 986, which lifted it over the whole panel) */
body::before{content:"";position:fixed;left:204px;top:calc(100vh - 82px);width:42px;height:60px;opacity:.7;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;pointer-events:none;z-index:-1}
/* events: no edges of their own (no line under each, no box) */
[data-eventchip]{box-shadow:none!important;border-color:transparent!important}
/* Search for people: a soft rounded field like the mini month above it, not a flat tan block */
[jsname="TZVvfc"] [role="search"] :is([jsname="KBzNL"],[jsname="vhZMvf"]){background:${hexa(PAPER, 0.75)}!important;border-radius:10px!important;box-shadow:inset 0 0 0 1px ${T.line}!important}
/* Upgrade: just a gold outline like Today (it should not call for attention); the chosen view a soft gold, not flat butter */
header#gb button[aria-label="Upgrade"]{background:transparent!important;color:${INK}!important;box-shadow:inset 0 0 0 1px #b8913f!important}
header#gb button[aria-label="Upgrade"]:hover{background:${hexa(GOLD, 0.1)}!important}
/* outlined buttons and fields (Today, Month, the toggle) edged in a deep gold, not grey; deep enough to stay a clear edge (about 3:1 on the parchment) */
body{--gm3-sys-color-outline:#b8913f!important}
/* (the Calendar / Tasks toggle marks the chosen one only by Google's class: aOXrUc chosen, rzhZMe not) */
header#gb button[aria-label^="Switch to"].aOXrUc{background:linear-gradient(160deg,#f8e7bb,#ecd08a)!important;color:${INK}!important}
/* Create: a parchment tile with a fine gold edge and a warm shadow (not Google's white tile and grey shadow), and a pinch of pixie dust when pointed at */
div:has(>[jsname="vTZnL"]){background:${PAPER}!important;box-shadow:0 0 0 1px ${T.lineDeep},0 4px 12px ${hexa('#2b2540', 0.1)}!important}
div:has(>[jsname="vTZnL"])::before,div:has(>[jsname="vTZnL"])::after{content:"";position:absolute;right:-6px;top:-8px;width:26px;height:20px;background-position:center;background-size:contain;background-repeat:no-repeat;opacity:0;pointer-events:none;z-index:2}
div:has(>[jsname="vTZnL"])::before{background-image:${x.svg('pixie-dust-0', pixieDust({ group: 0, groups: 2 }))}}
div:has(>[jsname="vTZnL"])::after{background-image:${x.svg('pixie-dust-1', pixieDust({ group: 1, groups: 2 }))}}
@keyframes ww-dust{0%{opacity:0}30%{opacity:1}100%{opacity:0}}
div:has(>[jsname="vTZnL"]:hover)::before{animation:ww-dust .45s ease-out 1 both}
div:has(>[jsname="vTZnL"]:hover)::after{animation:ww-dust .45s ease-out .15s 1 both}
@media (prefers-reduced-motion:reduce){div:has(>[jsname="vTZnL"]:hover)::before,div:has(>[jsname="vTZnL"]:hover)::after{animation:none}}
/* Today: a subtle cloud of glitter over its top when pointed at, two layers glinting at slightly different moments */
header#gb button[aria-label^="Today"]::before,header#gb button[aria-label^="Today"]::after{content:"";position:absolute;inset:-14px;background-position:center;background-size:100% 100%;background-repeat:no-repeat;opacity:0;pointer-events:none;z-index:2}
header#gb button[aria-label^="Today"]::before{background-image:${x.svg('glitter-cloud-0', glitterCloud({ group: 0, groups: 2 }))}}
header#gb button[aria-label^="Today"]::after{background-image:${x.svg('glitter-cloud-1', glitterCloud({ group: 1, groups: 2 }))}}
/* the side panel's scrollbar: slim, a soft see-through gold (it was a wide orange bar), no track or arrow buttons */
[jsname="TZVvfc"]::-webkit-scrollbar{width:6px!important}
[jsname="TZVvfc"]::-webkit-scrollbar-track{background:transparent!important;box-shadow:none!important;border:0!important}
[jsname="TZVvfc"]::-webkit-scrollbar-thumb{background:${hexa('#d9a441', 0.42)}!important;border:0!important;border-radius:6px!important;box-shadow:none!important}
[jsname="TZVvfc"]::-webkit-scrollbar-thumb:hover{background:${hexa('#c9952f', 0.65)}!important}
[jsname="TZVvfc"]::-webkit-scrollbar-button{display:none!important;height:0!important}
/* and Today itself golden to the touch: a soft gold fill when pointed at, a deeper one when pressed */
header#gb button[aria-label^="Today"]{transition:background .2s ease,box-shadow .2s ease}
header#gb button[aria-label^="Today"]:hover{background:linear-gradient(160deg,#fbeec6,#f0d48e)!important;box-shadow:0 2px 8px ${hexa(GOLD, 0.25)}!important}
header#gb button[aria-label^="Today"]:active{background:linear-gradient(160deg,#f3d98f,#e3b85a)!important}
header#gb button[aria-label^="Today"]:hover::before{animation:ww-dust .6s ease-out 1 both}
header#gb button[aria-label^="Today"]:hover::after{animation:ww-dust .6s ease-out .16s 1 both}
@media (prefers-reduced-motion:reduce){header#gb button[aria-label^="Today"]:hover::before,header#gb button[aria-label^="Today"]:hover::after{animation:none}}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Bold
const robloxBold = {
  site: 'roblox',
  intensity: 'bold',
  title: 'Storybook Sunrise for Roblox · Bold',
  description: 'Roblox as a page from a fairytale: mountains and a castle at sunrise behind the games, a navy cover-board header with gold trim, every game framed like a book plate, clouds drifting and a hot air balloon afloat.',
  url: 'https://www.roblox.com/charts',
  compatNotes: "Checked signed out on Roblox's Charts, a game's page, Marketplace and search results, in Roblox's light and dark modes. The balloon and the clouds never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${roblox(x, T, 3, { scene: `#fbe9c8 ${x.pic('sunrise')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
.rbx-body::before{content:"";position:fixed;left:0;top:70px;width:2800px;height:300px;background:${x.svg('clouds', clouds())} 0 0/1400px 300px repeat-x;animation:ww-clouds 140s linear infinite;z-index:0}
/* the balloon rests in the sky behind the pages (never over a button or a "See All"); still, by the owner's choice: bobbing kept
   Chrome redrawing every frame while idle (about 220 ms of work per 3 s on its own) */
.rbx-body::after{content:"";position:fixed;right:22px;bottom:18px;width:60px;height:86px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;pointer-events:none;z-index:0}
.rbx-body #wrap{position:relative;z-index:1}
.rbx-body .content{background-color:${hexa(PAGE, 0.3)}!important}
/* chunky storybook blocks: solid paper, one gold edge and a thick gold foot, like a toy block. Every page area is one of these, so
   where a section starts and ends is always clear; the sunrise shows only in the gaps between them. */
.rbx-body .games-list-container,.rbx-body [data-sdui-feed-index]>div>div,.rbx-body .content:has(>#game-detail-page),.rbx-body .content:has(>#item-details-container),.rbx-body .catalog-revamp,.rbx-body .game-search-feed-container{background:${PAPER}!important;border:2px solid ${T.line};border-radius:16px;box-shadow:0 5px 0 ${T.lineDeep},0 12px 24px ${hexa('#2b2540', 0.12)}}
.rbx-body .games-list-container{margin-bottom:22px;padding-bottom:10px}
/* (signed in, a section is [data-sdui-feed-index]>div>div, its title and its carousel: the same block, with room inside) */
.rbx-body [data-sdui-feed-index]>div>div{margin-bottom:22px;padding:10px 12px 10px;box-sizing:border-box}
/* the Charts filters (Computer, United States): the near-black menu buttons of Roblox, harsh on the cream: storybook navy */
.rbx-body button.foundation-web-button[aria-haspopup]{background:${NAVY}!important;color:#fff3d6!important}
.rbx-body button.foundation-web-button[aria-haspopup] *{color:#fff3d6!important}
.rbx-body button.foundation-web-button[aria-haspopup]:hover{background:#3a467a!important}
.rbx-body .game-search-feed-container{padding-top:6px;padding-bottom:10px}
.rbx-body .content:has(>:is(#game-detail-page,#item-details-container)){margin-top:16px;margin-bottom:24px}
.rbx-body .game-sort-header-container,.rbx-body .games-filter-changer{background-color:transparent!important}
.rbx-body .catalog-header{background:${PAPER}!important;border-radius:16px 16px 0 0;border-bottom:2px solid ${T.line}}
.rbx-body .catalog-header .search-bars{background:transparent!important}
/* the page's title (Charts) on a plaque of its own */
.rbx-body .games-list-header{background:${PAPER}!important;border:2px solid ${T.line};border-radius:14px;box-shadow:0 4px 0 ${T.lineDeep};width:fit-content;padding:4px 24px 6px;margin-bottom:14px}
/* game cards as blocks: sized inside their slot (the kit's padding made them wider than the slot, so neighbours overlapped), the picture fitted inside */
.rbx-body .game-card-container{box-sizing:border-box!important;width:100%!important;background:${PAPER}!important;border:2px solid ${hexa(GOLD, 0.75)}!important;border-radius:12px!important;box-shadow:0 4px 0 ${T.lineDeep}!important;position:relative;transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease}
.rbx-body .game-card-container :is(.featured-game-icon-container,.game-card-thumb-container,.game-card-link,.thumbnail-2d-container,.game-card-thumb){width:100%!important;max-width:100%!important;box-sizing:border-box;height:auto!important}
/* pictures keep one shape per kind (wide on search and events, square on Charts) so every row of cards is even */
.rbx-body .game-card-container .featured-game-icon-container{aspect-ratio:16/9}
.rbx-body .game-card-container .game-card-thumb-container{aspect-ratio:1}
.rbx-body .game-card-container :is(.featured-game-icon-container,.game-card-thumb-container) :is(.thumbnail-2d-container,img){width:100%!important;height:100%!important;object-fit:cover}
.rbx-body .game-card-container .info-container{width:auto!important;max-width:100%;box-sizing:border-box;background:transparent!important}
.rbx-body .game-card-container:hover{transform:translateY(-4px);z-index:3;border-color:${RUST}!important;box-shadow:0 8px 0 ${hexa(RUST, 0.55)},0 14px 22px ${hexa('#2b2540', 0.18)}!important}
/* Marketplace items: the picture as a small block of its own */
.rbx-body .item-card-thumb-container{background:${T.soft}!important;border:2px solid ${T.line}!important;border-radius:12px!important;box-shadow:0 4px 0 ${T.lineDeep};overflow:hidden;transition:transform .2s ease,border-color .2s ease,box-shadow .2s ease}
.rbx-body .item-card-container:hover .item-card-thumb-container{transform:translateY(-4px);border-color:${RUST}!important;box-shadow:0 8px 0 ${hexa(RUST, 0.55)}}
/* See All as a little block button */
.rbx-body .container-header .btn-more,.rbx-body .container-header a.see-all-link-icon{background:${PAPER}!important;border:2px solid ${T.line}!important;border-radius:10px!important;box-shadow:0 3px 0 ${T.lineDeep};padding:2px 30px 2px 10px!important;transition:transform .15s ease,box-shadow .15s ease}
.rbx-body .container-header .btn-more:hover,.rbx-body .container-header a.see-all-link-icon:hover{transform:translateY(-2px);box-shadow:0 5px 0 ${T.lineDeep};text-decoration:none!important}
.rbx-body .container-header .see-all-link-icon::after{right:8px!important}
/* carousel arrows: a plain pale gold circle, no strip, outline, foot or lift; behind it a long, gentle fade of the panel's paper
   (stepped 10/25/44/65/85%, solid right behind the button) so the cut-off card softens out. Roblox's spacer beside the arrow
   poked past the panel's edge as a pale sliver: cleared. */
.rbx-body .scroller,.rbx-body .scroller.prev,.rbx-body .scroller.next,.rbx-body .scroller .spacer{background:transparent!important;border:0!important;box-shadow:none!important}
.rbx-body .scroller::before{content:"";position:absolute;top:0;bottom:0;width:120px;pointer-events:none}
${[['next', 'right', 90], ['prev', 'left', 270]].map(([side, edge, deg]) => `.rbx-body .scroller.${side}::before{${edge}:0;background:linear-gradient(${deg}deg,${hexa(PAPER, 0)},${hexa(PAPER, 0.1)} 25%,${hexa(PAPER, 0.25)} 45%,${hexa(PAPER, 0.44)} 62%,${hexa(PAPER, 0.65)} 76%,${hexa(PAPER, 0.85)} 86%,${PAPER} 92%)}`).join('\n')}
.rbx-body .scroller.disabled::before{display:none}
.rbx-body .scroller [class*="icon-games-carousel-"]{background-color:#f3e2b3!important;border-radius:50%!important;box-shadow:0 0 0 5px #f3e2b3!important;transition:background-color .2s ease,box-shadow .2s ease}
.rbx-body .scroller:hover [class*="icon-games-carousel-"]{background-color:#ecd28f!important;box-shadow:0 0 0 5px #ecd28f!important}
/* buttons you press (Join Event, Buy, Buy Robux, Sign Up, the filters): a deeper rust so the cream words stay clear, deepening (never paling) on hover */
.rbx-body [class*="btn-growth"],.rbx-header #sign-up-button{background:#a8462f!important;border-color:#a8462f!important;color:${T.accentInk}!important}
.rbx-body [class*="btn-growth"]:hover,.rbx-header #sign-up-button:hover,.rbx-body .btn-primary-md:hover{background:#923b27!important;border-color:#923b27!important;opacity:1!important}
/* a button that can't be pressed yet (the price menu's Apply): plainly greyed, its word still readable */
.rbx-body .apply-button:disabled,.rbx-body .apply-button[disabled]{background:${T.soft}!important;border-color:${T.line}!important;color:${T.muted}!important;box-shadow:none!important;opacity:1!important}
/* small grey labels Roblox writes in a pale grey: the theme's muted ink */
.rbx-body .text-pastname,.rbx-body .navbar-list-option-suffix{color:${T.muted}!important;opacity:1!important}
/* "Notify Me" (follow an event) stays the cover's navy, so it reads as the quieter choice beside Join Event */
.rbx-body .event-follow-button{background:${NAVY}!important;border-color:${NAVY}!important;color:#fff3d6!important}
.rbx-body .event-follow-button:hover{background:#1f2748!important;border-color:#1f2748!important}
@media (prefers-reduced-motion:reduce){.rbx-body .game-card-container:hover,.rbx-body .item-card-container:hover .item-card-thumb-container{transform:none}}
.rbx-body h1,.rbx-body .container-header h2,.rbx-body .font-header-1{letter-spacing:.01em;font-weight:700!important}
.rbx-body .container-header{background:${x.svg('ornament', ornament())} left bottom/120px 12px no-repeat;padding-bottom:12px}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Ultra
/**
 * Made in the extension on 2026-12-19 with "Adapt to this site" from the Calendar theme, on a new Google Docs document, and
 * three short follow-ups (its pictures are the Calendar theme's own drawings). Its stylesheet lives beside this file as the
 * extension saved it; DOCS_POLISH (_storybook-docs-polish.mjs) finishes the states and pages it never saw.
 */
const docsThemed = {
  site: 'docs',
  intensity: 'themed',
  title: 'Storybook Sunrise for Google Docs · Themed',
  description: 'Your document as a page from a storybook: warm parchment around a cream page with gilt flourishes at its corners, a sunrise sky with drifting clouds and a hot air balloon over the title bar, the menus and toolbar in parchment and gold, and headings in a book serif.',
  url: 'https://docs.google.com/document/u/0/',
  compatNotes: 'Made in the Web Whimsy extension on a Google Docs document and finished by hand on its menus, toolbar lists, comments, the Share dialog and the Docs home page, signed in. What you type keeps its own colours and fonts: the theme dresses the page around your writing, not the writing itself.',
  css: () => fs.readFileSync(path.join(import.meta.dirname, 'storybook-docs-themed.css'), 'utf8') + DOCS_POLISH,
};

const twitchUltra = {
  site: 'twitch',
  intensity: 'ultra',
  title: 'Storybook Sunrise for Twitch · Ultra',
  description: 'Twitch bound as a storybook: a kingdom at sunrise behind the streams, a navy and gold cover-board for the top bar, every stream a gilt-framed plate, clouds on the move, and hot air balloons afloat in the sky as you scroll.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel, videos, about and search pages and the account menu, in Twitch's dark and light modes. The balloons and clouds never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${twitch(x, T, 3, { scene: `#fbe9c8 ${x.pic('sunrise')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
body::before{content:"";position:fixed;left:0;top:60px;width:2800px;height:300px;background:${x.svg('clouds', clouds())} 0 0/1400px 300px repeat-x;animation:ww-clouds 150s linear infinite;z-index:0}
/* balloons in the page's own sky: they scroll with the page (not pinned to the window) and more come by further down. Small, at
   the page's edges and in front of the cards (behind them they could not be seen); they never take a click */
.common-centered-column,.common-centered-column>section{position:relative}
.common-centered-column>section::before{content:"";position:absolute;right:6px;top:392px;width:54px;height:78px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;animation:ww-float 8s ease-in-out infinite;pointer-events:none;z-index:3}
.common-centered-column>section::after{content:"";position:absolute;left:2px;top:1240px;width:42px;height:60px;background:${x.svg('balloon-blue', sprite('storybook', 'balloon2'))} center/contain no-repeat;animation:ww-float 9.5s ease-in-out infinite;pointer-events:none;z-index:3}
.common-centered-column::before{content:"";position:absolute;right:2px;top:2150px;width:44px;height:64px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;animation:ww-float 8.8s ease-in-out infinite;pointer-events:none;z-index:3}
.common-centered-column::after{content:"";position:absolute;left:0;top:3250px;width:46px;height:66px;background:${x.svg('balloon-blue', sprite('storybook', 'balloon2'))} center/contain no-repeat;animation:ww-float 10s ease-in-out infinite;pointer-events:none;z-index:3}
#root{position:relative;z-index:1}
.top-nav__menu{border-bottom:2px solid ${GOLD};box-shadow:0 3px 0 ${NAVY},0 5px 0 ${hexa(GOLD, 0.6)},0 10px 22px ${hexa('#2b2540', 0.3)}!important}
.side-nav{background:linear-gradient(${hexa(PAPER, 0.95)},${hexa('#f6e7c2', 0.95)})!important;border-right:2px solid ${GOLD}!important}
.tw-tower article,.tw-tower .game-card,.preview-card-carousel__body article{${frame};border-color:transparent!important}
.tw-tower article:hover,.tw-tower .game-card:hover{box-shadow:0 0 0 3px ${PAPER},0 0 0 4.5px ${RUST},0 16px 28px ${hexa('#2b2540', 0.26)}}
h1,h2,.tw-title{font-weight:700!important;letter-spacing:.01em}
h1::first-letter{color:${RUST};font-size:1.3em}
/* (no ornament under the tabs: with the chosen tab's own underline it read as a double border, owner 2026-12-15) */
.tw-tag{border:1px solid ${hexa(GOLD, 0.7)};background:${PAPER}!important;font-variant:small-caps;letter-spacing:.03em}
.directory-header__filters{border:1.5px solid ${GOLD}!important}
/* a category's header: a plate like the rest (it was a flat, square-cornered wash) */
.directory-header-new__banner-cover{border:1.5px solid ${GOLD};border-radius:${T.r.card}px;overflow:hidden;background:${hexa(PAPER, 0.9)}!important}
/* category cards in a row are one height: a card with no tags keeps the room its tag row would take */
.tw-tower .game-card:not(:has(.tw-tag)){padding-bottom:37px!important}
/* ...and its tags stay on one line (a second line of tags made that card taller than its row) */
.tw-tower :is(.game-card,article) div:has(>div>.tw-tag){display:block;white-space:nowrap;overflow:hidden;max-width:100%}
/* the search suggestions sit in the header, so they took its navy cover colours with dark names on top (unreadable): paper and ink */
.top-nav .search-tray,.top-nav .search-tray *{--color-background-base:${PAPER}!important;--color-background-alt:${PAPER}!important;--color-text-base:${INK}!important;--color-text-alt:${INK}!important;--color-text-alt-2:#4a5278!important}
.top-nav .search-tray{background:${PAPER}!important;color:${INK}!important;border:1.5px solid ${GOLD};box-shadow:0 10px 22px ${hexa('#2b2540', 0.2)}!important}
.top-nav .search-tray :is(p,span,strong,a,div){color:${INK}!important}
.top-nav .search-tray a:hover,.top-nav .search-tray [role="option"]:hover{background:${T.hover}!important}
/* pop-ups (menus, the side list's hover card): one gold edge. Only Twitch's pop-up layer, never the sign-in window's backdrop */
.tw-dialog-layer [role="dialog"]>div,[class*="Attached"][role="dialog"]>div{border:1.5px solid ${GOLD};background-color:${PAPER}!important}
[role="dialog"]>.tw-balloon>div,[role="dialog"]>div>[role="listbox"]{border:0!important;box-shadow:none!important}
.tw-image-avatar,.tw-avatar{box-shadow:0 0 0 2px ${PAPER},0 0 0 3.5px ${GOLD}}
`,
};

export default {
  slug: 'storybook-sunrise',
  name: 'Storybook Sunrise',
  tags: ['storybook', 'fairytale', 'sunrise', 'gold', 'serif'],
  palette,
  pictures: {
    /** The kingdom at sunrise under a parchment veil, so a page stays readable on it. */
    sunrise: (sharp) => scenePng(sharp, 'storybook', { width: 1920, wash: { color: PAGE, stops: [[0, 0.62], [0.5, 0.5], [1, 0.25]] } }),
  },
  drawings: { ornament, sparkles, clouds },
  themes: [spotifySubtle, calendarThemed, robloxBold, twitchUltra, docsThemed],
};
export { T, D, KEYFRAMES, SERIF, ornament, sparkles, clouds, frame, cover, dusk, INK, PAGE, PAPER, GOLD, NAVY, RUST, PEACH, DUSTY };
