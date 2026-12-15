// Enchanted Night: a moonlit forest. Deep indigo and violet, lavender words, luminous cyan for what you can press.
import { paint, scenePng, sprite, svgDoc } from '../art.mjs';
import { hexa } from '../color.mjs';
import { roblox } from '../kits/roblox.mjs';
import { spotify } from '../kits/spotify.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const INK = '#f1ecff';
const DEEP = '#130f3a';
const PAGE = '#17124a';
const PANEL = '#211c5c';
const CYAN = '#6fe3ea';
const VIOLET = '#b48cff';
const GOLD = '#ffe9a3';

/** Page to ink (the page is the dark end here). */
const palette = { dark: true, accent: CYAN, link: '#a9d4ff', ramp: [[0, INK], [0.25, '#d6cef6'], [0.45, '#aaa2da'], [0.75, '#5d57a6'], [0.87, '#3f3989'], [0.93, '#2f2a72'], [0.965, '#251f60'], [0.985, '#1c1650'], [1, PAGE]] };
/** The same site, a shade nearer midnight (for a header). */
const midnight = { accent: CYAN, link: '#a9d4ff', ramp: [[0, INK], [0.25, '#d6cef6'], [0.45, '#aaa2da'], [0.75, '#5d57a6'], [0.87, '#3a3482'], [0.93, '#2a2568'], [0.965, '#1f1a56'], [0.985, '#171246'], [1, DEEP]] };

