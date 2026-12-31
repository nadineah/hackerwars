// Panda Tea House: pandas first, then bamboo, sage and warm cream.
import fs from 'node:fs';
import path from 'node:path';
import { scenePng, sprite, svgDoc } from '../art.mjs';
import { hexa } from '../color.mjs';
import { calendar } from '../kits/calendar.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { sideNavFade, twitch } from '../kits/twitch.mjs';
import { youtube, youtubeHide } from '../kits/youtube.mjs';

const INK = '#2c3a30';
const CREAM = '#faf6ea';
const PAPER = '#fffcf3';
const SAGE = '#a9c79a';
const MOSS = '#4f8a5b';
const PINE = '#4a6b4e';
const LANTERN = '#e0863a';

/** Page to ink. */
const palette = { dark: false, accent: MOSS, link: '#3f7a4f', ramp: [[0, INK], [0.35, '#4d5c50'], [0.5, '#6c7a6d'], [0.75, '#b5c5aa'], [0.87, '#d7e0c9'], [0.93, '#e7ecd9'], [0.965, '#f1f0e1'], [1, CREAM]] };
/** The same site, in the deep green of the tea house's roof (for a header). */
const roof = { accent: '#f0b869', link: '#ffe2a8', ramp: [[0, '#fffaf0'], [0.35, '#e3ecd9'], [0.5, '#c6d6bd'], [0.75, '#86a585'], [0.87, '#6d8f6f'], [0.93, '#5f8263'], [0.965, '#55775a'], [1, PINE]] };

// ---------------------------------------------------------------------------------------------- drawings
const leaf = (x, y, len, turn, fill) => `<path transform="translate(${x} ${y}) rotate(${turn})" d="M0 0Q${(len * 0.32).toFixed(1)} ${(-len * 0.16).toFixed(1)} ${len} 0Q${(len * 0.32).toFixed(1)} ${(len * 0.13).toFixed(1)} 0 0Z" fill="${fill}"/>`;
/** A twig with a fan of leaves, growing right and a little down: for corners. */
const sprig = () => svgDoc(220, 150, `<path d="M0 18Q70 22 128 58" fill="none" stroke="#5d8f5a" stroke-width="5" stroke-linecap="round"/>${leaf(40, 20, 78, 38, '#7cb274')}${leaf(72, 30, 92, 12, '#4a8d55')}${leaf(98, 42, 100, 48, '#a3cf90')}${leaf(126, 58, 88, 22, '#5d9560')}${leaf(126, 58, 76, 62, '#7cb86c')}${leaf(60, 24, 60, -18, '#a3cf90')}`);
const oneLeaf = (fill = '#7cb274') => svgDoc(40, 20, leaf(2, 10, 36, 0, fill) + `<path d="M4 10H30" stroke="#4a8d55" stroke-width="1" opacity=".5"/>`);
/** Three leaves drifting, far apart: tiled down a tall strip that slides. */
const drift = () => svgDoc(600, 700, leaf(80, 90, 34, 28, '#8fc07f') + leaf(410, 300, 28, -40, '#a9d296') + leaf(250, 560, 32, 64, '#7cb274'));
const zzz = () => svgDoc(60, 70, `<g fill="none" stroke="#6f9a6c" stroke-linecap="round" stroke-linejoin="round"><path d="M6 52H20L6 66H20" stroke-width="3.5"/><path d="M24 28H42L24 46H42" stroke-width="4"/><path d="M40 4H58L40 22H58" stroke-width="4.5"/></g>`);
/** A small paper lantern with no glow around it, for hanging inside a header where every pixel counts. */
const lamp = () => svgDoc(40, 70, `<path d="M20 0V10" stroke="#6b4a34" stroke-width="2"/><rect x="12" y="9" width="16" height="5" rx="2" fill="#6b3f2a"/><ellipse cx="20" cy="31" rx="17" ry="17" fill="#f2803d"/><ellipse cx="20" cy="31" rx="10.5" ry="17" fill="#f99a4c"/><ellipse cx="20" cy="31" rx="4" ry="17" fill="#ffc476"/><rect x="12" y="47" width="16" height="5" rx="2" fill="#6b3f2a"/><path d="M20 52V60M17 58V66M23 58V66M20 58V69" fill="none" stroke="#e5533c" stroke-width="1.6" stroke-linecap="round"/>`);
/** A stand of bamboo for the edge of a page: light enough to embed, drawn the way the homepage's is. */
function stand() {
  let out = '';
  const stalk = (x, top, w, [dark, mid, light], lean) => {
    let s = '';
    for (let y = 620, i = 0; y > top; y -= w * 4.6, i++) {
      const h = Math.min(w * 4.6, y - top);
      s += `<rect x="${x - w / 2}" y="${(y - h + 2).toFixed(0)}" width="${w}" height="${(h - 4).toFixed(0)}" rx="${(w * 0.22).toFixed(1)}" fill="${mid}"/><rect x="${(x - w * 0.34).toFixed(1)}" y="${(y - h + 6).toFixed(0)}" width="${(w * 0.2).toFixed(1)}" height="${Math.max(0, h - 12).toFixed(0)}" rx="2" fill="${light}" opacity=".7"/><rect x="${(x - w * 0.56).toFixed(1)}" y="${(y - h - 2).toFixed(0)}" width="${(w * 1.12).toFixed(1)}" height="${(w * 0.2).toFixed(1)}" rx="2" fill="${dark}" opacity=".8"/>`;
      if (i % 3 === 1) { const side = i % 2 ? 1 : -1; s += leaf(x + (side * w) / 2, y - h, w * 2.6, side > 0 ? -28 : 208, mid) + leaf(x + (side * w) / 2, y - h, w * 3, side > 0 ? 8 : 172, light) + leaf(x + (side * w) / 2, y - h, w * 2.2, side > 0 ? 40 : 140, dark); }
    }
    return `<g transform="rotate(${lean} ${x} 620)">${s}</g>`;
  };
  out += stalk(44, 60, 15, ['#5d9560', '#7cb274', '#a3cf90'], -2) + stalk(98, 150, 12, ['#5d9560', '#7cb274', '#a3cf90'], 2.5) + stalk(70, 10, 20, ['#2f6b45', '#4a8d55', '#7cb86c'], 0.6);
  return svgDoc(150, 620, out);
}

