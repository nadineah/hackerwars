// Cloud Nine: a pastel sky of smiling clouds, a rainbow, stars and heart balloons. Sky blue, cotton-candy pink and lilac.
import { scenePng, svgDoc } from '../art.mjs';
import { at, sparkleBody } from '../art2.mjs';
import { cloudDrift, cloudFace, cloudFaceBody, cloudScene, fluffyCloud, heartBalloon, rainbow, softStarBody, starfield } from '../art3.mjs';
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
// the same rainbow, soft and see-through: hover and chosen states on YouTube
const RAINBOW_SOFT = 'linear-gradient(90deg,rgba(255,179,201,.3),rgba(255,211,168,.28),rgba(255,241,168,.28),rgba(191,232,200,.28),rgba(184,220,255,.3),rgba(211,194,255,.32))';
// the ribbon under YouTube's header, fading in from nothing at the left
const RIBBON = 'linear-gradient(90deg,rgba(255,179,201,0),rgba(255,179,201,.5) 24%,#ffb3c9 38%,#ffd3a8 51%,#fff1a8 63%,#bfe8c8 75%,#b8dcff 87%,#d3c2ff)';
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
  description: 'YouTube on a soft spring sky: periwinkle and cloud-white instead of grey, lilac for what you can press, a soft see-through rainbow for what’s chosen and under the video you point at, and a pastel rainbow line fading in under the header.',
  url: 'https://www.youtube.com/results?search_query=pastel+aesthetic',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. Colours and shapes only: nothing is moved, hidden or animated. YouTube’s own video player is left as it is.',
  css: (x) => `
${youtube(x, T, 1)}
#masthead-container{border-bottom:2px solid transparent;border-image:${RIBBON} 1}
:is(yt-chip-cloud-renderer,ytd-feed-filter-chip-bar-renderer) :is(#left-arrow-button,#right-arrow-button) button{background:${PAPER}!important;border:1.5px solid #c8cdf3!important;color:${INK}!important;box-shadow:0 2px 6px rgba(42,47,92,.12)!important}
:is(yt-chip-cloud-renderer,ytd-feed-filter-chip-bar-renderer) :is(#left-arrow-button,#right-arrow-button) button:hover{background:#eef0fe!important;border-color:#a596f5!important}
.ytChipShapeActive,.ytChipShapeActive:hover{background:${RAINBOW_SOFT},${PAPER}!important;border-color:#d3c2ff!important;color:${INK}!important}
ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-playlist-renderer,ytd-radio-renderer,ytd-movie-renderer,ytd-channel-renderer,yt-lockup-view-model:not(ytd-rich-item-renderer *){position:relative;isolation:isolate}
:is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-playlist-renderer,ytd-radio-renderer,ytd-movie-renderer,ytd-channel-renderer,yt-lockup-view-model:not(ytd-rich-item-renderer *))::before{content:"";position:absolute;inset:-8px;z-index:-1;border-radius:${T.r.card}px;background:${RAINBOW_SOFT};opacity:.001;transition:opacity .25s ease;pointer-events:none}
:is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-playlist-renderer,ytd-radio-renderer,ytd-movie-renderer,ytd-channel-renderer,yt-lockup-view-model:not(ytd-rich-item-renderer *)):hover::before{opacity:1;transition-duration:.15s}
/* YouTube plays its hover preview in a layer laid over the thumbnail (ytd-app > #video-preview), so the card loses :hover when the preview starts: while that layer is pointed at (a :has of a direct child, cheap), the lit card holds (a fade to 0 that never comes); leaving it, every card goes back to .001, a new value, which ends the hold. */
ytd-app:has(> #video-preview:hover) :is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-playlist-renderer,ytd-radio-renderer,ytd-movie-renderer,ytd-channel-renderer,yt-lockup-view-model:not(ytd-rich-item-renderer *)):not(:hover)::before{opacity:0;transition-delay:3600s}
:is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model) :is(.yt-spec-touch-feedback-shape__hover-effect,.ytSpecTouchFeedbackShapeHoverEffect):not(button *){opacity:0!important}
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
/* the rainbow line as a background layer, so Pinterest's own dimming (an inset shadow) covers it too */
[data-test-id="header-background"]{background-image:${RAINBOW}!important;background-size:100% 3px!important;background-position:bottom!important;background-repeat:no-repeat!important}
[data-test-id="pin"]{border-radius:26px!important;box-shadow:0 6px 18px ${hexa('#6c58d8', 0.12)}!important}
#VerticalNavContent::after{content:"";position:absolute;left:50%;bottom:64px;width:52px;height:27px;margin-left:-26px;background:${x.svg('rainbow', rainbow())} center/contain no-repeat;pointer-events:none}
#VerticalNavContent{border-right:0!important}
/* the row of search suggestions: room above it, and each pill outlined (Pinterest's own 2px clear border round it, coloured: an outline would show through the fade at the row's end) */
[data-test-id="scrollable-one-bar-root"]{padding-top:10px!important}
[data-test-id="one-bar-pill"]{border-color:#c8cdf3!important;border-radius:22px!important;transition:border-color .2s}
[data-test-id="one-bar-pill"]:hover{border-color:#a596f5!important}
[data-test-id="one-bar-pill"] [class*="pog"]{box-shadow:inset 0 0 0 1.5px #c8cdf3!important;border-radius:20px!important}
[data-test-id="one-bar-pill"]:hover [class*="pog"]{box-shadow:inset 0 0 0 1.5px #a596f5!important}
/* the row's scroll arrows: Pinterest fades the pills into plain off-white behind them, which shows as a pale smear on the sky; no fade, and round outlined arrows like the pills */
div[class*="absolute"]:has(>div>button:is([aria-label="Forward"],[aria-label="Back"])){background-image:none!important}
button:is([aria-label="Forward"],[aria-label="Back"]) [class*="pog"]{border-radius:50%!important;background-color:${PAPER}!important;box-shadow:inset 0 0 0 1.5px #c8cdf3,0 2px 8px ${hexa('#6c58d8', 0.14)}!important}
button:is([aria-label="Forward"],[aria-label="Back"]):hover [class*="pog"]{box-shadow:inset 0 0 0 1.5px #a596f5,0 2px 8px ${hexa('#6c58d8', 0.2)}!important}
[data-test-id="search-box-container"]:focus-within{box-shadow:none!important}
[data-test-id="search-box-container"]:focus-within>div{box-shadow:none!important}
[data-test-id="search-box-container"] [class*="inputParent"]{outline:none!important;border-color:transparent!important}
[data-test-id="search-box-container"]:focus-within>div{position:relative}
[data-test-id="search-box-container"]:focus-within>div::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:3px;background:${RAINBOW};-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
/* scrolled down, Pinterest folds the bar into a small floating pill under the search box (and the wide bar goes clear): the pill see-through too */
[data-test-id="homefeed-feed"] [style*="elevated-wash"]{background-color:${hexa(PAGE, 0.62)}!important;backdrop-filter:blur(10px);box-shadow:0 6px 18px ${hexa('#6c58d8', 0.12)}!important}
/* the "All" bar over the feed: a see-through shelf hanging from the header (its top tucked under it), rounded below, with room under it */
/* no cross-fade: Pinterest fades the bar out over half a second while the pill fades in, and both would show at once */
[data-test-id="homefeed-feed"]>div:has([class*="tabsIsolation"])>div{transition:none!important}
/* no cross-fade: Pinterest fades the bar out over half a second while the pill fades in, and both would show at once */
[data-test-id="homefeed-feed"]>div:has([class*="tabsIsolation"])>div{transition:none!important}
[data-test-id="homefeed-feed"]>div:has([class*="tabsIsolation"])>div:not([style*="background-color: transparent"]){background:${hexa(PAGE, 0.55)}!important;backdrop-filter:blur(10px);border-radius:0 0 22px 22px;width:auto!important;margin:0 12px 14px;box-sizing:border-box;padding-top:6px;box-shadow:0 6px 18px ${hexa('#6c58d8', 0.08)}}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Bold
const calendarBold = {
  site: 'calendar',
  intensity: 'bold',
  title: 'Cloud Nine for Google Calendar · Bold',
  description: 'Plan your days on cloud nine: a pastel sky with a rainbow, fluffy clouds and heart balloons behind your calendar, a sky-gradient header, your month on a cloud-white card with clouds tucked in its corners, a heart balloon bobbing by your calendars and stars twinkling by the month.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view, with Calendar’s dark mode on (its light mode uses the same colours but was not looked at). The balloon, clouds and stars never take a click, and stop moving when your device asks for reduced motion. Your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 2, { pageBg: `linear-gradient(90deg,${hexa(PAGE, 0.88)} 0 256px,transparent 256px) fixed,#e6ecff ${x.pic('skyCalm')} center/cover no-repeat fixed` })}
