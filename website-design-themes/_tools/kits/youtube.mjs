// YouTube, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra: each adds a layer.
// T (tokens): ink, page, paper, line, lineDeep, hover, active, accent, accentHover, accentDeep, accentInk, soft, softHover, shade,
//   font, r: { card, chip, btn, thumb, menu }, header: { palette, bg, ink, edge, search, searchInk, searchBtn, searchBtnHover, mode }, progress, tooltip, tooltipInk
import { contrast, hexa, mix, print } from '../color.mjs';

export function youtube(x, T, level, { scene } = {}) {
  const H = T.header;
  const muted = T.muted ?? print(mix(T.ink, T.page, 0.32));
  // filled buttons (Subscribe): the accent, unless its ink is too faint on it (a pastel pink under white): then the deeper accent
  const fill = contrast(T.accent, T.accentInk) >= 3.4 || !T.accentDeep ? T.accent : T.accentDeep;
  const fillHover = fill === T.accent ? T.accentHover : T.accent;
  // links in descriptions: on dark themes the accent; on light ones the link colour (or deep accent) a little toward the ink
  const link = x.palette.dark ? T.accent : print(mix(T.link ?? T.accentDeep ?? T.accent, T.ink, 0.3));
  let css = `
${x.recolor()}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
:root::selection{background:${T.active};color:${T.ink}}
${T.font ? `body,ytd-app,yt-formatted-string,.yt-core-attributed-string,h1,h2,h3,button,input,a,span.ytd-video-meta-block{font-family:${T.font}!important}` : ''}
${T.titleFont ? `#video-title,h1,h2,h3 a,.ytLockupMetadataViewModelTitle,yt-dynamic-text-view-model h1 span{font-family:${T.titleFont}!important}` : ''}
#video-title,h3 a,.ytLockupMetadataViewModelTitle{font-weight:${T.titleWeight ?? 700}!important;letter-spacing:.005em}

.ytSearchboxComponentInputBox{border-radius:${T.r.btn + 6}px 0 0 ${T.r.btn + 6}px!important;background:${T.page}!important;border-color:${T.line}!important}
/* the box is the page colour, so its words are the ink (on a dark theme YouTube's recoloured text came out the box's own colour: typed words could not be seen) */
.ytSearchboxComponentInputBox :is(textarea,input),.ytSearchboxComponentInput{color:${T.ink}!important;-webkit-text-fill-color:${T.ink}!important;caret-color:${T.accent}}
.ytSearchboxComponentInputBox :is(textarea,input)::placeholder{color:${muted}!important;-webkit-text-fill-color:${muted}!important}
/* the newer search box holds its own search button inside: round at both ends */
.ytSearchboxComponentInputBox.ytSearchboxComponentInputBoxUnified{border-radius:${T.r.btn + 6}px!important}
.ytSearchboxComponentSearchButton{border-radius:0 ${T.r.btn + 6}px ${T.r.btn + 6}px 0!important;background:${T.soft}!important;border-color:${T.line}!important;color:${T.ink}!important}
.ytSearchboxComponentSearchButton:hover{background:${T.softHover}!important}
.ytSearchboxComponentSuggestionsContainer{border-radius:${T.r.menu}px!important;border:1.5px solid ${T.line}!important}

.ytChipShapeChip{border-radius:${T.r.chip}px!important;border:1.5px solid ${T.line}!important;background:${T.paper}!important;color:${T.ink}!important;font-weight:600!important;transition:background .2s,transform .2s}
.ytChipShapeChip:hover{background:${T.hover}!important;transform:translateY(-1px)}
/* the chip row's scroll arrows: outlined like the chips beside them */
ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) button{background:${T.paper}!important;box-shadow:inset 0 0 0 1.5px ${T.line}!important;border-radius:50%!important;color:${T.ink}!important}
ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) button:hover{background:${T.hover}!important}
.ytChipShapeActive,.ytChipShapeActive:hover{background:${T.chipOn ?? T.accentDeep}!important;border-color:${T.chipOn ?? T.accentDeep}!important;color:${T.chipOnInk ?? T.accentInk}!important}

