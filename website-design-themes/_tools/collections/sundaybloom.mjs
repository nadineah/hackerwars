// Sunday in Bloom: a slow Sunday in a cottage garden, in soft watercolour. Cream paper, sage, blush and butter yellow,
// a tabby cat, tea and blossom. The first collection with PAINTED pictures (paint/sunday-bloom.mjs, painted by Codex):
// one set reused on every site. What moves is drawn (SVG) and laid over the paintings: steam over the teacup (painted
// without it), a flame over the candle (painted unlit), petals, fireflies, the cat's z's. Subtle has one still picture.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { svgDoc } from '../art.mjs';
import { hexa } from '../color.mjs';
import { recolorPalette, tokens } from '../palette.mjs';
import { roblox } from '../kits/roblox.mjs';
import { spotify } from '../kits/spotify.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const PAINTED = path.join(path.dirname(fileURLToPath(import.meta.url)), '../paint/out/sunday-bloom');

const INK = '#3f322b';
const CREAM = '#faf4ea';
const PAPER = '#fffdf8';
const SAGE = '#8daa7b';
const MOSS = '#557a4f';
const BLUSH = '#efc3c4';
const ROSE = '#9a4c64';
const BUTTER = '#f3d78a';

const DAY = { page: CREAM, ink: INK, accent: MOSS, link: ROSE };
const palette = recolorPalette(DAY, false);
/** Spotify is always dark: the same garden at dusk. */
const DUSK = { page: '#231d33', ink: '#f5ebe3', accent: '#efb3bd', link: '#f4c7cf' };
const dusk = recolorPalette(DUSK, true);

const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif`;
const SERIF = `"Iowan Old Style","Palatino Linotype","Book Antiqua",Palatino,Georgia,serif`;

const T = {
  ...tokens(DAY, false),
  ink: INK, page: CREAM, paper: PAPER, muted: '#76665b', line: '#eadfcd', lineDeep: '#dfd0b8', hover: '#f4ebdc', active: '#eee1cb',
  accent: MOSS, accentHover: '#62885b', accentDeep: '#456641', accentInk: PAPER, soft: '#f5ede0', softHover: '#efe3d0', shade: '#5a4636', link: ROSE,
  chipOn: '#c4707e', chipOnInk: '#ffffff', scroll: '#cdb99b', tooltip: INK, tooltipInk: PAPER,
  font: FONT, titleFont: SERIF, titleWeight: 600, r: { card: 18, chip: 16, btn: 16, thumb: 14, menu: 16 },
  progress: `linear-gradient(90deg,${BLUSH},#c4707e)`,
  header: { palette, bg: `linear-gradient(#fffaf1,${CREAM})`, ink: INK, edge: BLUSH, search: PAPER, searchInk: INK, searchLine: '#e3d6c1', searchBtn: '#f3e6d2', searchBtnHover: '#eddcc4', logoFilter: 'none' },
};
const D = {
  ...tokens(DUSK, true),
  paper: '#2c2540', soft: '#342c4a', softHover: '#3d3456', menu: '#2c2540', hover: '#3a3150', active: '#463b5e', line: '#4a3f63',
  font: FONT, titleFont: SERIF, r: { card: 18, chip: 16, btn: 16, thumb: 14, menu: 16 }, paperAlpha: 0.6,
  mainGlow: `linear-gradient(${hexa('#efb3bd', 0.14)},transparent)`, progress: `linear-gradient(90deg,${BUTTER},#efb3bd)`,
};

// ---------------------------------------------------------------------------------------------- the paintings
/** A painting from Codex, shrunk to what the theme shows (twice its size on the page, for sharp screens). */
const painted = (name, width) => (sharp) => sharp(fs.readFileSync(path.join(PAINTED, `${name}.png`))).trim({ threshold: 1 }).resize({ width, withoutEnlargement: true }).png().toBuffer();
/** A scene, as wide as a large screen. */
const scene = (name) => (sharp) => sharp(fs.readFileSync(path.join(PAINTED, `${name}.png`))).resize({ width: 1920 }).png().toBuffer();