${KEYFRAMES}
header#gb{background:${T.header.bg}!important}
[role="main"]{box-shadow:0 4px 14px ${hexa('#2a2f5c', 0.06)}!important;top:12px!important;left:14px!important;right:0!important;background-color:#fcfcff!important}
/* Calendar's own tooltips and notices take the "inverse" colours: cloud-white with ink words here, not dark ink */
body{--gm3-sys-color-inverse-surface:${PAPER}!important;--gm3-sys-color-inverse-on-surface:${INK}!important;--gm3-sys-color-inverse-primary:#6c58d8!important}
/* the side panel's tooltips: a light cloud-white bubble, not the dark ink of the other themes */
body>div[class*="suEOdc"]{background-color:${PAPER}!important;color:${INK}!important;border:1.5px solid #d6dcf8!important;box-shadow:0 4px 12px ${hexa('#6c58d8', 0.14)}!important;font-weight:600}
/* inside the card every surface (the time column, the sticky day headers) is the card's own white, not the page's lavender */
[role="main"]{--gm3-sys-color-surface:#fcfcff!important;--gm3-sys-color-background:#fcfcff!important}
/* an event over another: its separating edge in the card's white, and its colour clipped to the same rounded shape */
[role="main"] [data-eventchip]{overflow:hidden!important;border-color:#fcfcff!important}
[role="main"] [role="grid"]{background-color:transparent!important;border-left:0!important;border-radius:0!important}
/* the side column's scrollbar: thin and soft */
[jsname="TZVvfc"]::-webkit-scrollbar{width:6px!important}
[jsname="TZVvfc"]::-webkit-scrollbar-track{background:transparent!important;box-shadow:none!important;border:0!important}
[jsname="TZVvfc"]::-webkit-scrollbar-thumb{background:#cfd5f6!important;border:0!important;border-radius:6px!important;box-shadow:none!important}
[jsname="TZVvfc"]::-webkit-scrollbar-button{display:none!important;height:0!important}
/* Create: a fluffy cloud instead of the white tile */
div:has(>[jsname="vTZnL"]){background:transparent!important;box-shadow:none!important;isolation:isolate}
div:has(>[jsname="vTZnL"])::before{content:"";position:absolute;inset:-10px -17px -6px -17px;z-index:-1;background:${x.svg('fluffy-cloud', fluffyCloud('#ebe6ff'))} center/100% 100% no-repeat;filter:drop-shadow(0 3px 5px rgba(60,64,110,.08));pointer-events:none;transition:transform .2s ease}
div:has(>[jsname="vTZnL"]:hover)::before{transform:scale(1.04);background-image:${x.svg('fluffy-cloud-hover', fluffyCloud('#c9bcff', '#f1edff'))}}
button[jsname="todz4c"]{background:transparent!important}
button[jsname="todz4c"]>span[jsname="m9ZlFb"]{display:none!important}
header#gb::before{${resident(`left:190px;top:calc(100vh - 132px);width:44px;height:72px;background:${x.svg('balloon', heartBalloon('#ffb3c9'))} center top/contain no-repeat;animation:ww-bob 5.2s ease-in-out infinite;z-index:4`)}}
header#gb::after{content:"";position:fixed;left:628px;top:16px;width:36px;height:26px;background:${x.svg('stars', starPair())} center/contain no-repeat;animation:ww-twinkle 3.2s ease-in-out infinite;pointer-events:none}
@media (max-width:1100px){header#gb::after{display:none}}
body::before,body::after,[role="complementary"]::before,[role="complementary"]::after{content:"";position:fixed;width:30px;height:22px;background:${x.svg('stars', starPair())} center/contain no-repeat;pointer-events:none;animation:ww-twinkle 4.2s ease-in-out infinite}
body::before{right:22px;top:300px;z-index:-1}
body::after{right:30px;bottom:150px;z-index:-1;width:24px;height:18px;animation-duration:5.4s;animation-delay:-2.1s}
[role="complementary"]::before{right:14px;top:520px;width:20px;height:15px;animation-duration:3.6s;animation-delay:-1.2s}
[role="complementary"]::after{right:40px;bottom:40px;width:26px;height:19px;animation-duration:4.8s;animation-delay:-3s}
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
    skyCalm: (sharp) => scenePng(sharp, null, { width: 1920, draw: () => cloudScene({ calmTopLeft: true, faces: false }), wash: { color: PAGE, stops: [[0, 0.3], [0.5, 0.22], [1, 0.1]] } }),
  },
  drawings: { cloudFace, fluffyCloud, rainbow, heartBalloon, starfield, cloudDrift, starPair, cloudPair },
  themes: [youtubeSubtle, pinterestThemed, calendarBold, robloxUltra],
};
