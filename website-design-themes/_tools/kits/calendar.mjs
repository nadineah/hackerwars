// Google Calendar, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra. Tokens as in kits/youtube.mjs.
// Calendar is coloured through Google's Material tokens (--gm3-sys-color-*), set on <body>: a theme gives each token its own
// colour by what the token is for, which holds in Calendar's light and dark modes alike.
import { hexa, mix, print } from '../color.mjs';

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
    'inverse-surface': T.ink, 'inverse-on-surface': T.page, 'inverse-primary': T.active, scrim: '#000', shadow: T.shade,
  };
  const cal = { scrollbar: T.line, 'scrollbar-hover': T.lineDeep, 'scrollbar-active': T.scroll ?? T.accent, 'helper-variant': muted, 'bubble-banner': T.paper, 'muted-chip-container': T.soft, 'muted-chip-outline': T.line, 'on-muted-chip': muted };
  return [...Object.entries(g).map(([k, v]) => `--gm3-sys-color-${k}:${v}!important`), ...Object.entries(cal).map(([k, v]) => `--cal-sys-color-${k}:${v}!important`)].join(';');
};

export function calendar(x, T, level, { pageBg } = {}) {
  const r = T.r;
  let css = `
body{${tokens(T)}}
::selection{background:${T.active};color:${T.ink}}
body,body>div,header#gb,[role="main"]{background-color:${T.page}!important;color:${T.ink}}
${T.font ? `body,button,input,textarea,[role="button"],[role="gridcell"],[role="columnheader"],[data-eventchip],[role="heading"],h1,h2,h3{font-family:${T.font}!important}` : ''}
[data-eventchip]{border-radius:${Math.max(4, Math.round(r.chip * 0.5))}px!important}
[role="gridcell"],[role="columnheader"],[role="row"],[role="main"] [role="presentation"]{border-color:${T.line}!important}
header#gb [role="search"],header#gb form{border-radius:${r.btn + 6}px!important}
[role="dialog"],[role="menu"],[role="listbox"]{border-radius:${r.menu}px!important}
[role="tooltip"]{border-radius:9px!important}
header#gb span,header#gb a{color:${T.ink}!important}
header#gb svg:not([aria-label]){fill:${T.ink}!important}
[role="complementary"] svg,[role="tablist"]~* svg{fill:${T.ink}}
`;
  if (level >= 2) css += `
body{background:${pageBg ?? T.page}!important}
body>div,header#gb{background-color:transparent!important}
/* the side panel's tooltips (Keep, Tasks, Contacts, Maps) are also boxes on <body>: they keep a dark background */
body>div[class*="suEOdc"]{background-color:${T.tooltip ?? T.ink}!important;color:${T.tooltipInk ?? T.page}!important;border-radius:9px!important;padding:5px 10px!important}
header#gb{border-bottom:1.5px solid ${T.lineDeep}}
[role="main"]{background-color:${hexa(T.paper, 0.88)}!important;border:1.5px solid ${T.lineDeep};border-radius:${r.card}px;box-shadow:0 0 0 4px ${hexa(T.paper, 0.7)},0 12px 28px ${hexa(T.shade, 0.14)}}
[role="columnheader"]{letter-spacing:.08em;text-transform:uppercase}
`;
  return css;
}
