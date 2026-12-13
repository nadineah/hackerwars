// Fairy Garden: a sunny clearing of toadstools, flowers, fairy lights and butterflies. Moss, sage, blush and lilac.
import { scenePng, svgDoc } from '../art.mjs';
import { at, sparkleBody } from '../art2.mjs';
import { fairy, fairyDust, fairyLights, fairyScene, flowerBody, gardenButterfly, GB_DEFS, petalDrift, toadstoolBody, toadstools } from '../art3.mjs';
import { hexa } from '../color.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { roblox } from '../kits/roblox.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#2f4a35';
const PAGE = '#f8fbf1';
const PAPER = '#ffffff';
const MOSS = '#5f9a5a';
const PINK = '#e67fa2';
const SAGE = '#cfe6c1';

const palette = { dark: false, accent: PINK, link: '#4f8a4a', ramp: [[0, INK], [0.35, '#4f6b54'], [0.5, '#728d76'], [0.75, '#bcd8b0'], [0.87, '#dbeccf'], [0.93, '#e8f3e0'], [0.965, '#f0f7ea'], [1, PAGE]] };
const sage = { accent: '#d9688f', link: '#3f7a3a', ramp: [[0, INK], [0.35, '#45634a'], [0.5, '#678a6b'], [0.75, '#a9cf98'], [0.87, '#b9d9a9'], [0.93, '#c1deb2'], [0.965, '#c6e1b8'], [1, '#cbe4bd']] };
const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#dcebd2', lineDeep: '#c6dfb8', hover: '#ecf5e4', active: '#dcedd0', muted: '#5d7562',
  accent: PINK, accentHover: '#ee97b5', accentDeep: '#c9587f', accentInk: '#ffffff', soft: '#eef6e7', softHover: '#e1efd6', shade: '#26402c', link: '#4f8a4a',
  chipOn: MOSS, chipOnInk: '#ffffff', scroll: '#a9cf98', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 22, chip: 20, btn: 22, thumb: 16, menu: 18 },
  progress: `linear-gradient(90deg,${MOSS},${PINK})`,
  header: { palette: sage, bg: 'linear-gradient(#dff0d3,#c9e4b9)', ink: INK, edge: '#b2d4a1', search: '#ffffff', searchInk: INK, searchLine: '#cfe4c2', searchBtn: '#eaf5e2', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const KEYFRAMES = `
@keyframes ww-fall{from{transform:translate3d(0,-760px,0)}to{transform:translate3d(-60px,0,0)}}
@keyframes ww-twinkle{0%,100%{opacity:.2}50%{opacity:1}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-10px) rotate(4deg)}}
@keyframes ww-flight{0%{transform:translate(-10vw,60vh) rotate(12deg)}22%{transform:translate(22vw,36vh) rotate(-10deg)}48%{transform:translate(52vw,54vh) rotate(10deg)}74%{transform:translate(80vw,30vh) rotate(-8deg)}100%{transform:translate(110vw,46vh) rotate(10deg)}}
@keyframes ww-flap{from{scale:1 1}to{scale:.45 1}}
@keyframes ww-glow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.35)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
const toadstool = () => svgDoc(40, 40, at(20, 38, 0.72, toadstoolBody()));
const flowerPin = () => svgDoc(30, 30, at(15, 15, 1, flowerBody('#f6b3c8')));
const LIGHTS = (x, h = 20) => `${x.svg('lights', fairyLights(180))} 0 0/${Math.round((180 * h) / 26)}px ${Math.round((34 * h) / 26)}px repeat-x`;

// ---------------------------------------------------------------------------------------------- Roblox, Subtle
const robloxSubtle = {
  site: 'roblox',
  intensity: 'subtle',
  title: 'Fairy Garden for Roblox · Subtle',
  description: 'Roblox with a touch of the fairy garden: soft sage and cream instead of grey, blossom pink for what you can press, rounder game tiles, and one tiny toadstool beside the logo.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed out on Roblox’s Charts, in Roblox’s light and dark modes. Colours and shapes only: nothing is moved, hidden or animated.',
  css: (x) => `
${roblox(x, T, 1)}
.rbx-header .navbar-header::after,.rbx-header .rbx-navbar-header::after{content:"";position:absolute;right:-26px;top:5px;width:22px;height:22px;background:${x.svg('toadstool', toadstool())} center/contain no-repeat;pointer-events:none}
.rbx-body .game-card-thumb-container{box-shadow:0 0 0 2px #ffffff,0 0 0 3.5px ${SAGE}}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Themed
const youtubeThemed = {
  site: 'youtube',
  intensity: 'themed',
  title: 'Fairy Garden for YouTube · Themed',
  description: 'YouTube in a fairy garden: a soft sage header strung with glowing fairy lights, a little toadstool by the logo, fairy dust scattered over a dewy green page, and blossom-pink buttons.',
  url: 'https://www.youtube.com/results?search_query=fairycore+aesthetic',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. The lights, toadstool and fairy dust never take a click; nothing is animated. YouTube’s own video player is left as it is.',
  css: (x) => `
${youtube(x, T, 2)}
ytd-app{background-image:${x.svg('dust', fairyDust())},linear-gradient(${PAGE},#eef6e5)!important;background-size:420px 420px,100% 100%!important;background-attachment:fixed!important}
ytd-masthead::before{content:"";position:absolute;left:0;right:0;bottom:-6px;height:20px;background:${LIGHTS(x)};pointer-events:none;z-index:1}
#masthead-container::before{content:"";position:absolute;left:198px;top:10px;width:34px;height:34px;background:${x.svg('toadstool', toadstool())} center/contain no-repeat;pointer-events:none;z-index:1}
@media (max-width:1100px){#masthead-container::before{display:none}}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Bold
const twitchBold = {
  site: 'twitch',
  intensity: 'bold',
  title: 'Fairy Garden for Twitch · Bold',
  description: 'Twitch in a sunlit fairy clearing: flowers, toadstools and ferns behind the streams, a sage top bar strung with glowing fairy lights, petal-soft stream cards, fairy dust twinkling and a butterfly fluttering across.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: 'Checked signed out on Twitch category and channel pages, in Twitch’s dark and light modes. The butterfly, lights and toadstools never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${twitch(x, { ...T, veil: 0.26 }, 3, { scene: `#eaf5df ${x.pic('garden')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
.top-nav__menu{position:relative}
.top-nav__menu::after{content:"";position:absolute;left:0;right:0;bottom:0;height:20px;background:${LIGHTS(x)};animation:ww-glow 3.4s ease-in-out infinite;pointer-events:none;z-index:3}
.top-nav__menu::before{${resident(`left:0;top:0;width:52px;height:43px;background:${x.svg('butterfly', gardenButterfly())} center/contain no-repeat;animation:ww-flight 42s linear infinite,ww-flap .4s ease-in-out infinite alternate;z-index:1200`)}}
body::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('dust', fairyDust())} 0 0/420px 420px;animation:ww-twinkle 4.4s ease-in-out infinite;z-index:0}
#root{position:relative;z-index:1}
.side-nav{position:relative}
.side-nav::after{content:"";position:absolute;left:50%;bottom:8px;width:90px;height:70px;margin-left:-45px;background:${x.svg('toadstools', toadstools())} center bottom/contain no-repeat;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:40px;height:31px;margin-left:-20px}
.side-nav .side-bar-contents{padding-bottom:96px}
${sideNavFade('#f0f7ea')}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Ultra
const pinterestUltra = {
  site: 'pinterest',
  intensity: 'ultra',
  title: 'Fairy Garden for Pinterest · Ultra',
  description: 'Pinterest as an enchanted garden: a meadow of flowers and toadstools behind your pins, fairy lights glowing along the top bar, a blossom tucked on every pin, petals and fairy dust drifting, butterflies fluttering by, and a little fairy hovering in the corner beside a ring of toadstools.',
  url: 'https://www.pinterest.com/search/pins/?q=fairycore',
  compatNotes: 'Checked signed in on Pinterest’s search results and a pin’s own page, in Pinterest’s light mode. The fairy, butterflies, petals and lights never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#eef6e7' }, 4, { scene: `#eaf5df ${x.pic('garden')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
[data-test-id="header-background"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:18px;background:${LIGHTS(x, 18)};animation:ww-glow 3.4s ease-in-out infinite;pointer-events:none}
[data-test-id="pin"]{position:relative;border:2px solid ${SAGE}!important;border-radius:24px!important;box-shadow:0 4px 0 ${SAGE},0 12px 24px ${hexa('#26402c', 0.12)}!important}
[data-test-id="pin"]::before{content:"";position:absolute;right:-6px;top:-6px;width:26px;height:26px;background:${x.svg('flower', flowerPin())} center/contain no-repeat;pointer-events:none;z-index:4}
[role="listitem"] [data-test-id="pin"]:hover{transform:translateY(-5px) rotate(.5deg)}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 760px);background:${x.svg('petals', petalDrift())} 0 0/640px 760px repeat;animation:ww-fall 38s linear infinite;z-index:0}
#__PWS_ROOT__{position:relative;z-index:1}
[data-test-id="header-background"]::before{${resident(`left:calc(100vw - 120px);top:calc(100vh - 210px);width:84px;height:84px;background:${x.svg('fairy', fairy())} center/contain no-repeat;animation:ww-bob 4.6s ease-in-out infinite;z-index:700`)}}
[data-test-id="header"]::after{${resident(`left:calc(100vw - 150px);top:calc(100vh - 84px);width:110px;height:84px;background:${x.svg('toadstools', toadstools())} center bottom/contain no-repeat;z-index:700`)}}
[data-test-id="header"]::before{${resident(`left:0;top:0;width:48px;height:40px;background:${x.svg('butterfly', gardenButterfly())} center/contain no-repeat;animation:ww-flight 46s linear infinite,ww-flap .4s ease-in-out infinite alternate;z-index:701`)}}
`,
};

export default {
  slug: 'fairy-garden',
  name: 'Fairy Garden',
  tags: ['fairycore', 'garden', 'mushrooms', 'green', 'pink'],
  palette,
  pictures: {
    garden: (sharp) => scenePng(sharp, null, { width: 1920, draw: fairyScene, wash: { color: PAGE, stops: [[0, 0.4], [0.5, 0.26], [1, 0.08]] } }),
  },
  drawings: { toadstool, toadstools, fairy, fairyLights, fairyDust, gardenButterfly, petalDrift, flowerPin },
  themes: [robloxSubtle, youtubeThemed, twitchBold, pinterestUltra],
};
void [sparkleBody, GB_DEFS, youtubeHide];
