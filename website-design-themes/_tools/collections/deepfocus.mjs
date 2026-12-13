// Deep Focus: YouTube without the pull. The page stops reaching for your attention: no Shorts, no ad slots, no
// notification counts, and feeds that END instead of scrolling forever (YouTube loads more only when its "load more"
// marker comes into view; with the marker hidden, nothing more is loaded). Calm, quiet colours. Video ads inside the
// player are YouTube's own and stay; this is never described as an ad blocker.
// Intensity here means strength: Subtle trims, Themed slows the page to one thing at a time, Bold keeps only what you came for.
import { recolorPalette, tokens } from '../palette.mjs';
import { youtube } from '../kits/youtube.mjs';

const CALM = { page: '#f4f3ef', ink: '#23252a', accent: '#4f6b7a', link: '#3f5d6d' };
const palette = recolorPalette(CALM, false);
const T = { ...tokens(CALM, false), chipOn: '#23252a', chipOnInk: '#f4f3ef', r: { card: 14, chip: 10, btn: 18, thumb: 12, menu: 12 }, header: { palette, bg: '#f4f3ef', ink: CALM.ink, edge: '#dcdad2', search: '#ffffff', searchInk: CALM.ink, searchLine: '#c9c6bc', searchBtn: '#ebe9e3', searchBtnHover: '#e2e0d8' } };

const FEED = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer';
const RELATED = 'ytd-watch-next-secondary-results-renderer #items';
/** Each suggestion next to a video, wherever YouTube nests them this month (straight in #items, or in a section's #contents). */
const SUGGESTION = (n) => `ytd-watch-next-secondary-results-renderer #items>:is(ytd-compact-video-renderer,yt-lockup-view-model,ytd-compact-radio-renderer,ytd-compact-playlist-renderer):nth-child(n+${n}),ytd-watch-next-secondary-results-renderer #contents>:nth-child(n+${n})`;

/** What every level takes away. */
const TRIM = `
ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-banner-promo-renderer,#masthead-ad,ytd-promoted-sparkles-web-renderer,ytd-display-ad-renderer,#player-ads,ytd-merch-shelf-renderer,ytd-statement-banner-renderer,ytd-companion-slot-renderer,ytd-action-companion-ad-renderer,ytd-rich-item-renderer:has(ytd-ad-slot-renderer),ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]{display:none!important}
ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),grid-shelf-view-model:has(ytm-shorts-lockup-view-model),ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model),ytd-video-renderer:has(a[href^="/shorts/"]),yt-chip-cloud-chip-renderer:has([title="Shorts"]){display:none!important}
ytd-guide-entry-renderer:has(a[title="Shorts"]),ytd-mini-guide-entry-renderer[aria-label="Shorts"],ytd-mini-guide-entry-renderer:has(a[title="Shorts"]){display:none!important}
.yt-spec-icon-badge-shape__badge,ytd-notification-topbar-button-renderer .yt-spec-icon-badge-shape__badge,#notification-count{display:none!important}
${FEED} ytd-continuation-item-renderer,${RELATED} ytd-continuation-item-renderer,ytd-search ytd-continuation-item-renderer{display:none!important}
`;

/** A quiet line where a feed now ends. */
const endNote = (sel, words) => `${sel}::after{content:"${words}";display:block;margin:36px auto 60px;max-width:520px;text-align:center;font:500 15px/1.6 Roboto,Arial,sans-serif;color:#6b6d72;letter-spacing:.01em}`;

