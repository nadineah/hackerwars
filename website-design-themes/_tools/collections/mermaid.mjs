// Mermaid Lagoon: shells, pearls, bubbles and coral under clear water. Aqua, seafoam, lilac and pearl pink.
import { scenePng, svgDoc } from '../art.mjs';
import { at, bubbleBody, bubbles, clamPearl, fish, mermaidScene, mermaidTail, SEA_DEFS, shell, shellBody, starfishBody, wave } from '../art2.mjs';
import { hexa } from '../color.mjs';
import { roblox } from '../kits/roblox.mjs';
import { spotify } from '../kits/spotify.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const INK = '#17404f';
const PAGE = '#f1fbfa';
const PAPER = '#ffffff';
const AQUA = '#29a9b5';
const LILAC = '#8c74d8';
const SEAFOAM = '#c4f0e9';

const palette = { dark: false, accent: AQUA, link: '#1f7f9e', ramp: [[0, INK], [0.35, '#3d6573'], [0.5, '#628896'], [0.75, '#a8dcdc'], [0.87, '#cdeeea'], [0.93, '#def5f1'], [0.965, '#e9f8f5'], [1, PAGE]] };
/** The same site in lagoon aqua (for a header). */
const lagoon = { accent: '#7a5fd0', link: '#0f5f74', ramp: [[0, INK], [0.35, '#2f5f6c'], [0.5, '#4f8592'], [0.75, '#7fcfd3'], [0.87, '#8fdadb'], [0.93, '#98dfdf'], [0.965, '#9ee2e2'], [1, '#a4e5e4']] };
/** The deep sea at night, for Spotify (always dark). */
const deep = { dark: true, accent: '#6fe0dc', link: '#9ff2ff', ramp: [[0, '#e6fbff'], [0.25, '#c9e8ee'], [0.45, '#94bccb'], [0.75, '#3f6f86'], [0.87, '#2a566c'], [0.93, '#1f465b'], [0.965, '#173a4e'], [0.985, '#112f41'], [1, '#0b2232']] };

