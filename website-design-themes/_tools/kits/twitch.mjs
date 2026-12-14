// Twitch, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs.
import { hexa } from '../color.mjs';

/** For a theme that stands someone at the foot of the channel list: the list fades out behind them instead of running through them. */
export const sideNavFade = (color) => `.side-nav::before{content:"";position:absolute;left:0;right:0;bottom:0;height:150px;background:linear-gradient(${hexa(color, 0)},${color} 42%);pointer-events:none;z-index:2}`;

export function twitch(x, T, level, { scene, pageBg } = {}) {
  const H = T.header;
  const r = T.r;
  let css = `
${x.recolor()}
:root{${T.font ? `--font-base:${T.font}!important;--font-display:${T.titleFont ?? T.font}!important;` : ''}--border-radius-small:${Math.round(r.btn * 0.4)}px!important;--border-radius-medium:${Math.round(r.btn * 0.62)}px!important;--border-radius-large:${Math.round(r.card * 0.7)}px!important;--border-radius-extra-large:${r.card}px!important;--input-border-radius-default:${r.btn}px!important;--input-border-radius-large:${r.btn}px!important}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
.simplebar-scrollbar::before,.simplebar-scrollbar.simplebar-visible::before{background:${T.scroll ?? T.accent}!important;opacity:.75!important}
:root::selection{background:${T.active};color:${T.ink}}
body{background:${T.page}!important}
.tw-tag,.tw-pill{border-radius:${r.chip}px!important;font-weight:600}
a.tw-tag:hover,button.tw-tag:hover{background:${T.softHover}!important}
.tw-image-avatar,.tw-avatar{box-shadow:0 0 0 2px ${T.paper},0 0 0 3.5px ${T.lineDeep};border-radius:50%}
.tw-aspect,.tw-card-image,.preview-card-image-link .tw-image{border-radius:${r.thumb}px;overflow:hidden}
.tw-title,h1,h2,h3{letter-spacing:.005em}
.tw-balloon>div,[role="dialog"]>div,.tw-dialog-layer [class*="Layout"][role="dialog"]{border-radius:${r.menu}px}
.tw-tooltip{background:${T.tooltip ?? T.accentDeep}!important;color:${T.tooltipInk ?? T.accentInk}!important;border-radius:9px!important}
.tw-tabs [role="tab"]{font-weight:700}
.channel-root{background-color:${T.page}!important}
.channel-root__right-column,.right-column{background-color:${T.page}!important}
.chat-room,.stream-chat-header{background-color:${T.paper}!important;color:${T.ink}}
.twilight-main article:not(:has(img,video)){--color-text-base:${T.ink}!important;--color-text-alt:${T.muted ?? T.ink}!important;color:${T.ink}!important;background-color:${T.paper}!important;border:1px solid ${T.line}}
.twilight-main article:not(:has(img,video)) :not(button,button *,a,a *){color:inherit!important}
${x.palette.dark ? '.chat-author__display-name{background:#fbf8ff;border-radius:6px;padding:0 4px;box-shadow:0 0 0 1px rgba(0,0,0,.15)}' : ''}
.tw-channel-status-text-indicator{background:#e91916!important;color:#fff!important}
.directory-header-new__banner-cover{background:linear-gradient(90deg,${T.soft},${T.page})!important}
.directory-header-new__banner-cover>div{background:transparent!important}
.directory-header-new__info :is(h1,p,span,strong){color:${T.ink}!important}
`;
  if (level >= 2 && H) css += `
${x.recolorIn('.top-nav [class*="ScLayoutCssVars"],.top-nav', H.palette)}
.top-nav__menu{background:${H.bg}!important;box-shadow:0 2px 0 ${H.edge},0 6px 18px ${hexa(T.shade, 0.22)}!important}
.top-nav .tw-combo-input input,.top-nav .tw-input{background:${H.search}!important;color:${H.searchInk}!important;border-color:${H.searchLine ?? T.line}!important;box-shadow:inset 0 0 0 1.5px ${H.searchLine ?? T.line}!important}
.top-nav .tw-input::placeholder{color:${hexa(H.searchInk, 0.55)}!important}
.top-nav .tw-combo-input__button-icon{background:${H.searchBtn}!important;color:${H.searchBtnInk ?? H.searchInk}!important}
.top-nav .tw-combo-input__button-icon:hover{background:${H.searchBtnHover}!important}
.top-nav .navigation-link__active-indicator{background:${H.palette.accent}!important}
.top-nav a.navigation-link,.top-nav [data-a-target="browse-link"],.top-nav [data-a-target="home-link"]~* a{color:${H.ink}!important}
.side-nav{position:relative;background:${T.sideBg ?? T.paper}!important;border-right:1.5px solid ${T.line}}
.side-nav-card__link:hover,.side-nav-card:hover{background:${T.hover}!important;border-radius:${r.btn}px}
${pageBg ? `.twilight-main{background:${pageBg}}` : ''}
.root-scrollable:not(:has(.tw-tower,.channel-root)){background:${hexa(T.page, 0.84)}!important}
`;
  if (level >= 3) css += `
body{background:${scene}!important}
#root,.twilight-main,.root-scrollable__wrapper,.channel-root,.common-centered-column{background:transparent!important}
.root-scrollable{background:${hexa(T.page, T.veil ?? 0.42)}!important}
.channel-info-content,.home-header-sticky{background:${hexa(T.page, 0.93)}!important}
.side-nav{background:${hexa(T.page, 0.9)}!important;backdrop-filter:blur(6px)}
.tw-tower article,.tw-tower .game-card,.preview-card-carousel__body article{background:${hexa(T.paper, T.paperAlpha ?? 0.93)}!important;border:1.5px solid ${T.line};border-radius:${r.card}px;box-shadow:0 3px 0 ${T.lineDeep},0 10px 22px ${hexa(T.shade, 0.13)};padding:7px 7px 5px;box-sizing:border-box;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
.tw-tower article:hover,.tw-tower .game-card:hover{transform:translateY(-3px);border-color:${T.accentHover};box-shadow:0 5px 0 ${T.lineDeep},0 16px 28px ${hexa(T.shade, 0.2)}}
.tw-hover-accent-effect>div,.tw-hover-accent-effect__children{transform:none!important}
.tw-hover-accent-effect>div:not(:last-child){display:none!important}
.directory-header-new__info,.directory-header__filters,.channel-root__info .channel-info-content>div,[data-a-target="browse-type-tab-list"],.home-carousel-info,.chat-shell,.stream-chat{background:${hexa(T.page, 0.9)}!important;border-radius:${r.card}px}
.directory-header__filters{padding:8px 12px;border:1.5px solid ${T.line}}
.right-column,.channel-root__right-column{background:${hexa(T.page, 0.94)}!important}
`;
  return css;
}
