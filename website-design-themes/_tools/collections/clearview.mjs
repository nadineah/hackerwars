// Clear View: high contrast for low vision. Black on white (or white on black), strong outlines, a deep blue (or bright
// yellow) for what you can press, bigger everything, and a focus ring you cannot miss. No pictures, nothing moving.
// Intensity here means strength: Subtle a gentle step up, Bold the largest and starkest. (No Ultra: Bold is enough.)
import { access } from '../access.mjs';
import { calendar } from '../kits/calendar.mjs';
import { spotify } from '../kits/spotify.mjs';
import { youtube } from '../kits/youtube.mjs';

const BLUE = '#0b3fa8';
const palette = { dark: false, accent: BLUE, link: BLUE, ramp: [[0, '#000000'], [0.35, '#262626'], [0.5, '#3d3d3d'], [0.75, '#5c5c5c'], [0.87, '#767676'], [0.9, '#d0d0d0'], [0.93, '#ececec'], [0.965, '#f5f5f5'], [1, '#ffffff']] };
const night = { dark: true, accent: '#ffd400', link: '#ffe14d', ramp: [[0, '#ffffff'], [0.25, '#f5f5f5'], [0.45, '#e0e0e0'], [0.75, '#9a9a9a'], [0.87, '#3a3a3a'], [0.93, '#222222'], [0.965, '#161616'], [0.985, '#0b0b0b'], [1, '#000000']] };
const R = { card: 12, chip: 10, btn: 10, thumb: 10, menu: 10 };
const T = {
  ink: '#000000', page: '#ffffff', paper: '#ffffff', line: '#767676', lineDeep: '#595959', hover: '#e8eefb', active: '#d6e2fb', muted: '#262626',
  accent: BLUE, accentHover: '#0a3690', accentDeep: '#072a70', accentInk: '#ffffff', soft: '#f2f2f2', softHover: '#e3e3e3', shade: '#000000', link: BLUE,
  chipOn: '#000000', chipOnInk: '#ffffff', scroll: '#595959', tooltip: '#000000', tooltipInk: '#ffffff', r: R, progress: BLUE,
  header: { palette, bg: '#ffffff', ink: '#000000', edge: '#000000', search: '#ffffff', searchInk: '#000000', searchLine: '#595959', searchBtn: '#f2f2f2', searchBtnHover: '#e3e3e3', logoFilter: 'none' },
};
const N = {
  ink: '#ffffff', page: '#000000', paper: '#0f0f0f', line: '#9a9a9a', lineDeep: '#000000', hover: '#262626', active: '#333333',
  accent: '#ffd400', accentHover: '#ffe14d', accentDeep: '#e6bf00', accentInk: '#000000', soft: '#1a1a1a', softHover: '#262626', shade: '#000000',
  scroll: '#bfbfbf', tooltip: '#ffd400', tooltipInk: '#000000', menu: '#141414', r: R, progress: '#ffd400', mainGlow: 'none', header: { bg: '#000000' },
};
const ON_LIGHT = { focus: '#000000', halo: '#ffd400', link: BLUE, underline: true };
const ON_DARK = { focus: '#ffd400', halo: '#000000', link: '#ffe14d', underline: true };
const CALM = '*,*::before,*::after';

// ---------------------------------------------------------------------------------------------- YouTube, Subtle
const youtubeSubtle = {
  site: 'youtube',
  intensity: 'subtle',
  title: 'Clear View for YouTube · Subtle',
  description: 'YouTube a step clearer: everything about 10% larger, pure black words on white with no pale grey text, outlined buttons and boxes, links in descriptions and comments underlined, and a thick black-and-yellow ring around whatever your keyboard is on.',
  url: 'https://www.youtube.com/results?search_query=easy+recipes',
  compatNotes: 'Checked signed out on YouTube search, channel, home and watch pages, and signed in with the account menu open. Text was measured for contrast before and after: every measured piece of text reached WCAG AAA (7:1). Nothing is hidden or moved; the page is simply larger, like browser zoom, so wide pages show fewer columns, while menus keep their usual size. YouTube’s own video player is left as it is.',
  tags: ['accessibility', 'high-contrast', 'large-text', 'low-vision', 'readability'],
  css: (x) => `
${youtube(x, T, 1)}
${access('youtube', { ...ON_LIGHT, zoom: 1.1 })}
ytd-thumbnail a.ytd-thumbnail,yt-thumbnail-view-model{box-shadow:0 0 0 1px #767676}
yt-chip-cloud-chip-renderer,ytd-button-renderer button,yt-button-shape button{box-shadow:inset 0 0 0 1.5px #595959!important}
`,
};

