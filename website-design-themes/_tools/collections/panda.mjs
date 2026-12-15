// Panda Tea House: pandas first, then bamboo, sage and warm cream.
import { scenePng, sprite, svgDoc } from '../art.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#2c3a30';
const CREAM = '#faf6ea';
const PAPER = '#fffcf3';
const SAGE = '#a9c79a';
const MOSS = '#4f8a5b';
const PINE = '#4a6b4e';
const LANTERN = '#e0863a';

/** Page to ink. */
const palette = { dark: false, accent: MOSS, link: '#3f7a4f', ramp: [[0, INK], [0.35, '#4d5c50'], [0.5, '#6c7a6d'], [0.75, '#b5c5aa'], [0.87, '#d7e0c9'], [0.93, '#e7ecd9'], [0.965, '#f1f0e1'], [1, CREAM]] };
/** The same site, in the deep green of the tea house's roof (for a header). */
const roof = { accent: '#f0b869', link: '#ffe2a8', ramp: [[0, '#fffaf0'], [0.35, '#e3ecd9'], [0.5, '#c6d6bd'], [0.75, '#86a585'], [0.87, '#6d8f6f'], [0.93, '#5f8263'], [0.965, '#55775a'], [1, PINE]] };

// ---------------------------------------------------------------------------------------------- drawings
const leaf = (x, y, len, turn, fill) => `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0Q${(len * 0.32).toFixed(1)} ${(-len * 0.16).toFixed(1)} ${len} 0Q${(len * 0.32).toFixed(1)} ${(len * 0.13).toFixed(1)} 0 0Z" fill="${fill}"/>`;
/** A twig with a fan of leaves, growing right and a little down: for corners. */
const sprig = () => svgDoc(220, 150, `<path d="M0 18Q70 22 128 58" fill="none" stroke="#5d8f5a" stroke-width="5" stroke-linecap="round"/>${leaf(40, 20, 78, 38, '#7cb274')}${leaf(72, 30, 92, 12, '#4a8d55')}${leaf(98, 42, 100, 48, '#a3cf90')}${leaf(126, 58, 88, 22, '#5d9560')}${leaf(126, 58, 76, 62, '#7cb86c')}${leaf(60, 24, 60, -18, '#a3cf90')}`);
const oneLeaf = (fill = '#7cb274') => svgDoc(40, 20, leaf(2, 10, 36, 0, fill) + `<path d="M4 10H30" stroke="#4a8d55" stroke-width="1" opacity=".5"/>`);
/** Three leaves drifting, far apart: tiled down a tall strip that slides. */
const drift = () => svgDoc(600, 700, leaf(80, 90, 34, 28, '#8fc07f') + leaf(410, 300, 28, -40, '#a9d296') + leaf(250, 560, 32, 64, '#7cb274'));
const zzz = () => svgDoc(60, 70, `<g fill="none" stroke="#6f9a6c" stroke-linecap="round" stroke-linejoin="round"><path d="M6 52H20L6 66H20" stroke-width="3.5"/><path d="M24 28H42L24 46H42" stroke-width="4"/><path d="M40 4H58L40 22H58" stroke-width="4.5"/></g>`);
/** A small paper lantern with no glow around it, for hanging inside a header where every pixel counts. */
const lamp = () => svgDoc(40, 70, `<path d="M20 0V10" stroke="#6b4a34" stroke-width="2"/><rect x="12" y="9" width="16" height="5" rx="2" fill="#6b3f2a"/><ellipse cx="20" cy="31" rx="17" ry="17" fill="#f2803d"/><ellipse cx="20" cy="31" rx="10.5" ry="17" fill="#f99a4c"/><ellipse cx="20" cy="31" rx="4" ry="17" fill="#ffc476"/><rect x="12" y="47" width="16" height="5" rx="2" fill="#6b3f2a"/><path d="M20 52V60M17 58V66M23 58V66M20 58V69" fill="none" stroke="#e5533c" stroke-width="1.6" stroke-linecap="round"/>`);
/** A stand of bamboo for the edge of a page: light enough to embed, drawn the way the homepage's is. */
function stand() {
  let out = '';
  const stalk = (x, top, w, [dark, mid, light], lean) => {
    let s = '';
    for (let y = 620, i = 0; y > top; y -= w * 4.6, i++) {
      const h = Math.min(w * 4.6, y - top);
      s += `<rect x="${x - w / 2}" y="${(y - h + 2).toFixed(0)}" width="${w}" height="${(h - 4).toFixed(0)}" rx="${(w * 0.22).toFixed(1)}" fill="${mid}"/><rect x="${(x - w * 0.34).toFixed(1)}" y="${(y - h + 6).toFixed(0)}" width="${(w * 0.2).toFixed(1)}" height="${Math.max(0, h - 12).toFixed(0)}" rx="2" fill="${light}" opacity=".7"/><rect x="${(x - w * 0.56).toFixed(1)}" y="${(y - h - 2).toFixed(0)}" width="${(w * 1.12).toFixed(1)}" height="${(w * 0.2).toFixed(1)}" rx="2" fill="${dark}" opacity=".8"/>`;
      if (i % 3 === 1) { const side = i % 2 ? 1 : -1; s += leaf(x + (side * w) / 2, y - h, w * 2.6, side > 0 ? -28 : 208, mid) + leaf(x + (side * w) / 2, y - h, w * 3, side > 0 ? 8 : 172, light) + leaf(x + (side * w) / 2, y - h, w * 2.2, side > 0 ? 40 : 140, dark); }
    }
    return `<g transform="rotate(${lean} ${x} 620)">${s}</g>`;
  };
  out += stalk(44, 60, 15, ['#5d9560', '#7cb274', '#a3cf90'], -2) + stalk(98, 150, 12, ['#5d9560', '#7cb274', '#a3cf90'], 2.5) + stalk(70, 10, 20, ['#2f6b45', '#4a8d55', '#7cb86c'], 0.6);
  return svgDoc(150, 620, out);
}