// ---------------------------------------------------------------------------------------------- YouTube, Subtle
const youtubeSubtle = {
  site: 'youtube',
  intensity: 'subtle',
  title: 'Deep Focus for YouTube · Subtle',
  description: 'YouTube with less pull: no Shorts, no notification counts, quiet colours, and a home feed that ends after a couple of screens instead of scrolling forever. Next to a video, only the first five suggestions stay.',
  url: 'https://www.youtube.com/results?search_query=study+with+me',
  palette,
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). Shorts, promoted slots on the page and notification counts are hidden; feeds stop where they are instead of loading more. YouTube's own video player, and anything YouTube plays inside it, is left as it is.",
  tags: ['focus', 'productivity', 'calm', 'no-shorts'],
  css: (x) => `
${youtube(x, T, 1)}
${TRIM}
${FEED} #contents>ytd-rich-item-renderer:nth-child(n+17){display:none!important}
${SUGGESTION(7)}{display:none!important}
${endNote(`${FEED} #contents`, "That's the end of your feed. Search for what you came for.")}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Themed
const youtubeThemed = {
  site: 'youtube',
  intensity: 'themed',
  title: 'Deep Focus for YouTube · Themed',
  description: 'YouTube one thing at a time: the home feed becomes a single calm column, one video per row with room around it, and it ends after eight. No Shorts, no notification counts, quiet colours, and next to a video only the first three suggestions.',
  url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  palette,
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). Shorts, promoted slots on the page and notification counts are hidden; feeds stop where they are instead of loading more. YouTube's own video player, and anything YouTube plays inside it, is left as it is.",
  tags: ['focus', 'productivity', 'calm', 'no-shorts', 'minimal'],
  css: (x) => `
${youtube(x, T, 1)}
${TRIM}
${FEED}{--ytd-rich-grid-items-per-row:1!important;--ytd-rich-grid-posts-per-row:1!important;max-width:680px!important;margin:0 auto!important}
${FEED} #contents{display:block!important}
${FEED} #contents>ytd-rich-item-renderer{width:100%!important;max-width:680px!important;margin:0 0 44px!important}
${FEED} #contents>ytd-rich-item-renderer:nth-child(n+9),${FEED} #contents>ytd-rich-section-renderer{display:none!important}
${FEED} #header,ytd-browse[page-subtype="home"] #chips-wrapper{display:none!important}
${SUGGESTION(5)}{display:none!important}
${RELATED}::before{content:"Up next";display:block;margin:0 0 10px;font:600 14px/1.4 Roboto,Arial,sans-serif;color:#6b6d72;letter-spacing:.04em;text-transform:uppercase}
ytd-watch-next-secondary-results-renderer yt-chip-cloud-renderer{display:none!important}
${endNote(`${FEED} #contents`, "That's all for now. Search for something, or take a breath.")}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Bold
const youtubeBold = {
  site: 'youtube',
  intensity: 'bold',
  title: 'Deep Focus for YouTube · Bold',
  description: 'YouTube only for what you came for: no home feed at all, just a quiet prompt to search; a watch page with only the video and its description (no suggestions, no comments); plain search results that end after ten; no Shorts or notification counts; and a side menu with only Home, Subscriptions and History.',
  url: 'https://www.youtube.com/',
  palette,
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The home feed, suggestions, comments, Shorts, promoted slots on the page and notification counts are hidden; search results stop after ten. Subscriptions and History still work from the side menu. YouTube's own video player, and anything YouTube plays inside it, is left as it is.",
  tags: ['focus', 'productivity', 'minimal', 'no-shorts', 'no-feed'],
  css: (x) => `
${youtube(x, T, 1)}
${TRIM}
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer #contents,ytd-browse[page-subtype="home"] #chips-wrapper,ytd-browse[page-subtype="home"] ytd-rich-grid-renderer #header{display:none!important}
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer::before{content:"What did you come here to watch?";display:block;margin:22vh auto 8px;text-align:center;font:400 30px/1.3 Roboto,Arial,sans-serif;color:#3b3d42;letter-spacing:-.01em}
ytd-browse[page-subtype="home"] ytd-rich-grid-renderer::after{content:"Search above, or open Subscriptions for the channels you chose.";display:block;text-align:center;font:400 15px/1.6 Roboto,Arial,sans-serif;color:#6b6d72}
ytd-watch-flexy #secondary,ytd-watch-flexy ytd-comments,ytd-watch-flexy #related{display:none!important}
ytd-watch-flexy:not([theater]):not([fullscreen]) #primary{max-width:1040px!important;margin:0 auto!important}
ytd-search ytd-shelf-renderer,ytd-search ytd-horizontal-card-list-renderer,ytd-search ytd-universal-watch-card-renderer,ytd-search ytd-reel-shelf-renderer{display:none!important}
ytd-search ytd-item-section-renderer #contents>ytd-video-renderer:nth-of-type(n+11){display:none!important}
${endNote('ytd-search ytd-section-list-renderer>#contents', 'Those are the first ten. Search again to narrow it down.')}
ytd-guide-section-renderer:not(:first-child),ytd-guide-entry-renderer:has(a[href^="/feed/you"]),ytd-guide-signin-promo-renderer,#footer.ytd-guide-renderer{display:none!important}
ytd-mini-guide-entry-renderer:has(a[href^="/feed/you"]){display:none!important}
`,
};

export default {
  slug: 'deep-focus',
  name: 'Deep Focus',
  tags: ['focus', 'productivity', 'calm', 'minimal'],
  palette,
  themes: [youtubeSubtle, youtubeThemed, youtubeBold],
};
