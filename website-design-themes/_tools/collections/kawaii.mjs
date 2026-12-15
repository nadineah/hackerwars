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
/** A cherry that white words can be read on (4.6:1): the collection's own pink gives 2.9:1 on a button. */
const CHERRY = '#c7457a';
/** Roblox's small grey print sits on the blush page and footer: the muted ink and the link pink a shade deeper for it. */
const RB = { ...T, muted: '#806170', link: '#b8436f', accent: CHERRY, accentHover: '#bd3f71', accentDeep: '#a8376a' };
const robloxSubtle = {
  site: 'roblox',
  intensity: 'subtle',
  title: 'Kawaii Dream for Roblox · Subtle',
  description: 'Roblox with a gentle spring touch: blush and cream in place of grey, rounder corners on every game and button, cherry-pink actions, and one small blossom by the logo.',
  url: 'https://www.roblox.com/charts',
  compatNotes: "Checked signed out on Roblox's Charts, a full chart list, a game's page, Marketplace and search results, with the search suggestions and filter menu open, in Roblox's light and dark modes. Colours and shapes only: nothing is moved, hidden or animated.",
  css: (x) => `
${roblox(x, RB, 1)}
#header.rbx-header{border-bottom:2px solid transparent!important;border-image:linear-gradient(90deg,${BLUSH},${LAVENDER},${SKY},${MINT}) 1!important}
/* one blossom, tucked over the logo's last letter (the logo sits in two nested boxes: only the inner one carries it) */
.rbx-header .navbar-header{position:relative}
.rbx-header .navbar-header::after{content:"";position:absolute;right:-6px;top:3px;width:16px;height:16px;background:${x.svg('sakura', sakura())} center/contain no-repeat;pointer-events:none}
/* one edge per picture, inside its own box (rings drawn outside it poked out above the covers at the ends of a row,
   and showed as a thin line across the top of every row) */
.rbx-body .game-card-thumb-container{border:2px solid ${T.line};box-sizing:border-box;transition:border-color .2s ease}
.rbx-body .game-card-container:hover .game-card-thumb-container{border-color:${PINK}}
.rbx-body .game-card-thumb-container .game-card-thumb,.rbx-body .game-card-thumb-container .thumbnail-2d-container,.rbx-body .game-card-thumb-container img{border-radius:${T.r.thumb - 2}px!important}
/* buttons Roblox colours through its own variables (Sign Up, Play, Buy, Join Event) came out a paler pink than white words
   can be read on, and square: the same cherry and the same round ends as every other button */
.rbx-header #sign-up-button,.rbx-body [class*="btn-growth-"]:not(.event-follow-button),.rbx-body #game-details-play-button-container button{background:${CHERRY}!important;border-color:${CHERRY}!important;color:#fff!important;border-radius:${T.r.btn}px!important;box-shadow:0 2px 0 ${RB.accentDeep};transition:background-color .15s ease}
.rbx-header #sign-up-button:hover,.rbx-body [class*="btn-growth-"]:not(.event-follow-button):hover,.rbx-body #game-details-play-button-container button:hover,.rbx-body [class*="btn-primary-"]:hover{background:${RB.accentHover}!important;border-color:${RB.accentHover}!important}
.rbx-header #sign-up-button:hover,.rbx-header #sign-up-button:hover *,.rbx-body [class*="btn-growth-"]:not(.event-follow-button) span{color:#fff!important;opacity:1!important}
/* the quiet twin of an event's button (Notify Me) was a dark slab */
.rbx-body .event-follow-button{background:${PAPER}!important;border:1.5px solid ${T.lineDeep}!important;border-radius:${T.r.btn}px!important;color:${INK}!important}
.rbx-body .event-follow-button span{color:${INK}!important}
.rbx-body .event-follow-button:hover{background:${T.hover}!important}
/* a button that cannot be pressed yet (Apply, before a choice): pale, with words that still read */
.rbx-body [class*="btn-primary-"]:disabled,.rbx-body [class*="btn-primary-"].disabled{background:${T.soft}!important;border-color:${T.line}!important;color:${RB.muted}!important;box-shadow:none!important;opacity:1!important}
/* See All: room around the words */
.rbx-body .container-header .btn-more,.rbx-body .container-header a.see-all-link-icon{padding:2px 30px 2px 12px!important;transition:background-color .15s ease}
.rbx-body .container-header .see-all-link-icon::after{right:9px!important}
/* the arrows at the ends of a row of games: Roblox's tall pale band covered the last game; now a small blush circle, and
   the game under it fades out gently (stepped, solid right behind the button) */
.rbx-body .scroller,.rbx-body .scroller.prev,.rbx-body .scroller.next{background:transparent!important;border:0!important;box-shadow:none!important;overflow:visible!important}
.rbx-body .scroller::before{content:"";position:absolute;top:0;bottom:0;width:110px;pointer-events:none}
${[['next', 'right', 90], ['prev', 'left', 270]].map(([side, edge, deg]) => `.rbx-body .scroller.${side}::before{${edge}:0;background:linear-gradient(${deg}deg,${hexa(PAGE, 0)},${hexa(PAGE, 0.1)} 25%,${hexa(PAGE, 0.25)} 45%,${hexa(PAGE, 0.44)} 62%,${hexa(PAGE, 0.65)} 76%,${hexa(PAGE, 0.85)} 86%,${PAGE} 92%)}`).join('\n')}
.rbx-body .scroller.disabled::before{display:none}
.rbx-body .scroller [class*="icon-games-carousel-"]{position:relative;background-color:${T.active}!important;border-radius:50%!important;box-shadow:0 0 0 4px ${T.active}!important;transition:background-color .2s ease,box-shadow .2s ease}
.rbx-body .scroller:hover [class*="icon-games-carousel-"]{background-color:#f8c3d2!important;box-shadow:0 0 0 4px #f8c3d2!important}
.rbx-body .scroller.disabled [class*="icon-games-carousel-"]{opacity:.45}
/* (the circle clear of the cover beside it, which cut its outer edge flat) */
.rbx-body .scroller.next [class*="icon-games-carousel-"]{left:-5px}
.rbx-body .scroller.prev [class*="icon-games-carousel-"]{left:5px}
/* Marketplace's category box had a dark edge */
.rbx-body .input-dropdown-btn{border:1.5px solid ${T.lineDeep}!important;border-radius:${T.r.btn}px!important;background:${PAPER}!important;color:${INK}!important}
/* search suggestions: the chosen row was grey, the rows square inside a round box, the page behind dimmed with black */
.navbar-search .dropdown-menu{overflow:hidden}
.rbx-body .navbar-search-option.new-selected,.rbx-body .navbar-search-option:hover{background:${T.hover}!important}
.rbx-body .navbar-search-option,.rbx-body .navbar-search-option a{border-color:${T.line}!important}
.rbx-body .navbar-list-option-suffix{color:${RB.muted}!important;opacity:1!important}
.rbx-body .search-overlay{background:${INK}!important}
/* filter panels (Device, Country, Price): grey edge, grey rule, grey fields */
.rbx-body .filters-modal-container{background:${PAPER}!important;border:1.5px solid ${T.line}!important;border-radius:${T.r.menu}px!important;box-shadow:0 12px 30px ${hexa(T.shade, 0.14)}!important;overflow:hidden}
.rbx-body .filters-modal-container .filter-option,.rbx-body .filters-modal-container .filter-options-container{background:transparent!important}
.rbx-body .filters-modal-container .filter-option:hover{background:${T.hover}!important}
.rbx-body .filters-modal-container .filter-option-name{color:${INK}!important}
.rbx-body .filter-option-divider{border-color:${T.line}!important}
.rbx-body .filter-option:not(.selected-option) .icon-radio-check-circle{background:${PAPER}!important;border-color:${T.lineDeep}!important}
.rbx-body .filters-modal-container .MuiInputBase-root{background:${PAGE}!important;border-radius:${T.r.btn}px!important;box-shadow:inset 0 0 0 1.5px ${T.line}}
.rbx-body .filters-modal-container .MuiInputBase-root.Mui-focused{box-shadow:inset 0 0 0 2px ${PINK}}
.rbx-body .filters-modal-container .MuiOutlinedInput-notchedOutline{border-color:transparent!important}
.rbx-body .filters-modal-container .MuiFormLabel-root{color:${RB.muted}!important}
.rbx-body .filters-modal-container .MuiInputLabel-shrink{background:${PAPER};padding:0 6px;border-radius:8px}
/* a game's page: its three tabs are squares inside a round bar */
.rbx-body .rbx-tabs-horizontal .nav-tabs{overflow:hidden}
/* Marketplace: item pictures square beside round everything else; the price chart's key too pale to read */
.rbx-body .item-card-thumb-container{border-radius:${T.r.thumb}px!important;overflow:hidden}
.rbx-body .thumbnail-holder{border-radius:${T.r.card}px;overflow:hidden}
.rbx-body .price-chart-legend .legend-text{color:${RB.muted}!important}
/* the Charts filters (Computer, United States) are Roblox's dark menu buttons: near-black pills on the pastel page; soft pink here */
.rbx-body button.foundation-web-button[aria-haspopup]{background:#fde3ea!important;color:${INK}!important;box-shadow:inset 0 0 0 1.5px ${T.line}!important}
.rbx-body button.foundation-web-button[aria-haspopup] *{color:${INK}!important}
.rbx-body button.foundation-web-button[aria-haspopup]:hover{background:#fbd3de!important}
/* (their down-arrow is a little white picture: darkened to sit with the plum words) */
.rbx-body button.foundation-web-button[aria-haspopup] [class*="icon-expand-arrow"]{filter:brightness(0) opacity(.62)}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Themed
const twitchThemed = {
  site: 'twitch',
  intensity: 'themed',
  title: 'Kawaii Dream for Twitch · Themed',
  description: 'Twitch in spring pastels: a blossom-pink top bar, a sky of petals behind the streams, round candy-coloured tags, and a lucky cat sitting with your channels.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel, videos and search pages, in Twitch's dark and light modes. The cat and the petals never take a click; nothing is animated.",
  css: (x) => `
${twitch(x, { ...T, sideBg: '#fff0f4' }, 2, { pageBg: `${x.svg('petals', petals())} 0 0/640px 720px,linear-gradient(#ffeef3,#f4ecff 55%,#eaf5ff)` })}
/* (no clouds in the page background: the cards and tiles always covered most of them, leaving a white sliver under Browse's Games tile) */
/* readable roses: Twitch's links, brand text and button text came out of the recolouring as mid pinks (3-4:1 on the pastels);
   a deeper rose for text, white on a deeper pink for the main buttons and the count badge, white for words over pictures */
:root{--color-text-link:#ad3866!important;--color-text-link-visited:#ad3866!important;--color-text-link-active:#ad3866!important;--color-text-link-hover:#8f2b54!important;--color-text-link-focus:#8f2b54!important;--color-text-brand:#ad3866!important;--color-text-button-text:#ad3866!important;--color-text-button-primary:#ffffff!important;--color-background-button-primary-default:#c93d72!important;--color-background-button-primary-hover:#b13163!important;--color-background-number-badge:#c93d72!important;--color-text-number-badge:#ffffff!important;--color-text-overlay:#ffffff!important}
/* tab names (Categories, Home...) and the side list's Live line in the same deeper rose, at rest and pointed at */
[class*="ScTitle"],.side-nav-card [class*="CoreText"]{--color-text-link:#ad3866}
.tw-tabs [role="tab"][aria-selected="true"],.tw-tabs [role="tab"]:hover{color:#ad3866!important}
.side-nav p[class*="CoreText"]:not([data-a-target]){color:inherit}
/* tooltips: light bubbles with a fine pink edge, as a light theme should have (they were dark navy) */
[class*="ScTooltipWrapper"]{background:#ffffff!important;color:${INK}!important;border:1.5px solid ${T.line}!important;box-shadow:0 4px 12px ${hexa('#8a4a62', 0.14)}!important}
/* the sort menu: white, its options readable (the chosen one was white on white), the chosen one in soft pink */
ul[id$="sort-drop-down-list"]{background:#ffffff!important;border:1.5px solid ${T.line}!important;border-radius:16px!important}
ul[id$="sort-drop-down-list"] *{color:${INK}!important}
ul[id$="sort-drop-down-list"] [aria-selected="true"],ul[id$="sort-drop-down-list"] [aria-selected="true"] *{background:${T.soft}!important}
/* search suggestions: the matched word in ink (it was Twitch's lavender on pink) */
[role="listbox"] strong,[role="option"] strong,[data-a-target^="search-result"] strong{color:${INK}!important}
/* a category's header: rounded like the cards, with a little room before the tab bar (it was a square block butting onto the rounded tabs) */
.directory-header-new__banner-cover{border-radius:${T.r.card}px!important;overflow:hidden;margin-bottom:12px}
/* Twitch's sign-up bar along the bottom: the top bar's blossom pink with plum words, not a heavy mauve band */
#twilight-sticky-footer-root>div>div{background:${T.header.bg}!important;box-shadow:0 -2px 0 ${T.header.edge},0 -6px 18px ${hexa('#8a4a62', 0.16)}!important}
#twilight-sticky-footer-root :is(p,strong){color:#5c3046!important}
/* the top bar is recoloured on its own (blossom), past the page's settings above: its Sign Up and count badge need the same white-on-deeper-pink there */
.top-nav,.top-nav [class*="ScLayoutCssVars"]{--color-text-button-primary:#ffffff!important;--color-background-button-primary-default:#c93d72!important;--color-background-button-primary-hover:#b13163!important;--color-background-number-badge:#c93d72!important;--color-text-number-badge:#ffffff!important}
/* a new category's pink NEW pill: a deeper ink (3.9:1 with the theme's) */
.game-card__new-pill .tw-pill{color:#3a2330!important}
/* the side list's Hype Train icon is a little purple picture: turned toward the blossom pink */
.hype-train-icon{filter:hue-rotate(78deg) saturate(.85)}
/* the search box's recent searches: Twitch sets its own purple on each row (.search-item, past the recolouring): the top bar's plum ink */
[data-a-target="nav-search-item"],[data-a-target="nav-search-item"] *{color:#5c3046!important;fill:currentColor}
/* the sort menu's keyboard-focus ring: the theme's rose, not Twitch's hard black (kept for the keyboard, just recoloured) */
ul[id$="sort-drop-down-list"] [class*="ScOptionLayout"]{outline-color:#c93d72!important;outline-width:2px!important;outline-offset:-2px}
.side-nav{position:relative;border-right:2px dashed ${BLUSH}!important}
.side-nav::after{content:"";position:absolute;left:50%;bottom:4px;width:92px;height:106px;margin-left:-46px;background:${x.svg('neko', sprite('kawaii', 'neko'))} center bottom/contain no-repeat;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:42px;height:48px;margin-left:-21px}
.side-nav .side-bar-contents{padding-bottom:112px}
${sideNavFade('#fff0f4')}
.top-nav__menu::after{content:"";position:absolute;left:310px;top:10px;width:26px;height:26px;background:${x.svg('sakura', sakura('#fff', '#f9b9cb'))} center/contain no-repeat;pointer-events:none}
.tw-tower article,.tw-tower .game-card{background:${hexa(PAPER, 0.9)};border:2px solid ${T.line};border-radius:${T.r.card}px;padding:6px 6px 4px;box-sizing:border-box;transition:border-color .2s ease,box-shadow .2s ease}
/* pointed at: a pink edge and a soft pink glow (a hard 4px strip under the card read as a second bottom edge) */
.tw-tower article:hover,.tw-tower .game-card:hover{border-color:${PINK};box-shadow:0 8px 20px ${hexa(PINK, 0.22)}}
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
/* on a watch page that corner is the related-videos column (titles to read): the cat peeks elsewhere, not there */
ytd-app[is-watch-page] ytd-masthead::after{display:none}
/* the blossom branch too: on a watch page it hung over the first related video (the sponsored one) */
ytd-app[is-watch-page] #masthead-container::before{display:none}
/* the sponsored item among the related videos had no card: its words sat on the blossom scene. A white card like the rest */
ytd-watch-next-secondary-results-renderer ytd-ad-slot-renderer{display:block;background:${hexa(PAPER, 0.95)};border-radius:${T.r.card}px;padding:6px;box-sizing:border-box}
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
  description: 'Pinterest as a pastel spring festival: Mount Fuji and blossom behind your pins, every pin a candy-coloured sticker card, petals drifting down, a paper lantern swaying by your profile, and a lucky cat, a rice ball and a dango keeping you company in the side bar.',
  url: 'https://www.pinterest.com/search/pins/?q=cherry%20blossom%20aesthetic',
  compatNotes: "Checked signed in on Pinterest's home feed, Explore, search results, a pin's own page, your boards, and the notifications and Create panels, in Pinterest's light mode. The characters, lantern and petals never take a click; only the petals and the lantern move, and they stop when your device asks for reduced motion.",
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
/* speed: no blur on the header. Petals fall behind it, and a blurred bar is blurred again on every frame of anything
   that moves under it: with the blur and five moving characters the page drew about 50 frames a second while nothing
   was happening, against Pinterest's own 60. Now the only things that move are the petals and the lantern. */
[data-test-id="header-background"]{backdrop-filter:none;background-color:${hexa(PAGE, 0.94)}!important}
body::before{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 720px);background:${x.svg('petals', petals())} 0 0/640px 720px repeat;animation:ww-fall 36s linear infinite;z-index:0}
#__PWS_ROOT__{position:relative;z-index:1}
/* boards and other panels that sit among the pins: solid, like the pins (see-through, the blossom showed behind their words) */
[role="listitem"] [class*="borderColorDecorative"]{background:${PAPER}!important;border-color:${BLUSH}!important;border-radius:26px!important;box-shadow:0 4px 0 ${BLUSH},0 12px 22px ${hexa('#8a4a62', 0.12)}}
/* the cat, the rice ball and the dango sit together in the empty stretch of the side column, above Settings: they stood
   over the pins before, covering their captions */
#VerticalNavContent::after{content:"";position:absolute;left:0;right:0;bottom:74px;height:112px;background:${x.svg('neko', sprite('kawaii', 'neko'))} 50% 100%/50px auto no-repeat,${x.svg('onigiri', sprite('kawaii', 'onigiri'))} 9px 14px/27px auto no-repeat,${x.svg('dango', sprite('kawaii', 'dango'))} 44px 4px/17px auto no-repeat;pointer-events:none}
@media (max-height:720px){#VerticalNavContent::after{display:none}}
[data-test-id="header"]::before{content:"";position:fixed;right:140px;top:0;width:34px;height:60px;z-index:5;background:${x.svg('lantern', lampion())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway-soft 8s ease-in-out infinite;pointer-events:none}
@keyframes ww-sway-soft{0%,100%{transform:rotate(-1.2deg)}50%{transform:rotate(1.4deg)}}
/* Save and Pinterest's other main buttons took the collection's candy pink, which white words cannot be read on (2.7:1):
   the cherry of the Roblox theme's buttons (4.6:1) */
:root{--base-color-pinterest:${CHERRY}!important}
button [class*="primary_"]{background-color:${CHERRY}!important;transition:background-color .15s ease}
button:hover [class*="primary_"]{background-color:${RB.accentHover}!important}
/* a pin's picture stood on a heavy mauve block with square corners: a blush one, rounded */
[data-test-id="closeup-body-image-container"]{background-color:#fbe3ea!important;border-radius:${T.r.card}px;overflow:hidden}
/* tooltips: a white bubble with ink words and a fine pink edge (they were dark plum on a pastel page) */
[role="tooltip"]>div{background:${PAPER}!important;box-shadow:0 0 0 1.5px ${T.line},0 4px 12px ${hexa('#8a4a62', 0.14)}!important}
[role="tooltip"],[role="tooltip"] *{color:${INK}!important}
/* a pin's own page: "Search image" sat in a half-clear box over the picture, plum on dark; the comment box's hint was pale grey */
[data-test-id="shop-button"]{background-color:${hexa(PAGE, 0.94)}!important}
.public-DraftEditorPlaceholder-inner{color:${RB.muted}!important}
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