// ---------------------------------------------------------------------------------------------- shared pieces
const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif`;
const KEYFRAMES = `
@keyframes ww-sway{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes ww-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.015,1.045)}}
@keyframes ww-zzz{0%{transform:translate(0,8px) scale(.7);opacity:0}25%{opacity:.95}100%{transform:translate(14px,-34px) scale(1.1);opacity:0}}
@keyframes ww-peek{0%,62%,100%{transform:translateY(58%)}70%,92%{transform:translateY(8%)}}
@keyframes ww-drift{from{transform:translate3d(0,-700px,0)}to{transform:translate3d(-60px,0,0)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

/** The collection's colours and shapes, as the site kits ask for them. */
const T = {
  ink: INK, page: CREAM, paper: PAPER, line: '#d3dfc2', lineDeep: '#c5d4b1', hover: '#e4ecd5', active: '#d5e4c4',
  accent: MOSS, accentHover: '#5c9a68', accentDeep: '#3c6f48', accentInk: '#fffaf0', soft: '#e1ead2', softHover: '#d3e1c1', shade: '#22382a',
  chipOn: PINE, chipOnInk: '#fffaf0', scroll: '#7fae78', tooltip: PINE,
  font: FONT, r: { card: 18, chip: 16, btn: 16, thumb: 12, menu: 16 },
  progress: 'linear-gradient(90deg,#6fae6a,#a3cf90)',
  header: { palette: roof, bg: `linear-gradient(${PINE},#43624a)`, ink: '#fffaf0', edge: '#3a5540', search: PAPER, searchInk: INK, searchLine: '#dfe8cf', searchBtn: SAGE, searchBtnHover: '#bcd6ad' },
};
/** Someone who lives on the page, in front of it: never takes a click. Anchored to a part of the site that holds no video (extension.mjs says why). */
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
/** A layer behind the page: a click there reaches the page itself anyway. */
const behind = (extra) => `content:"";position:fixed;${extra}`;

// ---------------------------------------------------------------------------------------------- YouTube, Ultra
const youtubeUltra = {
  site: 'youtube',
  intensity: 'ultra',
  title: 'Panda Tea House for YouTube · Ultra',
  description: 'YouTube moves into the bamboo grove: a tea house behind your videos, a panda asleep in the corner and another peeking in, lanterns swaying under a roof-green header, and every video a rice-paper card.',
  url: 'https://www.youtube.com/hashtag/panda',
  compatNotes: "Checked signed out on YouTube's home, search, hashtag, watch, channel, playlists and Shorts pages, with the side menu, settings menu and search suggestions open, in light and in dark mode. The pandas, lanterns and leaves never take a click, and stop moving when your device asks for reduced motion. The corner pandas step aside on watch pages. Also checked signed in on the home feed, Subscriptions, the You page and a watch page with comments, with the account, notifications and Create menus open, in light mode. YouTube's own video player is left as it is.",
  css: (x) => `
${youtube(x, T, 4, { scene: `#eef0da ${x.pic('grove')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
/* Create and the other header buttons: a darker roof-green behind the cream text, so it reads clearly */
#masthead-container #end .ytSpecButtonShapeNextTonal,#masthead-container #end .yt-spec-button-shape-next--tonal{background:${hexa('#14281c', 0.3)}!important}
#masthead-container #end .ytSpecButtonShapeNextTonal:hover,#masthead-container #end .yt-spec-button-shape-next--tonal:hover{background:${hexa('#14281c', 0.42)}!important}
#masthead-container::before,ytd-masthead::before{content:"";position:absolute;top:5px;width:26px;height:46px;background:${x.svg('lantern', lamp())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 5.5s ease-in-out infinite;pointer-events:none;z-index:1}
#masthead-container::before{left:204px}
ytd-masthead::before{left:240px;top:0;width:21px;height:37px;animation-duration:4.3s;animation-delay:-1.4s}
@media (max-width:1100px){#masthead-container::before,ytd-masthead::before{display:none}}
ytd-masthead::after{${resident(`left:-8px;top:calc(100vh - 69px);width:116px;height:69px;background:${x.svg('panda-sleep', sprite('panda', 'sleep'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-breathe 4.2s ease-in-out infinite;z-index:2030`)}}
#masthead-container #start::before{${resident(`left:82px;top:calc(100vh - 85px);width:28px;height:33px;background:${x.svg('zzz', zzz())} center/contain no-repeat;animation:ww-zzz 4.2s ease-out infinite;z-index:2030`)}}
#masthead-container #end::before{${resident(`right:34px;top:calc(100vh - 79px);width:132px;height:79px;background:${x.svg('panda-peek', sprite('panda', 'peek'))} center bottom/contain no-repeat;animation:ww-peek 16s ease-in-out infinite;z-index:2030`)}}
ytd-app::after{${behind(`left:0;right:0;top:0;height:calc(100vh + 700px);background:${x.svg('leaves', drift())} 0 0/600px 700px repeat;animation:ww-drift 38s linear infinite;z-index:-1`)}}
${youtubeHide(['ytd-masthead::after', '#masthead-container #start::before'])}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Bold
const twitchBold = {
  site: 'twitch',
  intensity: 'bold',
  title: 'Panda Tea House for Twitch · Bold',
  description: 'Twitch as a tea house in the bamboo: a misty grove behind the streams, rice-paper stream cards, a roof-green top bar, and a panda keeping your channel list company while leaves drift past.',
  url: 'https://www.twitch.tv/directory/category/animals-aquariums-and-zoos',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel and search pages, in Twitch's dark and light modes. The panda, the lantern and the leaves never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${twitch(x, T, 3, { scene: `#eef0da ${x.pic('grove')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
.side-nav::after{content:"";position:absolute;left:50%;bottom:0;width:112px;height:127px;margin-left:-56px;background:${x.svg('panda-sit', sprite('panda', 'sit'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-breathe 4.6s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:46px;height:52px;margin-left:-23px}
.side-nav .side-bar-contents{padding-bottom:130px}
${sideNavFade(CREAM)}
body::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 700px);background:${x.svg('leaves', drift())} 0 0/600px 700px repeat;animation:ww-drift 38s linear infinite;z-index:0}
#root{position:relative;z-index:1}
.top-nav__menu::after{content:"";position:absolute;left:312px;top:-2px;width:26px;height:46px;background:${x.svg('lantern', lamp())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 5.5s ease-in-out infinite;pointer-events:none;z-index:2}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Subtle
const calendarSubtle = {
  site: 'calendar',
  intensity: 'subtle',
  title: 'Panda Tea House for Google Calendar · Subtle',
  description: 'A calmer calendar: warm cream instead of white, sage and bamboo green for today and for what you can press, soft rounded events, and a single sprig of bamboo in the corner of the page.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: "Checked signed in on the month, week, day and year views, the view and Create menus and the event editor, with Calendar's dark mode on (its light mode uses the same colours but was not looked at). Colours and shapes only: nothing is moved, hidden or animated. Your own event colours are kept.",
  css: (x) => `
${calendar(x, T, 1)}
header#gb{border-bottom:1.5px solid ${T.line}}
header#gb::after{content:"";position:fixed;left:630px;top:8px;width:66px;height:45px;background:${x.svg('sprig', sprig())} center/contain no-repeat;opacity:.85;pointer-events:none}
@media (max-width:1100px){header#gb::after{display:none}}
body:has(input[aria-label="Title"]) header#gb::after{display:none}
[role="columnheader"]{letter-spacing:.06em}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Themed
const pinterestThemed = {
  site: 'pinterest',
  intensity: 'themed',
  title: 'Panda Tea House for Pinterest · Themed',
  description: 'Pinterest with the tea house’s calm: warm cream pages, sage side rail, every pin on a rice-paper mount, bamboo growing quietly up the edge of the page, and one small panda keeping watch from the corner.',
  url: 'https://www.pinterest.com/search/pins/?q=bamboo%20forest%20aesthetic',
  compatNotes: "Checked signed in on Pinterest's home feed, search results and a pin's own page, in Pinterest's light mode. The panda and the bamboo never take a click; nothing is animated.",
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#e9efdc' }, 2, { pageBg: `${x.svg('stand', stand())} right -18px bottom -40px/170px auto no-repeat fixed,linear-gradient(${CREAM},#f3f2e0) fixed` })}
[data-test-id="header-background"]::after{content:"";position:absolute;right:0;bottom:-58px;width:118px;height:80px;background:${x.svg('sprig', sprig())} right top/contain no-repeat;transform:scaleX(-1);pointer-events:none;opacity:.9}
#VerticalNavContent::after{content:"";position:absolute;left:50%;bottom:64px;width:60px;height:36px;margin-left:-30px;background:${x.svg('panda-peek', sprite('panda', 'peek'))} center bottom/contain no-repeat;pointer-events:none}
[data-test-id="pin"]{box-shadow:0 2px 0 ${T.lineDeep}}
[data-test-id="one-bar-pill"]>div{box-shadow:inset 0 0 0 1.5px ${hexa(INK, 0.08)}}
`,
};

export default {
  slug: 'panda-tea-house',
  name: 'Panda Tea House',
  tags: ['panda', 'bamboo', 'cozy', 'green', 'cute'],
  palette,
  pictures: {
    /** The tea house in its grove, under morning mist so a page stays readable on it. */
    grove: (sharp) => scenePng(sharp, 'panda', { width: 1920, wash: { color: CREAM, stops: [[0, 0.7], [0.45, 0.48], [1, 0.16]] } }),
  },
  drawings: { sprig, oneLeaf, stand, zzz, drift, lamp },
  themes: [calendarSubtle, pinterestThemed, twitchBold, youtubeUltra],
};
/* Tasks (its header's menu button becomes "Tasks Sidebar"): Tasks' own list sits under the middle, so the sprig goes left, by the wordmark */
header#gb:has([aria-label="Tasks Sidebar"])::after{left:214px}
