// Kawaii Dream: a Japanese spring. Cherry blossom pink, lavender, cream, mint and pastel blue; round everything.
import { scenePng, sprite, svgDoc } from '../art.mjs';
import { hexa } from '../color.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { roblox } from '../kits/roblox.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const INK = '#5c3f4b';
const PAGE = '#fff7f8';
const PAPER = '#ffffff';
const PINK = '#ec6f98';
const BLUSH = '#f9b9cb';
const LAVENDER = '#c7b5ee';
const MINT = '#a8dcc6';
const SKY = '#b3d8f4';
const CREAM = '#fff6e6';

const palette = { dark: false, accent: PINK, link: '#c44d7b', ramp: [[0, INK], [0.35, '#7d5c69'], [0.5, '#9b7c88'], [0.75, '#e6b6c6'], [0.87, '#f5d3dd'], [0.93, '#fbe3ea'], [0.965, '#fdeef2'], [1, PAGE]] };
/** The same site in cherry-blossom pink (for a header). */
const blossom = { accent: '#c2416f', link: '#7a3d5a', ramp: [[0, '#5c3046'], [0.35, '#7a4560'], [0.5, '#96607a'], [0.75, '#e58fab'], [0.87, '#ee9fb8'], [0.93, '#f3acc2'], [0.965, '#f6b5c9'], [1, '#f8bccd']] };

// ---------------------------------------------------------------------------------------------- drawings
const petalPath = 'M0 0C-8 -5 -8 -16 -3 -18L0 -15L3 -18C8 -16 8 -5 0 0Z';
const petal = (x, y, s, turn, fill) => `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${s})" d="${petalPath}" fill="${fill}"/>`;
/** One cherry blossom. */
const sakura = (fill = '#ffc4d4', heart = '#f49db6') => svgDoc(48, 48, [0, 72, 144, 216, 288].map((a) => petal(24, 24, 1.15, a, fill)).join('') + `<circle cx="24" cy="24" r="3.4" fill="${heart}"/>` + [0, 72, 144, 216, 288].map((a) => `<circle cx="${(24 + 6.5 * Math.sin((a * Math.PI) / 180)).toFixed(1)}" cy="${(24 - 6.5 * Math.cos((a * Math.PI) / 180)).toFixed(1)}" r="1" fill="#fff3c4"/>`).join(''));
/** Petals in the air, far apart: a tile for a tall strip that slides down. */
const petals = () => svgDoc(640, 720, petal(90, 120, 1.1, 30, '#ffc4d4') + petal(430, 60, 0.9, -50, '#ffd3de') + petal(280, 330, 1.2, 110, '#ffb8cc') + petal(560, 420, 0.8, 200, '#ffd3de') + petal(140, 560, 1, -120, '#ffc4d4') + petal(380, 640, 0.9, 70, '#ffb8cc'));
/** A small festival lantern with no glow around it, for hanging inside a header. */
const lampion = () => svgDoc(40, 70, `<path d="M20 0V10" stroke="#7a5660" stroke-width="2"/><rect x="12" y="9" width="16" height="5" rx="2" fill="#5d4650"/><ellipse cx="20" cy="31" rx="17" ry="17" fill="#f4736d"/><ellipse cx="14" cy="31" rx="7" ry="16" fill="#fff" opacity=".22"/><path d="M5 24q15 4 30 0M3.5 31q16.500 4 33 0M5 38q15 4 30 0" fill="none" stroke="#c94a4b" stroke-width="1" opacity=".6"/><rect x="12" y="47" width="16" height="5" rx="2" fill="#5d4650"/><path d="M20 52V60M17 58V66M23 58V66M20 58V69" fill="none" stroke="#f2c14e" stroke-width="1.6" stroke-linecap="round"/>`);
const cloudlet = (fill = '#ffffff') => svgDoc(120, 60, `<path d="M18 50C2 50 0 32 15 29C14 13 36 7 46 18C54 0 84 1 88 20C104 17 118 28 114 40C112 47 106 50 99 50Z" fill="${fill}"/>`);

