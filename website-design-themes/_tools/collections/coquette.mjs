// Coquette Bows: satin bows, pearls, lace and roses. Ballet pink, blush, rose and cream; an elegant serif.
import { scenePng, svgDoc } from '../art.mjs';
import { at, bow, bowBody, bowRain, bunnyPeek, cherries, coquetteScene, heartBody, IVORY_BOW, lace, PEARL_DEFS, pearlSwag, PINK_BOW, rose, ROSE_BOW, sparkleBody } from '../art2.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { spotify } from '../kits/spotify.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#5e2f3d';
const PAGE = '#fff6f7';
const PAPER = '#fffdfb';
const ROSE = '#d77a96';
const DEEP = '#b14d6f';
const BLUSH = '#f6c9d4';

const palette = { dark: false, accent: ROSE, link: DEEP, ramp: [[0, INK], [0.35, '#7d4f5c'], [0.5, '#9d7280'], [0.75, '#e7b9c6'], [0.87, '#f4d3dc'], [0.93, '#f9e3e8'], [0.965, '#fdeef1'], [1, PAGE]] };
/** The same site in ribbon pink (for a header). */
const ribbon = { accent: DEEP, link: DEEP, ramp: [[0, INK], [0.35, '#7a4656'], [0.5, '#9a6676'], [0.75, '#e7a9bb'], [0.87, '#efb9c8'], [0.93, '#f3c5d1'], [0.965, '#f6cdd7'], [1, '#f8d3dc']] };
/** Midnight rose, for Spotify (always dark). */
const midnight = { dark: true, accent: '#f4a6bd', link: '#ffc9d8', ramp: [[0, '#fdeef2'], [0.25, '#ecd2da'], [0.45, '#c29aa7'], [0.75, '#6e4352'], [0.87, '#55313e'], [0.93, '#462833'], [0.965, '#3b222b'], [0.985, '#2e1a21'], [1, '#241318']] };

