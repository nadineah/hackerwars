// Cloud Nine: a pastel sky of smiling clouds, a rainbow, stars and heart balloons. Sky blue, cotton-candy pink and lilac.
import { scenePng, svgDoc } from '../art.mjs';
import { at, sparkleBody } from '../art2.mjs';
import { cloudDrift, cloudFace, cloudFaceBody, cloudScene, heartBalloon, rainbow, softStarBody, starfield } from '../art3.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { roblox } from '../kits/roblox.mjs';
import { youtube } from '../kits/youtube.mjs';

const INK = '#33396b';
const PAGE = '#f7f8ff';
const PAPER = '#ffffff';
const LILAC = '#8f7cf0';
const PINK = '#ff8fc0';
const SKY = '#cfe8ff';

const palette = { dark: false, accent: LILAC, link: '#5a63c9', ramp: [[0, INK], [0.35, '#545a8a'], [0.5, '#7a80aa'], [0.75, '#c3c9ef'], [0.87, '#dfe2fa'], [0.93, '#ebedfd'], [0.965, '#f2f3fe'], [1, PAGE]] };
const RAINBOW = 'linear-gradient(90deg,#ffb3c9,#ffd3a8,#fff1a8,#bfe8c8,#b8dcff,#d3c2ff)';
const FONT = `"Nunito","Quicksand","Varela Round","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#dfe2fa', lineDeep: '#c8cdf3', hover: '#eef0fe', active: '#e2e1fd', muted: '#62689a',
  accent: LILAC, accentHover: '#a596f5', accentDeep: '#6c58d8', accentInk: '#ffffff', soft: '#f0f1fe', softHover: '#e4e6fc', shade: '#2a2f5c', link: '#5a63c9',
  chipOn: PINK, chipOnInk: '#ffffff', scroll: '#b8c3f5', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 24, chip: 20, btn: 22, thumb: 18, menu: 18 },
  progress: RAINBOW,
  header: { palette: { accent: '#6c58d8', link: '#4a52b0', ramp: [[0, INK], [0.35, '#4b5288'], [0.5, '#6d74a8'], [0.75, '#b8c4f2'], [0.87, '#c6d2f8'], [0.93, '#cddaf9'], [0.965, '#d1defb'], [1, '#d6e2fc']] }, bg: `linear-gradient(90deg,${SKY},#e6dcff 55%,#ffdced)`, ink: INK, edge: '#c8cdf3', search: '#ffffff', searchInk: INK, searchLine: '#d6dcf8', searchBtn: '#eef0fe', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const KEYFRAMES = `
@keyframes ww-drift{from{transform:translate3d(0,0,0)}to{transform:translate3d(-1400px,0,0)}}
@keyframes ww-twinkle{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-12px) rotate(3deg)}}
@keyframes ww-float{0%{transform:translate(0,0) rotate(-4deg)}50%{transform:translate(18px,-52vh) rotate(4deg)}100%{transform:translate(-10px,-110vh) rotate(-4deg)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
const starPair = () => svgDoc(40, 28, at(12, 15, 0.9, softStarBody('#fff1a8')) + at(30, 9, 0.5, softStarBody('#ffd3e6')) + at(32, 22, 0.4, sparkleBody('#ffffff')));
const cloudPair = () => svgDoc(150, 60, at(44, 38, 0.7, cloudFaceBody(true)) + at(116, 44, 0.45, cloudFaceBody(false)));

// ---------------------------------------------------------------------------------------------- YouTube, Subtle
const youtubeSubtle = {
  site: 'youtube',
  intensity: 'subtle',
  title: 'Cloud Nine for YouTube · Subtle',
  description: 'YouTube on a soft spring sky: periwinkle and cloud-white instead of grey, lilac for what you can press, cotton-candy pink for what’s chosen, a pastel rainbow line under the header and one little smiling cloud by the logo.',
  url: 'https://www.youtube.com/results?search_query=pastel+aesthetic',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. Colours and shapes only: nothing is moved, hidden or animated. YouTube’s own video player is left as it is.',
  css: (x) => `
${youtube(x, T, 1)}
#masthead-container{border-bottom:2px solid transparent;border-image:${RAINBOW} 1}
ytd-topbar-logo-renderer{position:relative}
ytd-topbar-logo-renderer::after{content:"";position:absolute;left:100%;top:6px;width:38px;height:22px;background:${x.svg('cloud', cloudFace())} center/contain no-repeat;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Themed
const pinterestThemed = {
  site: 'pinterest',
  intensity: 'themed',
  title: 'Cloud Nine for Pinterest · Themed',
  description: 'Pinterest floating on cloud nine: a soft sky of pastel stars behind your pins, a rainbow ribbon under the top bar, puffy white pin cards, and a little rainbow resting by your menu.',
  url: 'https://www.pinterest.com/search/pins/?q=pastel%20clouds',
  compatNotes: 'Checked signed in on Pinterest’s search results, in Pinterest’s light mode. The rainbow and the stars never take a click; nothing is animated.',
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#eef4ff' }, 2, { pageBg: `${x.svg('stars', starfield())} 0 0/400px 400px fixed,linear-gradient(${SKY},#ebe4ff 50%,#ffe4f1) fixed` })}
[data-test-id="header-background"]{border-bottom:3px solid transparent!important;border-image:${RAINBOW} 1!important}
[data-test-id="pin"]{border-radius:26px!important;box-shadow:0 6px 18px ${hexa('#6c58d8', 0.12)}!important}
#VerticalNavContent::after{content:"";position:absolute;left:50%;bottom:64px;width:52px;height:27px;margin-left:-26px;background:${x.svg('rainbow', rainbow())} center/contain no-repeat;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Bold
const calendarBold = {
  site: 'calendar',
  intensity: 'bold',
  title: 'Cloud Nine for Google Calendar · Bold',
  description: 'Plan your days on cloud nine: a pastel sky with a rainbow, smiling clouds and heart balloons behind your calendar, a sky-gradient header, your month on a cloud-white card with clouds tucked in its corners, a heart balloon bobbing by your calendars and stars twinkling by the month.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view, with Calendar’s dark mode on (its light mode uses the same colours but was not looked at). The balloon, clouds and stars never take a click, and stop moving when your device asks for reduced motion. Your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 2, { pageBg: `linear-gradient(90deg,${hexa(PAGE, 0.88)} 0 250px,transparent 250px) fixed,#e6ecff ${x.pic('sky')} center/cover no-repeat fixed` })}
${KEYFRAMES}
header#gb{background:${T.header.bg}!important}
[role="main"]{box-shadow:0 0 0 5px #ffffff,0 0 0 8px #d3c2ff,0 18px 36px ${hexa('#2a2f5c', 0.16)}!important}
header#gb::before{${resident(`left:190px;top:calc(100vh - 132px);width:44px;height:72px;background:${x.svg('balloon', heartBalloon('#ffb3c9'))} center top/contain no-repeat;animation:ww-bob 5.2s ease-in-out infinite;z-index:4`)}}
header#gb::after{content:"";position:fixed;left:628px;top:16px;width:36px;height:26px;background:${x.svg('stars', starPair())} center/contain no-repeat;animation:ww-twinkle 3.2s ease-in-out infinite;pointer-events:none}
@media (max-width:1100px){header#gb::after{display:none}}
body:has(input[aria-label="Title"]) header#gb::before,body:has(input[aria-label="Title"]) header#gb::after{display:none}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Ultra
const robloxUltra = {
  site: 'roblox',
  intensity: 'ultra',
  title: 'Cloud Nine for Roblox · Ultra',
  description: 'Roblox high in a pastel sky: a rainbow, smiling clouds and heart balloons behind the games, a sky-gradient top bar, rainbow-rimmed game tiles, clouds drifting by, stars twinkling, heart balloons floating up and a sleepy cloud bobbing in the corner.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed out on Roblox’s Charts, a game’s page and Marketplace, in Roblox’s light and dark modes. The clouds, balloons and stars never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${roblox(x, { ...T, veil: 0.28 }, 3, { scene: `#e6ecff ${x.pic('sky')} center/cover no-repeat fixed` })}
${KEYFRAMES}
.rbx-body::before{content:"";position:fixed;left:0;top:90px;width:2800px;height:260px;background:${x.svg('clouds', cloudDrift())} 0 0/1400px 260px repeat-x;animation:ww-drift 150s linear infinite;z-index:0}
.rbx-body::after{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('stars', starfield())} 0 0/400px 400px;animation:ww-twinkle 4.6s ease-in-out infinite;z-index:0}
.rbx-body #wrap{position:relative;z-index:1}
.rbx-body .game-card-container{border:2.5px solid transparent!important;background:linear-gradient(${PAPER},${PAPER}) padding-box,${RAINBOW} border-box!important}
#header.rbx-header::before{${resident(`left:12vw;top:100vh;width:40px;height:66px;background:${x.svg('balloon', heartBalloon('#ffb3c9'))} center top/contain no-repeat;animation:ww-float 26s linear infinite;z-index:950`)}}
.rbx-header .navbar-header::before,.rbx-header .rbx-navbar-header::before{${resident(`left:80vw;top:100vh;width:36px;height:60px;background:${x.svg('balloon-lilac', heartBalloon('#d3c2ff'))} center top/contain no-repeat;animation:ww-float 32s linear -12s infinite;z-index:950`)}}
#header.rbx-header::after{${resident(`right:16px;top:calc(100vh - 74px);width:112px;height:60px;background:${x.svg('cloud', cloudFace())} center/contain no-repeat;animation:ww-bob 5s ease-in-out infinite;z-index:950`)}}
`,
};

export default {
  slug: 'cloud-nine',
  name: 'Cloud Nine',
  tags: ['clouds', 'rainbow', 'pastel', 'dreamy', 'sky'],
  palette,
  pictures: {
    sky: (sharp) => scenePng(sharp, null, { width: 1920, draw: cloudScene, wash: { color: PAGE, stops: [[0, 0.3], [0.5, 0.22], [1, 0.1]] } }),
  },
  drawings: { cloudFace, rainbow, heartBalloon, starfield, cloudDrift, starPair, cloudPair },
  themes: [youtubeSubtle, pinterestThemed, calendarBold, robloxUltra],
};