const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#cbeae8', lineDeep: '#a9dbd9', hover: '#e3f6f4', active: '#cdeeea', muted: '#4f7682',
  accent: AQUA, accentHover: '#3fbdc8', accentDeep: '#1c8792', accentInk: '#ffffff', soft: '#e8f7f5', softHover: '#d6f0ed', shade: '#123c4a', link: '#1f7f9e',
  chipOn: LILAC, chipOnInk: '#ffffff', scroll: '#7fd0d4', tooltip: INK, tooltipInk: '#ffffff',
  font: FONT, r: { card: 22, chip: 20, btn: 22, thumb: 16, menu: 18 },
  progress: `linear-gradient(90deg,${AQUA},#b9a6ec)`,
  header: { palette: lagoon, bg: 'linear-gradient(#a8e8e6,#86d9db)', ink: INK, edge: '#6fc9cf', search: '#ffffff', searchInk: INK, searchLine: '#bfe8e7', searchBtn: '#d8f5f3', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const DD = {
  ink: '#e6fbff', page: '#0b2232', paper: '#0f2f43', line: '#2a566c', lineDeep: '#06141f', hover: '#163c53', active: '#1d4b63',
  accent: '#6fe0dc', accentHover: '#93ece8', accentDeep: '#2fb5b8', accentInk: '#06222c', soft: '#123850', softHover: '#18445e', shade: '#02080d',
  scroll: '#3f8ea0', tooltip: '#6fe0dc', tooltipInk: '#06222c', menu: '#123850',
  font: FONT, r: { card: 18, chip: 20, btn: 20, thumb: 12, menu: 14 }, paperAlpha: 0.56,
  progress: 'linear-gradient(90deg,#6fe0dc,#c9a6ff)', mainGlow: `linear-gradient(${hexa('#6fe0dc', 0.16)},transparent 320px)`,
  header: { bg: 'none' },
};
const KEYFRAMES = `
@keyframes ww-rise{from{transform:translate3d(0,0,0)}to{transform:translate3d(24px,-700px,0)}}
@keyframes ww-swim{0%{transform:translate(-12vw,0) scaleX(1)}48%{transform:translate(112vw,-30px) scaleX(1)}50%{transform:translate(112vw,-30px) scaleX(-1)}98%{transform:translate(-12vw,10px) scaleX(-1)}100%{transform:translate(-12vw,0) scaleX(1)}}
@keyframes ww-flick{0%,70%,100%{transform:rotate(0) translateY(0)}76%{transform:rotate(-10deg) translateY(-6px)}84%{transform:rotate(8deg) translateY(-3px)}92%{transform:rotate(-3deg) translateY(0)}}
@keyframes ww-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}
@keyframes ww-glimmer{0%,100%{opacity:.55}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
const shellStar = () => svgDoc(96, 60, at(32, 30, 1, shellBody(), -8) + at(74, 38, 0.7, starfishBody('#ffb07c'), 16), SEA_DEFS);
const school = () => svgDoc(150, 70, at(30, 26, 0.9, fishBody2('#ff9fbd', '#ffd1df')) + at(92, 18, 0.7, fishBody2('#b9a3ef', '#e2d6ff')) + at(110, 52, 0.8, fishBody2('#ffcf7c', '#fff0c4')) + at(56, 52, 0.55, bubbleBody(6)));
function fishBody2(fill, fin) {
  return `<path d="M-20 0L-34 -11L-31 0L-34 11Z" fill="${fin}"/><ellipse rx="22" ry="12" fill="${fill}"/><path d="M-4 -10Q2 -20 8 -11Z" fill="${fin}"/><circle cx="12" cy="-3" r="3.2" fill="#fff"/><circle cx="13" cy="-3" r="1.7" fill="#17404f"/>`;
}

// ---------------------------------------------------------------------------------------------- YouTube, Subtle
const youtubeSubtle = {
  site: 'youtube',
  intensity: 'subtle',
  title: 'Mermaid Lagoon for YouTube · Subtle',
  description: 'YouTube by the sea, kept simple: seafoam and pearl instead of grey, lagoon aqua for what you can press, lilac for what you’ve chosen, softer corners, and one little seashell beside the logo.',
  url: 'https://www.youtube.com/results?search_query=mermaid+aesthetic',
  compatNotes: 'Checked signed out on YouTube search, hashtag and watch pages, with YouTube in light and in dark mode. Colours and shapes only: nothing is moved, hidden or animated. YouTube’s own video player is left as it is.',
  css: (x) => `
${youtube(x, T, 1)}
#masthead-container{border-bottom:2px solid transparent;border-image:linear-gradient(90deg,transparent,${SEAFOAM} 20%,#b9a6ec 50%,${SEAFOAM} 80%,transparent) 1}
ytd-topbar-logo-renderer{position:relative}
ytd-topbar-logo-renderer::after{content:"";position:absolute;left:100%;top:4px;width:30px;height:27px;background:${x.svg('shell', shell())} center/contain no-repeat;pointer-events:none}
.ytSearchboxComponentInputBox:focus-within{box-shadow:0 0 0 2px ${SEAFOAM}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Themed
const robloxThemed = {
  site: 'roblox',
  intensity: 'themed',
  title: 'Mermaid Lagoon for Roblox · Themed',
  description: 'Roblox in a sunny lagoon: an aqua top bar with a wave along its edge, seafoam water and drifting bubbles behind the games, rounded pearl-white game tiles, and a seashell and starfish resting in the corner.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed out on Roblox’s Charts, a game’s page and Marketplace, in Roblox’s light and dark modes. The wave, bubbles and shell never take a click; nothing is animated.',
  css: (x) => `
${roblox(x, T, 2)}
.rbx-body{background:${x.svg('bubbles', bubbles('#ffffff'))} 0 0/520px 700px fixed,linear-gradient(${PAGE},#dcf5f1 60%,#c9eeea) fixed!important}
.rbx-body #wrap,.rbx-body .content,.rbx-body #container-main{background-color:transparent!important}
#header.rbx-header{position:fixed}
#header.rbx-header::after{content:"";position:absolute;left:0;right:0;top:100%;height:12px;background:${x.svg('wave', wave('#86d9db', 1))} 0 0/80px 14px repeat-x;pointer-events:none}
#header.rbx-header::before{${resident(`right:16px;top:calc(100vh - 66px);width:96px;height:60px;background:${x.svg('shell-star', shellStar())} center bottom/contain no-repeat;z-index:900`)}}
.rbx-body .game-card-thumb-container{box-shadow:0 0 0 2px #ffffff,0 0 0 3.5px ${SEAFOAM}}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Bold
const spotifyBold = {
  site: 'spotify',
  intensity: 'bold',
  title: 'Mermaid Lagoon for Spotify · Bold',
  description: 'Spotify at the bottom of a moonlit lagoon: coral, shells and glowing sea-sparks behind panes of deep-water glass, lagoon-aqua buttons, bubbles rising past your music and a little school of fish swimming by.',
  url: 'https://open.spotify.com/',
  palette: deep,
  compatNotes: 'Checked signed out on the Spotify web player’s home, search and album pages. The bubbles and the fish never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${spotify(x, DD, 3, { scene: `#0b2232 ${x.pic('deep')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
#main-view{background-image:linear-gradient(to top,${hexa('#0b2232', 0.7)},${hexa('#0b2232', 0.25)} 260px,${hexa('#0b2232', 0)} 460px)!important}
#Desktop_LeftSidebar_Id::before{${resident(`left:0;top:0;width:100vw;height:calc(100vh + 700px);background:${x.svg('bubbles', bubbles('#9ff2ff'))} 0 0/520px 700px;opacity:.5;animation:ww-rise 26s linear infinite;z-index:40`)}}
#global-nav-bar::before{${resident(`left:0;top:42vh;width:150px;height:70px;background:${x.svg('school', school())} center/contain no-repeat;animation:ww-swim 46s linear infinite;z-index:41`)}}
[data-testid="play-button"]>span,[data-testid="control-button-playpause"]{box-shadow:0 0 0 2px ${hexa('#6fe0dc', 0.3)},0 0 22px ${hexa('#6fe0dc', 0.45)}!important}
h1,h2{text-shadow:0 0 18px ${hexa('#6fe0dc', 0.35)}}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Ultra
const twitchUltra = {
  site: 'twitch',
  intensity: 'ultra',
  title: 'Mermaid Lagoon for Twitch · Ultra',
  description: 'Twitch beneath the waves: a sunlit lagoon of coral, shells and pearls behind the streams, an aqua top bar edged with a wave, pearly stream cards, bubbles rising, a school of fish swimming by, and a mermaid’s tail flicking up by your channels.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: 'Checked signed out on Twitch category and channel pages, in Twitch’s dark and light modes. The tail, fish and bubbles never take a click, and stop moving when your device asks for reduced motion.',
  css: (x) => `
${twitch(x, { ...T, veil: 0.24 }, 3, { scene: `#cdf5f2 ${x.pic('lagoon')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
.top-nav__menu{position:relative}
.top-nav__menu::after{content:"";position:absolute;left:0;right:0;top:100%;height:12px;background:${x.svg('wave', wave('#86d9db', 1))} 0 0/80px 14px repeat-x;pointer-events:none;z-index:3}
.top-nav__menu::before{${resident(`left:0;top:38vh;width:150px;height:70px;background:${x.svg('school', school())} center/contain no-repeat;animation:ww-swim 52s linear infinite;z-index:1200`)}}
body::before{content:"";position:fixed;left:0;top:0;width:100vw;height:calc(100vh + 700px);background:${x.svg('bubbles', bubbles('#ffffff'))} 0 0/520px 700px;animation:ww-rise 30s linear infinite;z-index:0}
#root{position:relative;z-index:1}
.side-nav{position:relative}
.side-nav::after{content:"";position:absolute;left:50%;bottom:0;width:78px;height:102px;margin-left:-39px;background:${x.svg('tail', mermaidTail())} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-flick 7s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:36px;height:47px;margin-left:-18px}
.side-nav .side-bar-contents{padding-bottom:110px}
${sideNavFade('#e9f8f5')}
.tw-tower article:hover,.tw-tower .game-card:hover{box-shadow:0 0 0 2px #ffffff,0 0 0 4px ${SEAFOAM},0 14px 26px ${hexa('#123c4a', 0.2)}!important}
.tw-image-avatar,.tw-avatar{box-shadow:0 0 0 2px #ffffff,0 0 0 3.5px #b9a6ec}
`,
};

export default {
  slug: 'mermaid-lagoon',
  name: 'Mermaid Lagoon',
  tags: ['mermaid', 'ocean', 'pastel', 'aqua', 'seashells'],
  palette,
  pictures: {
    /** The sunlit lagoon, under a soft veil. */
    lagoon: (sharp) => scenePng(sharp, null, { width: 1920, draw: () => mermaidScene(false), wash: { color: PAGE, stops: [[0, 0.3], [0.5, 0.16], [1, 0.04]] } }),
    /** The same lagoon at night, for dark sites. */
    deep: (sharp) => scenePng(sharp, null, { width: 1920, draw: () => mermaidScene(true), wash: { color: '#0b2232', stops: [[0, 0.3], [0.5, 0.18], [1, 0.06]] } }),
  },
  drawings: { shell, fish, mermaidTail, clamPearl, wave, bubbles, shellStar, school },
  themes: [youtubeSubtle, robloxThemed, spotifyBold, twitchUltra],
};
