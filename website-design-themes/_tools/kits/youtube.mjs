// YouTube, dressed in a collection's colours and shapes. `level` 1..4 = Subtle, Themed, Bold, Ultra: each adds a layer.
// T (tokens): ink, page, paper, line, lineDeep, hover, active, accent, accentHover, accentDeep, accentInk, soft, softHover, shade,
//   font, r: { card, chip, btn, thumb, menu }, header: { palette, bg, ink, edge, search, searchInk, searchBtn, searchBtnHover, mode }, progress, tooltip, tooltipInk
import { hexa, mix, print } from '../color.mjs';

export function youtube(x, T, level, { scene } = {}) {
  const H = T.header;
  const muted = T.muted ?? print(mix(T.ink, T.page, 0.32));
  let css = `
${x.recolor()}
html{scrollbar-color:${T.scroll ?? T.accent} ${T.page}}
:root::selection{background:${T.active};color:${T.ink}}
${T.font ? `body,ytd-app,yt-formatted-string,.yt-core-attributed-string,h1,h2,h3,button,input,a,span.ytd-video-meta-block{font-family:${T.font}!important}` : ''}
${T.titleFont ? `#video-title,h1,h2,h3 a,.ytLockupMetadataViewModelTitle,yt-dynamic-text-view-model h1 span{font-family:${T.titleFont}!important}` : ''}
#video-title,h3 a,.ytLockupMetadataViewModelTitle{font-weight:${T.titleWeight ?? 700}!important;letter-spacing:.005em}

.ytSearchboxComponentInputBox{border-radius:${T.r.btn + 6}px 0 0 ${T.r.btn + 6}px!important;background:${T.page}!important;border-color:${T.line}!important}
.ytSearchboxComponentSearchButton{border-radius:0 ${T.r.btn + 6}px ${T.r.btn + 6}px 0!important;background:${T.soft}!important;border-color:${T.line}!important;color:${T.ink}!important}
.ytSearchboxComponentSearchButton:hover{background:${T.softHover}!important}
.ytSearchboxComponentSuggestionsContainer{border-radius:${T.r.menu}px!important;border:1.5px solid ${T.line}!important}

.ytChipShapeChip{border-radius:${T.r.chip}px!important;border:1.5px solid ${T.line}!important;background:${T.paper}!important;color:${T.ink}!important;font-weight:600!important;transition:background .2s,transform .2s}
.ytChipShapeChip:hover{background:${T.hover}!important;transform:translateY(-1px)}
.ytChipShapeActive,.ytChipShapeActive:hover{background:${T.chipOn ?? T.accentDeep}!important;border-color:${T.chipOn ?? T.accentDeep}!important;color:${T.chipOnInk ?? T.accentInk}!important}

.yt-spec-button-shape-next,.ytSpecButtonShapeNextHost{border-radius:${T.r.btn}px!important;font-weight:700!important}
.yt-spec-button-shape-next--mono.yt-spec-button-shape-next--filled,.ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled{background:${T.accent}!important;color:${T.accentInk}!important;box-shadow:0 2px 0 ${T.accentDeep}}
.yt-spec-button-shape-next--mono.yt-spec-button-shape-next--filled:hover,.ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled:hover{background:${T.accentHover}!important}
.yt-spec-button-shape-next--tonal,.ytSpecButtonShapeNextTonal{background:${T.soft}!important}
.yt-spec-button-shape-next--tonal:hover,.ytSpecButtonShapeNextTonal:hover{background:${T.softHover}!important}

ytd-thumbnail a.ytd-thumbnail,ytd-thumbnail,yt-thumbnail-view-model,.ytThumbnailViewModelImage,ytd-playlist-thumbnail{border-radius:${T.r.thumb}px!important;overflow:hidden}
ytd-mini-guide-entry-renderer,ytd-guide-entry-renderer #endpoint,ytd-guide-entry-renderer tp-yt-paper-item{border-radius:${T.r.btn}px!important}
ytd-mini-guide-entry-renderer:hover,ytd-guide-entry-renderer #endpoint:hover{background:${T.hover}!important}
ytd-guide-entry-renderer,ytd-guide-entry-renderer[active],ytd-guide-entry-renderer tp-yt-paper-item{background:transparent!important;box-shadow:none!important;border-radius:${T.r.btn}px!important}
ytd-guide-entry-renderer[active] #endpoint,ytd-mini-guide-entry-renderer[aria-selected="true"]{background:${T.active}!important;box-shadow:inset 3px 0 0 ${T.accent}}
/* YouTube's own hover and focus wash, square by default: the same rounding as the row */
:is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer) yt-interaction,:is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer) yt-interaction :is(.fill,.stroke){border-radius:${T.r.btn}px!important}
#description.ytd-watch-metadata{background:${T.soft}!important;border-radius:${T.r.btn}px!important}
ytd-watch-metadata #description,ytd-watch-metadata #description span:not(.yt-core-attributed-string--link-inherit-color),ytd-watch-metadata #description yt-formatted-string{color:${T.ink}!important}

