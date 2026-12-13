// Strawberry Milk: a pink gingham picnic. Strawberry red, milk pink, cream and leaf green; round and sweet.
import { scenePng, svgDoc } from '../art.mjs';
import { at, berryRain, bunting, daisy, daisyBody, gingham, milkCarton, SB_DEFS, strawberry, strawberryBody, strawberryScene } from '../art2.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { twitch } from '../kits/twitch.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#5a2533';
const PAGE = '#fff6f4';
const PAPER = '#ffffff';
const BERRY = '#e8506a';
const DEEPB = '#c23651';
const MILK = '#ffd2da';

const palette = { dark: false, accent: BERRY, link: DEEPB, ramp: [[0, INK], [0.35, '#7b4652'], [0.5, '#9b6d77'], [0.75, '#efb6c0'], [0.87, '#f9d2d8'], [0.93, '#fde2e5'], [0.965, '#feedee'], [1, PAGE]] };
/** The same site in strawberry-milk pink (for a header). */
const milk = { accent: DEEPB, link: DEEPB, ramp: [[0, INK], [0.35, '#7a4250'], [0.5, '#9a6270'], [0.75, '#f0a3b2'], [0.87, '#f7b7c3'], [0.93, '#fbc3cd'], [0.965, '#fdcbd4'], [1, '#ffd0d8']] };

