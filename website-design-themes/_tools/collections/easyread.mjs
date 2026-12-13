// Easy Read: calm and spacious, for dyslexia, tired eyes and busy minds. Warm cream instead of glaring white, soft black
// words, a plain wide typeface, roomier spacing between letters, words and lines, larger everything, links underlined,
// and nothing moving. Intensity here means strength: Subtle a gentle step, Bold the roomiest. (No Ultra.)
import { access } from '../access.mjs';
import { pinterest } from '../kits/pinterest.mjs';
import { roblox } from '../kits/roblox.mjs';
import { twitch } from '../kits/twitch.mjs';

const INK = '#1e2430';
const PAGE = '#fbf6ea';
const PAPER = '#fffdf7';
const BLUE = '#1d5a85';
const palette = { dark: false, accent: BLUE, link: BLUE, ramp: [[0, INK], [0.35, '#353b48'], [0.5, '#4a505c'], [0.75, '#9c937e'], [0.87, '#d3c9b2'], [0.93, '#ebe4d2'], [0.965, '#f4eee0'], [1, PAGE]] };
const FONT = `"Atkinson Hyperlegible","Tahoma","Verdana","Segoe UI",system-ui,sans-serif`;
const T = {
  ink: INK, page: PAGE, paper: PAPER, line: '#d3c9b2', lineDeep: '#b5aa90', hover: '#f3ecdc', active: '#e9e0cc', muted: '#434a57',
  accent: BLUE, accentHover: '#174b6f', accentDeep: '#123c5a', accentInk: '#ffffff', soft: '#f5efe1', softHover: '#ede5d2', shade: '#3a3020', link: BLUE,
  chipOn: INK, chipOnInk: PAGE, scroll: '#b5aa90', tooltip: INK, tooltipInk: PAPER, font: FONT, r: { card: 14, chip: 14, btn: 14, thumb: 12, menu: 12 }, progress: BLUE,
  header: { palette, bg: PAPER, ink: INK, edge: '#d3c9b2', search: '#ffffff', searchInk: INK, searchLine: '#b5aa90', searchBtn: '#f5efe1', searchBtnHover: '#ffffff', logoFilter: 'none' },
};
const BASE = { focus: INK, halo: '#ffd400', link: BLUE, underline: true };

// ---------------------------------------------------------------------------------------------- Pinterest, Subtle
const pinterestSubtle = {
  site: 'pinterest',
  intensity: 'subtle',
  title: 'Easy Read for Pinterest · Subtle',
  description: 'Pinterest, easier on the eyes: warm cream instead of bright white, soft black words in a plain, open typeface, a little more room between letters and words, words about 15% larger (the pins keep their size, so the grid stays as wide as before), links underlined and a clear ring around whatever your keyboard is on.',
  url: 'https://www.pinterest.com/search/pins/?q=cozy%20reading%20nook',
  compatNotes: 'Checked signed in on Pinterest’s search results and a pin’s own page, in Pinterest’s light mode. Text was measured for contrast before and after. Nothing is hidden or moved: only the words are larger, so the grid of pins is laid out exactly as before.',
  tags: ['accessibility', 'dyslexia', 'readability', 'calm', 'large-text'],
  css: (x) => `
${pinterest(x, { ...T, sideBg: PAGE }, 1)}
${access('pinterest', { ...BASE, zoom: 1, spacing: { letter: '.02em', word: '.08em', line: 1.6 } })}
:root{--sema-font-size-body-100:14px;--sema-font-size-body-200:16px;--sema-font-size-body-300:18px;--sema-font-size-body-400:22px;--sema-font-size-ui-100:14px;--sema-font-size-ui-200:16px;--sema-font-size-ui-300:18px;--sema-font-size-ui-400:22px;--sema-font-size-heading-200:16px;--sema-font-size-heading-300:18px;--sema-font-size-heading-400:22px;--sema-font-size-compact-100:14px}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Themed
const twitchThemed = {
  site: 'twitch',
  intensity: 'themed',
  title: 'Easy Read for Twitch · Themed',
  description: 'A calmer Twitch: warm cream and soft black instead of glare, a plain open typeface, roomy chat with space between messages, everything about 20% larger, links underlined, the page’s own spinning and pulsing animations stopped, and a clear ring around whatever your keyboard is on.',
  url: 'https://www.twitch.tv/directory/category/art',
  compatNotes: 'Checked signed in on a channel page with chat and the user menu, and signed out on browse, category, search and channel pages, in Twitch’s light mode. Text was measured for contrast before and after. Streams themselves play as normal; only the page’s own animations are stopped. Nothing is hidden or moved; the page is simply larger, like browser zoom, while menus keep their usual size.',
  tags: ['accessibility', 'dyslexia', 'readability', 'calm', 'large-text'],
  css: (x) => `
${twitch(x, T, 1)}
${access('twitch', { ...BASE, zoom: 1.2, calm: true, spacing: { letter: '.025em', word: '.1em', line: 1.65 } })}
.chat-line__message{padding-top:5px!important;padding-bottom:5px!important}
.chat-scrollable-area__message-container>div+div{border-top:1px solid #ebe4d2}
[data-a-target="gift-button"],[data-a-target="subscribe-button"]{background-color:#2f3644!important;color:${PAPER}!important}
`,
};

// ---------------------------------------------------------------------------------------------- Roblox, Bold
const robloxBold = {
  site: 'roblox',
  intensity: 'bold',
  title: 'Easy Read for Roblox · Bold',
  description: 'Roblox at its calmest and roomiest: warm cream and soft black, a plain open typeface with generous spacing between letters, words and lines, everything about 25% larger so games show bigger and fewer to a row, links underlined, no spinning or pulsing animations, and a clear ring around whatever your keyboard is on.',
  url: 'https://www.roblox.com/charts',
  compatNotes: 'Checked signed in on Home with the settings menu, and signed out on Charts, a game’s page, search, Marketplace and the device filter, in Roblox’s light mode. Text was measured for contrast before and after. Nothing is hidden or moved; the page is simply larger, like browser zoom, while menus keep their usual size.',
  tags: ['accessibility', 'dyslexia', 'readability', 'calm', 'large-text'],
  css: (x) => `
${roblox(x, T, 1)}
${access('roblox', { ...BASE, zoom: 1.25, calm: true, spacing: { letter: '.03em', word: '.12em', line: 1.7 } })}
.rbx-body .game-card-name{line-height:1.35!important}
.rbx-body .game-card-container{padding-bottom:6px}
`,
};

export default {
  slug: 'easy-read',
  name: 'Easy Read',
  tags: ['accessibility', 'dyslexia', 'readability', 'calm', 'large-text'],
  palette,
  themes: [pinterestSubtle, twitchThemed, robloxBold],
};