tp-yt-paper-dialog,ytd-menu-popup-renderer,tp-yt-paper-listbox,ytd-multi-page-menu-renderer,yt-sheet-view-model,.ytContextualSheetLayoutHost,ytd-unified-share-panel-renderer{background:${T.paper}!important;border-radius:${T.r.menu}px!important}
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
yt-searchbox .ytSpecButtonShapeNextHost,yt-searchbox .yt-spec-button-shape-next{background:${H.searchBtn}!important;color:${H.searchBtnInk ?? H.searchInk}!important;box-shadow:none!important}
ytd-masthead [id^="youtube-paths"] path{fill:${H.ink}!important}
.ytSearchboxComponentInputBox{background:${H.search}!important;border-color:${H.searchLine ?? T.line}!important;box-shadow:inset 0 1px 2px ${hexa(T.shade, 0.14)}!important}
.ytSearchboxComponentInputBox input,.ytSearchboxComponentInput{color:${H.searchInk}!important;caret-color:${T.accent}}
.ytSearchboxComponentInputBox input::placeholder{color:${hexa(H.searchInk, 0.55)}!important}
.ytSearchboxComponentInputBox .ytSearchboxComponentClearButton{color:${H.searchInk}!important}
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
ytd-tabbed-page-header yt-tab-group-shape,ytd-tabbed-page-header #tabsContent,ytd-browse #tabs-inner-container{background:${hexa(T.page, 0.9)};border-radius:${T.r.btn}px;padding:0 12px}
ytd-mini-guide-renderer,#guide-content,#guide-inner-content,tp-yt-app-drawer #contentContainer{background:${hexa(T.page, 0.9)}!important}
ytd-mini-guide-renderer{backdrop-filter:blur(6px);border-right:1.5px solid ${hexa(T.lineDeep, 0.6)}}
ytd-rich-item-renderer,ytd-video-renderer,ytd-movie-renderer,ytd-playlist-renderer,ytd-channel-renderer,ytd-radio-renderer,ytd-compact-video-renderer,#related yt-lockup-view-model,ytd-reel-shelf-renderer,ytd-shelf-renderer,grid-shelf-view-model,ytd-rich-shelf-renderer,ytd-horizontal-card-list-renderer{background:${hexa(T.paper, T.paperAlpha ?? 0.93)};border:1.5px solid ${T.line};border-radius:${T.r.card}px;box-shadow:0 3px 0 ${T.lineDeep},0 10px 24px ${hexa(T.shade, 0.13)};box-sizing:border-box}
ytd-rich-item-renderer{padding:8px 8px 2px;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
ytd-rich-item-renderer:hover{transform:translateY(-3px);border-color:${T.accentHover};box-shadow:0 5px 0 ${T.lineDeep},0 16px 30px ${hexa(T.shade, 0.2)}}
ytd-video-renderer,ytd-movie-renderer,ytd-playlist-renderer,ytd-channel-renderer,ytd-radio-renderer{padding:10px!important;margin-top:14px!important}
ytd-compact-video-renderer,#related yt-lockup-view-model{padding:6px;margin-bottom:10px!important}
ytd-reel-shelf-renderer,ytd-shelf-renderer,grid-shelf-view-model,ytd-rich-shelf-renderer,ytd-horizontal-card-list-renderer{padding:10px 14px!important;margin:14px 0!important}
ytd-rich-shelf-renderer ytd-rich-item-renderer,grid-shelf-view-model ytd-rich-item-renderer{background:transparent;border-color:transparent;box-shadow:none}
#header.ytd-browse,ytd-tabbed-page-header,tp-yt-app-header,#tabs-container,#header.ytd-search,yt-page-header-renderer{background:transparent!important}
tp-yt-app-header #page-header-container,ytd-search-header-renderer{background:${hexa(T.page, 0.88)}!important;backdrop-filter:blur(8px)}
#chips-wrapper.ytd-feed-filter-chip-bar-renderer{background:${hexa(T.page, 0.92)}!important}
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