// ---------------------------------------------------------------------------------------------- shared pieces
const FONT = `"Nunito","Quicksand","M PLUS Rounded 1c","Varela Round","Arial Rounded MT Bold","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#f6cfdb', lineDeep: '#efb7c8', hover: '#fde6ec', active: '#fbd3de', muted: '#8a6b77',
  accent: PINK, accentHover: '#f285a9', accentDeep: '#d4527d', accentInk: '#ffffff', soft: '#fde8ee', softHover: '#fbd7e1', shade: '#8a4a62', link: '#c44d7b',
  chipOn: LAVENDER, chipOnInk: '#463768', scroll: '#f3a4bd', tooltip: '#7a5667', tooltipInk: '#fff',
  font: FONT, r: { card: 22, chip: 20, btn: 22, thumb: 16, menu: 20 },
  progress: `linear-gradient(90deg,${PINK},${LAVENDER})`,
  header: { palette: blossom, bg: `linear-gradient(#f9c1d1,#f5a9bf)`, ink: '#5c3046', edge: '#ee97b2', search: '#fffafb', searchInk: INK, searchLine: '#fbd5df', searchBtn: '#fde3ea', searchBtnHover: '#fff', logoFilter: 'none' },
};
const KEYFRAMES = `
@keyframes ww-fall{from{transform:translate3d(0,-720px,0)}to{transform:translate3d(-90px,0,0)}}
@keyframes ww-peek{0%,58%,100%{transform:translateY(62%)}66%,92%{transform:translateY(6%)}}
@keyframes ww-sway{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2.5deg)}}
@keyframes ww-hop{0%,86%,100%{transform:translateY(0)}90%{transform:translateY(-9px)}94%{transform:translateY(0)}97%{transform:translateY(-4px)}}
@keyframes ww-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

// ---------------------------------------------------------------------------------------------- Roblox, Subtle
const robloxSubtle = {
  site: 'roblox',
  intensity: 'subtle',
  title: 'Kawaii Dream for Roblox · Subtle',
  description: 'Roblox with a gentle spring touch: blush and cream in place of grey, rounder corners on every game and button, cherry-pink actions, and one small blossom by the logo.',
  url: 'https://www.roblox.com/charts',
  compatNotes: "Checked signed out on Roblox's Charts, a full chart list, a game's page, Marketplace and search results, with the search suggestions and filter menu open, in Roblox's light and dark modes. Colours and shapes only: nothing is moved, hidden or animated.",
  css: (x) => `