// ---------------------------------------------------------------------------------------------- shared pieces
const FONT = `"Nunito","Quicksand","Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue",sans-serif`;
const KEYFRAMES = `
@keyframes ww-sway{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes ww-breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.015,1.045)}}
@keyframes ww-zzz{0%{transform:translate(0,8px) scale(.7);opacity:0}25%{opacity:.95}100%{transform:translate(14px,-34px) scale(1.1);opacity:0}}
@keyframes ww-peek{0%,62%,100%{transform:translateY(58%)}70%,92%{transform:translateY(8%)}}
@keyframes ww-drift{from{transform:translate3d(0,-700px,0)}to{transform:translate3d(-60px,0,0)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}`;

/** The collection's colours and shapes, as the site kits ask for them. */
const T = {
  ink: INK, page: CREAM, paper: PAPER, line: '#d3dfc2', lineDeep: '#c5d4b1', hover: '#e4ecd5', active: '#d5e4c4',
  accent: MOSS, accentHover: '#5c9a68', accentDeep: '#3c6f48', accentInk: '#fffaf0', soft: '#e1ead2', softHover: '#d3e1c1', shade: '#22382a',
  chipOn: PINE, chipOnInk: '#fffaf0', scroll: '#7fae78', tooltip: PINE,
  font: FONT, r: { card: 18, chip: 16, btn: 16, thumb: 12, menu: 16 },
  progress: 'linear-gradient(90deg,#6fae6a,#a3cf90)',
  header: { palette: roof, bg: `linear-gradient(${PINE},#43624a)`, ink: '#fffaf0', edge: '#3a5540', search: PAPER, searchInk: INK, searchLine: '#dfe8cf', searchBtn: SAGE, searchBtnHover: '#bcd6ad' },
};
/** Someone who lives on the page, in front of it: never takes a click. Anchored to a part of the site that holds no video (extension.mjs says why). */
const resident = (extra) => `content:"";position:fixed;pointer-events:none;${extra}`;
/** A layer behind the page: a click there reaches the page itself anyway. */
const behind = (extra) => `content:"";position:fixed;${extra}`;