// ---------------------------------------------------------------------------------------------- Google Calendar, Themed
const calendarThemed = {
  site: 'calendar',
  intensity: 'themed',
  title: 'Clear View for Google Calendar · Themed',
  description: 'Your calendar, easy to see: everything about 20% larger, black words on white, firm black lines between days, today in deep blue, every button outlined, and a thick black-and-yellow ring around whatever your keyboard is on. Your own event colours are kept.',
  url: 'https://calendar.google.com/calendar/u/0/r/month',
  compatNotes: 'Checked signed in on the month view with its view and Create menus, in Calendar’s dark mode (the theme always shows light). Text was measured for contrast before and after: every measured piece of text reached WCAG AAA (7:1), with all-day event colours deepened so white words on them stay readable. Nothing is hidden or moved; the calendar is simply larger, like browser zoom, while menus keep their usual size.',
  tags: ['accessibility', 'high-contrast', 'large-text', 'low-vision', 'planner'],
  css: (x) => `
${calendar(x, T, 1)}
${access('calendar', { ...ON_LIGHT, zoom: 1.2 })}
[role="main"] [role="gridcell"],[role="main"] [role="columnheader"]{border-color:#767676!important}
[role="main"] [role="row"]{border-color:#767676!important}
header#gb{border-bottom:2px solid #000000!important}
[data-eventchip] [style*="background"]{background-image:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,.42))!important}
[role="button"][aria-label],button{box-shadow:none}
`,
};

// ---------------------------------------------------------------------------------------------- Spotify, Bold
const spotifyBold = {
  site: 'spotify',
  intensity: 'bold',
  title: 'Clear View for Spotify · Bold',
  description: 'Spotify at its clearest, in white on true black: everything about 30% larger, no dim grey words, bright yellow for play and for what you can press, solid outlines around panels and cards, no spinning or pulsing animations, and a thick yellow ring around whatever your keyboard is on.',
  url: 'https://open.spotify.com/',
  palette: night,
  compatNotes: 'Checked signed in on a playlist with the account menu, the playback bar and the now-playing panel, and signed out on home, search, an album and a playlist with its right-click menu. Text was measured for contrast before and after. Nothing is hidden or moved; the page is simply larger, like browser zoom, so the side panels take a narrower share in a small window.',
  tags: ['accessibility', 'high-contrast', 'large-text', 'low-vision', 'dark'],
  css: (x) => `
${spotify(x, N, 1)}
${access('spotify', { ...ON_DARK, zoom: 1.3, calm: true })}
/* panel edges as a border: an inset shadow or an outline was painted over by what the panels hold (the home band, the library list), so the edges showed only in places */
#main-view,#Desktop_LeftSidebar_Id>nav>div,#Desktop_PanelContainer_Id{box-shadow:none!important;border:2px solid #9a9a9a!important;border-radius:12px!important;box-sizing:border-box}
/* (the kit names the library panel #Desktop_LeftSidebar_Id>div, which is the resize bar beside it: the library box is nav>div) */
#Desktop_LeftSidebar_Id>.LayoutResizer__resize-bar{box-shadow:none!important;border:0!important;background:transparent!important}
/* the Getting started cards fade from a bright green (or another bright colour) at the top: white words on it were about 3:1. The card keeps its deep colour only */
#main-view [style*="--onboarding-card-color-light"]{display:none!important}
/* the sign-up bar for visitors fades from magenta to light blue under white words (about 2.9:1 at its blue end): flat black with an edge */
[data-testid="signup-bar"]{background-image:none!important;background-color:#000000!important;box-shadow:inset 0 0 0 2px #9a9a9a!important}
/* a playlist or album header sets its words straight on the cover picture (white on a pale photo was under 3:1): a dark veil under them */
[data-testid="entity-header"]{background-image:linear-gradient(transparent 20%,rgba(0,0,0,.55) 55%,rgba(0,0,0,.8))!important}
/* cards in a sideways row: the row clips what pokes out, so the focus ring sat outside and showed only along one side. Drawn inside the card */
[data-carousel-gridlist-item]:focus-visible,[data-encore-id="card"]:focus-visible{outline-offset:-3px!important;box-shadow:inset 0 0 0 7px #000000!important}
[data-testid="card-image"],[data-testid="tracklist-row"] img{box-shadow:0 0 0 1px #9a9a9a!important}
[data-testid="tracklist-row"]:hover,[data-testid="tracklist-row"][aria-selected="true"]{background:#262626!important;box-shadow:inset 0 0 0 1.5px #ffd400}
[data-testid="playback-progressbar"] [data-testid="progress-bar"]{--fg-color:#ffd400!important;--bg-color:#5c5c5c!important}
[class*="encore-internal-color-text-subdued"],[class*="encore-internal-color-text-subdued"] a{color:#e6e6e6!important}
[class*="encore-internal-color-text-base"]{color:#ffffff!important}
`,
};

export default {
  slug: 'clear-view',
  name: 'Clear View',
  tags: ['accessibility', 'high-contrast', 'large-text', 'low-vision', 'readability'],
  palette,
  themes: [youtubeSubtle, calendarThemed, spotifyBold],
};
void CALM;
