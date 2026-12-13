// Colour Safe: for colour-blindness (red-green above all). Colours that carry meaning are moved to blue and orange,
// which nearly everyone tells apart (the Okabe–Ito set), and meaning is never carried by colour alone: links in writing
// are underlined, what is selected is marked by shape and weight as well, and the keyboard ring is thick.
// Intensity here means strength: Subtle a gentle step, Bold the clearest. (No Ultra.)
import { access } from '../access.mjs';
import { recolorPalette, tokens } from '../palette.mjs';
import { roblox } from '../kits/roblox.mjs';
import { twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const BLUE = '#0a5fa3';
const ORANGE = '#b34a00'; // (Okabe–Ito vermillion, deepened so white words on it read at 5:1)
const SAFE = { page: '#f7f8fa', ink: '#14181f', accent: BLUE, link: BLUE };
const palette = recolorPalette(SAFE, false);
const T = { ...tokens(SAFE, false), chipOn: '#14181f', chipOnInk: '#ffffff', r: { card: 12, chip: 10, btn: 18, thumb: 12, menu: 12 }, header: { palette, bg: '#ffffff', ink: SAFE.ink, edge: '#c9ced8', search: '#ffffff', searchInk: SAFE.ink, searchLine: '#8a93a3', searchBtn: '#eef1f6', searchBtnHover: '#e2e7ef', logoFilter: 'none' } };
const RING = { focus: '#14181f', halo: '#f0b400', link: BLUE, underline: true };

/** "Live" and other red signals: orange-vermillion with a white edge, never colour alone (the word stays). */
const live = (sel) => `${sel}{background:${ORANGE}!important;color:#ffffff!important;box-shadow:0 0 0 1.5px #ffffff}`;

// ---------------------------------------------------------------------------------------------- Twitch, Subtle
const twitchSubtle = {
  site: 'twitch',
  intensity: 'subtle',
  title: 'Colour Safe for Twitch · Subtle',
  description: 'Twitch for colour-blind eyes: purple and red signals moved to blue and orange, which nearly everyone can tell apart, "live" marked in deep orange with its word kept, links in chat and panels underlined, and a thick ring around whatever your keyboard is on.',
  url: 'https://www.twitch.tv/directory/category/art',
  palette,
  compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). Colours and underlines only: nothing is moved, hidden or animated. Streams and pictures keep their own colours.",
  tags: ['accessibility', 'colour-blind', 'readability', 'high-contrast'],
  css: (x) => `
${twitch(x, T, 1)}
${access('twitch', { ...RING, zoom: 1 })}
${live('.tw-channel-status-text-indicator,[class*="LiveIndicator"],.tw-media-card-stat--live')}
.tw-channel-status-indicator{background:${ORANGE}!important;box-shadow:0 0 0 1.5px #ffffff}
:root{--color-text-error:${ORANGE}!important;--color-text-success:${BLUE}!important;--color-fill-success:${BLUE}!important;--color-fill-error:${ORANGE}!important;--color-text-live:${ORANGE}!important;--color-fill-live:${ORANGE}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Themed
const robloxThemed = {
  site: 'roblox',
  intensity: 'themed',
  title: 'Colour Safe for Roblox · Themed',
  description: 'Roblox for colour-blind eyes: signals in blue and orange instead of red and green, every button outlined, the selected tab and filter marked by weight and a bar as well as colour, links in descriptions underlined, everything about 10% larger, and a thick ring around whatever your keyboard is on.',
  url: 'https://www.roblox.com/charts',
  palette,
  compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). Game pictures keep their own colours. Nothing is hidden or moved; the page is simply larger, like browser zoom, while menus keep their usual size.",
  tags: ['accessibility', 'colour-blind', 'readability', 'large-text'],
  css: (x) => `
${roblox(x, T, 2)}
${access('roblox', { ...RING, zoom: 1.1 })}
.rbx-body .text-error,.rbx-body .text-danger,.rbx-body .text-alert{color:${ORANGE}!important}
.rbx-body .text-success,.rbx-body .text-secondary-success{color:${BLUE}!important}
.rbx-body .btn-primary-md,.rbx-body .btn-primary-sm,.rbx-body .btn-primary-xs{box-shadow:inset 0 0 0 2px #14181f!important}
.rbx-body .btn-secondary-md,.rbx-body .btn-secondary-sm,.rbx-body .btn-secondary-xs,.rbx-body .btn-control-md{border:1.5px solid #4a5363!important}
.rbx-body .rbx-tab.active .rbx-tab-heading,.rbx-body .btn-primary-md.filter-select{font-weight:800!important}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Bold
const youtubeBold = {
  site: 'youtube',
  intensity: 'bold',
  title: 'Colour Safe for YouTube · Bold',
  description: 'YouTube at its clearest for colour-blind eyes: red moved to blue, "live" in deep orange with its word kept, the bar of how much you have watched in blue, a tick on the selected filter, every button outlined, links in descriptions and comments underlined, everything about 15% larger, and a thick ring around whatever your keyboard is on.',
  url: 'https://www.youtube.com/results?search_query=nature+documentary',
  palette,
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). YouTube's own video player is left as it is. Nothing is hidden or moved; the page is simply larger, like browser zoom, while menus keep their usual size.",
  tags: ['accessibility', 'colour-blind', 'readability', 'large-text'],
  css: (x) => `
${youtube(x, T, 2)}
${access('youtube', { ...RING, zoom: 1.15 })}
${live('[class*="thumbnail-live"],[class*="ThumbnailLive"],.badge-style-type-live-now-alternate,ytd-badge-supported-renderer .badge-style-type-live-now')}
ytd-thumbnail-overlay-resume-playback-renderer #progress,[class*="WatchedProgressBarSegment"]{background:${BLUE}!important}
.ytChipShapeActive::before{content:"✓ ";font-weight:800}
.ytChipShapeChip:not(.ytChipShapeActive){box-shadow:inset 0 0 0 1px #4a5363}
.yt-spec-button-shape-next--tonal,.ytSpecButtonShapeNextTonal{box-shadow:inset 0 0 0 1.5px #4a5363!important}
ytd-guide-entry-renderer[active] .title,ytd-guide-entry-renderer[active] yt-formatted-string{font-weight:800!important}
`,
};

export default {
  slug: 'colour-safe',
  name: 'Colour Safe',
  tags: ['accessibility', 'colour-blind', 'readability', 'high-contrast'],
  palette,
  themes: [twitchSubtle, robloxThemed, youtubeBold],
};
