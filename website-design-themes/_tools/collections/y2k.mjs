// Y2K Sparkle: chrome hearts, butterflies and glitter. Hot pink, lilac and baby blue; bubbly and bright.
import { scenePng, svgDoc } from '../art.mjs';
import { at, butterfly, butterflyBody, chromeHeart, chromeHeartBody, flutter, glitter, sparkleBody, y2kScene, Y2K_DEFS } from '../art2.mjs';
import { hexa } from '../color.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { roblox } from '../kits/roblox.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const INK = '#3b1c4f';
const PAGE = '#fcf5ff';
const PAPER = '#ffffff';
const HOT = '#ff4fa8';
const LILAC = '#b58bff';
const VIOLET = '#8a3dff';
const BABY = '#86cfff';

const palette = { dark: false, accent: HOT, link: VIOLET, ramp: [[0, INK], [0.35, '#5c3f6e'], [0.5, '#80679a'], [0.75, '#d8bff0'], [0.87, '#ecdcfb'], [0.93, '#f4eafd'], [0.965, '#f8f0fe'], [1, PAGE]] };
/** The same site on the candy gradient (for a header), with white words. */
const candy = { accent: '#ffffff', link: '#ffffff', ramp: [[0, '#ffffff'], [0.35, '#fff3fb'], [0.5, '#ffe6f6'], [0.75, '#f5b4e2'], [0.87, '#eaa0dc'], [0.93, '#e293d8'], [0.965, '#dc8bd5'], [1, '#d684d2']] };

