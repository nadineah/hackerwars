// Brick by Brick: a toy-brick YouTube, made in the Web Whimsy extension. Brick red, yellow, blue and green on a studded baseplate.
import fs from 'node:fs';
import path from 'node:path';

const INK = '#111111';
const PLATE = '#dbe8cf';
const RED = '#d01012';

/** Page to ink. */
const palette = { dark: false, accent: RED, link: '#0a6bd1', ramp: [[0, INK], [0.35, '#333333'], [0.5, '#555555'], [0.75, '#a9bca0'], [0.87, '#c6d6ba'], [0.93, '#d2e1c6'], [0.965, '#d7e5cb'], [1, PLATE]] };

/** Made in the extension ("Brick by Brick", YouTube, intensity 2), CSS only: no pictures and no element edits. Its stylesheet
 *  lives beside this file, with the Google Fonts import taken out (the library refuses @import; Fredoka falls back to a rounded face).
 *  The design was made on the signed-in home page only: BRICK_POLISH (below) finishes the pages and states it never saw. */
const youtubeThemed = {
  site: 'youtube',
  intensity: 'themed',
  title: 'Brick by Brick YouTube',
  description: 'YouTube built from toy bricks: a red studded header, a blue studded side bar, every video on a brick with studs along its top in yellow, blue, green or orange, and chips like little coloured tiles.',
  url: 'https://www.youtube.com/',
  compatNotes: "Made in the Web Whimsy extension on YouTube's home page and finished on its other pages (watch, search, Shorts, channels, history, menus), signed in. YouTube's dark mode shows the same bright bricks. YouTube's own video player is left as it is.",
  css: (x) => fs.readFileSync(path.join(import.meta.dirname, 'brick-youtube-themed.css'), 'utf8') + x.recolor() + BRICK_POLISH,
};

/** The finishing layer over the extension-made stylesheet. `L` adds three ids' weight, as the extension's element edits do,
 *  so this layer wins over the design's own rules without unpicking them. */
