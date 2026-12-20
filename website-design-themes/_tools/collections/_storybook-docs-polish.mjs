// Storybook Sunrise for Google Docs: the finishing layer over the extension-made stylesheet (storybook-docs-themed.css).
// Each round of polish adds its rules here, with what it fixes and why.

/** Three ids' weight (as the extension's own element edits use), so this layer wins over the design's rules without
 *  unpicking them. */
const L = ':is(#ww-lift#ww-lift#ww-lift,*)';
const INK = '#2b3358';
const RUST = '#8f3d2a';
const GOLD = '#d9a441';
const PARCH = '#f0dfb4';
const HOVER = '#f3dfb7';
const CREAM = '#fff8e8';
const SERIF = '"Palatino Linotype","Book Antiqua",Georgia,serif';

export const DOCS_POLISH = `
/* ===== Storybook Sunrise for Google Docs: finishing layer ===== */

/* --- round 1 (2026-12-19) --- */
/* the page's background: its cloud drawing showed only as two cut-off peach blobs (the page, the side panels and the
   header cover the rest): the sunrise sky alone, still fixed behind everything */
body.docs-gm${L}{background:radial-gradient(900px 420px at 50% 108%,rgba(255,217,138,.75),transparent 70%) fixed,linear-gradient(#dfe6f4,#f7ead2 38%,#fcf6e6) fixed!important}

/* the toolbar: each button had a parchment tile of its own (a row of boxes); they sit on the bar now, with a soft fill on
   hover and gold for what is switched on (Bold was Google's blue). Colours only change, never "all" (a transition on
   every property makes each hover restyle more) */
#docs-toolbar-wrapper :is(.goog-toolbar-button,.goog-toolbar-menu-button,.goog-toolbar-combo-button)${L},.docs-toolbar-more-bubble :is(.goog-toolbar-button,.goog-toolbar-menu-button)${L}{background-color:transparent!important;transition:background-color .15s ease,color .15s ease!important}
#docs-toolbar-wrapper :is(.goog-toolbar-button,.goog-toolbar-menu-button,.goog-toolbar-combo-button):hover${L},.docs-toolbar-more-bubble :is(.goog-toolbar-button,.goog-toolbar-menu-button):hover${L}{background-color:${HOVER}!important;color:${RUST}!important}
:is(#docs-toolbar-wrapper,.docs-toolbar-more-bubble) :is(.goog-toolbar-button-checked,.goog-toolbar-toggle-button-checked,.goog-toolbar-menu-button-open,[aria-pressed="true"])${L}{background-color:${PARCH}!important;color:${RUST}!important;box-shadow:inset 0 0 0 1px ${GOLD}!important}

/* the document's name in the book serif, like the menus under it; its hidden copy too (Docs sizes the field by it, and
   a copy in another font showed through as doubled letters) */
:is(input.docs-title-input,.docs-title-input-label,.docs-title-input-label-inner)${L}{font-family:${SERIF}!important;color:${INK}!important}

/* menus: items that cannot be chosen just now were too faint to read (1.95:1); still quieter than the rest */
.goog-menuitem-disabled :is(.goog-menuitem-label,.goog-menuitem-content,.goog-menuitem-accel)${L},.goog-menuitem-disabled${L}{color:#8d7c63!important}

/* the comments panel: its heading in the book serif and ink (it was Google's grey sans), the chosen tab in deep rust
   (the brighter rust was 4.25:1) */
#docs-docos-activity-sidebar-header-title${L}{font-family:${SERIF}!important;color:${INK}!important;font-weight:600!important}
.docos-streampane-tabbar [aria-selected="true"] .docs-tabbar-tablabel${L}{color:${RUST}!important}

/* Google's newer tooltips were plain grey: navy with cream words, as its older ones are in this theme */
.javascriptMaterialdesignGm3WizTooltipPlain-tooltip__surface${L}{background:${INK}!important;color:${CREAM}!important}

/* (left as made: the balloon stays bright while a dialog dims the page. Docs' dimming layer sits in a stacking context a
   page decoration cannot get under, and hiding it while a dialog is open would need a :has() on the body, re-checked on
   every change to the page: not worth it for a small balloon) */
`;
