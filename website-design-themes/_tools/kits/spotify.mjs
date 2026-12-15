// Spotify's web player, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs
// (Spotify is always dark: T.page is the deepest colour, T.paper the panels).
import { hexa } from '../color.mjs';

export function spotify(x, T, level, { scene, panelBg } = {}) {
  const r = T.r;
  const panels = '#main-view,#Desktop_LeftSidebar_Id>div,#Desktop_PanelContainer_Id,#Desktop_PanelContainer_Id [data-npv-root]';
  let css = `
${x.recolor()}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
:root::selection{background:${T.active};color:${T.ink}}
${T.font ? `.encore-dark-theme,.encore-layout-themes{--encore-body-font-stack:${T.font}!important;--encore-title-font-stack:${T.titleFont ?? T.font}!important;--encore-variable-font-stack:${T.font}!important}
body,button,input{font-family:${T.font}!important}
h1,h2,[data-encore-id="text"][class*="title"],.encore-text-title-small,.encore-text-title-medium,.encore-text-title-large,.encore-text-headline-large,.encore-text-headline-medium{font-family:${T.titleFont ?? T.font}!important}` : ''}
body,[data-testid="root"],[data-testid="root"]>div,#global-nav-bar,[data-testid="now-playing-bar"],[data-testid="now-playing-bar"]>div,[data-testid="now-playing-bar"] footer,#Desktop_LeftSidebar_Id{background-color:${T.page}!important}
${panels},.main-view-container__mh-footer-container,nav.footer,.YourLibraryX{background-color:${T.paper}!important}
${panels}{border-radius:${r.card}px!important}
#main-view .main-view-container__scroll-node-child>div:first-child>div:first-child,#main-view [data-testid="home-page"]>div:first-child{background-color:transparent!important;background-image:${T.mainGlow ?? `linear-gradient(${hexa(T.accent, 0.16)},transparent)`}!important}
#Desktop_LeftSidebar_Id section{background-color:${T.soft}!important;border-radius:${r.thumb}px!important}
[data-testid="card-image"],[data-testid="card-image"]+div img,[data-testid="cover-art-image"]{border-radius:${r.thumb}px!important}
[aria-labelledby*=":artist:"] [data-testid="card-image"],[aria-labelledby*=":artist:"] [data-testid="card-image"]+div img{border-radius:50%!important}
[data-testid="component-shelf"] [data-encore-id="card"]{border-radius:${r.card}px!important;transition:background .2s ease,transform .25s ease}
[data-testid="component-shelf"] [data-encore-id="card"]:hover{background:${T.hover}!important}
[data-testid="play-button"]>span,[data-testid="control-button-playpause"]{box-shadow:0 0 0 2px ${hexa(T.accent, 0.25)},0 6px 16px ${hexa(T.shade, 0.5)}}
[data-testid="search-input"],form[role="search"] input{border-radius:${r.btn + 8}px!important;background-color:${T.soft}!important}
[data-testid="progress-bar"]>div>div>div>div,[data-testid="progress-bar"] [style*="--progress-bar-transform"]>div>div{background:${T.progress ?? T.accent}!important}
.os-scrollbar-handle{background:${T.scroll ?? T.accent}!important;opacity:.6;border-radius:8px!important}
[data-testid="context-menu"],#context-menu ul,[role="menu"],[data-tippy-root] [role="dialog"],[data-testid="language-selection-modal"]{background:${T.menu ?? T.soft}!important;border-radius:${r.menu}px!important;box-shadow:inset 0 0 0 1px ${T.line},0 16px 40px ${hexa(T.shade, 0.6)}!important}
/* (the edge is an inset shadow, not a border: Spotify's tooltips use this same frame and are placed while still empty, so a 2px border made it measure 2px wide and every tooltip sat half its width to the right) */
[role="menuitem"]:hover,[role="menuitem"]:focus{background:${T.hover}!important}
[data-testid="top-result-card"]{background-color:${T.soft}!important;border-radius:${r.card}px!important}
`;
  if (level >= 2) css += `
#global-nav-bar{background-image:${T.header?.bg ?? 'none'}!important;border-bottom:1px solid ${hexa(T.line, 0.7)}}
${panels}{border:1px solid ${hexa(T.line, 0.8)};box-sizing:border-box}
[data-testid="now-playing-bar"]{border-top:1px solid ${hexa(T.line, 0.7)}}
${panelBg ? `#main-view{background-image:${panelBg}!important}` : ''}
`;
  if (level >= 3) css += `
[data-testid="root"]{background:${scene}!important}
[data-testid="root"]>div,#global-nav-bar,[data-testid="now-playing-bar"],[data-testid="now-playing-bar"]>div,[data-testid="now-playing-bar"] footer,#Desktop_LeftSidebar_Id{background-color:transparent!important}
#global-nav-bar,[data-testid="now-playing-bar"]{background-color:${hexa(T.page, 0.72)}!important;backdrop-filter:blur(10px)}
${panels},.YourLibraryX{background-color:${hexa(T.paper, T.paperAlpha ?? 0.74)}!important}
#main-view,#Desktop_LeftSidebar_Id>div,#Desktop_PanelContainer_Id{backdrop-filter:blur(3px);box-shadow:0 0 0 1px ${hexa(T.line, 0.9)},0 12px 34px ${hexa(T.shade, 0.5)}}
.main-view-container__mh-footer-container,nav.footer,#Desktop_PanelContainer_Id [data-npv-root],.YourLibraryX{background-color:transparent!important}
[data-testid="component-shelf"] [data-encore-id="card"]{background:${hexa(T.soft, 0.55)};border:1px solid ${hexa(T.line, 0.7)}}
[data-testid="component-shelf"] [data-encore-id="card"]:hover{transform:translateY(-4px);border-color:${hexa(T.accent, 0.7)};box-shadow:0 0 22px ${hexa(T.accent, 0.28)}}
`;
  return css;
}
