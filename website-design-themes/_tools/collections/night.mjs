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

// ---------------------------------------------------------------------------------------------- Wikipedia, Themed
/** Wikipedia has no kit: it is coloured through its own design tokens (the Codex variables its skin reads), set here for the
 *  whole page, so it holds whether the reader's Wikipedia is in its light or its dark mode. */
const WIKI_INK = '#e9e4ff';
const WIKI_MUTED = '#b9b2e6';
const WIKI_LINK = '#8fe6ee';
const WIKI_VISITED = '#c9adff';
const WIKI_RED = '#ff9db5';
const wikiTokens = {
  'background-color-base': PAGE, 'background-color-base-fixed': PAGE, 'background-color-neutral': '#2a2568', 'background-color-neutral-subtle': PANEL,
  'background-color-interactive': '#2f2a72', 'background-color-interactive-subtle': '#262068', 'background-color-interactive-subtle--hover': '#322c78', 'background-color-interactive-subtle--active': '#3d3690',
  'background-color-disabled': '#2a2568', 'background-color-disabled-subtle': '#211c5c', 'background-color-inverted': INK, 'background-color-transparent': 'transparent',
  'background-color-progressive': '#2aa3b3', 'background-color-progressive--hover': '#35b4c4', 'background-color-progressive--active': '#208e9c', 'background-color-progressive--focus': '#2aa3b3',
  'background-color-progressive-subtle': '#1f3a6e', 'background-color-progressive-subtle--hover': '#25467f', 'background-color-progressive-subtle--active': '#2b528f',
  'background-color-destructive-subtle': '#4a1d45', 'background-color-error-subtle': '#4a1d45', 'background-color-warning-subtle': '#4a3d1d', 'background-color-success-subtle': '#1d4a3a', 'background-color-notice-subtle': PANEL,
  'background-color-backdrop-light': hexa(DEEP, 0.65), 'background-color-backdrop-dark': hexa('#05031a', 0.7),
  'color-base': WIKI_INK, 'color-base-fixed': '#150f3d', 'color-emphasized': '#ffffff', 'color-subtle': WIKI_MUTED, 'color-placeholder': '#9d96cf', 'color-disabled': '#7f78b4', 'color-disabled-emphasized': '#a59fd4',
  'color-inverted': '#150f3d', 'color-inverted-fixed': '#ffffff',
  'color-progressive': WIKI_LINK, 'color-progressive--hover': '#b4f1f6', 'color-progressive--active': '#d5f8fa', 'color-progressive--focus': WIKI_LINK,
  'color-visited': WIKI_VISITED, 'color-visited--hover': '#dcc8ff', 'color-visited--active': '#eadfff',
  'color-destructive': WIKI_RED, 'color-destructive--hover': '#ffb9ca', 'color-destructive--active': '#ffd2dd', 'color-destructive--visited': '#e7a0c4', 'color-destructive--visited--hover': '#f0b8d2',
  'color-error': WIKI_RED, 'color-warning': '#ffd98a', 'color-success': '#7fe3b0', 'color-notice': WIKI_INK, 'color-content-added': '#7fe3b0', 'color-content-removed': WIKI_RED,
  'border-color-base': '#4d46a6', 'border-color-subtle': '#3f3989', 'border-color-muted': '#342e7c', 'border-color-interactive': '#6f66d1', 'border-color-interactive--hover': '#8a82e0', 'border-color-disabled': '#342e7c',
  'border-color-inverted': PAGE, 'border-color-progressive': '#35b4c4', 'border-color-progressive--hover': '#6fe3ea', 'border-color-progressive--active': '#96eef3', 'border-color-progressive--focus': '#6fe3ea',
  'border-color-destructive': WIKI_RED, 'border-color-error': WIKI_RED, 'border-color-warning': '#ffd98a', 'border-color-success': '#7fe3b0', 'border-color-notice': '#6f66d1', 'border-color-transparent': 'transparent',
  'border-color-content-added': '#2f7a5e', 'border-color-content-removed': '#8a3f5c',
  'box-shadow-color-base': '#05031a', 'box-shadow-color-alpha-base': hexa('#05031a', 0.5), 'box-shadow-color-progressive--focus': '#6fe3ea', 'box-shadow-color-progressive--active': '#96eef3', 'box-shadow-color-inverted': PAGE,
  'outline-color-progressive--focus': '#6fe3ea',
};
/** Wikipedia's own dark mode, on or following the computer: there its icons are already turned light. */
const WIKI_DAY = ['html.skin-theme-clientpref-day', 'html:not([class*="skin-theme-clientpref"])'];
const wikiDay = (sels, decl) => `${WIKI_DAY.map((d) => sels.map((s) => `${d} ${s}`).join(',')).join(',')}{${decl}}\n@media (prefers-color-scheme:light){${sels.map((s) => `html.skin-theme-clientpref-os ${s}`).join(',')}{${decl}}}`;
const wikipediaThemed = {
  site: 'wikipedia',
  intensity: 'themed',
  title: 'Enchanted Night for Wikipedia · Themed',
  description: 'Wikipedia read by moonlight: indigo pages under a twinkling starry sky, lavender words, cyan links, each article on a soft midnight panel in a book serif, and a small moon by the wordmark.',
  url: 'https://en.wikipedia.org/wiki/The_Starry_Night',
  compatNotes: "Checked signed out on English Wikipedia's Main Page, articles with infoboxes, tables and maths, a talk page, a page's history, search results and the editor, with the menus open, in Wikipedia's light mode. Nothing is moved or hidden; the stars behind the page twinkle, and keep still when your device asks for reduced motion.",
  css: (x) => `
:root,html,body,.skin-vector,.mw-page-container,.vector-header-container,.vector-sticky-header,.cdx-menu,.vector-dropdown-content,.mw-body,.oo-ui-windowManager,.ve-ui-overlay,[class*="skin-theme-clientpref"]{${Object.entries(wikiTokens).map(([k, v]) => `--${k}:${v}!important`).join(';')};color-scheme:dark}
:root::selection{background:#3d3690;color:#ffffff}
/* a quiet sky behind the page: a few stars on a large tile (so they stay sparse) and a violet glow from the upper right. On the html element and
   held to the window: Wikipedia's body is only one screen tall, so a sky on it ended where you began to scroll */
html{background:radial-gradient(760px 420px at 92% -6%,${hexa('#9a86ff', 0.3)},transparent 70%) no-repeat fixed,${x.svg('stars', stars())} 60px 40px/620px 620px fixed,linear-gradient(${PAGE},#1d1860) fixed,${DEEP}!important}
body{background:transparent!important;color:${WIKI_INK}}
/* twinkling: two more sheets of stars over the sky, pinned to the window, each fading in and out at its own pace (only their
   opacity changes). Behind the page, never in front of words; still when the device asks for less motion */
@keyframes ww-twinkle{0%,100%{opacity:0}45%,60%{opacity:1}}
body::before,body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1}
body::before{background:${x.svg('stars', stars())} 210px 130px/700px 700px;animation:ww-twinkle 2.4s ease-in-out infinite}
body::after{background:${x.svg('stars', stars())} 20px 300px/860px 860px;animation:ww-twinkle 3.3s ease-in-out -1.2s infinite}
@media (prefers-reduced-motion:reduce){body::before,body::after{animation:none;opacity:.5}}
/* the page itself: one midnight panel, solid so the words never sit on the stars */
/* (one faint violet hairline down each side, no shadow: a dark halo around the panel read as a second, smudged border on the sky) */
.mw-page-container{background:${PAGE}!important;border-left:1px solid ${hexa(VIOLET, 0.22)};border-right:1px solid ${hexa(VIOLET, 0.22)};box-shadow:none!important}
.vector-header-container,.mw-header,.vector-sticky-header{background:linear-gradient(#1b1556,${DEEP})!important}
.vector-header-container{border-bottom:1px solid transparent;border-image:linear-gradient(90deg,transparent 4%,${hexa(VIOLET, 0.55)} 24%,${VIOLET} 44%,${CYAN} 74%,transparent 96%) 1}
/* the wordmark is a black drawing: light, with a small moon beside it */
.mw-logo-wordmark,.mw-logo-tagline{filter:invert(1) brightness(1.6)}
.mw-logo{position:relative}
.mw-logo::after{content:"";position:absolute;left:100%;top:50%;width:26px;height:26px;margin:-13px 0 0 8px;background:${x.svg('moon', moon())} center/contain no-repeat;pointer-events:none}
@media (max-width:1100px){.mw-logo::after{display:none}}
/* Wikipedia's icons are black drawings too (in its own dark mode it turns them light itself) */
${wikiDay(['.vector-icon', '.mw-ui-icon::before', '.cdx-button__icon', '.cdx-icon', '.vector-menu-heading::after', '.mw-editsection-bracket', '.oo-ui-iconElement-icon:not(.oo-ui-image-progressive,.oo-ui-image-destructive,.oo-ui-image-invert)', '.oo-ui-indicatorElement-indicator', '.mw-collapsible-toggle::before', '.vector-toc-toggle .vector-icon', '.cdx-search-input__input-wrapper .cdx-text-input__icon'], 'filter:invert(1) hue-rotate(180deg) brightness(1.15)')}
/* words: body text in lavender, headings white, links cyan, visited violet, missing pages rose */
.mw-body,.mw-body-content,.vector-body,.mw-parser-output{color:${WIKI_INK}}
.mw-body h1,.mw-body h2,.mw-body h3,.mw-body h4,.mw-page-title-main,.mw-first-heading,.vector-toc-title,.vector-menu-heading{color:#ffffff}
.mw-body h1,.mw-body h2,.mw-heading2{border-bottom-color:#3f3989!important}
a,.mw-parser-output a{color:${WIKI_LINK}}
a:visited,.mw-parser-output a:visited{color:${WIKI_VISITED}}
a.new,a.new:visited,.mw-parser-output a.new{color:${WIKI_RED}}
.mw-parser-output a.external{color:${WIKI_LINK}}
/* templates paint their own pale boxes (infoboxes, navigation boxes, tables, notices), written into the page: midnight panels with lavender words */
.mw-parser-output :is(.infobox,.infobox-full-data,.navbox,.navbox-inner,.navbox-subgroup,.sidebar,.vertical-navbox,.wikitable,.ambox,.ombox,.tmbox,.cmbox,.fmbox,.mbox-small,.hatnote,.thumbinner,.tright,.quotebox,.side-box,.sistersitebox,.toccolours,.catlinks,.reflist,.multicol,.plainlist,.box-Multiple_issues),.catlinks,.mw-parser-output table:not(.mwe-math-mathml-inline){background-color:${PANEL}!important;color:${WIKI_INK}!important;border-color:#3f3989!important}
.mw-parser-output :is(.infobox,.navbox,.sidebar,.vertical-navbox,.wikitable,.ambox,.ombox,.quotebox,.side-box,.toccolours,table) :is(th,td,tr,caption,div,p,li,span,b,i,small,abbr,dl,dt,dd)[style*="background"],.mw-parser-output :is(th,td,div,span,p,li,tr,caption,blockquote)[style*="background"]{background:#2a2568!important;color:${WIKI_INK}!important}
.mw-parser-output :is(.infobox,.navbox,.sidebar,.wikitable,.ambox,.ombox,.quotebox,.side-box,table,blockquote) :is(th,td,div,p,li,span,b,i,small,abbr,caption,dt,dd)[style*="color"]:not(a){color:${WIKI_INK}!important}
.mw-parser-output :is(.wikitable,.infobox,.navbox,.sidebar) :is(th,.navbox-title,.navbox-group,.navbox-abovebelow,.infobox-above,.infobox-header,.infobox-subheader,.sidebar-title,.sidebar-heading){background:#322c78!important;color:#ffffff!important}
.mw-parser-output :is(.wikitable,.infobox,.navbox) :is(td,th){border-color:#3f3989!important}
.mw-parser-output .wikitable>tr>td,.mw-parser-output .wikitable>*>tr>td{background-color:${PANEL}}
.mw-parser-output :is(.infobox,.navbox,.sidebar,.wikitable,.ambox,.ombox,.hatnote,.quotebox,.side-box) a:not(.new){color:${WIKI_LINK}!important}
.mw-parser-output :is(.infobox,.navbox,.sidebar,.wikitable) a:visited:not(.new){color:${WIKI_VISITED}!important}
.mw-parser-output blockquote,.mw-parser-output pre,.mw-parser-output code,.mw-highlight,.mw-code{background:#211c5c!important;color:${WIKI_INK}!important;border-color:#3f3989!important}
.mw-parser-output .infobox,.mw-parser-output .wikitable,.mw-parser-output .navbox,.mw-parser-output .sidebar,.mw-parser-output .thumbinner,.mw-parser-output .quotebox{border-radius:10px}
.mw-parser-output .navbox,.mw-parser-output .infobox,.mw-parser-output .sidebar{overflow:hidden}
figure[typeof~="mw:File/Thumb"] figcaption,figure[typeof~="mw:File/Frame"] figcaption,.thumbcaption,.gallerytext{background:${PANEL}!important;color:${WIKI_MUTED}!important;border-color:#3f3989!important}
figure[typeof~="mw:File/Thumb"],figure[typeof~="mw:File/Frame"],.gallerybox .thumb{background:transparent!important;border-color:#3f3989!important}
/* a book serif for reading (articles, their boxes and captions); Wikipedia's menus and tools keep its sans */
.mw-body-content,.mw-parser-output,.mw-body h1,.mw-body h2,.mw-body h3,.mw-first-heading,.mw-page-title-main,.vector-toc .vector-toc-text{font-family:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,"Times New Roman",serif}
.mw-body-content{font-size:1.14em;line-height:1.72}
/* talk pages: the project banners' cream rows (pale boxes with pale words on them) */
.mw-parser-output :is(.tmbox,.wpb,.wpb-header,.wpb-project,.banner-shell,.mbox-inside) :is(table,tbody,tr,td,th,div,span,b,i){background-color:${PANEL}!important;color:${WIKI_INK}!important;border-color:#3f3989!important}
.mw-parser-output :is(.tmbox,.wpb,.banner-shell) a:not(.new){color:${WIKI_LINK}!important}
/* drawings with see-through backgrounds were made for a white page: they keep a pale mat; formulas are black ink, turned light */
.mw-parser-output img.mw-file-element:not([src*=".jpg" i],[src*=".jpeg" i]){background-color:#f3efff;border-radius:4px}
.mwe-math-fallback-image-inline,.mwe-math-fallback-image-display,img.mwe-math-fallback-image-inline,.mw-ext-score img{filter:invert(1) hue-rotate(180deg);background:transparent!important}
/* the boxes and buttons Wikipedia draws itself */
.cdx-text-input__input,.cdx-search-input__input-wrapper input,.vector-search-box-input,input.oo-ui-inputElement-input,textarea,.oo-ui-textInputWidget input,.oo-ui-textInputWidget textarea,select{background:#231d60!important;color:${WIKI_INK}!important;border-color:#4d46a6!important}
.cdx-text-input__input::placeholder,.vector-search-box-input::placeholder,input::placeholder{color:#9d96cf!important}
.cdx-text-input__input:focus,.vector-search-box-input:focus{border-color:${CYAN}!important;box-shadow:inset 0 0 0 1px ${CYAN}!important}
/* pictures: a quiet caption under each (small, italic, centred, no panel behind it), and no frame box around the picture */
figure[typeof~="mw:File/Thumb"] figcaption,figure[typeof~="mw:File/Frame"] figcaption,.thumbcaption,.gallerytext,.mw-parser-output .infobox-caption{background:transparent!important;border:0!important;color:${WIKI_MUTED}!important;font-style:italic;font-size:.86em;line-height:1.45;text-align:center;padding:6px 6px 2px!important}
figure[typeof~="mw:File/Thumb"],figure[typeof~="mw:File/Frame"],.mw-parser-output .thumbinner{background:transparent!important;border:0!important}
figure[typeof~="mw:File/Thumb"] img.mw-file-element,figure[typeof~="mw:File/Frame"] img.mw-file-element,.mw-parser-output .infobox img.mw-file-element{border-radius:8px}
/* an info box's title: the article's name in the book serif over a thin rule, not a filled bar */
.mw-parser-output .infobox :is(.infobox-above,.infobox-title,caption){background:transparent!important;color:#ffffff!important;font-size:1.18em;font-style:italic;font-weight:600;padding:10px 8px 8px!important;border-bottom:1px solid transparent!important;border-image:linear-gradient(90deg,transparent,${hexa(VIOLET, 0.7)},${hexa(CYAN, 0.7)},transparent) 1!important}
.mw-parser-output .infobox{padding:4px 6px 8px}
/* an info box's rows: no filled blocks behind the labels; quiet lavender labels, a hairline between rows, section headings as small capitals */
.mw-parser-output .infobox :is(tr,th,td,.infobox-label,.infobox-data,.infobox-full-data){background:transparent!important}
.mw-parser-output .infobox :is(th.infobox-label,th[scope="row"]){color:${WIKI_MUTED}!important;font-weight:600;padding:5px 10px 5px 6px!important}
.mw-parser-output .infobox td.infobox-data{padding:5px 6px!important}
.mw-parser-output .infobox tr+tr>:is(th.infobox-label,th[scope="row"],td.infobox-data){border-top:1px solid ${hexa(VIOLET, 0.16)}!important}
.mw-parser-output .infobox :is(.infobox-header,.infobox-subheader,th[colspan]):not(.infobox-above,.infobox-title){background:transparent!important;color:#ffffff!important;font-variant:small-caps;letter-spacing:.06em;padding-top:10px!important;border-bottom:1px solid ${hexa(VIOLET, 0.35)}!important}
/* the Appearance, Contents and Tools panels: small quiet headings, cyan round choices, a soft pill for hide */
.vector-pinnable-header-label,.vector-appearance .vector-menu-heading,.vector-toc-title{font-size:.82em!important;letter-spacing:.08em;text-transform:uppercase;color:${WIKI_MUTED}!important;font-weight:700}
.vector-pinnable-header{border-bottom:1px solid #342e7c!important;padding-bottom:6px!important}
.vector-pinnable-header-toggle-button,.vector-pinnable-header button{background:transparent!important;border:1px solid #4d46a6!important;border-radius:999px!important;color:${WIKI_MUTED}!important;padding:1px 10px!important;font-size:.8em!important}
.vector-pinnable-header-toggle-button:hover,.vector-pinnable-header button:hover{background:#2f2a72!important;color:#ffffff!important}
.vector-appearance .vector-menu-heading{border:0!important;margin-top:14px!important}
.cdx-radio__icon{background:transparent!important;border:1.5px solid #6f66d1!important}
.cdx-radio__input:checked+.cdx-radio__icon{border-color:${CYAN}!important;background:${CYAN}!important;box-shadow:inset 0 0 0 3.5px ${PAGE}!important}
.cdx-radio__input:hover+.cdx-radio__icon{border-color:${CYAN}!important}
.cdx-radio__label,.vector-appearance .cdx-label__label__text{color:${WIKI_INK}!important}
.vector-appearance .cdx-radio{padding:3px 0}
/* (the tab rows, Article/Talk and Read/Edit/View history, are plain: no box around them) */
.vector-menu-tabs,.vector-menu-tabs .vector-menu-content,.vector-page-toolbar .vector-menu-content,.vector-page-titlebar .vector-menu-content{background:transparent!important;border:0!important;box-shadow:none!important;border-radius:0!important}
/* nothing boxes the search bar in but the pill itself; its suggestions hang a little below it, rounded */
.vector-header :is(.cdx-search-input,.cdx-search-input__input-wrapper,.cdx-text-input,.cdx-typeahead-search,.vector-typeahead-search-container,.vector-search-box,.vector-search-box-vue,.vector-search-box-inner,form){border:0!important;box-shadow:none!important;outline:0!important;background:transparent!important}
.vector-header .cdx-typeahead-search__menu,.vector-header .cdx-menu{margin-top:6px!important;border-radius:14px!important;overflow:hidden}
/* (every wrapper around the field is clear: on focus one of them showed as a dark square behind the pill's rounded end; and the
   magnifier is drawn in lavender: turned like the other icons it came out dark on the dark field until you typed) */
.vector-header .vector-search-box :is(div,form,span):not(.cdx-menu,.cdx-menu *,.cdx-text-input__icon,.cdx-icon,.cdx-icon *){background:transparent!important;border:0!important;box-shadow:none!important;outline:0!important}
.vector-header .vector-search-box :is(.cdx-text-input__icon,.cdx-icon){filter:none!important;opacity:1!important;color:${WIKI_MUTED}!important}
.vector-header .vector-search-box .cdx-text-input__icon:not(.cdx-icon){background-color:${WIKI_MUTED}!important}
/* the search bar: one soft pill, the field rounded on the left and its button on the right, a little taller, a cyan glow when you type */
.vector-header .cdx-search-input__input-wrapper .cdx-text-input__input,.vector-header .vector-search-box-input{border-radius:999px 0 0 999px!important;min-height:38px;padding-left:40px!important;background:#221c5e!important;border-color:#4d46a6!important;box-shadow:inset 0 1px 3px ${hexa('#05031a', 0.45)}}
.vector-header .cdx-search-input__input-wrapper .cdx-text-input__icon{left:14px!important}
.vector-header .cdx-search-input__end-button,.vector-header .vector-search-box .searchButton{border-radius:0 999px 999px 0!important;min-height:38px;padding:0 18px 0 14px!important;background:#3a3488!important;border-color:#4d46a6!important;color:#ffffff!important;font-weight:600;transition:background-color .15s}
.vector-header .cdx-search-input__end-button:hover{background:#4a43a8!important}
/* (focus: a cyan ring inside the pill and a slightly lighter field. No glow outside it: the field's wrapper crops to a rectangle, so a glow filled the square corners behind the rounded end) */
.vector-header .cdx-search-input__input-wrapper .cdx-text-input__input:focus{border-color:${CYAN}!important;background:#28226a!important;box-shadow:inset 0 0 0 1px ${CYAN}!important;outline:0!important}
.cdx-button:not(.cdx-button--weight-quiet,.cdx-button--action-progressive.cdx-button--weight-primary),.oo-ui-buttonElement-framed>.oo-ui-buttonElement-button,.mw-ui-button:not(.mw-ui-progressive){background-color:#2a2568!important;color:${WIKI_INK}!important;border-color:#4d46a6!important}
.cdx-button--action-progressive.cdx-button--weight-primary,.mw-ui-button.mw-ui-progressive,.oo-ui-flaggedElement-primary.oo-ui-flaggedElement-progressive>.oo-ui-buttonElement-button{background-color:${CYAN}!important;border-color:${CYAN}!important;color:#0f0b33!important}
.cdx-menu,.cdx-typeahead-search__menu,.vector-dropdown-content,.oo-ui-popupWidget-popup,.oo-ui-menuSelectWidget,.oo-ui-dialog-content,.mw-mmv-wrapper,.suggestions,.suggestions-results{background:#262068!important;color:${WIKI_INK}!important;border:1px solid #4d46a6!important;border-radius:12px;box-shadow:0 14px 34px ${hexa('#05031a', 0.55)}!important}
.cdx-menu-item--highlighted,.cdx-menu-item:hover,.vector-menu-content-list li:hover,.suggestions-result-current,.oo-ui-optionWidget-highlighted{background:#322c78!important;color:#ffffff!important}
.cdx-menu-item__text__description,.cdx-search-result-title__match{color:${WIKI_MUTED}!important}
.vector-pinned-container,.vector-toc,.vector-main-menu,.vector-page-tools,.vector-appearance,.vector-column-start,.vector-column-end,.mw-footer,.mw-footer-container,#footer{background:transparent!important;color:${WIKI_INK}}
.vector-toc .vector-toc-list-item-active>.vector-toc-link,.vector-toc .vector-toc-list-item-active>.vector-toc-link .vector-toc-text{color:#ffffff!important}
.vector-menu-tabs .selected a,.vector-menu-tabs .selected a:visited{color:#ffffff!important;border-bottom-color:${CYAN}!important}
.mw-footer{border-top:1px solid #342e7c!important}
.mw-footer li,.mw-footer,#footer-info li{color:${WIKI_MUTED}!important}
#footer-icons img,.mw-footer img{filter:invert(1) hue-rotate(180deg) brightness(1.1)}
/* history, recent changes, differences */
.mw-changeslist-legend,.mw-history-compareselectedversions,.mw-rcfilters-ui-filterWrapperWidget,.mw-pager-navigation-bar,fieldset,.mw-htmlform,.warningbox,.errorbox,.successbox,.mw-message-box,.cdx-message{background-color:${PANEL}!important;color:${WIKI_INK}!important;border-color:#4d46a6!important}
table.diff,td.diff-context,td.diff-addedline,td.diff-deletedline,td.diff-marker,td.diff-lineno{background:${PANEL}!important;color:${WIKI_INK}!important;border-color:#3f3989!important}
td.diff-addedline .diffchange,ins.diffchange{background:#1f5a48!important;color:#ffffff!important}
td.diff-deletedline .diffchange,del.diffchange{background:#6a2a4a!important;color:#ffffff!important}
#pagehistory li.selected,.mw-changeslist-line-watched{background:#2a2568!important;outline-color:#4d46a6!important}
/* the Main Page's coloured boxes */
#mp-upper,#mp-left,#mp-right,#mp-lower,#mp-bottom,.mp-box,#mp-topbanner,#mp-welcomecount,.MainPageBG,#mp-middle{background:${PANEL}!important;border-color:#3f3989!important;color:${WIKI_INK}!important}
.mp-h2,#mp-tfa-h2,#mp-dyk-h2,#mp-itn-h2,#mp-otd-h2,#mp-tfp-h2,#mp-tfl-h2{background:#322c78!important;border-color:#4d46a6!important;color:#ffffff!important}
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
${roblox(x, { ...T, paperAlpha: 0.95, muted: '#d3cdf3', link: '#a9d4ff' }, 3, { scene: `${x.pic('meadow')} center bottom/480px auto repeat-x fixed,${DEEP} ${x.pic('falls')} center/cover no-repeat fixed` })}
${KEYFRAMES}
/* fireflies and the owl live in the glade BEHIND the pages (in front, the fireflies crossed words and pictures and the owl sat on
   "See All" and the last card of a row); the page is lifted over them */
.rbx-body::before{content:"";position:fixed;left:0;top:0;width:100vw;height:100vh;background:${x.svg('fireflies', fireflies(0))} 0 0/600px 440px;animation:ww-twinkle 6s steps(24) infinite;pointer-events:none;z-index:0}
/* (the fireflies only glow and dim now, in 24 small steps over six seconds: drifting as well, on a layer the size of the window, kept
   Chrome busy every frame) */
.rbx-body #wrap{position:relative;z-index:1}
.rbx-body::after{content:"";position:fixed;right:22px;bottom:8px;width:74px;height:79px;background:${x.svg('owl', sprite('night', 'owl'))} center bottom/contain no-repeat;animation:ww-bob 5s ease-in-out infinite;pointer-events:none;z-index:0}
/* (the owl bobs in its corner BEHIND the page, under #wrap: in front it sat on the last game tile of the bottom row; it shows in the gaps) */
/* cards are solid midnight (see-through with a blur, the scene tinted them unevenly and every firefly's move made Chrome redo each blur) */
.rbx-body .game-card-container{box-shadow:0 0 0 1px ${hexa(VIOLET, 0.25)},0 10px 24px ${hexa('#05031a', 0.5)}}
.rbx-body .game-card-container:hover{border-color:${CYAN};box-shadow:0 0 0 1px ${CYAN},0 0 26px ${hexa(CYAN, 0.35)}}
/* the signed-in tiles (sdui): solid midnight, lit cyan at the edge when reached for (their carousel clips an outer glow) */
.rbx-body [data-testid="sdui-game-tile"]{background:${hexa(PANEL, 0.95)}!important;border-color:${hexa(VIOLET, 0.3)}!important}
.rbx-body [data-testid="sdui-game-tile"]:hover{border-color:${CYAN}!important;background:${hexa('#2a2470', 0.97)}!important}
/* a game's page, an item's page, the Marketplace and search results: one solid midnight panel each, so words never sit on the waterfall or the flowers */
.rbx-body .content:has(>:is(#game-detail-page,#item-details-container)),.rbx-body .catalog-revamp,.rbx-body .game-search-feed-container{background:${hexa(PANEL, 0.97)}!important;border:1px solid ${hexa(VIOLET, 0.3)};border-radius:${T.r.card}px;box-shadow:0 14px 34px ${hexa('#05031a', 0.5)}}
.rbx-body .content:has(>:is(#game-detail-page,#item-details-container)){margin-top:16px;margin-bottom:24px;padding-bottom:12px}
/* found by the sweep: words that could not be read */
/* the top bar's links turned white behind pale words when pointed at: a soft light wash instead */
.rbx-header .nav a:hover,.rbx-header .navbar-right a:hover,.rbx-header a.foundation-web-link:hover{background:${hexa('#ffffff', 0.12)}!important;color:#ffffff!important}
/* the price menu's Min and Max labels and its Apply button (greyed until a price is typed) were dark on dark */
.rbx-body fieldset legend span,.rbx-body .MuiInputBase-root legend span,.rbx-body .MuiFormLabel-root,.rbx-body .MuiInputLabel-root{color:#d3cdf3!important}
.rbx-body .MuiInputBase-root input{color:${INK}!important}
.rbx-body .apply-button:disabled,.rbx-body .apply-button[disabled]{background:#2f2a72!important;border-color:#4d46a6!important;color:#a59fd4!important}
/* an item's favourites count, and other small grey figures */
.rbx-body .text-favorite,.rbx-body .favorite-count,.rbx-body .text-pastname{color:#d3cdf3!important}
/* pale boxes: the pill on an event picture and the Notify Me button, in midnight */
.rbx-body .game-card-text-pill{background:#322c78!important;color:#ffffff!important}
.rbx-body .btn-growth-xs:not([class*="primary"]):nth-child(n){border-color:#4d46a6}
/* the search suggestions and menus: solid, one violet edge */
.rbx-header .dropdown-menu,.rbx-header .new-dropdown-menu,.rbx-header [class*="search-dropdown"],.rbx-body .dropdown-menu,.rbx-body .popover{background:#262068!important;border:1px solid #4d46a6!important;border-radius:${T.r.menu}px!important;box-shadow:0 14px 34px ${hexa('#05031a', 0.55)}!important}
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
/* the band at the top of the home page: Spotify tints it from what's featured and darkens it with black (a muddy grey here);
   a night sky instead: deep indigo, a violet glow on the left and a cyan one on the right, faint stars, into the panel */
.main-view-container__scroll-node-child>main>div:first-child>div[style*="background-color"]:first-child{background:${x.svg('stars', stars())} 0 0/400px 400px,radial-gradient(55% 130% at 12% 0%,${hexa(VIOLET, 0.3)},transparent 70%),radial-gradient(50% 120% at 88% 0%,${hexa(CYAN, 0.16)},transparent 70%),linear-gradient(#241d66,transparent)!important;background-color:transparent!important}
/* track rows: a faint violet wash when pointed at; when chosen, a lifted indigo with a fine violet edge (Spotify's 30% white made it a flat grey-lavender) */
[data-testid="tracklist-row"]:hover{background-color:${hexa(VIOLET, 0.1)}!important}
[role="row"][aria-selected="true"]>[data-testid="tracklist-row"],[role="row"][aria-selected="true"]>[data-testid="tracklist-row"]:hover{background-color:#2c2575!important;box-shadow:inset 0 0 0 1px ${hexa(VIOLET, 0.5)}!important}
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
  themes: [youtubeSubtle, twitchThemed, wikipediaThemed, robloxBold, spotifyUltra],
};