// ---------------------------------------------------------------------------------------------- what moves (drawn)
/** Three wisps of steam, soft and pale, fading toward the top. */
const steam = () => svgDoc(40, 60, `<g fill="none" stroke="url(#f)" stroke-linecap="round"><path d="M12 58C6 48 18 42 12 32S8 16 13 6" stroke-width="3.2"/><path d="M21 58C16 47 27 40 21 29S17 14 22 2" stroke-width="3.8"/><path d="M30 58C25 49 35 43 30 34S26 20 31 10" stroke-width="3"/></g>`, `<linearGradient id="f" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".55" stop-color="#fff8ee" stop-opacity=".55"/><stop offset="1" stop-color="#fff8ee" stop-opacity="0"/></linearGradient>`);
/** A small candle flame, warm at its heart. */
const flame = () => svgDoc(20, 30, `<path d="M10 1C14 9 18 13 18 19A8 8 0 0 1 2 19C2 13 6 9 10 1Z" fill="url(#o)"/><path d="M10 11C12 15 14 17 14 20A4 4 0 0 1 6 20C6 17 8 15 10 11Z" fill="#fff6d8"/>`, `<radialGradient id="o" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#ffd98a"/><stop offset=".7" stop-color="#f6a55a"/><stop offset="1" stop-color="#e9815a" stop-opacity=".9"/></radialGradient>`);
/** A warm halo around the flame. */
const halo = () => svgDoc(60, 60, `<circle cx="30" cy="30" r="30" fill="url(#h)"/>`, `<radialGradient id="h"><stop offset="0" stop-color="#ffd98a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>`);
/** Three z's floating up from the sleeping cat. */
const zzz = (c) => svgDoc(60, 70, `<g fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round"><path d="M6 52H18L6 64H18" stroke-width="3"/><path d="M24 30H39L24 45H39" stroke-width="3.4"/><path d="M41 6H56L41 21H56" stroke-width="3.8"/></g>`);
/** Petals drifting, few and far apart: tiled down a tall strip that slides. */
function petals() {
  const p = (x, y, r, c) => `<path transform="translate(${x} ${y}) rotate(${r})" d="M0 0C6-7 16-6 18 0C16 6 6 7 0 0Z" fill="${c}" opacity=".85"/>`;
  return svgDoc(640, 720, p(70, 80, 20, '#f3c9cc') + p(420, 220, -35, '#f7dada') + p(250, 470, 60, '#efc3c4') + p(560, 610, -10, '#f8e3c8') + p(130, 660, 120, '#f3c9cc'));
}
/** Fireflies: soft warm dots, tiled. */
function fireflies(seed) {
  const at = seed ? [[80, 90], [330, 60], [520, 210], [190, 300], [440, 390]] : [[150, 40], [400, 150], [60, 250], [300, 330], [560, 380]];
  return svgDoc(600, 440, at.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${7 + (i % 3)}" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="1.8" fill="#fff4c4"/>`).join(''), `<radialGradient id="g"><stop offset="0" stop-color="#ffe9a3" stop-opacity=".8"/><stop offset="1" stop-color="#ffe9a3" stop-opacity="0"/></radialGradient>`);
}

const KEYFRAMES = `
@keyframes ww-steam{0%{transform:translateY(8px) scaleY(.85);opacity:0}25%{opacity:.9}100%{transform:translateY(-16px) scaleY(1.15);opacity:0}}
@keyframes ww-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.012,1.04)}}
@keyframes ww-sway{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(2.5deg)}}
@keyframes ww-zzz{0%{transform:translate(0,8px) scale(.7);opacity:0}25%{opacity:.95}100%{transform:translate(14px,-34px) scale(1.1);opacity:0}}
@keyframes ww-flicker{0%,100%{background-size:12px 18px,50px 50px,30px auto,64px auto;background-position:17px 3px,-2px -12px,8px bottom,50px bottom}35%{background-size:11px 20px,54px 54px,30px auto,64px auto;background-position:17px 1px,-4px -14px,8px bottom,50px bottom}70%{background-size:13px 17px,48px 48px,30px auto,64px auto;background-position:16px 4px,-1px -11px,8px bottom,50px bottom}}
@keyframes ww-rise{from{background-position:center 16px,center bottom}to{background-position:center -24px,center bottom}}
@keyframes ww-rise-shelf{0%{transform:translate3d(0,0,0);opacity:0}15%{opacity:.95}75%{opacity:.7}100%{transform:translate3d(0,-34px,0);opacity:0}}
@keyframes ww-fireflies{from{background-position:0 0,center bottom}to{background-position:-600px -440px,center bottom}}
@keyframes ww-peek{0%,60%,100%{transform:translateY(62%)}68%,92%{transform:translateY(6%)}}
@keyframes ww-drift{from{transform:translate3d(0,-720px,0)}to{transform:translate3d(-80px,0,0)}}
@keyframes ww-flap{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.35)}}
@keyframes ww-wander{0%{translate:-12vw 22vh}30%{translate:30vw 12vh}55%{translate:62vw 26vh}80%{translate:96vw 10vh}100%{translate:112vw 18vh}}
@keyframes ww-twinkle{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes ww-float{from{transform:translate3d(0,0,0)}to{transform:translate3d(-60px,-440px,0)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

/** A layer behind the page: a click there reaches the page itself anyway. */
const behind = (extra) => `content:"";position:fixed;${extra}`;

// ---------------------------------------------------------------------------------------------- Roblox, Subtle
const robloxSubtle = {
  site: 'roblox',
  intensity: 'subtle',
  title: 'Sunday in Bloom for Roblox · Subtle',
  description: 'Roblox on a slow Sunday: warm cream paper instead of white, sage green for what you can press, rosy links, softly rounded corners, storybook headings, and a watercolour sprig of lily of the valley beside the page title.',
  url: 'https://www.roblox.com/charts',
  compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The lily of the valley sits beside the page title, never takes a click and does not move.",
  css: (x) => `
${roblox(x, T, 1)}
.rbx-body h1,.rbx-body h2,.rbx-body .container-header h2{font-family:${SERIF}!important;font-style:italic;letter-spacing:.005em}
.rbx-body h1:first-of-type::after{content:"";display:inline-block;width:1em;height:1.4em;margin-left:.3em;vertical-align:-.2em;background:${x.pic('lily')} center bottom/contain no-repeat;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Themed
const twitchThemed = {
  site: 'twitch',
  intensity: 'themed',
  title: 'Sunday in Bloom for Twitch · Themed',
  description: 'Twitch in a cottage garden: cream paper and sage, a blush-trimmed top bar, a tabby cat dozing upright at the foot of your channel list, apple blossom hanging into the category banner, and its name on a soft brush stroke beside a steaming cup of tea.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The cat, the tea and the blossom never take a click or cover anything; the steam and the cat's breathing stop when your device asks for reduced motion.",
  css: (x) => `
${twitch(x, { ...T, sideBg: '#f7efe2' }, 2)}
${KEYFRAMES}
.side-nav::after{content:"";position:absolute;left:50%;bottom:4px;width:96px;height:112px;margin-left:-48px;background:${x.pic('cat-sit')} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-breathe 4.8s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:44px;height:52px;margin-left:-22px}
.side-nav .side-bar-contents{padding-bottom:120px}
${sideNavFade('#f7efe2')}
.directory-header-new__banner-cover{position:relative;overflow:hidden}
.directory-header-new__banner-cover::after{content:"";position:absolute;right:0;top:0;width:170px;height:96px;background:${x.pic('blossom')} left top/contain no-repeat;scale:-1 1;transform-origin:50% 0;animation:ww-sway 9s ease-in-out infinite;pointer-events:none}
.directory-header-new__info h1{display:inline-block;background:${x.pic('brush-blush')} center/100% 100% no-repeat;padding:2px 30px 6px 22px!important;margin-left:-12px;font-family:${SERIF}!important;font-style:italic}
.directory-header-new__info h1::after{content:"";display:inline-block;width:40px;height:46px;margin-left:12px;vertical-align:-6px;background:${x.svg('steam', steam())} center 14px/16px 22px no-repeat,${x.pic('teacup')} center bottom/36px auto no-repeat;animation:ww-rise 3.4s steps(14) infinite;pointer-events:none}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Bold
const spotifyBold = {
  site: 'spotify',
  intensity: 'bold',
  title: 'Sunday in Bloom for Spotify · Bold',
  description: 'Spotify on a Sunday evening in the garden: a watercolour cottage garden at dusk behind everything with fireflies drifting through it, plum and blush instead of black and green, and up in the top bar a little jar candle that flickers beside a sleeping tabby cat.',
  url: 'https://open.spotify.com/',
  palette: dusk,
  compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The cat, the candle and the fireflies never take a click, and stop moving when your device asks for reduced motion. The candle and cat sit in the top bar on wide windows only.",
  css: (x) => `
${spotify(x, D, 3, { scene: `${x.svg('fireflies', fireflies(0))} 0 0/600px 440px repeat,${x.pic('scene-dusk')} center bottom/cover no-repeat fixed #231d33` })}
${KEYFRAMES}
[data-testid="root"]{animation:ww-fireflies 90s linear infinite}
#global-nav-bar{position:relative}
#global-nav-bar::after{content:"";position:absolute;left:640px;top:50%;width:124px;height:60px;margin-top:-31px;background:${x.svg('flame', flame())} 17px 3px/12px 18px no-repeat,${x.svg('halo', halo())} -2px -12px/50px 50px no-repeat,${x.pic('candle')} 8px bottom/30px auto no-repeat,${x.pic('cat-sleep')} 50px bottom/64px auto no-repeat;animation:ww-flicker 1.8s ease-in-out infinite;pointer-events:none;z-index:2}
@media (max-width:1380px){#global-nav-bar::after{display:none}}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Ultra
const youtubeUltra = {
  site: 'youtube',
  intensity: 'ultra',
  title: 'Sunday in Bloom for YouTube · Ultra',
  description: 'YouTube moves into a cottage garden on a spring morning: a watercolour garden behind your videos, every video on cream paper, apple blossom swaying beside the logo, petals drifting down, and a little windowsill under the top bar with wildflowers, a sleeping tabby cat and a steaming cup of tea.',
  url: 'https://www.youtube.com/results?search_query=cottage+garden',
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The windowsill, the blossom and the petals never take a click, and stop moving when your device asks for reduced motion. The windowsill shows on search and browse pages, not on watch pages. YouTube's own video player is left as it is.",
  css: (x) => `
${youtube(x, { ...T, paperAlpha: 0.9 }, 4, { scene: `${CREAM} ${x.pic('scene-day')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
#masthead-container::before{content:"";position:absolute;left:186px;top:2px;width:104px;height:52px;background:${x.pic('blossom')} left top/contain no-repeat;transform-origin:0 0;animation:ww-sway 8s ease-in-out infinite;pointer-events:none;z-index:1}
@media (max-width:1100px){#masthead-container::before{display:none}}
.ytChipShapeActive,.ytChipShapeActive:hover{background:${x.pic('brush-peach')} center/112% 120% no-repeat!important;border-color:transparent!important;color:${INK}!important}
ytd-app::after{${behind(`left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg('petals', petals())} 0 0/640px 720px repeat;animation:ww-drift 46s linear infinite;z-index:-1`)}}
:is(ytd-search,ytd-browse)[role="main"] ytd-section-list-renderer:not(ytd-section-list-renderer ytd-section-list-renderer)::before,ytd-browse[role="main"] ytd-rich-grid-renderer::before{content:"";display:block;flex:none;width:100%;box-sizing:border-box;height:86px;min-height:86px;margin:4px 0 6px;background:${x.pic('wildflowers')} 8px bottom/auto 78px no-repeat,${x.pic('cat-sleep')} 72px bottom/auto 60px no-repeat,${x.pic('teacup')} 196px bottom/auto 40px no-repeat;border-bottom:2px dashed ${hexa('#c4707e', 0.3)};pointer-events:none}
/* the steam over the teacup: its own small element rising and fading by transform and opacity (the shelf stays still: repainting it every frame is costly) */
:is(ytd-search,ytd-browse)[role="main"] ytd-section-list-renderer:not(ytd-section-list-renderer ytd-section-list-renderer),ytd-browse[role="main"] ytd-rich-grid-renderer{position:relative}
:is(ytd-search,ytd-browse)[role="main"] ytd-section-list-renderer:not(ytd-section-list-renderer ytd-section-list-renderer)::after,ytd-browse[role="main"] ytd-rich-grid-renderer::after{content:"";position:absolute;left:226px;top:34px;width:16px;height:22px;background:${x.svg('steam', steam())} center/contain no-repeat;animation:ww-rise-shelf 3.4s linear infinite;pointer-events:none}
`,
};

export default {
  slug: 'sunday-in-bloom',
  name: 'Sunday in Bloom',
  tags: ['cottagecore', 'watercolour', 'cat', 'garden', 'cozy'],
  palette,
  pictures: {
    lily: painted('lily', 200),
    'cat-sit': painted('cat-sit', 240),
    'cat-sleep': painted('cat-sleep', 240),
    teacup: painted('teacup', 160),
    candle: painted('candle', 100),
    blossom: painted('blossom', 400),
    wildflowers: painted('wildflowers', 180),
    'brush-blush': painted('brush-blush', 500),
    'brush-peach': painted('brush-peach', 300),
    'scene-day': scene('scene-day'),
    'scene-dusk': scene('scene-dusk'),
  },
  drawings: { steam, flame, halo, zzz, petals, fireflies },
  themes: [robloxSubtle, twitchThemed, spotifyBold, youtubeUltra],
};
