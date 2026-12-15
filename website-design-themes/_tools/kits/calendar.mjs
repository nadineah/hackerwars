// Google Calendar, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs.
// Calendar is coloured through Google's Material tokens (--gm3-sys-color-*), set on <body>: a theme gives each token its own
// colour by what the token is for, which holds in Calendar's light and dark modes alike.
import { hexa, lch, mix, parse, print } from '../color.mjs';

/** A light theme gets light tooltips and notices (a dark ink bubble on a pale pastel page looks wrong: THEME-LESSONS.md). */
const isLight = (T) => lch(parse(T.page))[0] > 0.6;

const tokens = (T) => {
  const muted = T.muted ?? print(mix(T.ink, T.page, 0.3));
  const faint = print(mix(T.ink, T.page, 0.5));
  const g = {
    background: T.page, surface: T.page, 'surface-bright': T.paper, 'surface-container-lowest': T.paper, 'surface-container-low': print(mix(T.page, T.soft, 0.3)),
    'surface-container': print(mix(T.page, T.soft, 0.65)), 'surface-container-high': T.soft, 'surface-container-highest': print(mix(T.soft, T.softHover, 0.5)), 'surface-dim': T.lineDeep, 'surface-variant': T.line, 'surface-tint': T.accent,
    'on-background': T.ink, 'on-surface': T.ink, 'on-surface-variant': muted, outline: faint, 'outline-variant': T.line,
    primary: T.accent, 'on-primary': T.accentInk, 'primary-container': T.active, 'on-primary-container': T.accentDeep, 'primary-fixed': T.active, 'primary-fixed-dim': T.softHover, 'on-primary-fixed': T.ink, 'on-primary-fixed-variant': T.accentDeep,
    secondary: T.accentDeep, 'on-secondary': T.accentInk, 'secondary-container': T.active, 'on-secondary-container': T.ink, 'secondary-fixed': T.active, 'secondary-fixed-dim': T.softHover, 'on-secondary-fixed': T.ink, 'on-secondary-fixed-variant': T.accentDeep,
    tertiary: T.accentDeep, 'on-tertiary': T.accentInk, 'tertiary-container': T.soft, 'on-tertiary-container': T.ink,
    'inverse-surface': isLight(T) ? T.paper : T.ink, 'inverse-on-surface': isLight(T) ? T.ink : T.page, 'inverse-primary': T.active, scrim: '#000', shadow: T.shade,
  };
  const cal = { scrollbar: T.line, 'scrollbar-hover': T.lineDeep, 'scrollbar-active': T.scroll ?? T.accent, 'helper-variant': muted, 'bubble-banner': T.paper, 'muted-chip-container': T.soft, 'muted-chip-outline': T.line, 'on-muted-chip': muted };
  return [...Object.entries(g).map(([k, v]) => `--gm3-sys-color-${k}:${v}!important`), ...Object.entries(cal).map(([k, v]) => `--cal-sys-color-${k}:${v}!important`)].join(';');
};

export function calendar(x, T, level, { pageBg } = {}) {
  const r = T.r;
  let css = `
body{${tokens(T)}}
:root::selection{background:${T.active};color:${T.ink}}
/* the app's own box only (the one that holds the header): a bare body>div also caught Google's tooltips, pop-ups and the
   dimming layer behind dialogs, which turned solid cream (THEME-LESSONS.md) */
body,body>div:has(>div>div>header#gb),header#gb,[role="main"]{background-color:${T.page}!important;color:${T.ink}}
${T.font ? `body,button,input,textarea,[role="button"],[role="gridcell"],[role="columnheader"],[data-eventchip],[role="heading"],h1,h2,h3{font-family:${T.font}!important}
/* Google draws icons as fonts, and some icons are themselves [role="button"] (the time-zone clear button in Settings): give them their icon fonts back, or their names show as words ("close"). No apostrophes in comments: the markup check of the library pairs quotes. */
.google-material-icons{font-family:"Google Material Icons"!important}
.material-icons-extended{font-family:"Material Icons Extended"!important}
.google-symbols{font-family:"Google Symbols"!important}` : ''}
[data-eventchip]{border-radius:${Math.max(4, Math.round(r.chip * 0.5))}px!important}
[role="gridcell"],[role="columnheader"],[role="row"],[role="main"] [role="presentation"]{border-color:${T.line}!important}
header#gb [role="search"],header#gb form{border-radius:${r.btn + 6}px!important}
/* the open search bar takes a dark set of Google's colours on the form itself (.gb_K .gb_4d), past the ones on <body>: the theme's own here too */
header#gb form[role="search"]{${tokens(T)};background-color:${T.paper}!important;border-color:${T.line}!important}
[role="dialog"],[role="menu"],[role="listbox"]{border-radius:${r.menu}px!important}
[role="tooltip"]{border-radius:9px!important}
/* the side panel's tooltips (Keep, Tasks, Contacts, Maps) are also top-level boxes, so the page colour above reaches them
   at every level: they keep a bubble of their own (light on a light theme); so does the Google bar's (gb_ed: Main menu, Google apps, Account) */
body>div[class*="suEOdc"],body>div.gb_ed{background-color:${isLight(T) ? T.paper : (T.tooltip ?? T.ink)}!important;color:${isLight(T) ? T.ink : (T.tooltipInk ?? T.page)}!important;border-radius:9px!important;padding:5px 10px!important;${isLight(T) ? `border:1.5px solid ${T.line}!important;box-shadow:0 4px 12px ${hexa(T.shade, 0.12)}!important;` : ''}}
body>div.gb_ed *{color:${isLight(T) ? T.ink : (T.tooltipInk ?? T.page)}!important}
header#gb span,header#gb a{color:${T.ink}!important}
header#gb svg:not([aria-label]){fill:${T.ink}!important}
[role="complementary"] svg,[role="tablist"]~* svg{fill:${T.ink}}
`;
  if (level >= 2) css += `
body{background:${pageBg ?? T.page}!important}
body>div:has(>div>div>header#gb),header#gb{background-color:transparent!important}
header#gb{border-bottom:1.5px solid ${T.lineDeep}}
/* the month on a solid card (a see-through one takes a cast from the picture behind), one border and a light shadow;
   its inner surfaces (time column, sticky headers) in the card's colour, and the grid without a rounded edge of its own */
[role="main"]{background-color:${T.paper}!important;border:1.5px solid ${T.lineDeep};border-radius:${r.card}px;box-shadow:0 4px 14px ${hexa(T.shade, 0.06)};--gm3-sys-color-surface:${T.paper}!important;--gm3-sys-color-background:${T.paper}!important}
[role="main"] [role="grid"]{background-color:transparent!important;border-left:0!important;border-radius:0!important}
/* with the side panel closed Google floats the Create tile over the first day of the month (over its first event, once the month is a
   card): the card starts right of the tile instead (28px in, 56px wide) */
body:has([aria-label="Main drawer"][aria-expanded="false"]) [role="main"]{left:96px!important}
[role="columnheader"]{letter-spacing:.08em;text-transform:uppercase}
`;
  return css;
}
