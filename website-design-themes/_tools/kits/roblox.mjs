// Roblox's website, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs.
// Roblox mixes new parts (coloured through variables: recolor.mjs) with older ones that have their colours written in, so those are answered by name here, for both of its modes.
import { contrast, hexa } from '../color.mjs';

/** Is this header a dark one (light words on it)? */
const headerDark = (H) => contrast(H.ink, '#000000') > 10;

export function roblox(x, T, level, { scene } = {}) {
  const H = T.header;
  const r = T.r;
  const muted = T.muted ?? hexa(T.ink, 0.72);
  // Roblox draws its small pictures (thumbs-up, arrows, its logo) dark in its light mode and white in its dark mode. A theme
  // has one background whichever mode Roblox is in, so in the mode whose pictures would vanish on it they are turned over.
  const dark = !!x.palette.dark;
  // Roblox's newer icons (icon-regular-*, icon-filled-*) are masks painted in the text colour, which the theme already sets: never turn those over.
  const NEW = ':not(.icon-logo):not(.icon-logo-r):not([class*="icon-regular-"]):not([class*="icon-filled-"])';
  const icons = (scope, on = '') => `${scope} ${on}[class^="icon-"]${NEW},${scope} ${on}[class*=" icon-"]${NEW}{filter:invert(1) hue-rotate(180deg)}`;
  let css = `
${x.recolor()}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
:root::selection{background:${T.active};color:${T.ink}}
${T.font ? `.rbx-body,.builder-font,.rbx-body button,.rbx-body input,.rbx-body h1,.rbx-body h2,.rbx-body h3,.font-header-1,.font-header-2{font-family:${T.font}!important}` : ''}
${T.titleFont ? `.rbx-body h1,.rbx-body h2,.rbx-body h3,.font-header-1,.container-header h2,.game-card-name{font-family:${T.titleFont}!important}` : ''}
.rbx-body,.rbx-body #wrap,.rbx-body .content,.rbx-body #container-main{background-color:${T.page}!important;color:${T.ink}}
.rbx-body h1,.rbx-body h2,.rbx-body h3,.rbx-body .font-header-1,.rbx-body .font-header-2,.rbx-body .text-header,.rbx-body .game-card-name,.rbx-body .text-name,.rbx-body .text-lead,.rbx-body .font-bold,.rbx-body .text-label,.rbx-body .section-title{color:${T.ink}!important}
.rbx-body [class*="sectionHeader"] [class*="textOverride"],.rbx-body [class*="sectionHeader"] [class*="textIconRowText"]{color:${T.ink}!important}
.rbx-body .info-label,.rbx-body .text-footer-nav,.rbx-body .text-footer,.rbx-body .vote-percentage-label,.rbx-body .playing-counts-label,.rbx-body .text-secondary,.rbx-body .text-date-hint,.rbx-body .small.text{color:${muted}!important}
.rbx-body a.text-link,.rbx-body .text-link,.rbx-body .see-all-link-icon{color:${T.link ?? T.accentDeep}!important}
#header.rbx-header,.rbx-header{background:${T.paper}!important;border-bottom:1.5px solid ${T.line}!important;box-shadow:0 2px 10px ${hexa(T.shade, 0.08)}!important}
.rbx-header .font-header-2,.rbx-header .nav-menu-title,.rbx-header .rbx-navbar a,.rbx-header .icon-logo-r,.rbx-header .rbx-menu-item,.rbx-header .text-header{color:${T.ink}!important}
.rbx-header #sign-up-button,.rbx-header #sign-up-button *{color:${T.accentInk}!important}
#navbar-search-input,.rbx-header .input-field,.rbx-body .input-field,.rbx-body .form-control{background:${T.page}!important;border:1.5px solid ${T.line}!important;color:${T.ink}!important;border-radius:${r.btn}px!important}
#navbar-search-input::placeholder,.rbx-body .input-field::placeholder{color:${hexa(T.ink, 0.5)}!important}
.navbar-search .dropdown-menu,.rbx-body .dropdown-menu,.rbx-body .popover,.rbx-body .popover-content,.rbx-body .modal-content,.rbx-body .rbx-popover-content{background:${T.paper}!important;border:1.5px solid ${T.line}!important;border-radius:${r.menu}px!important;color:${T.ink}!important;box-shadow:0 14px 34px ${hexa(T.shade, 0.22)}!important}
.rbx-body .dropdown-menu li a,.rbx-body .dropdown-menu li button,.rbx-body .navbar-search-option a{color:${T.ink}!important}
.rbx-body .dropdown-menu li a:hover,.rbx-body .dropdown-menu li button:hover,.rbx-body .navbar-search-option:hover,.rbx-body .navbar-search-option.selected{background:${T.hover}!important}
.rbx-body .btn-primary-md,.rbx-body .btn-primary-xs,.rbx-body .btn-primary-sm,.rbx-body .btn-primary-lg{background:${T.accent}!important;border-color:${T.accent}!important;color:${T.accentInk}!important;border-radius:${r.btn}px!important;box-shadow:0 2px 0 ${T.accentDeep}}
.rbx-body .btn-primary-md:hover{background:${T.accentHover}!important;border-color:${T.accentHover}!important}
.rbx-body .btn-primary-md.filter-select span{color:${T.accentInk}!important}
.rbx-body .btn-secondary-md.filter-select span,.rbx-body .btn-control-md.filter-select span{color:${T.ink}!important}
.rbx-body .btn-secondary-xs,.rbx-body .btn-secondary-md,.rbx-body .btn-secondary-sm,.rbx-body .btn-control-xs,.rbx-body .btn-control-md,.rbx-body .btn-control-sm,.rbx-body .btn-more{background:${T.paper}!important;border:1.5px solid ${T.lineDeep}!important;color:${T.ink}!important;border-radius:${r.btn}px!important}
.rbx-body .btn-secondary-xs:hover,.rbx-body .btn-secondary-md:hover,.rbx-body .btn-control-md:hover,.rbx-body .btn-more:hover{background:${T.hover}!important}
.rbx-body .game-card-thumb-container,.rbx-body .game-card-thumb,.rbx-body .thumbnail-2d-container,.rbx-body .game-card-thumb img{border-radius:${r.thumb}px!important}
.rbx-body .game-card-link{border-radius:${r.thumb}px}
.rbx-body .container-footer,.rbx-body footer.container-footer,.rbx-body #footer-container{background:${T.soft}!important;border-top:1.5px solid ${T.line}!important;color:${muted}}
.rbx-body .rbx-left-col,.rbx-body #navigation{background:${T.paper}!important;border-right:1.5px solid ${T.line}}
.rbx-body .rbx-left-col a,.rbx-body .rbx-left-col .font-header-2{color:${T.ink}!important}
.rbx-body .rbx-left-col li a:hover{background:${T.hover}!important;border-radius:${r.btn}px}
.rbx-body .section-content,.rbx-body .stack .stack-list,.rbx-body .rbx-tabs-horizontal .nav-tabs{background:${T.paper}!important;border-radius:${r.card}px}
.rbx-body .rbx-tab.active .rbx-tab-heading,.rbx-body .rbx-tab-heading:hover{box-shadow:inset 0 -3px 0 ${T.accent}!important}
.rbx-body .scroller,.rbx-body .scroller.prev,.rbx-body .scroller.next{background-color:${hexa(T.paper, 0.9)}!important;border-radius:${r.btn}px}
.rbx-body .tooltip-inner{background:${T.tooltip ?? T.accentDeep}!important;color:${T.tooltipInk ?? T.accentInk}!important;border-radius:9px}
${icons(`.rbx-body.${dark ? 'light' : 'dark'}-theme`)}
.rbx-body.${dark ? 'light' : 'dark'}-theme .see-all-link-icon::after{filter:invert(1)}
.rbx-body .info-tooltip-container,.rbx-body .games-info-tooltip{color:${muted}!important}
${level < 2 || !H ? `.rbx-body.${dark ? 'light' : 'dark'}-theme .rbx-header .icon-logo,.rbx-body.${dark ? 'light' : 'dark'}-theme .rbx-header .icon-logo-r{filter:invert(1)}` : ''}
`;
  if (level >= 2 && H) css += `
#header.rbx-header,.rbx-header{background:${H.bg}!important;border-bottom:2px solid ${H.edge}!important;box-shadow:0 4px 16px ${hexa(T.shade, 0.2)}!important}
.rbx-header .font-header-2,.rbx-header .nav-menu-title,.rbx-header .rbx-navbar a,.rbx-header .rbx-menu-item,.rbx-header .text-header,.rbx-header .rbx-navbar-login a,.rbx-header .age-bracket-label,.rbx-header .age-bracket-label-username{color:${H.ink}!important}
.rbx-header .icon-logo,.rbx-header .icon-logo-r{filter:${H.logoFilter ?? 'none'}}
.rbx-header [class*="icon-"]:not(.icon-logo):not(.icon-logo-r),.rbx-header svg{color:${H.ink}!important}
${dark === headerDark(H) ? '' : `${icons(`.rbx-body.${dark ? 'dark' : 'light'}-theme`, '.rbx-header ')}\n.rbx-body.${dark ? 'light' : 'dark'}-theme .rbx-header [class^="icon-"]:not(.icon-logo):not(.icon-logo-r),.rbx-body.${dark ? 'light' : 'dark'}-theme .rbx-header [class*=" icon-"]:not(.icon-logo):not(.icon-logo-r){filter:none}`}
#navbar-search-input,.rbx-header .input-field{background:${H.search}!important;border-color:${H.searchLine ?? T.line}!important;color:${H.searchInk}!important}
#navbar-search-input::placeholder{color:${hexa(H.searchInk, 0.55)}!important}
.rbx-header .rbx-navbar-signup,.rbx-header #sign-up-button{border-radius:${r.btn}px!important}
.rbx-header .rbx-navbar-login a.btn-secondary-sm,.rbx-header .btn-secondary-sm{background:transparent!important;border-color:${hexa(H.ink, 0.5)}!important;color:${H.ink}!important}
`;
  if (level >= 3) css += `
.rbx-body{background:${scene}!important}
.rbx-body #wrap,.rbx-body #container-main{background-color:transparent!important}
.rbx-body .content{background-color:${hexa(T.page, T.veil ?? 0.5)}!important}
.rbx-body .game-card-container{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${r.card}px;box-shadow:0 3px 0 ${T.lineDeep},0 8px 18px ${hexa(T.shade, 0.12)};padding:6px 6px 2px;box-sizing:content-box;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
.rbx-body .game-card-container:hover{transform:translateY(-3px);border-color:${T.accentHover};box-shadow:0 5px 0 ${T.lineDeep},0 14px 26px ${hexa(T.shade, 0.2)}}
/* signed in, Roblox shows new tiles (SDUI: [data-testid="sdui-game-tile"]) in sideways-scrolling carousels, with no
   .game-card-container at all: the same card for them. The carousel clips anything outside the tile, so: border-box inside
   the fixed width, no lift or outer glow on hover, only the edge */
.rbx-body [data-testid="sdui-game-tile"]{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${r.card}px;padding:5px 5px 3px;box-sizing:border-box;transition:border-color .25s ease}
.rbx-body [data-testid="sdui-game-tile"]:hover{border-color:${T.accentHover}}
.rbx-body .game-sort-header-container,.rbx-body .games-filter-changer,.rbx-body .games-list-header,.rbx-body .charts-header{background:${hexa(T.page, 0.86)};border-radius:${r.card}px;padding:4px 12px}
.rbx-body .container-footer,.rbx-body footer.container-footer{background:${hexa(T.soft, 0.92)}!important}
`;
  return css;
}