const L = ':is(#ww-lift#ww-lift#ww-lift,*)';
const B = {
  ink: INK, plate: PLATE, red: RED, redDeep: '#a90d0f', yellow: '#f5cd2f', yellowHover: '#ffdb4d', blue: '#9fc3e9', green: '#bbe06a',
  orange: '#fcac5e', cream: '#fff8df', butter: '#fff0a8', white: '#ffffff', meta: '#262626',
  foot: 'rgba(0,0,0,.18)', footSoft: 'rgba(0,0,0,.12)',
};
const FONT = '"Fredoka","Nunito","Arial Rounded MT Bold","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif';
const STUDS = `radial-gradient(circle at 50% 50%,rgba(255,255,255,.55) 0 4px,rgba(80,120,60,.22) 5px 7px,transparent 7.5px)`;
const BRICK_POLISH = `
/* ===== Brick by Brick: finishing layer (pages and states the design never saw) ===== */

/* --- the baseplate: studs only where the page is a grid of bricks (home, subscriptions, You). Elsewhere words sit straight on
   the page (search results, comments, settings, channel headers) and the stud rings ran through them: a smooth plate there */
html${L},html body${L},html body ytd-app${L}{background:${B.plate}!important;background-image:none!important}
html body ytd-browse${L}:is([page-subtype="home"],[page-subtype="subscriptions"],[page-subtype="you"]){background-color:${B.plate}!important;background-image:${STUDS}!important;background-size:24px 24px!important}

/* --- the chip row stays put while the page scrolls: YouTube backs it with #frosted-glass, which the design left see-through, so
   the bricks slid under the chips. A smooth plate strip with a darker edge, like a tile row on the baseplate */
html body #frosted-glass.with-chipbar${L}{background:${B.plate}!important;background-image:none!important;box-shadow:0 3px 0 rgba(80,120,60,.22)!important}

/* --- the chip row arrows: round white studs with a little foot. Behind each, a small patch of plate under the button and a long,
   gentle fade before it, so the chips ease away instead of being cut off under the button (the arrow area is widened for the fade;
   clicks pass through it to the chips, the button still takes them) */
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow,#left-arrow)${L}{pointer-events:none!important;width:150px!important}
html body ytd-feed-filter-chip-bar-renderer #right-arrow${L}{left:auto!important;justify-content:flex-end!important;background:linear-gradient(to left,${B.plate} 48px,${B.plate}d9 66px,${B.plate}a6 84px,${B.plate}70 102px,${B.plate}40 120px,${B.plate}1a 136px,${B.plate}00 150px)!important}
html body ytd-feed-filter-chip-bar-renderer #left-arrow${L}{right:auto!important;justify-content:flex-start!important;background:linear-gradient(to right,${B.plate} 48px,${B.plate}d9 66px,${B.plate}a6 84px,${B.plate}70 102px,${B.plate}40 120px,${B.plate}1a 136px,${B.plate}00 150px)!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow,#left-arrow)${L}::before,html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow,#left-arrow)${L}::after{background:none!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button)${L}{pointer-events:auto!important;background:transparent!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) ytd-button-renderer${L}{background:transparent!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L}{width:40px!important;height:40px!important;min-width:0!important;padding:0!important;background:${B.white}!important;color:${B.ink}!important;border-radius:50%!important;box-shadow:inset 0 -3px 0 rgba(0,0,0,.15),0 2px 0 ${B.footSoft}!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L}:hover{background:${B.butter}!important}

/* --- chip rows elsewhere (a channel, Watch history: chip-bar-view-model) are YouTube grey and black: white tiles with a little foot,
   the chosen one red like the home row */
html body chip-bar-view-model .ytChipShapeChip${L}{background:${B.white}!important;color:${B.ink}!important;border-radius:6px!important;font-family:${FONT}!important;font-weight:600!important;box-shadow:inset 0 -4px 0 rgba(0,0,0,.15)!important}
html body chip-bar-view-model .ytChipShapeChip${L}:hover{background:${B.butter}!important}
html body chip-bar-view-model .ytChipShapeChip.ytChipShapeActive${L}{background:${B.red}!important;color:${B.white}!important}
html body chip-bar-view-model .ytChipShapeChip.ytChipShapeActive${L} *{color:${B.white}!important}

/* --- buttons: YouTube black filled buttons (Subscribe, Sign up, Join) are red bricks; light grey ones yellow bricks */
html body .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L}{background:${B.red}!important;color:${B.white}!important;border-radius:8px!important;box-shadow:inset 0 -3px 0 rgba(0,0,0,.22)!important}
html body .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L}:hover{background:${B.redDeep}!important}
html body .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L} :is(svg,path){fill:${B.white}!important}
/* the design made light grey buttons yellow only when they are buttons: the same for links shaped as buttons (an ad Watch) */
html body a.ytSpecButtonShapeNextTonal.ytSpecButtonShapeNextMono${L}{background:${B.yellow}!important;color:${B.ink}!important;border-radius:8px!important;box-shadow:inset 0 -3px 0 ${B.foot}!important}
/* signed out, the header Sign in is a link with blue words and a thin edge: blue on the red header (1.4:1). A yellow brick
   like the other header buttons */
html body ytd-masthead #buttons :is(a,button).ytSpecButtonShapeNextHost${L}{background:${B.yellow}!important;color:${B.ink}!important;border:0!important;border-radius:10px!important;box-shadow:inset 0 -3px 0 ${B.foot}!important}
html body ytd-masthead #buttons :is(a,button).ytSpecButtonShapeNextHost${L} :is(svg,path,span,div){color:${B.ink}!important;fill:${B.ink}!important}
/* signed out, the settings dots are ink on the red header (the other header icons are white); the separate search button
   beside the box is YouTube light grey: a yellow brick like the voice search */
html body ytd-masthead ytd-topbar-menu-button-renderer :is(button,yt-icon)${L}{color:${B.white}!important;fill:${B.white}!important}
html body ytd-masthead yt-searchbox button.ytSearchboxComponentSearchButton${L}{background:${B.yellow}!important;color:${B.ink}!important;border:0!important;box-shadow:inset 0 -3px 0 ${B.foot}!important}
html body ytd-masthead yt-searchbox button.ytSearchboxComponentSearchButton${L}:hover{background:${B.yellowHover}!important}
/* the LIVE badge under a channel picture: the recolouring gave its words the plate colour on red (3.9:1): white */
html body .ytSpecAvatarShapeLiveBadgeText${L}{color:${B.white}!important}
/* a yellow button on a yellow brick (the Watch button on an ad card) vanished: white on cards */
html body ytd-rich-item-renderer .ytSpecButtonShapeNextTonal.ytSpecButtonShapeNextMono${L}{background:${B.white}!important}
html body ytd-rich-item-renderer .ytSpecButtonShapeNextTonal.ytSpecButtonShapeNextMono${L}:hover{background:${B.butter}!important}
/* YouTube glossy sheen over the top half of a button read as a second bevel on the bricks */
html body :is(.ytSpecButtonShapeNextTonal,.ytSpecButtonShapeNextFilled) yt-light-shape${L}{display:none!important}

/* --- pointing at a video: the brick lifts a little (its foot grows) instead of YouTube grey wash, a square patch over the top of
   the brick. It stays lifted while the hover preview plays (YouTube marks the thumbnail as the preview anchor) */
html body ytd-rich-item-renderer .ytSpecTouchFeedbackShapeHoverEffect${L},html body #related yt-lockup-view-model .ytSpecTouchFeedbackShapeHoverEffect${L}{display:none!important}
/* the studs along each brick top: the design drew their dark rim with filter:drop-shadow, a filter effect painted on every card.
   The same rim as a second layer, the stud shape again 1px higher in a darker tone, under the brick coloured one: no filter */
html body ytd-rich-item-renderer>#content${L}::before{filter:none!important;top:-10px!important;height:11px!important;background:radial-gradient(ellipse 11px 10px at 50% 100%,var(--b) 95%,transparent 100%) 0 0/40px 11px repeat-x,radial-gradient(ellipse 11px 10px at 50% calc(100% - 1px),rgba(0,0,0,.12) 95%,transparent 100%) 0 0/40px 11px repeat-x!important}
html body ytd-rich-item-renderer>#content${L}{transition:transform .15s ease!important}
html body ytd-rich-item-renderer>#content${L}:is(:hover,:has(yt-thumbnail-view-model[style*="video-preview-anchor"])){transform:translateY(-2px)!important;box-shadow:inset 0 -7px 0 rgba(0,0,0,.16),inset 0 2px 0 rgba(255,255,255,.45),0 6px 0 ${B.foot}!important}
html body ytd-rich-item-renderer${L}{outline-color:transparent!important}
html body ytd-rich-item-renderer.ytd-rich-item-renderer-highlight-border${L}{outline:0 solid transparent!important;background:transparent!important}

/* --- the side menu, opened: a cream panel; the chosen row a yellow tile with a little foot, rows pale butter to the touch */
html body ytd-guide-entry-renderer[active]${L}{background:${B.yellow}!important;border-radius:8px!important;box-shadow:inset 0 -3px 0 ${B.foot}!important}
html body ytd-guide-entry-renderer${L}:not([active]) a#endpoint:hover{background:${B.butter}!important;border-radius:8px!important}
html body ytd-guide-entry-renderer yt-interaction${L}{border-radius:8px!important}
/* the Settings page menu: its chosen row the same yellow tile */
html body ytd-settings-sidebar-renderer ytd-compact-link-renderer[active]${L}{background:${B.yellow}!important;border-radius:8px!important;box-shadow:inset 0 -3px 0 ${B.foot}!important}

/* --- the search box: a white tile edged in yellow */
html body ytd-masthead yt-searchbox .ytSearchboxComponentInputWrapper${L}{border:0!important}
/* the typed words: the design coloured an input, YouTube now types into a textarea (pale on the white box in dark mode) */
html body ytd-masthead yt-searchbox :is(input,textarea)${L}{color:${B.ink}!important;caret-color:${B.ink}!important}
html body ytd-masthead yt-searchbox :is(.ytSearchboxComponentInnerSearchIcon,.ytSearchboxComponentClearButton)${L}{color:${B.ink}!important;fill:${B.ink}!important}
html body ytd-masthead yt-searchbox div.ytSearchboxComponentInputBox${L}:not(.ytSearchboxComponentInputBoxHasFocus){background:${B.white}!important;border:3px solid ${B.yellow}!important;border-radius:10px!important;box-shadow:inset 0 -3px 0 rgba(0,0,0,.08)!important}
/* while typing, YouTube turns box and suggestions into one panel: one white tile, edged in yellow with a foot, rounded like the rest */
html body ytd-masthead yt-searchbox.ytSearchboxComponentHostIsFocused${L}{background:${B.white}!important;border-radius:12px!important;box-shadow:0 0 0 3px ${B.yellow},0 6px 0 3px ${B.footSoft},0 14px 30px rgba(0,0,0,.14)!important}
html body ytd-masthead yt-searchbox .ytSearchboxComponentInputWrapperIsFocused${L},html body ytd-masthead yt-searchbox .ytSearchboxComponentSuggestionsContainer${L}{background:transparent!important;border-radius:12px!important;box-shadow:none!important}
html body ytd-masthead yt-searchbox .ytSearchboxComponentInputContainerIsFocused${L}{background:${B.cream}!important;border-radius:10px!important}
html body ytd-masthead yt-searchbox .ytSearchboxComponentInputBoxHasFocus${L}{background:transparent!important;border:0!important;box-shadow:none!important}
html body ytd-masthead yt-searchbox .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L}{background:${B.yellow}!important;color:${B.ink}!important}
html body ytd-masthead yt-searchbox .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L}:hover{background:${B.yellowHover}!important}
html body ytd-masthead yt-searchbox .ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono${L} :is(svg,path){fill:${B.ink}!important}
html body .ytSearchboxComponentSuggestionsContainer .ytSuggestionComponentSuggestion${L}:is(:hover,.ytSuggestionComponentHighlighted){background:${B.butter}!important;border-radius:8px!important}
html body .ytSearchboxComponentSuggestionsContainerFooterGradient${L}{display:none!important}

/* --- menus and pop-ups (a card ... menu, the account menu, notifications, Create): white tiles with the bricks little foot */
/* (the recolouring maps YouTube white surfaces to the plate green: pop-ups are white again here) */
html body :is(yt-sheet-view-model,ytd-menu-popup-renderer,ytd-multi-page-menu-renderer,tp-yt-paper-dialog)${L},html body yt-sheet-view-model>*${L},html body tp-yt-paper-dialog>:is(ytd-voice-search-dialog-renderer,yt-dialog-view-model)${L}{background:${B.white}!important}
html body tp-yt-paper-dialog${L}{border-radius:12px!important;overflow:hidden!important;box-shadow:0 5px 0 ${B.footSoft},0 18px 40px rgba(0,0,0,.2)!important}
html body :is(yt-sheet-view-model,ytd-menu-popup-renderer,ytd-multi-page-menu-renderer)${L}{border-radius:10px!important;box-shadow:0 5px 0 ${B.footSoft},0 14px 30px rgba(0,0,0,.14)!important}
/* dropdown lists (the comments Sort by menu): white, the chosen row a yellow tile */
html body tp-yt-iron-dropdown tp-yt-paper-listbox${L}{background:${B.white}!important;border-radius:10px!important;padding:4px!important}
html body tp-yt-iron-dropdown tp-yt-paper-listbox .iron-selected${L}{background:${B.yellow}!important;border-radius:6px!important}
html body tp-yt-iron-dropdown tp-yt-paper-listbox tp-yt-paper-item${L}::before{display:none!important}
html body tp-yt-iron-dropdown tp-yt-paper-listbox tp-yt-paper-item${L}:focus-visible{outline:2px solid ${B.ink}!important;outline-offset:-2px!important;border-radius:6px!important}
html body tp-yt-iron-dropdown tp-yt-paper-listbox tp-yt-paper-item${L}:not(.iron-selected):hover{background:${B.butter}!important;border-radius:6px!important}
/* tooltips: a white bubble with ink words and the little foot, like the bricks (YouTube dark grey bubble looked out of place) */
html body :is(tp-yt-paper-tooltip #tooltip,yt-tooltip yt-popover.ytTooltipContainerDefault,yt-tooltip yt-popover)${L}{background:${B.white}!important;color:${B.ink}!important;border-radius:6px!important;box-shadow:0 2px 0 ${B.footSoft},0 4px 12px rgba(0,0,0,.14)!important}
/* the Notifications panel header: a plate-green strip across the white panel */
html body ytd-simple-menu-header-renderer${L}{background:transparent!important}
html body tp-yt-iron-dropdown :is(yt-list-item-view-model,ytd-menu-service-item-renderer,ytd-compact-link-renderer,ytd-menu-navigation-item-renderer)${L}:hover{background:${B.butter}!important;border-radius:6px!important}

/* --- the watch page: words on bricks too. Title, channel and buttons on a white brick; related videos are coloured tiles like
   the home bricks (no studs: the column is tight); comments on a white brick */
html body ytd-watch-metadata #above-the-fold${L}{background:${B.white}!important;border-radius:8px!important;padding:12px 14px 14px!important;box-shadow:inset 0 -5px 0 rgba(0,0,0,.08),0 4px 0 ${B.footSoft}!important}
html body ytd-watch-metadata #description${L}{box-shadow:none!important}
/* in dark mode YouTube writes the description words white in an inline style (white on the butter box): the box ink instead */
html body ytd-watch-metadata #description .ytAttributedStringLinkInheritColor${L}{color:inherit!important}
/* dark mode ambient glow behind the player (#cinematics, a blurred copy of the video) is a black box on the bright baseplate */
html body ytd-watch-flexy #cinematics${L}{display:none!important}
html body ytd-watch-flexy ytd-comments#comments${L}{background:${B.white}!important;border-radius:8px!important;padding:4px 16px 12px!important;margin-top:16px!important;box-shadow:inset 0 -5px 0 rgba(0,0,0,.08),0 4px 0 ${B.footSoft}!important}
html body #related yt-lockup-view-model${L}{--b:${B.yellow};display:block!important;background:var(--b)!important;border-radius:6px!important;padding:6px!important;margin-bottom:10px!important;box-shadow:inset 0 -5px 0 rgba(0,0,0,.14),inset 0 2px 0 rgba(255,255,255,.45),0 3px 0 ${B.foot}!important;transition:transform .15s ease!important}
html body #related yt-lockup-view-model${L}:nth-child(4n+2){--b:${B.blue}}
html body #related yt-lockup-view-model${L}:nth-child(4n+3){--b:${B.green}}
html body #related yt-lockup-view-model${L}:nth-child(4n){--b:${B.orange}}
html body #related yt-lockup-view-model${L}:hover{transform:translateY(-2px)!important}
html body #related yt-lockup-view-model .ytLockupMetadataViewModelTitle${L}{color:${B.ink}!important;font-family:${FONT}!important;font-weight:600!important}
html body #related yt-lockup-view-model :is(.ytContentMetadataViewModelMetadataText,.ytContentMetadataViewModelMetadataText a,.ytLockupMetadataViewModelMetadata)${L}{color:${B.meta}!important}
html body #related yt-lockup-view-model .ytLockupMetadataViewModelMenuButton button${L}{color:${B.ink}!important}
/* green words on a brick (Fundraiser: YouTube green, 3.1-3.9:1 on the coloured bricks): a deeper green */
html body :is(ytd-rich-item-renderer,#related yt-lockup-view-model) badge-shape.ytBadgeShapeCommerce${L},html body :is(ytd-rich-item-renderer,#related yt-lockup-view-model) badge-shape.ytBadgeShapeCommerce .ytBadgeShapeText${L}{color:#0b4d10!important}

/* --- keyboard focus: YouTube draws no ring on its red-turned filled buttons or on the header icons (outline none or 0px).
   An ink ring on the page, a white one on the red header (scoped to buttons and links: no rule that every element is checked against) */
html body :is(.ytSpecButtonShapeNextHost,.ytChipShapeChip,yt-chip-cloud-chip-renderer button)${L}:focus-visible{outline:3px solid ${B.ink}!important;outline-offset:2px!important}
html body ytd-masthead${L} :is(button,a)${L}:focus-visible{outline:3px solid ${B.white}!important;outline-offset:2px!important;border-radius:10px!important}
html body yt-chip-cloud-chip-renderer button${L}:focus-visible{border-radius:8px!important}
html body :is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer) :is(tp-yt-paper-item,a#endpoint)${L}:focus-visible{outline:3px solid ${B.ink}!important;outline-offset:-3px!important;border-radius:8px!important}
html body ytd-masthead${L} yt-searchbox${L} :is(button,a)${L}:focus-visible{outline-color:${B.ink}!important}

@media (prefers-reduced-motion:reduce){html body :is(ytd-rich-item-renderer>#content,#related yt-lockup-view-model)${L}{transition:none!important;transform:none!important}}
`;

export default {
  slug: 'brick-by-brick',
  name: 'Brick by Brick',
  tags: ['bricks', 'toys', 'building', 'primary colours', 'playful'],
  palette,
  themes: [youtubeThemed],
};
