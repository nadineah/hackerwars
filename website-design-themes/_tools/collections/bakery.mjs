// Sweet Bakery: macarons, cupcakes and donuts under a striped awning. Strawberry cream, mint, butter and lavender.
import { scenePng, svgDoc } from '../art.mjs';
import { at } from '../art2.mjs';
import { awning, bakeryScene, cupcake, cupcakeBody, donut, macaronBody, macarons, sprinkles, treatRain } from '../art3.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { roblox } from '../kits/roblox.mjs';
import { twitch } from '../kits/twitch.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#5b3a2e';
const PAGE = '#fff7f4';
const PAPER = '#ffffff';
const PINK = '#ef7fa2';
const MINT = '#4fb894';
const CREAMPINK = '#fbd3df';

const palette = { dark: false, accent: PINK, link: '#c9567d', ramp: [[0, INK], [0.35, '#7a5a4e'], [0.5, '#9a7c70'], [0.75, '#efc3cf'], [0.87, '#f9dbe2'], [0.93, '#fce7eb'], [0.965, '#fdf0f2'], [1, PAGE]] };
const frosting = { accent: '#c9567d', link: '#9a3d5e', ramp: [[0, INK], [0.35, '#7a5048'], [0.5, '#9a7068'], [0.75, '#f0b2c4'], [0.87, '#f6c2d1'], [0.93, '#f9cbd8'], [0.965, '#facfdb'], [1, CREAMPINK]] };
const FONT = `"Nunito","Quicksand","Varela Round","Arial Rounded MT Bold","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#f6d6de', lineDeep: '#eebfcc', hover: '#ffeaf0', active: '#fddbe5', muted: '#8a6a5e',
  accent: PINK, accentHover: '#f497b4', accentDeep: '#c9567d', accentInk: '#ffffff', soft: '#fff0f3', softHover: '#ffe2ea', shade: '#6b3a3a', link: '#c9567d',
  chipOn: MINT, chipOnInk: '#ffffff', scroll: '#f3a9c0', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 22, chip: 20, btn: 22, thumb: 16, menu: 18 },
  progress: `linear-gradient(90deg,${PINK},#8fd6bd)`,
  header: { palette: frosting, bg: CREAMPINK, ink: INK, edge: '#f3a9c0', search: '#ffffff', searchInk: INK, searchLine: '#f7c7d4', searchBtn: '#ffe7ee', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const KEYFRAMES = `
@keyframes ww-fall{from{transform:translate3d(0,-760px,0)}to{transform:translate3d(-60px,0,0)}}
@keyframes ww-peek{0%,58%,100%{transform:translateY(70%)}66%,92%{transform:translateY(6%)}}
@keyframes ww-hop{0%,80%,100%{transform:translateY(0) scale(1,1)}84%{transform:translateY(0) scale(1.08,.9)}90%{transform:translateY(-16px) scale(.96,1.05)}95%{transform:translateY(0) scale(1.05,.94)}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-8px) rotate(3deg)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
/** The awning's scalloped hem alone, for hanging under a bar. */
const hem = () => svgDoc(60, 12, `<path d="M0 0A7.5 7.5 0 0 0 15 0Z" fill="#f7a9c0"/><path d="M15 0A7.5 7.5 0 0 0 30 0Z" fill="#ffffff"/><path d="M30 0A7.5 7.5 0 0 0 45 0Z" fill="#f7a9c0"/><path d="M45 0A7.5 7.5 0 0 0 60 0Z" fill="#ffffff"/><path d="M0 0A7.5 7.5 0 0 0 15 0A7.5 7.5 0 0 0 30 0A7.5 7.5 0 0 0 45 0A7.5 7.5 0 0 0 60 0" fill="none" stroke="#e48aa6" stroke-width="1"/>`);
const dots = (c = '#f9d2dd') => svgDoc(40, 40, `<circle cx="10" cy="10" r="3.4" fill="${c}"/><circle cx="30" cy="30" r="3.4" fill="${c}"/>`);
const treatTrio = () => svgDoc(120, 90, at(30, 56, 0.85, cupcakeBody('#bfe8d8')) + at(80, 72, 0.8, macaronBody('#f7b6c8')) + at(80, 46, 0.8, macaronBody('#ffe7a3')));

// ---------------------------------------------------------------------------------------------- Twitch, Subtle
const twitchSubtle = {
  site: 'twitch',
  intensity: 'subtle',
  title: 'Sweet Bakery for Twitch · Subtle',
  description: 'Twitch with a bakery’s sweetness: strawberry-cream and vanilla instead of grey, frosting pink for what you can press, mint for what’s chosen, rounder corners, and a tiny cupcake by the logo.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: 'Checked signed out on Twitch category pages, in Twitch’s dark and light modes. Colours and shapes only: nothing is moved, hidden or animated.',
  css: (x) => `
${twitch(x, T, 1)}
.top-nav__menu{position:relative}
.top-nav__menu::after{content:"";position:absolute;left:310px;top:9px;width:22px;height:32px;background:${x.svg('cupcake', cupcake('#f9c6d6'))} center/contain no-repeat;pointer-events:none}
.tw-tower article,.tw-tower .game-card{border-radius:${T.r.card}px}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Themed
const calendarThemed = {
  site: 'calendar',
  intensity: 'themed',
  title: 'Sweet Bakery for Google Calendar · Themed',
  description: 'Your month at the pastry counter: a strawberry-cream polka-dot page, a frosting-pink header with a scalloped awning hem, your calendar on a clean white cake board, and a cupcake and macarons waiting by your calendars.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view, with Calendar’s dark mode on (its light mode uses the same colours but was not looked at). The treats and hem never take a click; nothing is animated, and your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 2, { pageBg: `${x.svg('dots', dots())} 0 0/40px 40px fixed,${PAGE}` })}
header#gb{background:${CREAMPINK}!important;border-bottom:none!important}
header#gb::after{content:"";position:absolute;left:0;right:0;bottom:-11px;height:12px;background:${x.svg('hem', hem())} 0 0/40px 8px repeat-x;pointer-events:none;z-index:5}
header#gb::before{${resident(`left:150px;top:calc(100vh - 96px);width:100px;height:76px;background:${x.svg('treats', treatTrio())} center bottom/contain no-repeat;z-index:4`)}}
body:has(input[aria-label="Title"]) header#gb::before{display:none}
[role="main"]{box-shadow:0 0 0 5px #ffffff,0 0 0 8px ${CREAMPINK},0 16px 32px ${hexa('#6b3a3a', 0.12)}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Bold
const robloxBold = {
  site: 'roblox',
  intensity: 'bold',
  title: 'Sweet Bakery for Roblox · Bold',
  description: 'Roblox inside a pastel bakery: shelves of cupcakes, macarons and a strawberry cake behind the games, a frosting-pink top bar with a striped awning hem, game tiles like iced cookies, treats tumbling down and a cupcake bobbing in the corner.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed out on Roblox’s Charts, a game’s page and Marketplace, in Roblox’s light and dark modes. The treats never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${roblox(x, { ...T, veil: 0.4 }, 3, { scene: `#fde3ea ${x.pic('bakery')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
#header.rbx-header::after{content:"";position:absolute;left:0;right:0;top:100%;height:10px;background:${x.svg('hem', hem())} 0 0/40px 8px repeat-x;pointer-events:none}
.rbx-body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('treats-rain', treatRain())} 0 0/640px 760px repeat;animation:ww-fall 40s linear infinite;z-index:0}
.rbx-body #wrap{position:relative;z-index:1}
#header.rbx-header::before{${resident(`right:20px;top:calc(100vh - 96px);width:56px;height:84px;background:${x.svg('cupcake', cupcake('#bfe8d8'))} center bottom/contain no-repeat;animation:ww-bob 4.4s ease-in-out infinite;z-index:950`)}}
.rbx-body .game-card-container{box-shadow:0 3px 0 ${CREAMPINK},0 10px 20px ${hexa('#6b3a3a', 0.12)}!important;border:2px solid ${CREAMPINK}!important}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Ultra
const youtubeUltra = {
  site: 'youtube',
  intensity: 'ultra',
  title: 'Sweet Bakery for YouTube · Ultra',
  description: 'YouTube as the sweetest pastry shop: shelves of cupcakes, macarons and a strawberry cake behind your videos, a candy-striped awning for a header, iced-cookie video cards, cupcakes and macarons tumbling past, a cupcake hopping in the corner and a macaron tower peeking up to say hi.',
  url: 'https://www.youtube.com/results?search_query=cupcake+decorating',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. The treats never take a click, the corner friends step aside on watch pages, and everything stops moving when your device asks for reduced motion.',
  css: (x) => `
${youtube(x, { ...T, header: { ...T.header, bg: `${x.svg('awning', awning('#fbc3d3', '#fffafb'))} 0 0/60px 34px repeat-x,#fffafb` } }, 4, { scene: `#fde3ea ${x.pic('bakery')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
ytd-masthead::before{content:"";position:absolute;left:0;right:0;bottom:-10px;height:10px;background:${x.svg('hem', hem())} 0 0/40px 8px repeat-x;pointer-events:none;z-index:1}
ytd-masthead::after{${resident(`left:8px;top:calc(100vh - 84px);width:54px;height:80px;background:${x.svg('cupcake', cupcake('#f9c6d6'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-hop 5s ease-in-out infinite;z-index:2030`)}}
#masthead-container #end::before{${resident(`right:44px;top:calc(100vh - 96px);width:64px;height:96px;background:${x.svg('macarons', macarons())} center bottom/contain no-repeat;animation:ww-peek 15s ease-in-out infinite;z-index:2030`)}}
ytd-app::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('treats-rain', treatRain())} 0 0/640px 760px repeat;animation:ww-fall 36s linear infinite;z-index:-1}
ytd-rich-item-renderer:hover,ytd-video-renderer:hover{transform:translateY(-4px) rotate(-.4deg)}
ytd-thumbnail a.ytd-thumbnail,yt-thumbnail-view-model{box-shadow:0 0 0 3px #ffffff,0 0 0 5px ${CREAMPINK}}
${youtubeHide(['ytd-masthead::after', '#masthead-container #end::before'])}
`,
};

export default {
  slug: 'sweet-bakery',
  name: 'Sweet Bakery',
  tags: ['bakery', 'cupcakes', 'macarons', 'pastel', 'cute'],
  palette,
  pictures: {
    bakery: (sharp) => scenePng(sharp, null, { width: 1920, draw: bakeryScene, wash: { color: PAGE, stops: [[0, 0.42], [0.5, 0.3], [1, 0.12]] } }),
  },
  drawings: { cupcake, macarons, donut, awning, hem, dots, sprinkles, treatRain, treatTrio },
  themes: [twitchSubtle, calendarThemed, robloxBold, youtubeUltra],
};
