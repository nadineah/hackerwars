// Google Docs: colours for a document and Docs' home page, from the palette tokens (palette.mjs tokens()). Docs draws
// most of its controls from Google's own design tokens (--gm3-sys-color-*), so those are set first; the rest are the
// few parts that ignore them (the area round the page, the toolbar's pill, the old-style menus, the ruler).
// The page itself stays white and what you type keeps its own colours: a theme dresses the room, not the writing.
//   docs(x, T, level)   level 1 = Subtle (colours only, nothing moved, hidden or animated)
import { contrast, hexa, mix, print } from '../color.mjs';

/** The palette's colour, deepened toward the ink until it reads at 4.5:1 on `on` (small words: tabs, the outline). */
const readable = (color, ink, on) => {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = print(mix(color, ink, t));
    if (contrast(c, on) >= 4.5) return c;
  }
  return ink;
};

export function docs(x, T) {
  // (the quieter words: Google's "variant" grey, drawn from the ink, and the palette's colour where it marks a choice)
  const quiet = readable(T.muted, T.ink, T.menu);
  const mark = readable(T.accent, T.ink, T.active);
  return `
/* Google's design tokens, on the page and the home page */
body,html{--gm3-sys-color-background:${T.page}!important;--gm3-sys-color-surface:${T.page}!important;--gm3-sys-color-surface-bright:${T.paper}!important;--gm3-sys-color-surface-container-lowest:${T.paper}!important;--gm3-sys-color-surface-container-low:${T.soft}!important;--gm3-sys-color-surface-container:${T.hover}!important;--gm3-sys-color-surface-container-high:${T.softHover}!important;--gm3-sys-color-surface-container-highest:${T.active}!important;--gm3-sys-color-surface-variant:${T.line}!important;--gm3-sys-color-on-background:${T.ink}!important;--gm3-sys-color-on-surface:${T.ink}!important;--gm3-sys-color-on-surface-variant:${quiet}!important;--gm3-sys-color-outline:${T.lineDeep}!important;--gm3-sys-color-outline-variant:${T.line}!important;--gm3-sys-color-primary:${T.accent}!important;--gm3-sys-color-on-primary:${T.accentInk}!important;--gm3-sys-color-primary-container:${T.active}!important;--gm3-sys-color-on-primary-container:${T.accentDeep}!important;--gm3-sys-color-secondary:${T.accentDeep}!important;--gm3-sys-color-on-secondary:${T.accentInk}!important;--gm3-sys-color-secondary-container:${T.active}!important;--gm3-sys-color-on-secondary-container:${T.ink}!important;--gm3-sys-color-tertiary:${T.accent}!important;--gm3-sys-color-inverse-surface:${T.tooltip}!important;--gm3-sys-color-inverse-on-surface:${T.tooltipInk}!important}

/* the room round the page: the window, the header, the ruler and the space the page sits in */
body.docs-gm,#docs-chrome,#docs-header,#docs-header-container,#docs-chrome-cover-container,.docs-titlebar-container{background:${T.page}!important}
.kix-appview-editor,#kix-appview,.kix-zoom-scrollable-container,.docs-editor-container,#docs-editor-container,#docs-editor{background:${T.page}!important}
#kix-horizontal-ruler,.docs-ruler-background-inner,#kix-vertical-ruler{background:${T.page}!important}
/* the page keeps its white, with a soft edge in the palette's colour */
.kix-page-paginated{box-shadow:0 1px 3px ${hexa(T.shade, 0.12)},0 0 0 1px ${T.line}!important}

/* the toolbar's pill, its buttons, and what is switched on */
#docs-toolbar-wrapper{background:${T.hover}!important}
#docs-toolbar-wrapper :is(.goog-toolbar-button,.goog-toolbar-menu-button,.goog-toolbar-combo-button):hover,.docs-toolbar-more-bubble :is(.goog-toolbar-button,.goog-toolbar-menu-button):hover{background-color:${T.softHover}!important}
:is(#docs-toolbar-wrapper,.docs-toolbar-more-bubble) :is(.goog-toolbar-button-checked,.goog-toolbar-toggle-button-checked,.goog-toolbar-menu-button-open){background-color:${T.active}!important;color:${T.accentDeep}!important}
.docs-toolbar-more-bubble,.docs-toolbar-more-bubble .goog-toolbar{background:${T.menu}!important}

/* the menu bar, and the menus it opens (Docs' older menus ignore the tokens) */
#docs-menubar .menu-button:hover,#docs-menubar .menu-button.goog-control-open{background:${T.hover}!important}
.goog-menu,.docs-material-menu,.goog-menu-vertical{background:${T.menu}!important;border:1px solid ${T.line}!important}
:is(.goog-menuitem,.goog-tristatemenuitem,.goog-filterobsmenuitem):hover,.goog-menuitem-highlight{background:${T.hover}!important}
.goog-menuitem,.goog-menuitem-content,.goog-menuitem-label{color:${T.ink}!important}
.goog-menuitem-accel,.docs-fonts-section-header{color:${quiet}!important}
.goog-menuseparator{border-color:${T.line}!important}
/* (quieter than the rest, still legible: about 3:1, as faint as an item that cannot be chosen should be) */
.goog-menuitem-disabled,.goog-menuitem-disabled :is(.goog-menuitem-label,.goog-menuitem-content,.goog-menuitem-accel){color:${print(mix(quiet, T.menu, 0.25))}!important}

/* Share and the other strong buttons; the comments button */
.jfk-button-action,span#docs-titlebar-share-client-button .jfk-button{background:${T.accent}!important;border-color:${T.accent}!important;color:${T.accentInk}!important}
.jfk-button-action:hover,span#docs-titlebar-share-client-button .jfk-button:hover{background:${T.accentHover}!important}

/* the document tabs and outline on the left: the chosen one */
.navigation-widget,.navigation-widget-unified-styling{background:transparent!important}
.docs-navigation-tab-active{background:${T.active}!important}
/* the heading you are at, in the outline, and the chosen comments tab: the palette's colour, deep enough to read */
.navigation-item.location-indicator-highlight .navigation-item-content,.docos-streampane-tabbar [aria-selected="true"] .docs-tabbar-tablabel{color:${mark}!important}

/* tooltips (old and new) and scrollbars */
.jfk-tooltip,.jfk-tooltip-contentId,.javascriptMaterialdesignGm3WizTooltipPlain-tooltip__surface{background:${T.tooltip}!important;color:${T.tooltipInk}!important;border-color:${T.tooltip}!important}
::-webkit-scrollbar-thumb{background:${T.scroll}!important;border-radius:8px}
::-webkit-scrollbar-track{background:transparent!important}
`;
}
