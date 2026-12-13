// Storybook Sunrise: an illustrated fairytale. Warm cream paper, gold trim, muted peach and dusty blue; a book's serif type.
import { scenePng, sprite, svgDoc } from '../art.mjs';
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
const dusk = { dark: true, accent: '#e9b949', link: '#ffd98a', ramp: [[0, '#fff3d6'], [0.25, '#e2d9d0'], [0.45, '#aeadc8'], [0.75, '#5c6592'], [0.87, '#404a7c'], [0.93, '#313a6a'], [0.965, '#28305c'], [0.985, '#212851'], [1, '#1b2145']] };

// ---------------------------------------------------------------------------------------------- drawings
const star4 = (x, y, s, fill, o = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10Q1.4 -1.4 10 0Q1.4 1.4 0 10Q-1.4 1.4 -10 0Q-1.4 -1.4 0 -10Z" fill="${fill}" opacity="${o}"/>`;
/** A small ornament for the middle of a rule: a diamond between two flicks. */
const ornament = (fill = GOLD) => svgDoc(120, 16, `<path d="M0 8H44M76 8H120" stroke="${fill}" stroke-width="1.5"/><path d="M60 1L67 8L60 15L53 8Z" fill="${fill}"/><circle cx="47" cy="8" r="2" fill="${fill}"/><circle cx="73" cy="8" r="2" fill="${fill}"/>`);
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
/** The same shapes in the colours of the hour before sunrise (Spotify is always dark). */
const D = {
  ink: '#fff3d6', page: '#1b2145', paper: '#232a55', line: '#46508a', lineDeep: '#141938', hover: '#313a6a', active: '#3d4780',
  accent: '#e9b949', accentHover: '#f2cb6a', accentDeep: '#b98a26', accentInk: '#2a2140', soft: '#2a3260', softHover: '#353e72', shade: '#080a1c',
  scroll: '#8a7a4a', tooltip: '#e9b949', tooltipInk: '#2a2140', menu: '#2a3260',
  font: SERIF, titleFont: SERIF, r: { card: 10, chip: 8, btn: 8, thumb: 6, menu: 10 },
  progress: `linear-gradient(90deg,#d98a5a,#e9b949)`,
  mainGlow: `linear-gradient(${hexa('#e9a05a', 0.24)},transparent)`,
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
  description: 'Spotify in the hour before sunrise: dusky navy instead of black, parchment-cream words in a storybook serif, gold for what you can press, and a thin gilded line under the top bar.',
  url: 'https://open.spotify.com/',
  palette: dusk,
  compatNotes: "Checked signed out on the Spotify web player's home, search, search results, album, artist and playlist pages, a track menu and the sign-up prompt. Colours, type and corners only: nothing is moved, hidden or animated.",
  css: (x) => `
${spotify(x, D, 1)}
#global-nav-bar{position:relative;border-bottom:1px solid ${hexa('#e9b949', 0.55)}}
#global-nav-bar::after{content:"";position:absolute;left:50%;bottom:2px;width:120px;height:16px;margin-left:-60px;background:${x.svg('ornament', ornament('#e9b949'))} center/contain no-repeat;pointer-events:none}
h1,h2{letter-spacing:.01em}
[data-testid="component-shelf"] h2 a,[data-testid="component-shelf"] h2{font-weight:700!important}
[data-testid="card-image"]{box-shadow:0 0 0 1px ${hexa('#e9b949', 0.45)}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Themed
const calendarThemed = {
  site: 'calendar',
  intensity: 'themed',
  title: 'Storybook Sunrise for Google Calendar · Themed',
  description: 'Your month as a page from a storybook: the calendar set like a gilt-edged plate on parchment, days headed in a book serif, a sunrise glow and a cloud-strewn sky behind it, flourished corners, and a hot air balloon resting by your calendars.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: "Checked signed in on the month, week and year views, the Create menu and the event editor, with Calendar's dark mode on (its light mode uses the same colours but was not looked at). The balloon, clouds and flourishes never take a click; nothing is animated, and your own event colours are kept.",
  css: (x) => `
${calendar(x, T, 2, { pageBg: `${x.svg('clouds', clouds())} 40px 70px/1100px auto no-repeat fixed,radial-gradient(900px 420px at 50% 108%,${hexa('#ffd98a', 0.75)},transparent 70%) fixed,linear-gradient(#dfe6f4,#f7ead2 38%,${PAGE}) fixed` })}
[role="main"]{border:1.5px solid ${GOLD}!important;box-shadow:0 0 0 4px ${PAPER},0 0 0 5.5px ${GOLD},0 16px 34px ${hexa('#2b2540', 0.2)}!important}
[role="main"]::before,[role="main"]::after{content:"";position:absolute;bottom:2px;width:64px;height:64px;background:${x.svg('flourish', sprite('storybook', 'flourish'))} center/contain no-repeat;pointer-events:none;z-index:5;opacity:.9}
[role="main"]::before{left:2px;transform:scaleY(-1)}
[role="main"]::after{right:2px;transform:scale(-1,-1)}
[role="columnheader"]{color:${RUST}!important;font-variant:small-caps;text-transform:none!important;letter-spacing:.1em!important;font-weight:700}
h2[data-datekey],[role="heading"]{font-weight:700!important}
header#gb{border-bottom:2px solid ${GOLD}!important;background:linear-gradient(${hexa(PAPER, 0.92)},${hexa(PAPER, 0.75)})!important}
header#gb::after{content:"";position:absolute;left:50%;bottom:-9px;width:120px;height:16px;margin-left:-60px;background:${x.svg('ornament', ornament())} center/contain no-repeat;pointer-events:none}
#drawerMiniMonthNavigator{background:${hexa(PAPER, 0.8)};border:1px solid ${T.line};border-radius:10px}
header#gb::before{content:"";position:fixed;left:200px;top:calc(100vh - 68px);width:42px;height:60px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;pointer-events:none;z-index:4}
[data-eventchip]{box-shadow:0 1px 0 ${hexa('#2b2540', 0.18)}}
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
#header.rbx-header::after{content:"";position:fixed;right:14px;top:calc(100vh - 100px);width:60px;height:86px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;animation:ww-float 7s ease-in-out infinite;pointer-events:none;z-index:900}
.rbx-body #wrap{position:relative;z-index:1}
.rbx-body .game-card-container{${frame};border-color:transparent}
.rbx-body .game-card-container:hover{border-color:transparent;box-shadow:0 0 0 3px ${PAPER},0 0 0 4.5px ${RUST},0 14px 26px ${hexa('#2b2540', 0.24)}}
.rbx-body h1,.rbx-body .container-header h2,.rbx-body .font-header-1{letter-spacing:.01em;font-weight:700!important}
.rbx-body .container-header{background:${x.svg('ornament', ornament())} left bottom/120px 12px no-repeat;padding-bottom:12px}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Ultra
const twitchUltra = {
  site: 'twitch',
  intensity: 'ultra',
  title: 'Storybook Sunrise for Twitch · Ultra',
  description: 'Twitch bound as a storybook: a kingdom at sunrise behind the streams, a navy and gold cover-board for the top bar, every stream a gilt-framed plate, flourished corners, clouds on the move, and two balloons on a slow voyage across the page.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel, videos, about and search pages and the account menu, in Twitch's dark and light modes. The balloons, clouds and flourishes never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${twitch(x, T, 3, { scene: `#fbe9c8 ${x.pic('sunrise')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
body::before{content:"";position:fixed;left:0;top:60px;width:2800px;height:300px;background:${x.svg('clouds', clouds())} 0 0/1400px 300px repeat-x;animation:ww-clouds 150s linear infinite;z-index:0}
.top-nav__menu::before{content:"";position:fixed;left:0;top:0;width:58px;height:84px;background:${x.svg('balloon', sprite('storybook', 'balloon'))} center/contain no-repeat;animation:ww-voyage 95s linear infinite;pointer-events:none;z-index:1200}
#root{position:relative;z-index:1}
.top-nav::before,.top-nav::after{content:"";position:fixed;bottom:6px;width:92px;height:92px;background:${x.svg('flourish', sprite('storybook', 'flourish'))} center/contain no-repeat;pointer-events:none;z-index:1100}
.top-nav::before{left:246px;transform:scaleY(-1)}
.top-nav::after{right:10px;transform:scale(-1,-1)}
.top-nav__menu{border-bottom:2px solid ${GOLD};box-shadow:0 3px 0 ${NAVY},0 5px 0 ${hexa(GOLD, 0.6)},0 10px 22px ${hexa('#2b2540', 0.3)}!important}
.side-nav{background:linear-gradient(${hexa(PAPER, 0.95)},${hexa('#f6e7c2', 0.95)})!important;border-right:2px solid ${GOLD}!important}
.side-nav{position:relative}
.side-nav::after{content:"";position:absolute;left:50%;bottom:10px;width:64px;height:92px;margin-left:-32px;background:${x.svg('balloon-blue', sprite('storybook', 'balloon2'))} center/contain no-repeat;animation:ww-float 8s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:34px;height:49px;margin-left:-17px}
.side-nav .side-bar-contents{padding-bottom:110px}
${sideNavFade('#f6e7c2')}
.tw-tower article,.tw-tower .game-card,.preview-card-carousel__body article{${frame};border-color:transparent!important}
.tw-tower article:hover,.tw-tower .game-card:hover{box-shadow:0 0 0 3px ${PAPER},0 0 0 4.5px ${RUST},0 16px 28px ${hexa('#2b2540', 0.26)}}
h1,h2,.tw-title{font-weight:700!important;letter-spacing:.01em}
h1::first-letter{color:${RUST};font-size:1.3em}
.tw-tabs{background:${x.svg('ornament', ornament())} center bottom/120px 12px no-repeat;padding-bottom:10px}
.tw-tag{border:1px solid ${hexa(GOLD, 0.7)};background:${PAPER}!important;font-variant:small-caps;letter-spacing:.03em}
.directory-header__filters{border:1.5px solid ${GOLD}!important}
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
  themes: [spotifySubtle, calendarThemed, robloxBold, twitchUltra],
};
export { T, D, KEYFRAMES, SERIF, ornament, sparkles, clouds, frame, cover, dusk, INK, PAGE, PAPER, GOLD, NAVY, RUST, PEACH, DUSTY };