const FONT = `"Nunito","Quicksand","Varela Round","Arial Rounded MT Bold","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#f7d2d8', lineDeep: '#efb5c0', hover: '#ffe9ec', active: '#ffd8de', muted: '#8f5d69',
  accent: BERRY, accentHover: '#f06b82', accentDeep: DEEPB, accentInk: '#ffffff', soft: '#fff0f1', softHover: '#ffe0e5', shade: '#7a2f40', link: DEEPB,
  chipOn: BERRY, chipOnInk: '#ffffff', scroll: '#f29aaa', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 22, chip: 20, btn: 22, thumb: 16, menu: 18 },
  progress: `linear-gradient(90deg,${BERRY},#ff9fb1)`,
  header: { palette: milk, bg: MILK, ink: INK, edge: '#f3a9b8', search: '#ffffff', searchInk: INK, searchLine: '#f9c3cd', searchBtn: '#ffe5e9', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
/** A header of strawberry-milk gingham. */
const ginghamBar = (x) => `${x.svg('gingham', gingham('#ff8fa3', '#ffe3e8', 0.34))} 0 0/26px 26px,${MILK}`;
const KEYFRAMES = `
@keyframes ww-sway{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}
@keyframes ww-fall{from{transform:translate3d(0,-760px,0)}to{transform:translate3d(-60px,0,0)}}
@keyframes ww-peek{0%,58%,100%{transform:translateY(70%)}66%,92%{transform:translateY(6%)}}
@keyframes ww-hop{0%,80%,100%{transform:translateY(0) scale(1,1)}84%{transform:translateY(0) scale(1.08,.9)}90%{transform:translateY(-16px) scale(.96,1.05)}95%{transform:translateY(0) scale(1.05,.94)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
/** Two strawberries hanging on a stalk, for the header. */
const berryPair = () => svgDoc(56, 60, `<path d="M28 0V14M28 14Q20 18 16 26M28 14Q36 18 40 26" fill="none" stroke="#5aa867" stroke-width="2.4" stroke-linecap="round"/>${at(15, 40, 0.5, strawberryBody(false))}${at(41, 42, 0.46, strawberryBody(false))}`, SB_DEFS);

// ---------------------------------------------------------------------------------------------- Twitch, Subtle
const twitchSubtle = {
  site: 'twitch',
  intensity: 'subtle',
  title: 'Strawberry Milk for Twitch · Subtle',
  description: 'Twitch, sweetened: milk-pink and cream instead of grey, strawberry red for what you can press, rounder corners on every stream, and one tiny strawberry beside the logo.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: 'Checked signed out on Twitch category pages, in Twitch’s dark and light modes. Colours and shapes only: nothing is moved, hidden or animated.',
  css: (x) => `
${twitch(x, T, 1)}
.top-nav__menu{position:relative}
.top-nav__menu::after{content:"";position:absolute;left:310px;top:11px;width:22px;height:28px;background:${x.svg('strawberry', strawberry(false))} center/contain no-repeat;pointer-events:none}
.tw-tower article,.tw-tower .game-card{border-radius:${T.r.card}px}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Themed
const pinterestThemed = {
  site: 'pinterest',
  intensity: 'themed',
  title: 'Strawberry Milk for Pinterest · Themed',
  description: 'Pinterest on a picnic blanket: soft pink gingham behind your pins, a strawberry-milk top bar hung with bunting, every pin on a sweet pink card, and a little strawberry friend sitting by your menu.',
  url: 'https://www.pinterest.com/search/pins/?q=strawberry%20aesthetic',
  compatNotes: 'Checked signed in on Pinterest’s home feed, search results and a pin’s own page, in Pinterest’s light mode. The bunting and the strawberry never take a click; nothing is animated.',
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#fff0f2' }, 2, { pageBg: `${x.svg('gingham-soft', gingham('#ffb3c1', PAGE, 0.2))} 0 0/34px 34px fixed` })}
[data-test-id="header-background"]{background:${ginghamBar(x)}!important}
[data-test-id="header-background"]::after{content:"";position:absolute;left:0;right:0;top:0;height:40px;background:${x.svg('bunting', bunting(240))} 0 0/220px 46px repeat-x;pointer-events:none;z-index:1}
[data-test-id="search-box-container"]{box-shadow:inset 0 0 0 2px #ffc0cc,0 3px 0 #ffc0cc!important;position:relative;z-index:2}
[data-test-id="pin"]{border:2px solid ${MILK}!important;box-shadow:0 3px 0 ${MILK}!important}
#VerticalNavContent::after{content:"";position:absolute;left:50%;bottom:62px;width:46px;height:58px;margin-left:-23px;background:${x.svg('strawberry-face', strawberry(true))} center bottom/contain no-repeat;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Bold
const calendarBold = {
  site: 'calendar',
  intensity: 'bold',
  title: 'Strawberry Milk for Google Calendar · Bold',
  description: 'Plan your month at a strawberry picnic: a meadow of daisies and a gingham blanket behind your calendar, a strawberry-milk header, your month on a sweet pink-rimmed card with strawberries tucked in its corners, and a little milk carton who hops by your calendars.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month and week views, with Calendar’s dark mode on (its light mode uses the same colours but was not looked at). The carton and the strawberries never take a click, and stop moving when your device asks for reduced motion. Your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 2, { pageBg: `${PAGE} ${x.pic('picnic')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
header#gb{background:${ginghamBar(x)}!important;border-bottom:2px solid #f3a9b8!important}
[role="main"]{box-shadow:0 0 0 5px #ffffff,0 0 0 9px #ff9fb1,0 18px 36px ${hexa('#7a2f40', 0.18)}!important}
[role="main"]::before,[role="main"]::after{content:"";position:absolute;bottom:6px;width:42px;height:54px;background:${x.svg('strawberry-face', strawberry(true))} center/contain no-repeat;pointer-events:none;z-index:5}
[role="main"]::before{left:6px;transform:rotate(-12deg)}
[role="main"]::after{right:6px;transform:rotate(12deg)}
header#gb::before{${resident(`left:178px;top:calc(100vh - 118px);width:60px;height:92px;background:${x.svg('carton', milkCarton())} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-hop 6s ease-in-out infinite;z-index:4`)}}
body:has(input[aria-label="Title"]) header#gb::before{display:none}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Ultra
const youtubeUltra = {
  site: 'youtube',
  intensity: 'ultra',
  title: 'Strawberry Milk for YouTube · Ultra',
  description: 'YouTube at the sweetest picnic: a daisy meadow and gingham blanket behind your videos, a strawberry-milk gingham header with strawberries swaying from it, a strawberry friend hopping in the corner, a milk carton peeking up to say hi, and strawberries and daisies tumbling past.',
  url: 'https://www.youtube.com/hashtag/strawberry',
  compatNotes: 'Checked signed out on YouTube hashtag, search and watch pages, with YouTube in light and in dark mode. The strawberries, carton and daisies never take a click, the corner friends step aside on watch pages, and everything stops moving when your device asks for reduced motion.',
  css: (x) => `
${youtube(x, { ...T, header: { ...T.header, bg: ginghamBar(x) } }, 4, { scene: `${PAGE} ${x.pic('picnic')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
#masthead-container::before,ytd-masthead::before{content:"";position:absolute;top:-4px;width:34px;height:38px;background:${x.svg('berries', berryPair())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 4.6s ease-in-out infinite;pointer-events:none;z-index:1}
#masthead-container::before{left:198px}
ytd-masthead::before{left:236px;width:28px;height:32px;animation-duration:3.7s;animation-delay:-1.2s}
@media (max-width:1100px){#masthead-container::before,ytd-masthead::before{display:none}}
ytd-masthead::after{${resident(`left:8px;top:calc(100vh - 78px);width:58px;height:74px;background:${x.svg('strawberry-face', strawberry(true))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-hop 5s ease-in-out infinite;z-index:2030`)}}
#masthead-container #end::before{${resident(`right:40px;top:calc(100vh - 100px);width:70px;height:106px;background:${x.svg('carton', milkCarton())} center bottom/contain no-repeat;animation:ww-peek 15s ease-in-out infinite;z-index:2030`)}}
ytd-app::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('berry-rain', berryRain())} 0 0/640px 760px repeat;animation:ww-fall 34s linear infinite;z-index:-1}
ytd-rich-item-renderer:hover{transform:translateY(-4px) rotate(-.4deg)}
.ytChipShapeChip{box-shadow:0 2px 0 ${T.lineDeep}}
${youtubeHide(['ytd-masthead::after', '#masthead-container #end::before'])}
`,
};

export default {
  slug: 'strawberry-milk',
  name: 'Strawberry Milk',
  tags: ['strawberry', 'gingham', 'pink', 'cute', 'picnic'],
  palette,
  pictures: {
    /** The strawberry picnic in a daisy meadow, under a soft veil. */
    picnic: (sharp) => scenePng(sharp, null, { width: 1920, draw: strawberryScene, wash: { color: PAGE, stops: [[0, 0.45], [0.5, 0.3], [1, 0.1]] } }),
  },
  drawings: { strawberry, gingham, daisy, milkCarton, bunting, berryRain, berryPair },
  themes: [twitchSubtle, pinterestThemed, calendarBold, youtubeUltra],
};
void daisyBody;