const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const SERIF = `"Palatino Linotype","Book Antiqua",Palatino,"Iowan Old Style",Georgia,serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#f3d3dc', lineDeep: '#e9b9c7', hover: '#fdeaf0', active: '#f9d7e1', muted: '#8a5d6b',
  accent: ROSE, accentHover: '#e48fa9', accentDeep: DEEP, accentInk: '#ffffff', soft: '#fcecf0', softHover: '#f9dee6', shade: '#7a3a50', link: DEEP,
  chipOn: DEEP, chipOnInk: '#ffffff', scroll: '#eba7bb', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, titleFont: SERIF, r: { card: 20, chip: 20, btn: 20, thumb: 14, menu: 16 },
  progress: `linear-gradient(90deg,${ROSE},${BLUSH})`,
  header: { palette: ribbon, bg: 'linear-gradient(#fbdde5,#f5c6d2)', ink: INK, edge: '#eab0c0', search: '#fffafb', searchInk: INK, searchLine: '#f3cad6', searchBtn: '#fde6ec', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const D = {
  ink: '#fdeef2', page: '#241318', paper: '#331c24', line: '#5a3542', lineDeep: '#150a0e', hover: '#432630', active: '#58303f',
  accent: '#f4a6bd', accentHover: '#f8bccd', accentDeep: '#c96f8c', accentInk: '#2b1219', soft: '#3d2430', softHover: '#4b2c3a', shade: '#0c0507',
  scroll: '#a7687e', tooltip: '#f4a6bd', tooltipInk: '#2b1219', menu: '#3d2430',
  font: FONT, titleFont: SERIF, r: { card: 16, chip: 20, btn: 20, thumb: 10, menu: 14 },
  progress: 'linear-gradient(90deg,#f4a6bd,#fff0f4)', mainGlow: `linear-gradient(${hexa('#f4a6bd', 0.2)},transparent 320px)`,
  header: { bg: 'linear-gradient(90deg,#2f1820,#4a2633 50%,#2f1820)' },
};
const KEYFRAMES = `
@keyframes ww-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
@keyframes ww-fall{from{transform:translate3d(0,-760px,0)}to{transform:translate3d(-60px,0,0)}}
@keyframes ww-peek{0%,58%,100%{transform:translateY(66%)}66%,92%{transform:translateY(4%)}}
@keyframes ww-twinkle{0%,100%{opacity:.25;transform:scale(.75)}50%{opacity:1;transform:scale(1.1)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
const lacePearls = (x, edge = '#f5c6d2', eyelet = '#fffdfb') => `${x.svg('lace', lace(edge, eyelet))} 0 0/40px 16px repeat-x,${x.svg('pearls', pearlSwag(160, 14))} 0 12px/160px 28px repeat-x`;
const twoHearts = () => svgDoc(40, 26, at(12, 14, 1, heartBody('#e48fa9')) + at(30, 10, 0.6, heartBody('#f6c9d4')) + at(32, 22, 0.35, sparkleBody('#ffffff')));

// ---------------------------------------------------------------------------------------------- Google Calendar, Subtle
const calendarSubtle = {
  site: 'calendar',
  intensity: 'subtle',
  title: 'Coquette Bows for Google Calendar · Subtle',
  description: 'Your calendar in ballet pink: blush instead of grey, rose for today and for what you can press, softly rounded events, and one little satin bow beside the month.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view, with Calendar’s dark mode on. Colours and shapes only: nothing is moved, hidden or animated, and your own event colours are kept.',
  css: (x) => `
${calendar(x, T, 1)}
header#gb{border-bottom:1.5px solid ${T.line}}
header#gb::after{content:"";position:fixed;left:628px;top:16px;width:40px;height:28px;background:${x.svg('bow', bow(PINK_BOW))} center/contain no-repeat;pointer-events:none}
@media (max-width:1100px){header#gb::after{display:none}}
body:has(input[aria-label="Title"]) header#gb::after{display:none}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Themed
const spotifyThemed = {
  site: 'spotify',
  intensity: 'themed',
  title: 'Coquette Bows for Spotify · Themed',
  description: 'Spotify after a night at the ballet: midnight rose panels, blush-pink words and buttons, a strand of pearls along the top bar, a satin bow on your library and a faint ribbon-stripe on every page.',
  url: 'https://open.spotify.com/',
  palette: midnight,
  compatNotes: 'Checked signed out on the Spotify web player’s home, search, album and playlist pages. The pearls and the bow never take a click; nothing is animated.',
  css: (x) => `
${spotify(x, D, 2, { panelBg: `repeating-linear-gradient(90deg,${hexa('#f4a6bd', 0.035)} 0 40px,transparent 40px 80px),${D.mainGlow}` })}
#global-nav-bar{position:relative}
#global-nav-bar::after{content:"";position:absolute;left:0;right:0;top:100%;height:22px;background:${x.svg('pearls', pearlSwag(160, 12))} 0 0/160px 26px repeat-x;pointer-events:none;z-index:3}
#global-nav-bar::before{content:"";position:absolute;left:66px;top:18px;width:38px;height:27px;background:${x.svg('bow', bow(PINK_BOW))} center/contain no-repeat;pointer-events:none;z-index:3}
h1,h2,[data-testid="component-shelf"] h2 a{font-family:${SERIF}!important;letter-spacing:.01em}
[data-testid="card-image"]{box-shadow:0 0 0 1px ${hexa('#f4a6bd', 0.35)},0 6px 16px rgba(0,0,0,.4)!important}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Bold
const youtubeBold = {
  site: 'youtube',
  intensity: 'bold',
  title: 'Coquette Bows for YouTube · Bold',
  description: 'YouTube wrapped like a gift: a striped pink boudoir behind your videos with bows and roses, a ribbon-pink header trimmed in lace and pearls, rounded cream cards, a bow that sways by the logo and hearts and bows drifting past.',
  url: 'https://www.youtube.com/hashtag/ballet',
  compatNotes: 'Checked signed out on YouTube hashtag, search and watch pages, with YouTube in light and in dark mode. The bows, roses and hearts never take a click, the corner roses step aside on watch pages, and everything stops moving when your device asks for reduced motion.',
  css: (x) => `
${youtube(x, T, 3, { scene: `#fbe2e8 ${x.pic('boudoir')} center/cover no-repeat fixed` })}
${KEYFRAMES}
#masthead-container::before{content:"";position:absolute;left:196px;top:12px;width:42px;height:30px;background:${x.svg('bow', bow(ROSE_BOW))} center/contain no-repeat;transform-origin:50% 30%;animation:ww-sway 4.8s ease-in-out infinite;pointer-events:none;z-index:1}
ytd-masthead::before{content:"";position:absolute;left:0;right:0;bottom:0;height:9px;background:${x.svg('lace', lace('#eba9bb', '#fff6f7'))} 0 0/24px 9px repeat-x;pointer-events:none;z-index:1}
@media (max-width:1100px){#masthead-container::before{display:none}}
ytd-masthead::after{${resident(`left:-6px;top:calc(100vh - 92px);width:140px;height:92px;background:${x.svg('roses', svgDoc(140, 92, at(40, 70, 1.6, roseBody2()) + at(92, 78, 1.25, roseBody2()) + at(66, 44, 1.1, roseBody2())))} left bottom/contain no-repeat;z-index:2030`)}}
ytd-app::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('bow-rain', bowRain())} 0 0/640px 760px repeat;animation:ww-fall 40s linear infinite;z-index:-1}
ytd-rich-item-renderer:hover{transform:translateY(-4px) rotate(-.3deg)}
ytd-thumbnail a.ytd-thumbnail,yt-thumbnail-view-model{box-shadow:0 0 0 3px #fffdfb,0 0 0 4.5px ${BLUSH}}
h1,h2,#title.ytd-shelf-renderer,#title.ytd-rich-shelf-renderer{font-family:${SERIF}!important}
${youtubeHide(['ytd-masthead::after'])}
`,
};
function roseBody2() {
  return `<path d="M-6 8C-22 14 -30 4 -26 -2C-18 0 -10 2 -6 8Z" fill="#9cc595"/><path d="M6 8C22 14 30 4 26 -2C18 0 10 2 6 8Z" fill="#9cc595"/><circle r="14" fill="#ee93ad"/><path d="M-9 -3C-8 -11 4 -13 8 -5C10 2 2 7 -4 4C-8 1 -5 -5 0 -5C4 -5 4 0 1 0" fill="none" stroke="#c9607f" stroke-width="2.4" stroke-linecap="round"/><path d="M-12 4C-10 11 0 14 9 10" fill="none" stroke="#c9607f" stroke-width="2" stroke-linecap="round" opacity=".7"/><ellipse cx="-5" cy="-8" rx="4" ry="2.5" fill="#fbd3de" opacity=".7"/>`;
}

// ---------------------------------------------------------------------------------------------- Pinterest, Ultra
const pinterestUltra = {
  site: 'pinterest',
  intensity: 'ultra',
  title: 'Coquette Bows for Pinterest · Ultra',
  description: 'Pinterest as the prettiest dressing room: a boudoir of bows and roses behind your pins, lace and pearls under the top bar, a satin bow tied on every pin, bows and hearts drifting down, cherries swaying, sparkles twinkling, and a little bunny peeking up to say hello.',
  url: 'https://www.pinterest.com/search/pins/?q=coquette%20aesthetic',
  compatNotes: 'Checked signed in on Pinterest’s home feed, search results and a pin’s own page, in Pinterest’s light mode. The bunny, bows, cherries and hearts never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#fdecf1' }, 4, { scene: `#fbe2e8 ${x.pic('boudoir')} center/cover no-repeat fixed` })}
${KEYFRAMES}
[data-test-id="header-background"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:12px;background:${x.svg('lace', lace('#f2bccb', '#fff6f7'))} 0 0/30px 12px repeat-x;pointer-events:none;z-index:3}
[data-test-id="pin"]{position:relative;border:2px solid ${BLUSH}!important;border-radius:24px!important;padding:7px 7px 3px!important;box-shadow:0 4px 0 ${BLUSH},0 12px 24px ${hexa('#7a3a50', 0.12)}!important}
[data-test-id="pin"]::before{content:"";position:absolute;left:50%;top:-13px;width:46px;height:32px;margin-left:-23px;background:${x.svg('bow', bow(PINK_BOW))} center/contain no-repeat;pointer-events:none;z-index:4}
[role="listitem"]:nth-child(3n+2) [data-test-id="pin"]::before{background-image:${x.svg('bow-ivory', bow(IVORY_BOW))}}
[role="listitem"]:nth-child(3n) [data-test-id="pin"]::before{background-image:${x.svg('bow-rose', bow(ROSE_BOW))}}
[role="listitem"] [data-test-id="pin"]:hover{transform:translateY(-5px) rotate(-.5deg)}
[data-test-id="search-box-container"]{box-shadow:inset 0 0 0 2px ${BLUSH},0 3px 0 ${BLUSH}!important}
h1,h2,h3{font-family:${SERIF}!important}
#VerticalNavContent{border-right:2px dotted ${BLUSH}!important}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('bow-rain', bowRain())} 0 0/640px 760px repeat;animation:ww-fall 36s linear infinite;z-index:0}
#__PWS_ROOT__{position:relative;z-index:1}
#VerticalNavContent::after{${resident(`left:calc(100vw - 170px);top:calc(100vh - 100px);width:140px;height:100px;background:${x.svg('bunny', bunnyPeek(INK))} center bottom/contain no-repeat;animation:ww-peek 17s ease-in-out infinite;z-index:700`)}}
#VerticalNavContent::before{${resident(`left:84px;top:calc(100vh - 96px);width:62px;height:80px;background:${x.svg('cherries', cherries())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 5.5s ease-in-out infinite;z-index:700`)}}
[data-test-id="header"]::before{${resident(`right:150px;top:22px;width:40px;height:26px;background:${x.svg('hearts', twoHearts())} center/contain no-repeat;animation:ww-twinkle 3.8s ease-in-out infinite;z-index:5`)}}
`,
};

export default {
  slug: 'coquette-bows',
  name: 'Coquette Bows',
  tags: ['coquette', 'bows', 'pink', 'pearls', 'girly'],
  palette,
  pictures: {
    /** The pink boudoir of bows, pearls and roses, under a cream veil so pages stay easy to read. */
    boudoir: (sharp) => scenePng(sharp, null, { width: 1920, draw: coquetteScene, wash: { color: PAGE, stops: [[0, 0.4], [0.5, 0.3], [1, 0.14]] } }),
  },
  drawings: { bow, lace, pearlSwag, rose, cherries, bunnyPeek, bowRain, twoHearts },
  themes: [calendarSubtle, spotifyThemed, youtubeBold, pinterestUltra],
};
void [bowBody, PEARL_DEFS];
