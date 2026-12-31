// Matcha Latte: a calm café of iced matcha, whisks and tea leaves. Matcha green, oat milk, latte and espresso.
import { scenePng, svgDoc } from '../art.mjs';
import { at } from '../art2.mjs';
import { bowlWhisk, icedMatcha, leafDrift, matchaBowlBody, matchaScene, MATCHA_DEFS, teaLeafBody, teaLeaves, whiskBody } from '../art3.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { spotify } from '../kits/spotify.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';

const INK = '#2f3526';
const PAGE = '#f8f4ea';
const PAPER = '#fffdf7';
const MATCHA = '#6f9447';
const OAT = '#efe6d4';

const palette = { dark: false, accent: MATCHA, link: '#4f7a2f', ramp: [[0, INK], [0.35, '#4e5545'], [0.5, '#737a66'], [0.75, '#cfd3bb'], [0.87, '#e5e4d2'], [0.93, '#efeadd'], [0.965, '#f4efe3'], [1, PAGE]] };
const night = { dark: true, accent: '#a9c784', link: '#cfe0a8', ramp: [[0, '#f1ede0'], [0.25, '#d9d6c6'], [0.45, '#a9aa98'], [0.75, '#4b5644'], [0.87, '#364034'], [0.93, '#2b3429'], [0.965, '#242c22'], [0.985, '#1d241c'], [1, '#171d16']] };
const FONT = `"Avenir Next","Segoe UI Variable Text","Segoe UI","Helvetica Neue",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#e6dfcd', lineDeep: '#d8cfb8', hover: '#f1ecdf', active: '#e4ead4', muted: '#6b6f5d',
  accent: MATCHA, accentHover: '#80a656', accentDeep: '#4f7a2f', accentInk: '#ffffff', soft: '#f2eee2', softHover: '#e9e4d3', shade: '#2f3526', link: '#4f7a2f',
  chipOn: INK, chipOnInk: '#f8f4ea', scroll: '#b9c79c', tooltip: INK, tooltipInk: '#f8f4ea',
  font: FONT, r: { card: 18, chip: 18, btn: 18, thumb: 14, menu: 16 },
  progress: `linear-gradient(90deg,${MATCHA},#c8a27c)`,
  header: { palette: { accent: '#4f7a2f', link: '#3f6a20', ramp: [[0, INK], [0.35, '#4a5040'], [0.5, '#6c725e'], [0.75, '#d6ccb6'], [0.87, '#e2d9c5'], [0.93, '#e8dfcc'], [0.965, '#ebe3d0'], [1, OAT]] }, bg: OAT, ink: INK, edge: '#ddd2bb', search: '#fffdf7', searchInk: INK, searchLine: '#e2d8c3', searchBtn: '#f4eee1', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const N = {
  ink: '#f1ede0', page: '#171d16', paper: '#202a1f', line: '#36423a', lineDeep: '#0c100b', hover: '#2a3428', active: '#334031',
  accent: '#a9c784', accentHover: '#bdd69c', accentDeep: '#7fa05a', accentInk: '#1a2116', soft: '#273125', softHover: '#2f3a2c', shade: '#050704',
  scroll: '#6f8a58', tooltip: '#a9c784', tooltipInk: '#1a2116', menu: '#273125',
  font: FONT, r: { card: 16, chip: 18, btn: 18, thumb: 10, menu: 14 },
  progress: 'linear-gradient(90deg,#a9c784,#e9dcc6)', mainGlow: `linear-gradient(${hexa('#a9c784', 0.14)},transparent 320px)`,
  header: { bg: 'linear-gradient(90deg,#1b2219,#243022 50%,#1b2219)' },
};
const KEYFRAMES = `
@keyframes ww-fall{from{transform:translate3d(0,-760px,0) rotate(0)}to{transform:translate3d(-60px,0,0) rotate(0)}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-7px) rotate(2deg)}}
@keyframes ww-whisk{0%,100%{transform:rotate(-10deg)}50%{transform:rotate(14deg)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
const whisk = () => svgDoc(40, 80, at(20, 60, 1, whiskBody()));
const bowl = () => svgDoc(70, 40, at(35, 14, 1, matchaBowlBody()));

// ---------------------------------------------------------------------------------------------- Google Calendar, Subtle
const calendarSubtle = {
  site: 'calendar',
  intensity: 'subtle',
  title: 'Matcha Latte for Google Calendar · Subtle',
  description: 'A calm, clean calendar: oat milk and soft cream instead of white, matcha green for today and for what you can press, gentle corners, a clean modern typeface and two little tea leaves beside the month.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view, with Calendar’s dark mode on. Colours and shapes only: nothing is moved, hidden or animated, and your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 1)}
header#gb{border-bottom:1.5px solid ${T.line}}
header#gb::after{content:"";position:fixed;left:630px;top:14px;width:34px;height:30px;background:${x.svg('leaves', teaLeaves())} center/contain no-repeat;pointer-events:none}
@media (max-width:1100px){header#gb::after{display:none}}
body:has(input[aria-label="Title"]) header#gb::after{display:none}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Themed
const spotifyThemed = {
  site: 'spotify',
  intensity: 'themed',
  title: 'Matcha Latte for Spotify · Themed',
  description: 'Spotify after hours at the matcha bar: deep tea-green panels, oat-cream words, soft matcha buttons, a café-glow along the top bar, and an iced matcha sitting beside your library.',
  url: 'https://open.spotify.com/',
  palette: night,
  compatNotes: 'Checked signed out on the Spotify web player’s home, search and album pages. The glass and leaves never take a click; nothing is animated.',
  css: (x) => `
${spotify(x, N, 2, { panelBg: `radial-gradient(900px 340px at 80% -10%,${hexa('#a9c784', 0.12)},transparent 70%)` })}
#global-nav-bar{border-bottom:1px solid ${hexa('#e9dcc6', 0.18)}}
#global-nav-bar::before{content:"";position:absolute;left:68px;top:12px;width:22px;height:40px;background:${x.svg('matcha', icedMatcha())} center/contain no-repeat;pointer-events:none;z-index:3}
[data-testid="card-image"]{box-shadow:0 0 0 1px ${hexa('#e9dcc6', 0.2)},0 6px 16px rgba(0,0,0,.4)!important}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Bold
const pinterestBold = {
  site: 'pinterest',
  intensity: 'bold',
  title: 'Matcha Latte for Pinterest · Bold',
  description: 'Pinterest at a sunny matcha café: soft sage shapes, an iced matcha and a whisk and bowl behind your pins, an oat-milk top bar, cream cards with gentle shadows, tea leaves drifting down and an iced matcha bobbing by your menu.',
  url: 'https://www.pinterest.com/search/pins/?q=matcha%20aesthetic',
  compatNotes: 'Checked signed in on Pinterest’s search results and a pin’s own page, in Pinterest’s light mode. The leaves and the glass never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${pinterest(x, { ...T, sideBg: OAT }, 3, { scene: `${PAGE} ${x.pic('cafe')} center/cover no-repeat fixed` })}
${KEYFRAMES}
[data-test-id="header-background"]{background:${hexa(OAT, 0.92)}!important}
[data-test-id="pin"]{border:1.5px solid ${T.line}!important}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('leaves', leafDrift())} 0 0/640px 760px repeat;animation:ww-fall 44s linear infinite;z-index:0}
#__PWS_ROOT__{position:relative;z-index:1}
#VerticalNavContent::after{${resident(`left:18px;top:calc(100vh - 190px);width:36px;height:70px;background:${x.svg('matcha', icedMatcha())} center/contain no-repeat;animation:ww-bob 4.6s ease-in-out infinite;z-index:700`)}}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Ultra
const twitchUltra = {
  site: 'twitch',
  intensity: 'ultra',
  title: 'Matcha Latte for Twitch · Ultra',
  description: 'Twitch as a cosy matcha café: sage shapes, an iced matcha, a bowl and a whisk behind the streams, an oat-milk top bar, cream stream cards with soft shadows, tea leaves drifting down, and a bamboo whisk busily whisking a bowl of matcha by your channels.',
  url: 'https://www.twitch.tv/directory/category/just-chatting',
  compatNotes: 'Checked signed out on Twitch category and channel pages, in Twitch’s dark and light modes. The whisk, bowl and leaves never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${twitch(x, { ...T, veil: 0.3 }, 3, { scene: `${PAGE} ${x.pic('cafe')} center/cover no-repeat fixed` })}
${KEYFRAMES}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('leaves', leafDrift())} 0 0/640px 760px repeat;animation:ww-fall 46s linear infinite;z-index:0}
#root{position:relative;z-index:1}
.side-nav{position:relative}
.side-nav::before{content:"";position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(${hexa(OAT, 0)},${OAT} 42%);pointer-events:none;z-index:2}
.side-nav::after{content:"";position:absolute;left:50%;bottom:12px;width:76px;height:44px;margin-left:-52px;background:${x.svg('bowl', bowl())} center bottom/contain no-repeat;pointer-events:none;z-index:3}
.side-nav .side-bar-contents{padding-bottom:100px}
.top-nav__menu{position:relative}
.top-nav__menu::before{${resident(`left:142px;top:calc(100vh - 112px);width:30px;height:62px;background:${x.svg('whisk', whisk())} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-whisk .7s ease-in-out infinite;z-index:1200`)}}
.tw-tower article,.tw-tower .game-card{box-shadow:0 8px 20px ${hexa('#2f3526', 0.1)}!important}
`,
};

export default {
  slug: 'matcha-latte',
  name: 'Matcha Latte',
  tags: ['matcha', 'cafe', 'minimal', 'green', 'cozy'],
  palette,
  pictures: {
    cafe: (sharp) => scenePng(sharp, null, { width: 1920, draw: () => matchaScene(false), wash: { color: PAGE, stops: [[0, 0.3], [0.5, 0.2], [1, 0.08]] } }),
  },
  drawings: { icedMatcha, bowlWhisk, teaLeaves, leafDrift, whisk, bowl },
  themes: [calendarSubtle, spotifyThemed, pinterestBold, twitchUltra],
};
void [teaLeafBody, MATCHA_DEFS, sideNavFade];