const FONT = `"Trebuchet MS","Nunito","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const GRADIENT = `linear-gradient(90deg,#ff7cc2,#c38cff 55%,#8fd0ff)`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#ecd8fb', lineDeep: '#dcbff5', hover: '#f6ebff', active: '#f0dcff', muted: '#6f5584',
  accent: HOT, accentHover: '#ff72bb', accentDeep: '#d92f87', accentInk: '#ffffff', soft: '#f6edff', softHover: '#eedfff', shade: '#4a1f66', link: VIOLET,
  chipOn: VIOLET, chipOnInk: '#ffffff', scroll: '#d59cff', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 24, chip: 20, btn: 22, thumb: 16, menu: 18 },
  progress: `linear-gradient(90deg,${HOT},${LILAC},${BABY})`,
  header: { palette: candy, bg: GRADIENT, ink: '#ffffff', edge: '#ffffff', search: '#ffffff', searchInk: INK, searchLine: '#f3d6ff', searchBtn: '#ffe3f4', searchBtnInk: INK, searchBtnHover: '#ffffff', logoFilter: 'brightness(0) invert(1)' },
};
const KEYFRAMES = `
@keyframes ww-twinkle{0%,100%{opacity:.2}50%{opacity:1}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-8px) rotate(4deg)}}
@keyframes ww-flight{0%{transform:translate(-10vw,58vh) rotate(12deg)}20%{transform:translate(20vw,34vh) rotate(-10deg)}45%{transform:translate(50vw,52vh) rotate(10deg)}70%{transform:translate(78vw,26vh) rotate(-8deg)}100%{transform:translate(110vw,44vh) rotate(10deg)}}
@keyframes ww-flap{from{scale:1 1}to{scale:.45 1}}
@keyframes ww-shine{from{background-position:0 0}to{background-position:220px 0}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
/** A holographic rim for a card: a gradient border drawn with two backgrounds. */
const holo = (fill = PAPER) => `border:2.5px solid transparent!important;background:linear-gradient(${fill},${fill}) padding-box,linear-gradient(135deg,#ff9ad5,#c9a6ff,#9fdcff,#ffd1f0) border-box!important`;
const twinkles = () => svgDoc(56, 30, at(14, 16, 1.1, sparkleBody('#ffffff')) + at(38, 9, 0.6, sparkleBody('#ffe3f6')) + at(44, 24, 0.45, sparkleBody('#e3d4ff')));

// ---------------------------------------------------------------------------------------------- Pinterest, Subtle
const pinterestSubtle = {
  site: 'pinterest',
  intensity: 'subtle',
  title: 'Y2K Sparkle for Pinterest · Subtle',
  description: 'Pinterest with a little 2000s shine: lilac and cotton-candy instead of grey, hot pink for what you can press, rounder pins and pills, a candy-gradient glow around the search box, and one tiny chrome heart.',
  url: 'https://www.pinterest.com/search/pins/?q=y2k%20aesthetic',
  compatNotes: 'Checked signed in on Pinterest’s home feed and search results, in Pinterest’s light mode. Colours and shapes only: nothing is moved, hidden or animated.',
  css: (x) => `
${pinterest(x, T, 1)}
[data-test-id="search-box-container"]:focus-within{box-shadow:inset 0 0 0 2px ${LILAC},0 0 0 4px ${hexa(HOT, 0.18)}!important}
#VerticalNavContent::after{content:"";position:absolute;left:50%;top:62px;width:26px;height:22px;margin-left:-13px;background:${x.svg('chrome-heart', chromeHeart())} center/contain no-repeat;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Themed
const youtubeThemed = {
  site: 'youtube',
  intensity: 'themed',
  title: 'Y2K Sparkle for YouTube · Themed',
  description: 'YouTube, totally 2000s: a pink-to-lilac-to-baby-blue gradient header, a chrome heart by the logo, glitter scattered over a lilac page, bubbly rounded videos and hot-pink everything you can press.',
  url: 'https://www.youtube.com/results?search_query=y2k+aesthetic',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. The heart and the glitter never take a click; nothing is animated. YouTube’s own video player is left as it is.',
  css: (x) => `
${youtube(x, T, 2)}
ytd-app{background-image:${x.svg('glitter', glitter(['#ffb3e0', '#d6bfff', '#b5e2ff']))},linear-gradient(${PAGE},#f6ecff 50%,#eef6ff)!important;background-size:400px 400px,100% 100%!important;background-attachment:fixed!important}
#masthead-container::before{content:"";position:absolute;left:198px;top:13px;width:34px;height:29px;background:${x.svg('chrome-heart', chromeHeart())} center/contain no-repeat;pointer-events:none;z-index:1}
@media (max-width:1100px){#masthead-container::before{display:none}}
ytd-thumbnail a.ytd-thumbnail,yt-thumbnail-view-model{box-shadow:0 0 0 2.5px #ffffff,0 0 0 4.5px ${hexa(LILAC, 0.6)}}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Bold
const twitchBold = {
  site: 'twitch',
  intensity: 'Bold'.toLowerCase(),
  title: 'Y2K Sparkle for Twitch · Bold',
  description: 'Twitch in a 2000s dream: chrome hearts and butterflies floating over a cotton-candy sky behind the streams, a candy-gradient top bar, holographic stream cards, glitter twinkling and a butterfly fluttering across the page.',
  url: 'https://www.twitch.tv/directory/category/just-chatting',
  compatNotes: 'Checked signed out on Twitch category and channel pages, in Twitch’s dark and light modes. The butterfly, heart and glitter never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${twitch(x, { ...T, veil: 0.26 }, 3, { scene: `#f2e4ff ${x.pic('dream')} center/cover no-repeat fixed` })}
${KEYFRAMES}
body::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('glitter', glitter())} 0 0/400px 400px;animation:ww-twinkle 4.5s ease-in-out infinite;z-index:0}
#root{position:relative;z-index:1}
.top-nav__menu::before{${resident(`left:0;top:0;width:58px;height:48px;background:${x.svg('butterfly', butterfly())} center/contain no-repeat;animation:ww-flight 40s linear infinite,ww-flap .38s ease-in-out infinite alternate;z-index:1200`)}}
.side-nav{position:relative}
.side-nav::after{content:"";position:absolute;left:50%;bottom:20px;width:70px;height:60px;margin-left:-35px;background:${x.svg('chrome-heart', chromeHeart())} center/contain no-repeat;animation:ww-bob 4.6s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:34px;height:29px;margin-left:-17px}
.side-nav .side-bar-contents{padding-bottom:96px}
${sideNavFade('#f8f0fe')}
.tw-tower article,.tw-tower .game-card{${holo()}}
.tw-tower article:hover,.tw-tower .game-card:hover{box-shadow:0 0 20px ${hexa(HOT, 0.3)},0 10px 24px ${hexa('#4a1f66', 0.2)}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Ultra
const robloxUltra = {
  site: 'roblox',
  intensity: 'ultra',
  title: 'Y2K Sparkle for Roblox · Ultra',
  description: 'Roblox as a 2000s dreamland: a cotton-candy sky of chrome hearts, butterflies and stars behind the games, a candy-gradient top bar, holographic game tiles that glow when you reach for them, glitter twinkling everywhere, butterflies fluttering by and a chrome heart bobbing in the corner.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed out on Roblox’s Charts, a game’s page and Marketplace, in Roblox’s light and dark modes. The butterflies, heart and glitter never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${roblox(x, { ...T, veil: 0.3 }, 3, { scene: `#f2e4ff ${x.pic('dream')} center/cover no-repeat fixed` })}
${KEYFRAMES}
.rbx-body::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('glitter', glitter())} 0 0/400px 400px;animation:ww-twinkle 4s ease-in-out infinite;z-index:0}
.rbx-body #wrap{position:relative;z-index:1}
.rbx-body .game-card-container{${holo()}}
.rbx-body .game-card-container:hover{box-shadow:0 0 22px ${hexa(HOT, 0.35)},0 12px 24px ${hexa('#4a1f66', 0.2)}!important}
.rbx-body h1,.rbx-body .container-header h2{background:linear-gradient(90deg,#ff4fa8,#8a3dff,#3aa8ff);-webkit-background-clip:text;background-clip:text;color:transparent!important}
#header.rbx-header::before{${resident(`left:0;top:0;width:60px;height:50px;background:${x.svg('butterfly', butterfly())} center/contain no-repeat;animation:ww-flight 38s linear infinite,ww-flap .36s ease-in-out infinite alternate;z-index:950`)}}
#header.rbx-header::after{${resident(`left:0;top:0;width:52px;height:44px;background:${x.svg('butterfly-blue', butterfly('url(#bw2)'))} center/contain no-repeat;animation:ww-flight 55s linear -20s infinite,ww-flap .42s ease-in-out infinite alternate;z-index:950`)}}
.rbx-header .navbar-header::before,.rbx-header .rbx-navbar-header::before{${resident(`right:18px;top:calc(100vh - 82px);width:76px;height:64px;background:${x.svg('chrome-heart', chromeHeart())} center/contain no-repeat;animation:ww-bob 4.4s ease-in-out infinite;z-index:950`)}}
.rbx-header .navbar-header::after,.rbx-header .rbx-navbar-header::after{content:"";position:absolute;right:-30px;top:6px;width:30px;height:16px;background:${x.svg('twinkles', twinkles())} center/contain no-repeat;animation:ww-twinkle 2.8s ease-in-out infinite;pointer-events:none}
`,
};

export default {
  slug: 'y2k-sparkle',
  name: 'Y2K Sparkle',
  tags: ['y2k', 'sparkle', 'butterflies', 'pink', 'lilac'],
  palette,
  pictures: {
    /** The cotton-candy dreamland, under a soft veil. */
    dream: (sharp) => scenePng(sharp, null, { width: 1920, draw: y2kScene, wash: { color: PAGE, stops: [[0, 0.34], [0.5, 0.24], [1, 0.1]] } }),
  },
  drawings: { chromeHeart, butterfly, glitter, flutter, twinkles },
  themes: [pinterestSubtle, youtubeThemed, twitchBold, robloxUltra],
};
void [butterflyBody, chromeHeartBody, Y2K_DEFS];