.yt-spec-button-shape-next,.ytSpecButtonShapeNextHost{border-radius:${T.r.btn}px!important;font-weight:700!important}
/* YouTube's glossy sheen on its buttons (a pale wash over the top half and a rim light): with a button's own foot below it,
   it read as a bevel; the collection's buttons are flat paper. (Its hover and press glows stay.) */
.ytSpecButtonShapeNextHost yt-light-shape,.ytSpecButtonShapeNextHost .contribYtLightShapeHost{display:none!important}
.yt-spec-button-shape-next--mono.yt-spec-button-shape-next--filled,.ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled{background:${fill}!important;color:${T.accentInk}!important;box-shadow:0 2px 0 ${T.accentDeep}}
.yt-spec-button-shape-next--mono.yt-spec-button-shape-next--filled:hover,.ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled:hover{background:${fillHover}!important}
.yt-spec-button-shape-next--tonal,.ytSpecButtonShapeNextTonal{background:${T.soft}!important}
.yt-spec-button-shape-next--tonal:hover,.ytSpecButtonShapeNextTonal:hover{background:${T.softHover}!important}

ytd-thumbnail a.ytd-thumbnail,ytd-thumbnail,yt-thumbnail-view-model,.ytThumbnailViewModelImage,ytd-playlist-thumbnail{border-radius:${T.r.thumb}px!important;overflow:hidden}
/* a Short's views shading is its own layer over the thumbnail, square-cornered: rounded like the thumbnail, or it squares its foot */
.shortsLockupViewModelHostInlineMetadata{border-radius:${T.r.thumb}px!important}
/* pointing at a video: YouTube washes it in a colour taken from the video (blue, orange...); the collection's own accent, faintly */
yt-lockup-view-model .ytSpecTouchFeedbackShapeHoverEffect{background-color:${hexa(T.accent, 0.1)}!important}
/* ...and tints its title and channel line the same way: they keep the collection's ink */
yt-lockup-view-model .ytLockupMetadataViewModelTitle{color:${T.ink}!important}
yt-lockup-view-model .ytLockupMetadataViewModelMetadata{color:${muted}!important}
ytd-mini-guide-entry-renderer,ytd-guide-entry-renderer #endpoint,ytd-guide-entry-renderer tp-yt-paper-item{border-radius:${T.r.btn}px!important}
ytd-mini-guide-entry-renderer:hover,ytd-guide-entry-renderer #endpoint:hover{background:${T.hover}!important}
ytd-guide-entry-renderer,ytd-guide-entry-renderer[active],ytd-guide-entry-renderer tp-yt-paper-item{background:transparent!important;box-shadow:none!important;border-radius:${T.r.btn}px!important}
ytd-guide-entry-renderer[active] #endpoint,ytd-mini-guide-entry-renderer[aria-selected="true"]{background:${T.active}!important;box-shadow:inset 3px 0 0 ${T.accent}}
/* YouTube's own hover and focus wash, square by default: the same rounding as the row */
:is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer) yt-interaction,:is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer) yt-interaction :is(.fill,.stroke){border-radius:${T.r.btn}px!important}
/* the side menu's scrollbar: YouTube's grey Windows bar with arrows ran right up into the header; a slim rounded pill instead, shown while the menu is pointed at */
#guide-inner-content,#guide-inner-content:hover{scrollbar-color:auto!important;scrollbar-width:auto!important}
#guide-inner-content::-webkit-scrollbar{width:6px;background:transparent}
#guide-inner-content::-webkit-scrollbar-button{display:none}
#guide-inner-content::-webkit-scrollbar-track{background:transparent;margin:10px 0}
#guide-inner-content::-webkit-scrollbar-thumb{background:transparent;border-radius:6px}
/* Shorts' up/down buttons: an outline and a little lift, so they stand out from what is behind them */
:is(#navigation-button-up,#navigation-button-down) button{background:${T.paper}!important;box-shadow:inset 0 0 0 1.5px ${T.lineDeep},0 2px 0 ${T.lineDeep},0 6px 14px ${hexa(T.shade, 0.14)}!important}
:is(#navigation-button-up,#navigation-button-down) button:hover{background:${T.hover}!important}
#guide-inner-content:hover::-webkit-scrollbar-thumb{background-color:${T.scroll ?? T.accent}}
#description.ytd-watch-metadata{background:${T.soft}!important;border-radius:${T.r.btn}px!important}
ytd-watch-metadata #description,ytd-watch-metadata #description span:not(.yt-core-attributed-string--link-inherit-color),ytd-watch-metadata #description yt-formatted-string{color:${T.ink}!important}

tp-yt-paper-dialog,ytd-menu-popup-renderer,tp-yt-paper-listbox,ytd-multi-page-menu-renderer,yt-sheet-view-model,.ytContextualSheetLayoutHost,ytd-unified-share-panel-renderer{background:${T.paper}!important;border-radius:${T.r.menu}px!important}
/* the Notifications panel header is painted white on its own, a strip across the top of the themed panel */
ytd-simple-menu-header-renderer{background:transparent!important}
/* the notifications bell (signed in) takes a colour of its own that the recolouring maps to the page colour: navy on navy on
   dark themes. Its badge host already has the header ink: let the icon take it */
.ytSpecIconBadgeShapeIcon{color:inherit!important}
/* the chapters strip under a search result stayed a light box with pale text on dark themes: the theme surface and ink */
ytd-expandable-metadata-renderer{background:${T.soft}!important;color:${T.ink}!important}
ytd-expandable-metadata-renderer :is(span,yt-formatted-string){color:${muted}!important}
/* links in descriptions keep YouTube blue (dark blue on a dark page): the theme accent */
a.ytAttributedStringLink{color:${link}!important}
/* the LIVE badge on an avatar: white on its red, as on YouTube (the recolouring gave it the page colour) */
.ytSpecAvatarShapeLiveBadgeText{color:#fff!important}
tp-yt-iron-dropdown>#contentWrapper>*{border:1.5px solid ${T.line};border-radius:${T.r.menu}px!important;box-shadow:0 14px 34px ${hexa(T.shade, 0.24)}!important}
ytd-menu-service-item-renderer:hover,tp-yt-paper-item:hover,yt-list-item-view-model:hover{background:${T.hover}!important}
ytd-app,ytd-shorts,ytd-mini-guide-renderer,#guide-content,ytd-page-manager{background-color:${T.page}!important}
ytd-thumbnail-overlay-time-status-renderer badge-shape,yt-thumbnail-overlay-badge-view-model badge-shape,yt-thumbnail-badge-view-model badge-shape,ytd-thumbnail-overlay-bottom-panel-renderer{background:rgba(12,12,18,.78)!important;color:#fff!important}
yt-content-metadata-view-model span,yt-content-metadata-view-model a,yt-page-header-view-model .yt-core-attributed-string--link-inherit-color,yt-description-preview-view-model *{color:${muted}!important}
tp-yt-paper-tooltip #tooltip{background:${T.tooltip ?? T.accentDeep}!important;color:${T.tooltipInk ?? T.accentInk}!important;border-radius:10px!important}
`;
  if (level >= 2 && H) css += `
${x.recolorIn('#masthead-container', H.palette, H.mode ?? 'light')}
#masthead-container{background:${H.bg}!important;box-shadow:0 2px 0 ${H.edge},0 6px 18px ${hexa(T.shade, 0.22)}}
#background.ytd-masthead,#frosted-glass,ytd-masthead{background:transparent!important;backdrop-filter:none!important}
/* the side menu sits in front of the header, so it cut off the header's edge and shadow: it draws them on itself */
tp-yt-app-drawer[persistent] #guide-inner-content{box-shadow:inset 0 2px 0 ${H.edge},inset 0 8px 14px -6px ${hexa(T.shade, 0.22)}}
yt-searchbox .ytSpecButtonShapeNextHost,yt-searchbox .yt-spec-button-shape-next{background:${H.searchBtn}!important;color:${H.searchBtnInk ?? H.searchInk}!important;box-shadow:none!important}
ytd-masthead [id^="youtube-paths"] path{fill:${H.ink}!important}
.ytSearchboxComponentInputBox{background:${H.search}!important;border-color:${H.searchLine ?? T.line}!important;box-shadow:inset 0 1px 2px ${hexa(T.shade, 0.14)}!important}
.ytSearchboxComponentInputBox input,.ytSearchboxComponentInput{color:${H.searchInk}!important;caret-color:${T.accent}}
.ytSearchboxComponentInputBox input::placeholder{color:${hexa(H.searchInk, 0.55)}!important}
.ytSearchboxComponentInputBox .ytSearchboxComponentClearButton,.ytSearchboxComponentClearButtonWrapper,.ytSearchboxComponentClearButtonIcon,.ytSearchboxComponentInnerSearchIcon{color:${H.searchInk}!important}
/* while typing, YouTube makes the search box and its suggestions one panel (rounded on top, the list hanging under it): the
   header's recolouring turned the top of that panel header-green, leaving the list adrift; both in the search box's colour */
.ytSearchboxComponentInputWrapperIsFocused{background:${T.paper}!important}
/* inside that cream panel the box you type in gets a clear focus ring, not the header's faint outline and inner shadow */
.ytSearchboxComponentInputWrapperIsFocused .ytSearchboxComponentInputBox{border-color:transparent!important;box-shadow:0 0 0 1.5px ${T.accent}!important}
/* the ✕: centred in the box and clear of its right edge, with YouTube's own hover wash back (recoloured cream, it vanished on the cream box) */
.ytSearchboxComponentClearButtonWrapper{align-self:center!important;display:flex;align-items:center;justify-content:center;margin:-3px 6px 0 0!important}
.ytSearchboxComponentClearButton{width:34px!important;height:34px!important;padding:0!important;display:flex!important;align-items:center;justify-content:center;border-radius:50%!important;transition:background-color .15s}
.ytSearchboxComponentClearButton:hover{background-color:${hexa(H.searchInk, 0.1)}!important}
.ytSearchboxComponentClearButton:active{background-color:${hexa(H.searchInk, 0.18)}!important}
.ytSearchboxComponentClearButton .ytSpecTouchFeedbackShapeFill{background-color:${H.searchInk}!important}
/* the list: no outline of its own (it made the list's edges step out from the panel's), square on top, flush with the panel */
.ytSearchboxComponentSuggestionsContainerUnified{border:0!important;border-radius:0 0 ${T.r.menu}px ${T.r.menu}px!important}
.ytSearchboxComponentSearchButton{background:${H.searchBtn}!important;border-color:${H.searchBtn}!important;color:${H.searchBtnInk ?? H.searchInk}!important}
.ytSearchboxComponentSearchButton:hover{background:${H.searchBtnHover}!important}
.ytSearchboxComponentSuggestionsContainer{background:${T.paper}!important;box-shadow:0 12px 30px ${hexa(T.shade, 0.22)}!important}
.ytSearchboxComponentSuggestionsContainer *{color:${T.ink}!important}
.ytSuggestionComponentSuggestion:hover,.ytSuggestionComponentHighlighted{background:${T.hover}!important}
#masthead-container #end .ytSpecButtonShapeNextTonal,#masthead-container #end .yt-spec-button-shape-next--tonal{background:${hexa(H.ink, 0.16)}!important;color:${H.ink}!important}
#masthead-container .yt-spec-button-shape-next--outline,#masthead-container .ytSpecButtonShapeNextOutline{border-color:${hexa(H.ink, 0.45)}!important;color:${H.ink}!important}
`;
  if (level >= 3) css += `
html{background:${scene}!important}
body,ytd-app,ytd-page-manager,ytd-browse,ytd-search,ytd-watch-flexy,ytd-two-column-browse-results-renderer,ytd-shorts{background:transparent!important}
ytd-browse ytd-item-section-renderer,ytd-browse ytd-rich-section-renderer{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${T.r.card}px;padding:12px 16px!important;margin:14px 0!important;box-sizing:border-box}
/* the tab bar continues the page header above it (square on top, so no notches where they meet), and is one layer, not three */
ytd-tabbed-page-header yt-tab-group-shape,ytd-tabbed-page-header #tabsContent,ytd-browse #tabs-inner-container{background:${hexa(T.page, 0.88)};border-radius:0 0 ${T.r.btn}px ${T.r.btn}px;padding:0 12px}
ytd-browse #tabs-inner-container :is(yt-tab-group-shape,#tabsContent){background:transparent}
/* YouTube's line under the tabs runs wider than the bar and pokes out past its rounded corner: the bar's own edge is enough */
ytd-tabbed-page-header #tabs-divider{display:none}
ytd-watch-metadata #description{margin-top:20px!important}
ytd-mini-guide-renderer,#guide-content,#guide-inner-content,tp-yt-app-drawer #contentContainer{background:${hexa(T.page, 0.9)}!important}
ytd-mini-guide-renderer{backdrop-filter:blur(6px);border-right:1.5px solid ${hexa(T.lineDeep, 0.6)}}
ytd-rich-item-renderer,ytd-video-renderer,ytd-movie-renderer,ytd-playlist-renderer,ytd-channel-renderer,ytd-radio-renderer,ytd-compact-video-renderer,#related yt-lockup-view-model,ytd-reel-shelf-renderer,ytd-shelf-renderer,grid-shelf-view-model,ytd-rich-shelf-renderer,ytd-horizontal-card-list-renderer{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${T.r.card}px;box-shadow:0 3px 0 ${T.lineDeep},0 10px 24px ${hexa(T.shade, 0.13)};box-sizing:border-box}
ytd-rich-item-renderer{padding:8px 8px 2px;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
/* on a card, the wash would not line up with it (it ran past the card's top and stopped short of its foot): the card itself takes the tint */
:is(ytd-rich-item-renderer,ytd-video-renderer,#related yt-lockup-view-model) .ytSpecTouchFeedbackShapeHoverEffect{display:none!important}
/* once a video starts its preview, YouTube lays a separate player over the thumbnail and the pointer is on that, not the card:
   the card would drop its hover look mid-preview. While the preview is there, YouTube names the thumbnail as its anchor; that keeps it */
:is(ytd-rich-item-renderer,ytd-video-renderer,#related yt-lockup-view-model):is(:hover,:has([style*="video-preview-anchor"])){background:${hexa(print(mix(T.paper, T.accent, 0.08)), T.paperAlpha ?? 0.93)}}
/* the cards' own outline (only YouTube's ad hover uses it) stays invisible: lifting the ad hover, it faded out from black */
ytd-rich-item-renderer{outline-color:transparent!important}
/* ads: YouTube's own hover for them (see-through, an outline floating 10px out) left the card's green foot hanging on its own; they hover like every other card */
ytd-rich-item-renderer.ytd-rich-item-renderer-highlight-border{background:${hexa(print(mix(T.paper, T.accent, 0.08)), T.paperAlpha ?? 0.93)}!important;outline:0 solid transparent!important;border-radius:${T.r.card}px!important}
ytd-rich-item-renderer:is(:hover,:has([style*="video-preview-anchor"])){transform:translateY(-3px);border-color:${T.accentHover};box-shadow:0 5px 0 ${T.lineDeep},0 16px 30px ${hexa(T.shade, 0.2)}}
ytd-video-renderer,ytd-movie-renderer,ytd-playlist-renderer,ytd-channel-renderer,ytd-radio-renderer{padding:10px!important;margin-top:14px!important}
ytd-compact-video-renderer,#related yt-lockup-view-model{padding:6px;margin-bottom:10px!important}
ytd-reel-shelf-renderer,ytd-shelf-renderer,grid-shelf-view-model,ytd-rich-shelf-renderer,ytd-horizontal-card-list-renderer{padding:10px 14px!important;margin:14px 0!important}
/* a shelf inside a section card (Subscriptions' channel list): one card, not three; its channels are rows split by a line */
ytd-browse ytd-item-section-renderer ytd-shelf-renderer{background:transparent;border:0;box-shadow:none;padding:0!important;margin:0!important}
ytd-expanded-shelf-contents-renderer ytd-channel-renderer{background:transparent;border:0;border-radius:0;box-shadow:none;margin-top:0!important}
ytd-expanded-shelf-contents-renderer ytd-channel-renderer+ytd-channel-renderer{border-top:1.5px solid ${T.line}}
ytd-rich-shelf-renderer ytd-rich-item-renderer,grid-shelf-view-model ytd-rich-item-renderer{background:transparent;border-color:transparent;box-shadow:none}
#header.ytd-browse,ytd-tabbed-page-header,tp-yt-app-header,#tabs-container,#header.ytd-search,yt-page-header-renderer{background:transparent!important}
tp-yt-app-header #page-header-container,ytd-search-header-renderer{background:${hexa(T.page, 0.88)}!important;backdrop-filter:blur(8px)}
#chips-wrapper.ytd-feed-filter-chip-bar-renderer{background:${hexa(T.page, 0.92)}!important}
/* Ask YouTube's answer page: the answer on a card like every other page's, not straight on the scene */
ytd-two-column-search-results-renderer yt-section-list-renderer{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${T.r.card}px;box-shadow:0 3px 0 ${T.lineDeep},0 10px 24px ${hexa(T.shade, 0.13)};padding:8px 24px 24px!important;margin-top:14px!important;box-sizing:border-box}
/* its note at the bottom: YouTube fades the page to white behind it, a hard-edged box on the scene; a pill instead */
yt-floating-footer-message{background:none!important}
.ytFloatingFooterMessageContainer{width:fit-content;margin:0 auto 8px;padding:4px 6px 4px 18px;gap:10px;background:${hexa(T.paper, 0.97)};border:1.5px solid ${T.line};border-radius:999px;box-shadow:0 8px 22px ${hexa(T.shade, 0.18)};box-sizing:border-box}
ytd-watch-flexy #player,ytd-watch-flexy #ytd-player,ytd-watch-flexy .html5-video-player:not(.ytp-fullscreen){border-radius:${T.r.card}px!important}
ytd-watch-flexy:not([fullscreen]):not([theater]) #player{box-shadow:0 0 0 5px ${T.paper},0 0 0 6.5px ${T.lineDeep},0 16px 36px ${hexa(T.shade, 0.3)}}
ytd-watch-metadata,ytd-comments,#secondary-inner>ytd-playlist-panel-renderer,ytd-live-chat-frame{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${T.r.card}px;padding:12px 16px!important;box-sizing:border-box;margin-top:14px!important}
`;
  return css;
}

/** Residents that sit in the page's bottom corners step aside on watch pages, where there is no side rail for them to sit on. */
// (YouTube marks a watch page on ytd-app itself: a plain attribute test, where body:has(ytd-watch-flexy) was re-checked on
// every page change and made each one several times dearer)
export const youtubeHide = (watch) => (watch.length ? `${watch.map((s) => `ytd-app[is-watch-page] ${s}`).join(',')}{display:none}` : '');