// ---------------------------------------------------------------------------------------------- YouTube, Ultra
const youtubeUltra = {
  site: 'youtube',
  intensity: 'ultra',
  title: 'Panda Tea House for YouTube · Ultra',
  description: 'YouTube moves into the bamboo grove: a tea house behind your videos, a panda asleep in the corner and another peeking in, lanterns swaying under a roof-green header, and every video a rice-paper card.',
  url: 'https://www.youtube.com/hashtag/panda',
  compatNotes: "Checked signed out on YouTube's home, search, hashtag, watch, channel, playlists and Shorts pages, with the side menu, settings menu and search suggestions open, in light and in dark mode. The pandas, lanterns and leaves never take a click, and stop moving when your device asks for reduced motion. The corner pandas step aside on watch pages. Also checked signed in on the home feed, Subscriptions, the You page and a watch page with comments, with the account, notifications and Create menus open, in light mode. YouTube's own video player is left as it is.",
  css: (x) => `
${youtube(x, T, 4, { scene: `#eef0da ${x.pic('grove')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
/* Create and the other header buttons: a darker roof-green behind the cream text, so it reads clearly */
#masthead-container #end .ytSpecButtonShapeNextTonal,#masthead-container #end .yt-spec-button-shape-next--tonal{background:${hexa('#14281c', 0.3)}!important}
#masthead-container #end .ytSpecButtonShapeNextTonal:hover,#masthead-container #end .yt-spec-button-shape-next--tonal:hover{background:${hexa('#14281c', 0.42)}!important}
#masthead-container::before,ytd-masthead::before{content:"";position:absolute;top:5px;width:26px;height:46px;background:${x.svg('lantern', lamp())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 5.5s ease-in-out infinite;pointer-events:none;z-index:1}
#masthead-container::before{left:204px}
ytd-masthead::before{left:240px;top:0;width:21px;height:37px;animation-duration:4.3s;animation-delay:-1.4s}
@media (max-width:1100px){#masthead-container::before,ytd-masthead::before{display:none}}
ytd-masthead::after{${resident(`left:-8px;top:calc(100vh - 69px);width:116px;height:69px;background:${x.svg('panda-sleep', sprite('panda', 'sleep'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-breathe 4.2s ease-in-out infinite;z-index:2030`)}}
#masthead-container #start::before{${resident(`left:82px;top:calc(100vh - 85px);width:28px;height:33px;background:${x.svg('zzz', zzz())} center/contain no-repeat;animation:ww-zzz 4.2s ease-out infinite;z-index:2030`)}}
#masthead-container #end::before{${resident(`right:34px;top:calc(100vh - 79px);width:132px;height:79px;background:${x.svg('panda-peek', sprite('panda', 'peek'))} center bottom/contain no-repeat;animation:ww-peek 16s ease-in-out infinite;z-index:2030`)}}
/* on a watch page the corner is the related-videos column (titles to read): the peeking panda stays away there */
ytd-app[is-watch-page] #masthead-container #end::before{display:none}
ytd-app::after{${behind(`left:0;right:0;top:0;height:calc(100vh + 700px);background:${x.svg('leaves', drift())} 0 0/600px 700px repeat;animation:ww-drift 38s linear infinite;z-index:-1`)}}
${youtubeHide(['ytd-masthead::after', '#masthead-container #start::before'])}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Bold
/** Made in the extension ("Bamboo Panda Nursery 2"), not from the YouTube kit: its stylesheet, with the design's own element
 *  edits baked in (panda-ear time badges, chip text, green buttons, Georgia text), lives beside this file. */
const youtubeBold = {
  id: 'panda-youtube',
  site: 'youtube',
  intensity: 'bold',
  title: 'Panda YouTube',
  description: 'A bamboo panda nursery for YouTube: warm cream pages sprinkled with tiny paw prints, a leaf-green edge under the header, every video length in a little panda-eared badge, and soft green buttons.',
  url: 'https://www.youtube.com/',
  compatNotes: "Made in the Web Whimsy extension on YouTube's home page, signed in, in light mode. YouTube's own video player is left as it is.",
  css: () => fs.readFileSync(path.join(import.meta.dirname, 'panda-youtube-bold.css'), 'utf8') + NURSERY_POLISH,
};

/** The finishing layer over the extension-made stylesheet, which holds several rounds of rules for the same parts: each part's
 *  final look, in its own colours. `L` adds three ids' weight, as the extension's element edits do, so this layer wins. */
const L = ':is(#ww-lift#ww-lift#ww-lift,*)';
const N = { ink: '#1a1a1a', face: '#fffdf8', page: '#fbf8f1', mint: '#acd99b', mintHover: '#c3e6b5', leaf: '#5aa85a', blush: '#f6a5b8', muted: '#5c5a55' };
const NURSERY_POLISH = `
/* a Short's views shading is its own square-cornered layer over the thumbnail: rounded like the thumbnail (14px here) */
html body .shortsLockupViewModelHostInlineMetadata${L}{border-radius:14px!important}
/* --- search: one cream pill, a black outline and the chips' little black foot; mint buttons inside, no outlines of their own */
html body yt-searchbox div.ytSearchboxComponentInputBox${L}{margin-left:0!important;border:2px solid ${N.ink}!important;border-radius:999px!important;background:${N.face}!important;box-shadow:0 3px 0 ${N.ink}!important;outline:none!important;transition:box-shadow .2s ease!important}
html body yt-searchbox :is(.ytSearchboxComponentInputWrapper,div.ytSearchboxComponentInputBox)${L}::after{content:none!important;display:none!important}
html body yt-searchbox .ytSearchboxComponentInputWrapper${L},html body yt-searchbox .ytSearchboxComponentInputContainer${L}{background:transparent!important;box-shadow:none!important;border:0!important}
html body yt-searchbox div.ytSearchboxComponentInputBox button.ytSpecButtonShapeNextHost${L}{border:0!important;background-color:${N.mint}!important;color:${N.ink}!important;box-shadow:none!important}
html body yt-searchbox div.ytSearchboxComponentInputBox button.ytSpecButtonShapeNextHost${L}:hover{background-color:${N.mintHover}!important}
/* the ✕: centred in the box (YouTube pins it to the top) and clear of its edge, a round mint wash on hover */
html body yt-searchbox .ytSearchboxComponentClearButtonWrapper${L}{align-self:center!important;display:flex!important;align-items:center!important;justify-content:center!important;margin:-3px 6px 0 0!important;height:auto!important}
html body yt-searchbox .ytSearchboxComponentClearButton${L}{width:32px!important;height:32px!important;padding:0!important;display:flex!important;align-items:center!important;justify-content:center!important;color:${N.ink}!important;background:transparent!important;border-radius:50%!important;transition:background-color .15s!important}
html body yt-searchbox .ytSearchboxComponentClearButton${L}:hover{background:${N.mint}80!important}
html body yt-searchbox .ytSearchboxComponentClearButton${L} :is(yt-touch-feedback-shape,.ytSpecTouchFeedbackShapeFill,.ytSpecTouchFeedbackShapeStroke){display:none!important}
/* while typing: the box gets a leaf-green ring; the buttons YouTube moves out beside it are mint pills with the same outline and foot */
html body yt-searchbox .ytSearchboxComponentInputWrapperIsFocused div.ytSearchboxComponentInputBox${L}{box-shadow:0 3px 0 ${N.ink},0 0 0 4px ${N.leaf}59!important}
html body yt-searchbox .ytSearchboxComponentActions button.ytSpecButtonShapeNextHost${L}{background-color:${N.mint}!important;color:${N.ink}!important;border:2px solid ${N.ink}!important;box-shadow:0 2px 0 ${N.ink}!important}
html body yt-searchbox .ytSearchboxComponentActions button.ytSpecButtonShapeNextHost${L} :is(svg,path){fill:${N.ink}!important;color:${N.ink}!important}
html body yt-searchbox .ytSearchboxComponentActions button.ytSpecButtonShapeNextHost${L}:hover{background-color:${N.mintHover}!important}
/* the suggestions: a cream card of their own a few pixels below, outlined like the box */
html body .ytSearchboxComponentSuggestionsContainer${L}{margin-top:8px!important;background:${N.face}!important;border:2px solid ${N.ink}!important;border-radius:18px!important;box-shadow:0 3px 0 ${N.ink},0 14px 30px rgba(26,26,26,.12)!important}
html body .ytSearchboxComponentSuggestionsContainer .ytSuggestionComponentSuggestion${L}:is(:hover,.ytSuggestionComponentHighlighted){background:${N.mint}59!important;border-radius:12px!important}

/* --- the chip row's arrows: a soft pale-green circle with a leaf-green arrow (no outline, foot or lift), and a soft glow of the page
   around it, so the chips just next to it melt away instead of running into it */
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) ytd-button-renderer${L}{background:transparent!important;box-shadow:none!important;border:0!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L}{width:40px!important;height:40px!important;min-width:0!important;padding:0!important;background:#e2f1da!important;border:0!important;border-image:none!important;border-radius:50%!important;box-shadow:none!important;outline:none!important;color:#3d7a3d!important;transform:none!important;transition:background-color .15s ease!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L}:hover{background:#cde7c1!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L} :is(svg,path){fill:#3d7a3d!important;color:#3d7a3d!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button) yt-button-shape>button${L} :is(yt-light-shape,.contribYtLightShapeHost,.ytSpecTouchFeedbackShapeFill){display:none!important}
/* behind each arrow the page itself (the chips ran on under it, their outlines showing above and below the button), and a long soft fade before it */
/* behind each arrow: a small square of page just under the button, and a long, gentle fade in front of it so the chips ease into it.
   The arrow's area is widened for the fade; clicks pass through it to the chips under the fade (the button still takes them) */
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow,#left-arrow)${L}{pointer-events:none!important;justify-content:flex-end}
html body ytd-feed-filter-chip-bar-renderer #left-arrow${L}{justify-content:flex-start}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button)${L}{pointer-events:auto!important}
html body ytd-feed-filter-chip-bar-renderer #right-arrow${L}{background:linear-gradient(to left,${N.page} 50px,${N.page}d9 70px,${N.page}a6 90px,${N.page}70 110px,${N.page}40 130px,${N.page}1a 150px,${N.page}00 170px)!important;left:auto!important;width:170px!important}
html body ytd-feed-filter-chip-bar-renderer #left-arrow${L}{background:linear-gradient(to right,${N.page} 50px,${N.page}d9 70px,${N.page}a6 90px,${N.page}70 110px,${N.page}40 130px,${N.page}1a 150px,${N.page}00 170px)!important;right:auto!important;width:170px!important}
/* ...reaching down over the chips' little black foot too (it stuck out under the fade as a dark streak) */
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow,#left-arrow)${L}{top:-4px!important;bottom:0!important;height:auto!important}
html body ytd-feed-filter-chip-bar-renderer :is(#right-arrow-button,#left-arrow-button)${L}{background:${N.page}!important}
html body ytd-feed-filter-chip-bar-renderer #right-arrow${L}::before,html body ytd-feed-filter-chip-bar-renderer #left-arrow${L}::after{background:none!important}

/* --- pointing at a video: none of the colour YouTube takes from the video; a soft mint wash, titles in ink */
/* one hover look, on the card itself: YouTube's wash (shifted up on a Mix by its stacked layers) and the card's own lifted shadow
   showed as two card edges, one under the other. A mint tint 8px around the card and one soft shadow; it stays while the preview plays */
html body yt-lockup-view-model .ytSpecTouchFeedbackShapeHoverEffect${L}{display:none!important}
html body ytd-rich-item-renderer:is(:hover,:has([style*="video-preview-anchor"]))>#content${L}{background:${N.mint}38!important;border-radius:14px!important;box-shadow:0 0 0 8px ${N.mint}38,0 14px 26px rgba(90,168,90,.22)!important}
html body yt-lockup-view-model .ytLockupMetadataViewModelTitle${L}{color:${N.ink}!important}
html body yt-lockup-view-model .ytLockupMetadataViewModelMetadata${L}{color:${N.muted}!important}
html body ytd-rich-item-renderer${L}{outline-color:transparent!important}
html body ytd-rich-item-renderer.ytd-rich-item-renderer-highlight-border${L}{outline:0 solid transparent!important;background:transparent!important}

/* --- the time on a video: a little panda face (cream, outlined in ink), with black ears that have pink insides.
   The face is its own layer (::after) so the ears (::before) can sit behind it: the badge's own background always paints
   under its layers. The badge itself only holds the words. */
html body badge-shape.ytBadgeShapeThumbnailDefault.ytBadgeShapeThumbnailBadge${L}{position:relative!important;isolation:isolate!important;overflow:visible!important;display:inline-flex!important;align-items:center!important;margin-top:8px!important;padding:1px 9px!important;min-height:18px!important;background:transparent!important;border:0!important;border-radius:10px!important;box-shadow:none!important;filter:none!important;transform:none!important}
html body :is(yt-thumbnail-badge-view-model,yt-thumbnail-overlay-badge-view-model,.ytThumbnailBottomOverlayViewModelBadgeContainer)${L}{background:transparent!important;box-shadow:none!important;filter:none!important;border:0!important}
/* while a video's preview plays over its thumbnail (YouTube names the thumbnail as the preview's anchor), the preview shows its own
   time: the thumbnail's badge (a Mix's, say) steps aside instead of doubling up over it */
html body yt-thumbnail-view-model[style*="video-preview-anchor"] :is(yt-thumbnail-overlay-badge-view-model,.ytThumbnailBottomOverlayViewModelBadgeContainer)${L}{opacity:0!important}
/* the preview's own time keeps the ears wiggling that pointing at the card started (the card is no longer pointed at by then) */
html body ytd-video-preview badge-shape.ytBadgeShapeThumbnailBadge${L}::before{animation:panda-ears 2.2s ease-in-out infinite!important}
/* the ears' wiggle, gentler: a slow sway (a little drift each way and a dip behind the face, never above where they rest, so their pink insides stay half-moons) instead of a quick hop and stretch. This @keyframes
   comes last, so it is the one the design's hover rule plays; the pace is set here for every place the ears wiggle */
@keyframes panda-ears{0%,100%{transform:translate(0,0)}25%{transform:translate(-.6px,.6px)}50%{transform:translate(0,1px)}75%{transform:translate(.6px,.6px)}}
html body badge-shape.ytBadgeShapeThumbnailBadge${L}::before{animation-duration:2.2s!important;animation-timing-function:ease-in-out!important}
@media (prefers-reduced-motion:reduce){html body ytd-video-preview badge-shape.ytBadgeShapeThumbnailBadge${L}::before{animation:none!important}}
html body badge-shape.ytBadgeShapeThumbnailDefault.ytBadgeShapeThumbnailBadge${L} *{position:relative!important;z-index:1!important;color:${N.ink}!important;-webkit-text-fill-color:${N.ink}!important;fill:${N.ink}!important;font-weight:600!important}
html body badge-shape.ytBadgeShapeThumbnailDefault.ytBadgeShapeThumbnailBadge${L}::before{content:""!important;display:block!important;position:absolute!important;top:-6px!important;left:-3px!important;right:-3px!important;bottom:auto!important;width:auto!important;height:12px!important;background:radial-gradient(circle at 6px 6px,${N.blush} 0 1.8px,${N.ink} 2.3px 5.6px,transparent 6.1px),radial-gradient(circle at calc(100% - 6px) 6px,${N.blush} 0 1.8px,${N.ink} 2.3px 5.6px,transparent 6.1px)!important;border:0!important;border-radius:0!important;box-shadow:none!important;transform-origin:50% 100%!important;opacity:1!important;visibility:visible!important;z-index:-2!important;pointer-events:none!important}
html body badge-shape.ytBadgeShapeThumbnailDefault.ytBadgeShapeThumbnailBadge${L}::after{content:""!important;display:block!important;position:absolute!important;inset:0!important;top:0!important;right:0!important;bottom:0!important;left:0!important;width:auto!important;height:auto!important;box-sizing:border-box!important;border-radius:10px!important;background:${N.face}!important;border:1.5px solid ${N.ink}!important;box-shadow:0 1px 3px rgba(0,0,0,.4)!important;filter:none!important;transform:none!important;animation:none!important;opacity:1!important;visibility:visible!important;z-index:-1!important;pointer-events:none!important}

/* --- a chip grown on hover may reach up over the header. Its row's scroller crops what leaves it (its top is the header's edge):
   room above the chips, inside the scroller, that clicks pass through (the header under it stays usable). And the chip bar sits
   just under the header (2019 to 2020) and the side menu (2021): over both only while pointed at, so the search's suggestions
   are never covered. */
html body ytd-feed-filter-chip-bar-renderer #scroll-container${L}{padding-top:26px!important;margin-top:-26px!important;pointer-events:none!important}
/* room on the left only while the row's first chip is pointed at (it can only be pointed at when the row is not scrolled):
   always there, it let scrolled-away chips show to the left of the back arrow */
html body ytd-feed-filter-chip-bar-renderer #scroll-container${L}:has(yt-chip-cloud-chip-renderer:first-of-type:hover){padding-left:60px!important;margin-left:-60px!important}
html body ytd-feed-filter-chip-bar-renderer #scroll-container${L}>*{pointer-events:auto!important}
html body ytd-feed-filter-chip-bar-renderer #chips-wrapper${L}:hover{z-index:2030!important}

/* --- chip rows elsewhere (Watch history, a channel, the related-videos row on a watch page: yt-chip-cloud-renderer): the design's dark lettering on YouTube's black chosen chip could not be read.
   Little cream pills outlined in ink with plain ink words; the chosen one mint */
html body :is(chip-bar-view-model,yt-chip-cloud-renderer) .ytChipShapeChip${L}{background:${N.face}!important;border:1.5px solid ${N.ink}!important;color:${N.ink}!important;box-shadow:0 2px 0 ${N.ink}!important}
html body :is(chip-bar-view-model,yt-chip-cloud-renderer) .ytChipShapeChip${L}:hover{background:${N.mintHover}!important}
html body :is(chip-bar-view-model,yt-chip-cloud-renderer) .ytChipShapeChip.ytChipShapeActive${L}{background:${N.mint}!important}
html body :is(chip-bar-view-model,yt-chip-cloud-renderer) .ytChipShapeChip .ytChipShapeText${L},html body :is(chip-bar-view-model,yt-chip-cloud-renderer) .ytChipShapeChip${L} *{background:none!important;-webkit-text-fill-color:${N.ink}!important;color:${N.ink}!important}
/* the Notifications panel header: YouTube paints it white, a strip across the top of the cream panel */
html body ytd-simple-menu-header-renderer${L}{background:transparent!important}
`;

// ---------------------------------------------------------------------------------------------- Twitch, Bold
const twitchBold = {
  site: 'twitch',
  intensity: 'bold',
  title: 'Panda Tea House for Twitch · Bold',
  description: 'Twitch as a tea house in the bamboo: a misty grove behind the streams, rice-paper stream cards, a roof-green top bar, and a panda keeping your channel list company while leaves drift past.',
  url: 'https://www.twitch.tv/directory/category/animals-aquariums-and-zoos',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel and search pages, in Twitch's dark and light modes. The panda, the lantern and the leaves never take a click, and stop moving when your device asks for reduced motion.",
  css: (x) => `
${twitch(x, T, 3, { scene: `#eef0da ${x.pic('grove')} center bottom/cover no-repeat fixed` })}
${KEYFRAMES}
.side-nav::after{content:"";position:absolute;left:50%;bottom:0;width:112px;height:127px;margin-left:-56px;background:${x.svg('panda-sit', sprite('panda', 'sit'))} center bottom/contain no-repeat;transform-origin:50% 100%;animation:ww-breathe 4.6s ease-in-out infinite;pointer-events:none;z-index:3}
.side-nav--collapsed::after{width:46px;height:52px;margin-left:-23px}
.side-nav .side-bar-contents{padding-bottom:130px}
${sideNavFade(CREAM)}
body::after{content:"";position:fixed;left:0;right:0;top:0;height:calc(100vh + 700px);background:${x.svg('leaves', drift())} 0 0/600px 700px repeat;animation:ww-drift 38s linear infinite;z-index:0}
#root{position:relative;z-index:1}
.top-nav__menu::after{content:"";position:absolute;left:312px;top:-2px;width:26px;height:46px;background:${x.svg('lantern', lamp())} center top/contain no-repeat;transform-origin:50% 0;animation:ww-sway 5.5s ease-in-out infinite;pointer-events:none;z-index:2}
/* from the sweep (Twitch, per website: text in the accent too pale): links, the side list's Live lines and Follow in a deeper green */
:root{--color-text-link:#2f6b3d!important;--color-text-link-visited:#2f6b3d!important;--color-text-link-hover:#24552f!important;--color-text-brand:#2f6b3d!important;--color-text-button-text:#2f6b3d!important;--color-background-button-primary-default:#3b7a49!important;--color-background-button-primary-hover:#2f6b3d!important;--color-text-button-primary:#fdf9ee!important}
/* the green top bar, signed out: Log In was cream on a pale box (1.2:1), Sign Up mid green on the lantern gold (3.7:1) */
.top-nav,.top-nav [class*="ScLayoutCssVars"]{--color-background-button-secondary-default:rgba(255,255,255,.16)!important;--color-background-button-secondary-hover:rgba(255,255,255,.26)!important;--color-text-button-secondary:#fdf9ee!important;--color-background-button-primary-default:#ffc163!important;--color-background-button-primary-hover:#f3b04f!important;--color-text-button-primary:#24442c!important}
/* the side list Hype Train icon is a little purple picture: turned toward the leaf green */
.hype-train-icon{filter:hue-rotate(-135deg) saturate(.7)}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, the panda (black and white)
/** The look of Panda YouTube on Twitch, from the Twitch kit: black and white and blocky (ink outlines with a little black foot,
 *  small corners), paw prints on a cream page, mint and leaf green as quiet accents, pink only inside the pandas' ears. */
const paws = () => svgDoc(120, 120, `<g fill="#1a1a1a" opacity=".045"><ellipse cx="30" cy="36" rx="8" ry="7"/><circle cx="20" cy="25" r="3.5"/><circle cx="28" cy="21" r="3.5"/><circle cx="37" cy="22" r="3.5"/><circle cx="42" cy="29" r="3.5"/><ellipse cx="88" cy="94" rx="8" ry="7"/><circle cx="78" cy="83" r="3.5"/><circle cx="86" cy="79" r="3.5"/><circle cx="95" cy="80" r="3.5"/><circle cx="100" cy="87" r="3.5"/></g>`);
const monoPalette = { dark: false, accent: N.ink, link: '#2f6f3a', ramp: [[0, N.ink], [0.35, '#3d3d3b'], [0.5, '#6b6a66'], [0.75, '#c9c6be'], [0.87, '#e4e1d8'], [0.93, '#efece4'], [0.965, '#f6f3eb'], [1, N.page]] };
const TW = {
  ink: N.ink, page: N.page, paper: N.face, line: N.ink, lineDeep: N.ink, hover: '#e9f4e3', active: '#d5ebca', muted: N.muted,
  accent: N.ink, accentHover: N.leaf, accentDeep: '#000', accentInk: N.face, soft: '#efece4', softHover: '#e2f1da', shade: N.ink,
  scroll: N.ink, tooltip: N.ink, tooltipInk: N.face, veil: 0, paperAlpha: 1,
  r: { card: 8, chip: 5, btn: 6, thumb: 5, menu: 8 },
  header: { palette: monoPalette, bg: N.page, ink: N.ink, edge: N.leaf, search: N.face, searchInk: N.ink, searchLine: N.ink, searchBtn: N.mint, searchBtnHover: N.mintHover },
};
const EARS = `radial-gradient(circle at 7px 7px,${N.blush} 0 1.8px,${N.ink} 2.3px 5.4px,${N.face} 5.8px 6.7px,transparent 7px),radial-gradient(circle at calc(100% - 7px) 7px,${N.blush} 0 1.8px,${N.ink} 2.3px 5.4px,${N.face} 5.8px 6.7px,transparent 7px)`;
const pandaTwitch = {
  id: 'panda-twitch',
  site: 'twitch',
  intensity: 'bold',
  palette: monoPalette,
  title: 'Panda Twitch',
  description: "Twitch in panda black and white: cream pages sprinkled with tiny paw prints, blocky cards and buttons outlined in ink, a leaf-green line under the top bar, mint to the touch, and little panda ears on every stream's viewer count.",
  url: 'https://www.twitch.tv/directory/category/animals-aquariums-and-zoos',
  compatNotes: "Checked signed out on Twitch's home, browse, category, channel and search pages, in light mode. Nothing takes a click away from the page; the ears' sway stops when your device asks for reduced motion. Twitch's own video player is left as it is.",
  css: (x) => `
${twitch(x, TW, 3, { scene: `${N.page} ${x.svg('paws', paws())} 0 0/120px 120px repeat` })}
@keyframes ww-ears{0%,100%{transform:translate(0,0)}25%{transform:translate(-.6px,.6px)}50%{transform:translate(0,1px)}75%{transform:translate(.6px,.6px)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important}}
/* flat and blocky: no blur, no soft shadows; ink outlines and a little black foot */
.side-nav{backdrop-filter:none!important;background:${N.page}!important;border-right:2px solid ${N.ink}!important}
.top-nav__menu{box-shadow:0 3px 0 ${N.leaf}!important}
.tw-tower article,.tw-tower .game-card,.preview-card-carousel__body article,#directory-rectangle{border:2px solid ${N.ink}!important;box-shadow:0 3px 0 ${N.ink}!important}
/* the side list Hype Train icon is a little purple picture: plain ink, in panda black and white */
.hype-train-icon{filter:grayscale(1) brightness(.35)}
.tw-tower article:hover,.tw-tower .game-card:hover{transform:translateY(-2px);border-color:${N.ink}!important;background:#f1f8ec!important;box-shadow:0 5px 0 ${N.ink}!important}
.directory-header__filters{border:2px solid ${N.ink}!important;box-shadow:0 3px 0 ${N.ink}}
/* a channel's info runs edge to edge under its banner: one ink line on top, no box (a box was cut by the side menu and stopped short on the right) */
.channel-info-content{border-top:2px solid ${N.ink}}
/* pop-ups (menus, the side list's hover card): outlined in ink with the foot, like the cards */
/* only real pop-up boxes (Twitch's balloons), never a dialog's first child: for the Log In window that is its full-screen backdrop */
.tw-balloon>div,.tw-dialog-layer [role="dialog"]>div,[class*="Attached"][role="dialog"]>div,.search-tray{border:2px solid ${N.ink};box-shadow:0 3px 0 ${N.ink}!important;background-color:${N.face}!important}
/* category cards in a row are one height: a card with no tags keeps the room its tag row would take (outlined, the ragged row showed) */
.tw-tower .game-card:not(:has(.tw-tag)){padding-bottom:33px!important}
/* ...and its tags stay on one line (a second line of tags made that card taller than its row) */
.tw-tower :is(.game-card,article) div:has(>div>.tw-tag){display:block;white-space:nowrap;overflow:hidden;max-width:100%}
/* a pop-up inside a pop-up (tag suggestions: a balloon in a dialog) keeps only the outer outline: no box in a box */
[role="dialog"]>.tw-balloon>div,[role="dialog"]>div>[role="listbox"]{border:0!important;box-shadow:none!important}
/* (the kit colours the page's scrollbar, which in Chrome brings back old scrollbars with arrows inside menus: off here) */
html{scrollbar-color:auto!important}
/* the page's own search boxes and menus: outlined in ink like the rest */
.twilight-main :is(.tw-input,.tw-select,[class*="ScInputBase"],.tw-select-button){box-shadow:inset 0 0 0 1.5px ${N.ink}!important;background-color:${N.face}!important}
.tw-image-avatar,.tw-avatar{box-shadow:0 0 0 2px ${N.ink}!important}
/* tags: little white blocks outlined in ink, mint to the touch */
.tw-tag{background:${N.face}!important;color:${N.ink}!important;box-shadow:inset 0 0 0 1.5px ${N.ink}!important}
a.tw-tag:hover,button.tw-tag:hover{background:${N.mint}!important}
/* search: a white block outlined in ink with the black foot, a mint button */
.top-nav .tw-combo-input input,.top-nav .tw-input{box-shadow:inset 0 0 0 2px ${N.ink},0 3px 0 ${N.ink}!important}
.top-nav .tw-input:focus{box-shadow:inset 0 0 0 2px ${N.ink},0 3px 0 ${N.ink},0 0 0 4px ${N.leaf}59!important}
.top-nav .tw-combo-input__button-icon{box-shadow:inset 0 0 0 2px ${N.ink},0 3px 0 ${N.ink}}
/* the viewer count on a stream: a little panda face (white, outlined in ink) with ears behind it, pink inside */
.tw-media-card-stat{position:relative!important;isolation:isolate;overflow:visible!important;background:transparent!important;color:${N.ink}!important;font-weight:700;padding:0 7px!important;border-radius:5px!important}
.tw-media-card-stat::before{content:"";position:absolute;top:-6px;left:-4px;right:-4px;height:14px;background:${EARS};z-index:-2;pointer-events:none}
.tw-media-card-stat::after{content:"";position:absolute;inset:0;box-sizing:border-box;border-radius:5px;background:${N.face};border:1.5px solid ${N.ink};z-index:-1;pointer-events:none}
article:hover .tw-media-card-stat::before{animation:ww-ears 2.2s ease-in-out infinite}
/* LIVE: a black block with cream letters and a small pink dot, not a red flag */
.tw-channel-status-text-indicator{background:${N.ink}!important;color:${N.face}!important;border-radius:4px!important;box-shadow:0 0 0 1.5px ${N.face};white-space:nowrap}
:is(.tw-avatar,[class*="vatar"]) .tw-channel-status-text-indicator::before,:is(.tw-avatar,[class*="vatar"])~* .tw-channel-status-text-indicator::before{display:none}
.tw-channel-status-text-indicator::before{content:"";display:inline-block;width:6px;height:6px;margin-right:5px;border-radius:50%;background:${N.blush};vertical-align:1px;pointer-events:none}
/* Log In and the other quiet buttons: outlined like everything else */
.top-nav [data-a-target="login-button"]{box-shadow:inset 0 0 0 2px ${N.ink}!important;background:${N.face}!important}
.top-nav [data-a-target="login-button"]:hover{background:${N.mint}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Subtle
const calendarSubtle = {
  site: 'calendar',
  intensity: 'subtle',
  title: 'Panda Tea House for Google Calendar · Subtle',
  description: 'A calmer calendar: warm cream instead of white, sage and bamboo green for today and for what you can press, soft rounded events, and a single sprig of bamboo in the corner of the page.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: "Checked signed in on the month, week, day and year views, the view and Create menus and the event editor, with Calendar's dark mode on (its light mode uses the same colours but was not looked at). Colours and shapes only: nothing is moved, hidden or animated. Your own event colours are kept.",
  css: (x) => `
${calendar(x, T, 1)}
header#gb{border-bottom:1.5px solid ${T.line}}
header#gb::after{content:"";position:fixed;left:630px;top:8px;width:66px;height:45px;background:${x.svg('sprig', sprig())} center/contain no-repeat;opacity:.85;pointer-events:none}
/* Tasks (its header's menu button becomes "Tasks Sidebar"): Tasks' own list sits under the middle, so the sprig goes left, by the wordmark */
header#gb:has([aria-label="Tasks Sidebar"])::after{left:214px}
/* while searching, the open search box runs right under the sprig: it steps out (Google's input gains aria-autocomplete only when open) */
header#gb:has(input[aria-label="Search"][aria-autocomplete])::after{display:none}
/* Search for people: softly rounded like the rest (it was a flat, nearly square block) */
[jsname="TZVvfc"] [role="search"] :is([jsname="KBzNL"],[jsname="vhZMvf"]){border-radius:10px!important}
@media (max-width:1100px){header#gb::after{display:none}}
body:has(input[aria-label="Title"]) header#gb::after{display:none}
[role="columnheader"]{letter-spacing:.06em}
`,
};

// ---------------------------------------------------------------------------------------------- Pinterest, Themed
const pinterestThemed = {
  site: 'pinterest',
  intensity: 'themed',
  title: 'Panda Tea House for Pinterest · Themed',
  description: 'Pinterest with the tea house’s calm: warm cream pages, sage side rail, every pin on a rice-paper mount, bamboo growing quietly up the edge of the page, and one small panda keeping watch from the corner.',
  url: 'https://www.pinterest.com/search/pins/?q=bamboo%20forest%20aesthetic',
  compatNotes: "Checked signed in on Pinterest's home feed, search results and a pin's own page, in Pinterest's light mode. The panda and the bamboo never take a click; nothing is animated.",
  css: (x) => `
${pinterest(x, { ...T, sideBg: '#e9efdc' }, 2, { pageBg: `${x.svg('stand', stand())} right -18px bottom -40px/170px auto no-repeat fixed,linear-gradient(${CREAM},#f3f2e0) fixed` })}
[data-test-id="header-background"]::after{content:"";position:absolute;right:0;bottom:-58px;width:118px;height:80px;background:${x.svg('sprig', sprig())} right top/contain no-repeat;transform:scaleX(-1);pointer-events:none;opacity:.9}
#VerticalNavContent::after{content:"";position:absolute;left:50%;bottom:64px;width:60px;height:36px;margin-left:-30px;background:${x.svg('panda-peek', sprite('panda', 'peek'))} center bottom/contain no-repeat;pointer-events:none}
[data-test-id="pin"]{box-shadow:0 2px 0 ${T.lineDeep}}
[data-test-id="one-bar-pill"]>div{box-shadow:inset 0 0 0 1.5px ${hexa(INK, 0.08)}}
`,
};

export default {
  slug: 'panda-tea-house',
  name: 'Panda Tea House',
  tags: ['panda', 'bamboo', 'cozy', 'green', 'cute'],
  palette,
  pictures: {
    /** The tea house in its grove, under morning mist so a page stays readable on it. */
    grove: (sharp) => scenePng(sharp, 'panda', { width: 1920, wash: { color: CREAM, stops: [[0, 0.7], [0.45, 0.48], [1, 0.16]] } }),
  },
  drawings: { sprig, oneLeaf, stand, zzz, drift, lamp },
  themes: [calendarSubtle, pinterestThemed, youtubeBold, twitchBold, pandaTwitch, youtubeUltra],
};