// ---------------------------------------------------------------------------------------------- drawings
const spark = (x, y, s, fill, o = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10Q1.2 -1.2 10 0Q1.2 1.2 0 10Q-1.2 1.2 -10 0Q-1.2 -1.2 0 -10Z" fill="${fill}" opacity="${o}"/>`;
/** A patch of night sky: a tile of small stars. */
const stars = () => {
  const dots = [[30, 40, 1.4], [120, 90, 1], [210, 30, 1.8], [300, 120, 1.1], [360, 50, 1.5], [70, 190, 1.2], [170, 230, 1.6], [260, 200, 1], [340, 260, 1.3], [40, 320, 1.6], [130, 360, 1], [230, 330, 1.4], [320, 370, 1.1], [385, 180, 0.9], [95, 280, 0.8]];
  return svgDoc(400, 400, dots.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 4 === 0 ? '#bfeaff' : i % 3 === 0 ? '#e3c9ff' : '#ffffff'}" opacity="${(0.45 + (i % 5) * 0.11).toFixed(2)}"/>`).join('') + spark(250, 90, 0.7, '#fff', 0.9) + spark(90, 130, 0.5, '#cdeeff', 0.8) + spark(330, 320, 0.6, '#f0dcff', 0.85));
};
/** Fireflies, far apart: a tile that fades in and out. */
const fireflies = (seed = 0) => {
  const at = seed ? [[70, 60], [300, 150], [180, 300], [430, 330], [520, 70]] : [[120, 220], [260, 60], [400, 240], [40, 380], [540, 380]];
  return svgDoc(600, 440, at.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${9 + (i % 2) * 3}" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="1.8" fill="#fffbe0"/>`).join(''), `<radialGradient id="g"><stop offset="0" stop-color="#fff6b0" stop-opacity=".9"/><stop offset=".4" stop-color="#ffe58a" stop-opacity=".3"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient>`);
};
/** Fireflies, fewer and softer: a wide tile with four small glows (for drifting behind glass, not over it). */
const firefliesSoft = () => svgDoc(720, 520, [[110, 140], [430, 70], [600, 330], [250, 420]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${6 + (i % 2) * 2}" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="1.3" fill="#fffbe0"/>`).join(''), `<radialGradient id="g"><stop offset="0" stop-color="#fff6b0" stop-opacity=".8"/><stop offset=".45" stop-color="#ffe58a" stop-opacity=".22"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient>`);
const twoStars = () => svgDoc(40, 24, spark(10, 12, 0.9, '#ffe9a3') + spark(28, 7, 0.5, '#bfeaff') + spark(31, 18, 0.35, '#e3c9ff'));
const moon = () => svgDoc(60, 60, `<circle cx="30" cy="30" r="29" fill="url(#h)"/><path d="M38 12A19 19 0 1 0 48 40A15.5 15.5 0 0 1 38 12Z" fill="#fff6d8"/>`, `<radialGradient id="h"><stop offset=".35" stop-color="#d9ccff" stop-opacity=".55"/><stop offset="1" stop-color="#9a86ff" stop-opacity="0"/></radialGradient>`);

// ---------------------------------------------------------------------------------------------- shared pieces
const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PANEL, line: '#3f3989', lineDeep: '#0d0a2b', hover: '#2f2a72', active: '#3d3690',
  accent: CYAN, accentHover: '#96eef3', accentDeep: '#2aa3b3', accentInk: '#0f0b33', soft: '#2a2568', softHover: '#383284', shade: '#05031a',
  chipOn: VIOLET, chipOnInk: '#150f3d', scroll: '#6f66d1', tooltip: VIOLET, tooltipInk: '#150f3d', menu: '#262068',
  font: FONT, r: { card: 16, chip: 18, btn: 18, thumb: 12, menu: 14 },
  progress: `linear-gradient(90deg,${VIOLET},${CYAN})`,
  mainGlow: `linear-gradient(${hexa(VIOLET, 0.22)},transparent)`,
  header: { palette: midnight, mode: 'dark', bg: `linear-gradient(#1b1556,${DEEP})`, ink: INK, edge: '#3f3989', search: '#231d60', searchInk: INK, searchLine: '#4d46a6', searchBtn: '#3a3488', searchBtnInk: INK, searchBtnHover: '#4a43a8', logoFilter: 'brightness(0) invert(1)' },
};
const KEYFRAMES = `
@keyframes ww-twinkle{0%,100%{opacity:.15}50%{opacity:1}}
@keyframes ww-wander{from{transform:translate3d(0,0,0)}to{transform:translate3d(-60px,-36px,0)}}
@keyframes ww-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes ww-flight{0%{transform:translate(-12vw,62vh) rotate(14deg)}22%{transform:translate(24vw,38vh) rotate(-10deg)}47%{transform:translate(52vw,54vh) rotate(12deg)}72%{transform:translate(78vw,28vh) rotate(-8deg)}100%{transform:translate(112vw,46vh) rotate(10deg)}}
@keyframes ww-flap{from{scale:1 1}to{scale:.5 1}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

// ---------------------------------------------------------------------------------------------- YouTube, Subtle
const youtubeSubtle = {
  site: 'youtube',
  intensity: 'subtle',
  title: 'Enchanted Night for YouTube · Subtle',
  description: 'YouTube after dark, kept simple: indigo instead of grey, lavender words, cyan for what you can press, and softer corners.',
  url: 'https://www.youtube.com/results?search_query=fireflies+forest+night+ambience',
  compatNotes: "Checked signed out on YouTube's home, search, hashtag, watch, channel, playlists and Shorts pages, with the side menu, settings menu and search suggestions open, in light and in dark mode. Colours and shapes only: nothing is moved, hidden or animated. Also checked signed in on the home feed and a watch page with comments, in light mode. YouTube's own video player is left as it is.",
  css: (x) => `
${youtube(x, T, 1)}
/* the thin line under the top bar: it starts clear of the side menu (which covers its left end) and fades in slowly, so it never begins at a hard edge, menu open or closed */
#masthead-container{border-bottom:1px solid transparent;border-image:linear-gradient(90deg,transparent 13%,${hexa(VIOLET, 0.55)} 30%,${VIOLET} 44%,${CYAN} 74%,transparent 96%) 1}
/* a playlist's header sits on a picture: YouTube's light words there were recoloured to the page's own dark (title and Play all could not be read) */
ytd-playlist-header-renderer,yt-page-header-view-model :is(.dynamicTextViewModelH1,.dynamicTextViewModelH1 span){color:${INK}!important}
.ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextOverlay{background:${INK}!important;color:${PAGE}!important}
.ytSpecButtonShapeNextTonal.ytSpecButtonShapeNextOverlay{background:${hexa(INK, 0.16)}!important;color:${INK}!important}
/* Ask YouTube: your question in a panel of the theme (it was a white bubble), and its note at the bottom as a pill (YouTube fades the page to black behind it, a hard-edged box) */
.ytChatUserTurnViewModelTextContainer{background:${T.soft}!important;color:${INK}!important;border:1px solid ${T.line}}
yt-floating-footer-message{background:none!important}
.ytFloatingFooterMessageContainer{width:fit-content;margin:0 auto 8px;padding:4px 6px 4px 18px;gap:10px;background:${PANEL};border:1px solid ${T.line};border-radius:999px;box-sizing:border-box}
ytd-masthead [id^="youtube-paths"] path{fill:${INK}!important}
.ytSearchboxComponentInputBox:focus-within{box-shadow:0 0 0 1px ${CYAN},0 0 14px ${hexa(CYAN, 0.25)}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Themed
const twitchThemed = {
  site: 'twitch',
  intensity: 'themed',
  title: 'Enchanted Night for Twitch · Themed',
  description: 'Twitch under a moonlit sky: stars behind the streams, glowing flowers along the foot of the page, a midnight top bar, and an owl watching over your channels.',
  url: 'https://www.twitch.tv/directory/category/music',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel, videos, about and search pages and the account menu, in Twitch's dark and light modes. The owl and the flowers never take a click.",
  css: (x) => `
${twitch(x, T, 2, { pageBg: `linear-gradient(to top,${hexa(PAGE, 0.5)},${hexa(PAGE, 0.84)} 180px,transparent 180px) fixed,${x.pic('meadow')} center bottom/460px auto repeat-x fixed,radial-gradient(700px 420px at 88% -8%,${hexa('#9a86ff', 0.38)},transparent 70%),${x.svg('stars', stars())} 0 0/400px 400px,linear-gradient(${PAGE},#1d1860)` })}
${KEYFRAMES}
.side-nav{background:linear-gradient(#1c1655,${PAGE})!important;border-right-color:#342e7c;position:relative}
.side-nav::after{content:"";position:absolute;left:50%;bottom:6px;width:84px;height:90px;margin-left:-42px;background:${x.svg('owl', sprite('night', 'owl'))} center bottom/contain no-repeat;animation:ww-bob 5s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:40px;height:43px;margin-left:-20px}
.side-nav .side-bar-contents{padding-bottom:100px}
${sideNavFade(PAGE)}
.top-nav__menu::after{content:"";position:absolute;left:306px;top:5px;width:40px;height:40px;background:${x.svg('moon', moon())} center/contain no-repeat;pointer-events:none}
@media (max-width:1250px){.top-nav__menu::after{display:none}}
/* solid cards: see-through, the meadow band along the foot of the page showed through them as a lighter stripe */
.tw-tower article,.tw-tower .game-card{background:${PANEL}!important;border:1px solid ${hexa(VIOLET, 0.3)};border-radius:${T.r.card}px;padding:6px 6px 4px;box-sizing:border-box;transition:box-shadow .25s ease,border-color .25s ease}
.tw-hover-accent-effect>div,.tw-hover-accent-effect__children{transform:none!important}
.tw-hover-accent-effect>div:not(:last-child){display:none!important}
.tw-tower article:hover,.tw-tower .game-card:hover{box-shadow:0 0 0 1px ${hexa(CYAN, 0.5)},0 0 24px ${hexa(CYAN, 0.22)}}
.tw-tag{border:1px solid ${hexa(VIOLET, 0.35)}}
/* a category's header: a rounded panel with the cards' edge (it was a flat, square-cornered block) */
.directory-header-new__banner-cover{background:${hexa(PANEL, 0.92)}!important;border:1px solid ${hexa(VIOLET, 0.3)};border-radius:${T.r.card}px;overflow:hidden}
.directory-header-new__banner-cover>div{background:transparent!important}
/* Twitch's sign-up bar along the bottom: the midnight of the top bar, not a bright teal band */
#twilight-sticky-footer-root>div>div{background:linear-gradient(#1b1556,${DEEP})!important;border-top:1px solid #3f3989}
/* (its words were dark, for the teal: light on the midnight) */
#twilight-sticky-footer-root :is(p,strong){color:${INK}!important}
#twilight-sticky-footer-root :is(button,a[class*="Button"]){box-shadow:inset 0 0 0 1.5px ${hexa(CYAN, 0.7)}}
/* rows of cards keep one height: tags on one line, and a category card with no tags keeps the room its tag row would take */
.tw-tower :is(.game-card,article) div:has(>div>.tw-tag){display:block;white-space:nowrap;overflow:hidden;max-width:100%}
.tw-tower .game-card:not(:has(.tw-tag)){padding-bottom:36px!important}
/* pop-ups (menus, the side list's hover card): one violet edge, one layer. Only Twitch's pop-up layer, never the sign-in window's backdrop */
.tw-dialog-layer [role="dialog"]>div,[class*="Attached"][role="dialog"]>div{border:1px solid ${hexa(VIOLET, 0.45)};background-color:${PANEL}!important}
[role="dialog"]>.tw-balloon>div,[role="dialog"]>div>[role="listbox"]{border:0!important;box-shadow:none!important}
/* from the sweep: Twitch's newer tooltips (ScTooltipWrapper, not .tw-tooltip) stayed a bright white box: soft moonlit lavender with deep ink */
[class*="ScTooltipWrapper"]{background:#d9ccff!important;color:#150f3d!important}
/* the top bar's count badge (signed out: Luna offers) was navy on navy: a pink pill with deep ink */
[class*="ScNumberBadge"]{background:#ff9fd6!important;color:#150f3d!important}
/* a new category's pink NEW pill: deep ink, as Twitch has it (the recolouring had made it light, 2:1 on the pink) */
.game-card__new-pill .tw-pill{color:#150f3d!important}
/* a channel's Stream Recaps carousel: its captions sit on a near-black strip, and the recolouring had made them navy */
.home-video p{color:${INK}!important}
/* search suggestions: the matched word in the night's pale blue, not Twitch's dark purple */
[role="listbox"] strong,[role="option"] strong,[data-a-target^="search-result"] strong{color:#a9d4ff!important}
/* the sort menu: the night's panel, not a pale lavender box */
ul[id$="sort-drop-down-list"]{background-color:${PANEL}!important}
ul[id$="sort-drop-down-list"] *{color:${INK}}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Bold
const robloxBold = {
  site: 'roblox',
  intensity: 'bold',
  title: 'Enchanted Night for Roblox · Bold',
  description: 'Roblox by moonlight: a waterfall glade behind the games, glowing flowers along the foot of the page, midnight-glass game cards that light up cyan when you reach for them, fireflies adrift, and an owl keeping watch from the corner.',
  url: 'https://www.roblox.com/charts',
  compatNotes: "Checked signed out on Roblox's Charts, a full chart list, a game's page, Marketplace and search results, with the search suggestions and filter menu open, in Roblox's light and dark modes. The owl and the fireflies never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${roblox(x, { ...T, paperAlpha: 0.78, muted: '#d3cdf3', link: '#a9d4ff' }, 3, { scene: `${x.pic('meadow')} center bottom/480px auto repeat-x fixed,${DEEP} ${x.pic('falls')} center/cover no-repeat fixed` })}
${KEYFRAMES}
#header.rbx-header::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('fireflies', fireflies(0))} 0 0/600px 440px;animation:ww-twinkle 6s ease-in-out infinite,ww-wander 37s ease-in-out infinite alternate;pointer-events:none;z-index:900}
#header.rbx-header::after{content:"";position:fixed;right:22px;top:calc(100vh - 87px);width:74px;height:79px;background:${x.svg('owl', sprite('night', 'owl'))} center bottom/contain no-repeat;animation:ww-bob 5s ease-in-out infinite;pointer-events:none;z-index:901}
.rbx-body .game-card-container{backdrop-filter:blur(6px);box-shadow:0 0 0 1px ${hexa(VIOLET, 0.25)},0 10px 24px ${hexa('#05031a', 0.5)}}
.rbx-body .game-card-container:hover{border-color:${CYAN};box-shadow:0 0 0 1px ${CYAN},0 0 26px ${hexa(CYAN, 0.35)}}
.rbx-body .game-sort-header-container,.rbx-body .games-filter-changer{backdrop-filter:blur(6px)}
#header.rbx-header{border-bottom:1px solid transparent!important;border-image:linear-gradient(90deg,transparent,${VIOLET} 25%,${CYAN} 75%,transparent) 1!important}
.rbx-body h1,.rbx-body .container-header h2{text-shadow:0 0 18px ${hexa(VIOLET, 0.6)}}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Ultra
const spotifyUltra = {
  site: 'spotify',
  intensity: 'ultra',
  title: 'Enchanted Night for Spotify · Ultra',
  description: 'Spotify deep in the enchanted forest: a moonlit waterfall behind panes of midnight glass, flowers glowing at the foot of your music, fireflies drifting, a butterfly crossing now and then, and an owl perched on the player.',
  url: 'https://open.spotify.com/',
  compatNotes: "Checked signed out on the Spotify web player's home, search, search results, album, artist and playlist pages, a track menu and the sign-up prompt. The owl, butterfly, fireflies and flowers never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${spotify(x, { ...T, font: undefined, paperAlpha: 0.42 }, 4, { scene: `${x.pic('meadow')} center bottom 64px/520px auto repeat-x,${DEEP} ${x.pic('falls')} center/cover no-repeat fixed` })}
${KEYFRAMES}
/* fireflies: one layer, few, small and dim, drifting BEHIND the glass panels (over them, two layers of dots crossed the words and pictures).
   Drawn from the page root, first in its layer: the side panel is its own layer (z 4), so anything drawn from it floated over the main panel. */
[data-testid="root"]::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:0;will-change:opacity,transform;background:${x.svg('fireflies-soft', firefliesSoft())} 0 0/720px 520px;opacity:.7;animation:ww-twinkle 7s ease-in-out infinite,ww-wander 40s ease-in-out infinite alternate}
/* no edges: the kit's panel borders and rings, the card borders, the pictures' violet rings and the library box's edge all go; soft shadows hold the panels off the scene instead */
#main-view,#Desktop_LeftSidebar_Id>div,#Desktop_PanelContainer_Id{border:0!important;box-shadow:0 14px 40px ${hexa('#05031a', 0.55)}!important}
[data-testid="component-shelf"] [data-encore-id="card"]{border:0!important;background:${hexa('#ffffff', 0.03)}!important}
[data-testid="component-shelf"] [data-encore-id="card"]:hover{transform:translateY(-2px)!important;background:${hexa(VIOLET, 0.1)}!important;box-shadow:0 10px 26px ${hexa('#05031a', 0.5)}!important}
[data-testid="now-playing-bar"]{border-top:0!important}
/* the black box Spotify keeps round the player bar (a black seam above it): the night's deep blue like the rest */
div:has(>[data-testid="now-playing-bar"]){background-color:${DEEP}!important}
/* one accent: a soft moonlight gradient (violet to cyan) for play and pause and Explore Premium, deep ink, no rings */
:is([data-testid="play-button"],[data-testid="control-button-playpause"])>[class*="button-primary__inner"],[data-testid="upgrade-button"]>span{background:linear-gradient(135deg,#cdb4ff,#9fd8f0)!important;color:#140f3d!important;box-shadow:none!important}
:is([data-testid="play-button"],[data-testid="control-button-playpause"]):hover>[class*="button-primary__inner"],[data-testid="upgrade-button"]:hover>span{background:linear-gradient(135deg,#dac8ff,#b4e4f6)!important}
[data-testid="play-button"]>span,[data-testid="control-button-playpause"]{box-shadow:none!important}
#main-view{background-image:linear-gradient(to top,${hexa(DEEP, 0.78)},${hexa(DEEP, 0.4)} 240px,${hexa(DEEP, 0)} 430px)!important}
[data-testid="now-playing-bar"]{position:relative}
[data-testid="now-playing-bar"]::before{content:"";position:absolute;right:34px;top:-60px;width:60px;height:64px;background:${x.svg('owl', sprite('night', 'owl'))} center bottom/contain no-repeat;animation:ww-bob 5s ease-in-out infinite;pointer-events:none;z-index:41}
#global-nav-bar::before{content:"";position:fixed;left:0;top:0;width:46px;height:38px;background:${x.svg('butterfly', sprite('night', 'butterfly'))} center/contain no-repeat;animation:ww-flight 52s linear infinite,ww-flap .42s ease-in-out infinite alternate;pointer-events:none;z-index:42}
#global-nav-bar{position:relative;border-bottom:0!important}
/* (play buttons stay still: a pulse on them, inside Spotify's blurred bars, made the page redraw those bars every frame) */
[data-testid="card-image"]{box-shadow:0 8px 22px ${hexa('#05031a', 0.6)}!important}
#Desktop_LeftSidebar_Id section{border:0!important;background-image:${x.svg('stars', stars())}!important;background-size:260px 260px!important}
`,
};

export default {
  slug: 'enchanted-night',
  name: 'Enchanted Night',
  tags: ['night', 'forest', 'magical', 'purple', 'dark'],
  palette,
  pictures: {
    /** The waterfall under the moon, dimmed so words stay easy to read on it. */
    falls: (sharp) => scenePng(sharp, 'night', { width: 1920, wash: { color: DEEP, stops: [[0, 0.42], [0.5, 0.24], [1, 0.12]] } }),
    /** Glowing flowers and mushrooms, to stand along the foot of a page. */
    meadow: (sharp) => paint(sharp, sprite('night', 'flowers'), 1140),
  },
  drawings: { stars, fireflies, twoStars, moon },
  themes: [youtubeSubtle, twitchThemed, robloxBold, spotifyUltra],
};
