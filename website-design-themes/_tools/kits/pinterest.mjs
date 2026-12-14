// Pinterest, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs.
import { hexa } from '../color.mjs';

export function pinterest(x, T, level, { scene, pageBg } = {}) {
  const r = T.r;
  let css = `
${x.recolor()}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
:root::selection{background:${T.active};color:${T.ink}}
${T.font ? `body,button,input,textarea,h1,h2,h3,[data-test-id] *{font-family:${T.font}!important}` : ''}
${T.titleFont ? `h1,h2,h3,[data-test-id="pinrep-footer"] a,[data-test-id="board-card-title"] *{font-family:${T.titleFont}!important}` : ''}
body,#__PWS_ROOT__,[data-test-id="header-background"],#VerticalNavContent,[data-test-id="header"]>div,[role="presentation"]:has(>[data-test-id="search-box-container"]){background-color:${T.page}!important}
[data-test-id="header-Header"]>div,[data-test-id="header-Header"]{background-color:${T.page}!important}
[data-test-id="search-box-container"]{background:${T.paper}!important;border-radius:${r.btn + 6}px!important;box-shadow:inset 0 0 0 1.5px ${T.line}!important}
[data-test-id="search-box-container"]:focus-within{box-shadow:inset 0 0 0 2px ${T.accent}!important}
/* (Pinterest's own focus outline would draw a second ring outside the theme's) */
[data-test-id="search-box-container"] [class*="inputParent"]{outline:none!important}
[data-test-id="search-box-container"] input{color:${T.ink}!important;background:transparent!important}
[data-test-id="pinWrapper"],[data-test-id="pinWrapper"]>div,[data-test-id="pin"] img,[data-test-id="pin"] video,[data-test-id="cover-image"],[data-test-id="board-card-cover-region"]{border-radius:${r.thumb}px!important}
[data-test-id="one-bar-pill"]>div,[data-test-id="one-bar-pill"] [role="button"],[data-test-id="search-filter"]{border-radius:${r.chip}px!important}
[data-test-id="search-filter"]{background:${T.soft}!important;color:${T.ink}!important}
#VerticalNavContent a[aria-current="page"]>div,#VerticalNavContent [role="button"]:hover,#VerticalNavContent a:hover>div{border-radius:${r.btn}px!important}
[role="dialog"],[role="menu"],[role="listbox"],[data-test-id="dropdown"]{border-radius:${r.menu}px!important}
[role="tooltip"]{border-radius:9px!important}
[data-test-id="pinrep-footer"] a,[data-test-id="pinrep-footer"] h3,[data-test-id="pinrep-footer"] div{color:${T.ink}!important}
`;
  if (level >= 2) css += `
#VerticalNavContent{background-color:${T.sideBg ?? T.soft}!important;border-right:1.5px solid ${T.line}!important}
/* on the header's outer box: Pinterest dims the header itself with a deep inset shadow while the search is open */
[data-test-id="header-Header"]{box-shadow:0 8px 20px ${hexa(T.shade, 0.07)}!important}
/* its edge line drawn inside the header, where Pinterest's dimming covers it (a collection may draw its own line the same way) */
[data-test-id="header-background"]{background-image:linear-gradient(${T.line},${T.line});background-size:100% 2px;background-position:bottom;background-repeat:no-repeat}
${pageBg || scene ? `/* the fade Pinterest lays behind a row's scroll arrows is the plain page colour: on a picture it shows as a pale smear */
div[class*="absolute"]:has(>div>button:is([aria-label="Forward"],[aria-label="Back"])){background-image:none!important}` : ''}
${pageBg ? `body{background:${pageBg}!important}#__PWS_ROOT__{background-color:transparent!important}` : ''}
[data-test-id="pin"]{background:${T.paper};border:1.5px solid ${T.line};border-radius:${r.card}px;padding:5px 5px 2px;box-sizing:border-box;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
[data-test-id="pin"]:hover{border-color:${T.accentHover};box-shadow:0 8px 20px ${hexa(T.shade, 0.14)}}
`;
  if (level >= 3) css += `
body{background:${scene}!important}
#__PWS_ROOT__,[data-test-id="search-feed"],[data-test-id="masonry-container"]{background-color:transparent!important}
[data-test-id="header-background"],[data-test-id="header-Header"]>div,[data-test-id="header-Header"],[data-test-id="header"]>div,[role="presentation"]:has(>[data-test-id="search-box-container"]){background-color:transparent!important}
[data-test-id="header-background"]{background-color:${hexa(T.page, 0.86)}!important;backdrop-filter:blur(8px)}
#VerticalNavContent{background-color:${hexa(T.sideBg ?? T.soft, 0.92)}!important}
[data-test-id="scrollable-one-bar-root"],[data-test-id="one-bar-track"]{background-color:transparent!important}
[data-test-id="pin"]{background:${hexa(T.paper, T.paperAlpha ?? 0.95)};box-shadow:0 3px 0 ${T.lineDeep},0 10px 22px ${hexa(T.shade, 0.13)}}
[data-test-id="pin"]:hover{transform:translateY(-4px);box-shadow:0 5px 0 ${T.lineDeep},0 16px 28px ${hexa(T.shade, 0.2)}}
`;
  return css;
}