${roblox(x, T, 1)}
#header.rbx-header{border-bottom:2px solid transparent!important;border-image:linear-gradient(90deg,${BLUSH},${LAVENDER},${SKY},${MINT}) 1!important}
.rbx-header .navbar-header,.rbx-header .rbx-navbar-header{position:relative}
.rbx-header .navbar-header::after,.rbx-header .rbx-navbar-header::after{content:"";position:absolute;right:-6px;top:3px;width:16px;height:16px;background:${x.svg('sakura', sakura())} center/contain no-repeat;pointer-events:none}
.rbx-body .game-card-thumb-container{box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${T.line}}
.rbx-body .game-card-container:hover .game-card-thumb-container{box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${PINK}}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Themed
const twitchThemed = {
  site: 'twitch',
  intensity: 'themed',
  title: 'Kawaii Dream for Twitch · Themed',
  description: 'Twitch in spring pastels: a blossom-pink top bar, a sky of petals and little clouds behind the streams, round candy-coloured tags, and a lucky cat sitting with your channels.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel, videos and search pages, in Twitch's dark and light modes. The cat and the petals never take a click; nothing is animated.",
  css: (x) => `
${twitch(x, { ...T, sideBg: '#fff0f4' }, 2, { pageBg: `${x.svg('petals', petals())} 0 0/640px 720px,${x.svg('cloudlet', cloudlet())} 8% 120px/150px auto no-repeat,${x.svg('cloudlet', cloudlet())} 86% 300px/110px auto no-repeat,linear-gradient(#ffeef3,#f4ecff 55%,#eaf5ff)` })}
.side-nav{position:relative;border-right:2px dashed ${BLUSH}!important}
.side-nav::after{content:"";position:absolute;left:50%;bottom:4px;width:92px;height:106px;margin-left:-46px;background:${x.svg('neko', sprite('kawaii', 'neko'))} center bottom/contain no-repeat;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:42px;height:48px;margin-left:-21px}
.side-nav .side-bar-contents{padding-bottom:112px}
${sideNavFade('#fff0f4')}
.top-nav__menu::after{content:"";position:absolute;left:310px;top:10px;width:26px;height:26px;background:${x.svg('sakura', sakura('#fff', '#f9b9cb'))} center/contain no-repeat;pointer-events:none}
.tw-tower article,.tw-tower .game-card{background:${hexa(PAPER, 0.9)};border:2px solid ${T.line};border-radius:${T.r.card}px;padding:6px 6px 4px;box-sizing:border-box;transition:border-color .2s ease,box-shadow .2s ease}
.tw-tower article:hover,.tw-tower .game-card:hover{border-color:${PINK};box-shadow:0 4px 0 ${BLUSH}}
.tw-hover-accent-effect>div,.tw-hover-accent-effect__children{transform:none!important}
.tw-hover-accent-effect>div:not(:last-child){display:none!important}
.tw-tag{background:#fff!important;border:1.5px solid ${T.line}}
.tw-tower article:nth-child(3n+1) .tw-tag,.tw-tower>div:nth-child(3n+1) .tw-tag{border-color:${LAVENDER}}
.tw-tower>div:nth-child(3n+2) .tw-tag{border-color:${MINT}}
.directory-header__filters,[data-a-target="browse-type-tab-list"]{background:${hexa(PAPER, 0.85)};border-radius:${T.r.card}px;padding:6px 12px}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Bold
const youtubeBold = {
  site: 'youtube',
  intensity: 'bold',
  title: 'Kawaii Dream for YouTube · Bold',
  description: 'YouTube in cherry-blossom season: a pastel spring behind your videos, a blossom-pink header, soft round cards, petals drifting down, a branch in bloom and a lucky cat who pops up to say hello.',
  url: 'https://www.youtube.com/hashtag/cherryblossom',
  compatNotes: "Checked signed out on YouTube's home, hashtag, watch, channel and Shorts pages, in light and in dark mode. The cat, the branch and the petals never take a click, and stop moving when your device asks for reduced motion. Also checked signed in on the home feed and a watch page with comments, in light mode. YouTube's own video player is left as it is.",
  css: (x) => `
${youtube(x, T, 3, { scene: `#ffeef2 ${x.pic('spring')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
ytd-masthead::after{content:"";position:fixed;right:40px;top:calc(100vh - 79px);width:128px;height:79px;background:${x.svg('neko-peek', sprite('kawaii', 'peek'))} center bottom/contain no-repeat;animation:ww-peek 18s ease-in-out infinite;pointer-events:none;z-index:2030}
ytd-app::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg('petals', petals())} 0 0/640px 720px repeat;animation:ww-fall 30s linear infinite;z-index:-1}
#masthead-container::before{content:"";position:absolute;right:-8px;top:48px;width:230px;height:108px;background:${x.svg('branch', sprite('kawaii', 'branch'))} right top/contain no-repeat;transform-origin:100% 0;animation:ww-sway 7s ease-in-out infinite;pointer-events:none;z-index:1;opacity:.96}
@media (max-width:900px){#masthead-container::before{display:none}}
ytd-rich-item-renderer:hover{transform:translateY(-4px) rotate(-.4deg)}
.ytChipShapeChip{box-shadow:0 2px 0 ${T.lineDeep}}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Ultra
const pinterestUltra = {
  site: 'pinterest',
  intensity: 'ultra',
  title: 'Kawaii Dream for Pinterest · Ultra',
  description: 'Pinterest as a pastel spring festival: Mount Fuji and blossom behind your pins, every pin a candy-coloured sticker card, petals tumbling down, a paper lantern swaying, and a lucky cat, a rice ball and a dango who hop, peek and bob along the bottom of the page.',
  url: 'https://www.pinterest.com/search/pins/?q=cherry%20blossom%20aesthetic',
  compatNotes: "Checked signed in on Pinterest's home feed, Explore, search results, a pin's own page, your boards, and the notifications and Create panels, in Pinterest's light mode. The characters, lantern and petals never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#fdeaf0' }, 4, { scene: `#ffeef2 ${x.pic('spring')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
[data-test-id="pin"]{border-width:2px;border-radius:26px;padding:6px 6px 3px}
[role="listitem"]:nth-child(4n+1) [data-test-id="pin"]{border-color:${BLUSH};box-shadow:0 4px 0 ${BLUSH},0 12px 22px ${hexa('#8a4a62', 0.12)}}
[role="listitem"]:nth-child(4n+2) [data-test-id="pin"]{border-color:${LAVENDER};box-shadow:0 4px 0 ${LAVENDER},0 12px 22px ${hexa('#8a4a62', 0.12)}}
[role="listitem"]:nth-child(4n+3) [data-test-id="pin"]{border-color:${MINT};box-shadow:0 4px 0 ${MINT},0 12px 22px ${hexa('#8a4a62', 0.12)}}
[role="listitem"]:nth-child(4n) [data-test-id="pin"]{border-color:${SKY};box-shadow:0 4px 0 ${SKY},0 12px 22px ${hexa('#8a4a62', 0.12)}}
[role="listitem"] [data-test-id="pin"]:hover{transform:translateY(-5px) rotate(-.6deg)}
[data-test-id="search-box-container"]{box-shadow:inset 0 0 0 2px ${BLUSH},0 3px 0 ${BLUSH}!important}
[data-test-id="one-bar-pill"]>div{box-shadow:0 3px 0 ${hexa(INK, 0.1)};transition:transform .2s ease}
[data-test-id="one-bar-pill"]>div:hover{transform:translateY(-2px)}
#VerticalNavContent{border-right:2px dashed ${BLUSH}!important}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg('petals', petals())} 0 0/640px 720px repeat;animation:ww-fall 28s linear infinite;z-index:0}
#__PWS_ROOT__{position:relative;z-index:1}
#VerticalNavContent::after{content:"";position:fixed;left:calc(100vw - 146px);top:calc(100vh - 120px);width:104px;height:120px;background:${x.svg('neko', sprite('kawaii', 'neko'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-hop 9s ease-in-out infinite;pointer-events:none;z-index:700}
#VerticalNavContent::before{content:"";position:fixed;left:84px;top:calc(100vh - 78px);width:78px;height:78px;background:${x.svg('onigiri', sprite('kawaii', 'onigiri'))} center bottom/contain no-repeat;animation:ww-peek 20s ease-in-out -6s infinite;pointer-events:none;z-index:700}
[data-test-id="header-background"]::before{content:"";position:fixed;right:150px;top:calc(100vh - 82px);width:40px;height:88px;background:${x.svg('dango', sprite('kawaii', 'dango'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-sway 5s ease-in-out infinite;pointer-events:none;z-index:700}
[data-test-id="header"]::before{content:"";position:fixed;right:140px;top:0;width:34px;height:60px;z-index:5;background:${x.svg('lantern', lampion())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 6s ease-in-out infinite;pointer-events:none}
[data-test-id="header"]::after{content:"";position:fixed;right:184px;top:26px;width:24px;height:24px;z-index:5;background:${x.svg('star', sprite('kawaii', 'star'))} center/contain no-repeat;animation:ww-float 4s ease-in-out infinite;pointer-events:none}
`,
};

export default {
  slug: 'kawaii-dream',
  name: 'Kawaii Dream',
  tags: ['kawaii', 'sakura', 'pastel', 'pink', 'cute'],
  palette,
  pictures: {
    /** The spring valley under a pale veil, so a page stays readable on it. */
    spring: (sharp) => scenePng(sharp, 'kawaii', { width: 1920, wash: { color: PAGE, stops: [[0, 0.74], [0.5, 0.55], [1, 0.22]] } }),
  },
  drawings: { sakura, petals, cloudlet, lampion },
  tokens: T,
  themes: [robloxSubtle, twitchThemed, youtubeBold, pinterestUltra],
};
export { T, KEYFRAMES, sakura, petals, cloudlet, FONT, blossom, INK, PAGE, PAPER, PINK, BLUSH, LAVENDER, MINT, SKY, CREAM };
