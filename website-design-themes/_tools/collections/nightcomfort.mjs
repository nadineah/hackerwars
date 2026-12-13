// Night Comfort: for evening reading and eyes that tire in glare. Warm, dim colours with less blue: parchment words on
// a deep warm brown instead of white on black or black on white, pictures a little dimmer until you point at them, and
// nothing flashing. Intensity here means strength: Subtle a gentle step, Bold the warmest and dimmest. (No Ultra.)
import { access } from '../access.mjs';
import { recolorPalette, tokens } from '../palette.mjs';
import { spotify } from '../kits/spotify.mjs';
import { twitch } from '../kits/twitch.mjs';
import { youtube } from '../kits/youtube.mjs';

const NIGHT = { page: '#1b1612', ink: '#e9dcc6', accent: '#d9a35b', link: '#e3b47a' };
const palette = recolorPalette(NIGHT, true);
const T = { ...tokens(NIGHT, true), r: { card: 14, chip: 12, btn: 18, thumb: 12, menu: 12 }, tooltip: '#3a3028', tooltipInk: '#f3e8d6', shade: '#000000', header: { palette, bg: '#211b16', ink: NIGHT.ink, edge: '#3a3028', search: '#151110', searchInk: NIGHT.ink, searchLine: '#4a3e33', searchBtn: '#2b241d', searchBtnHover: '#362d25' } };
const RING = { focus: '#f0c27a', halo: '#000000', link: NIGHT.link };

/** Pictures a little dimmer (and at Bold a touch warmer) until you point at them; videos themselves are never touched. */
const dim = (sel, f) => `${sel}{filter:${f};transition:filter .3s ease}
${sel.split(',').map((s) => `:is(a,div):hover>${s.trim()},${s.trim()}:hover`).join(',')}{filter:none}`;
const PICS = {
  youtube: 'ytd-thumbnail img,yt-thumbnail-view-model img,.ytThumbnailViewModelImage img,yt-img-shadow img,#avatar img',
  twitch: '.tw-image,.tw-card-image img,.preview-card-image-link img,.tw-avatar img',
  spotify: '[data-testid="card-image"] img,img[data-testid="card-image"],[data-testid="cover-art-image"],[data-testid="entity-image"] img',
};

// ---------------------------------------------------------------------------------------------- Spotify, Subtle
const spotifySubtle = {
  site: 'spotify',
  intensity: 'subtle',
  title: 'Night Comfort for Spotify · Subtle',
  description: 'Spotify for late listening: a deep warm brown instead of black, soft parchment words instead of bright white, amber instead of green, and covers a little dimmer until you point at them.',
  url: 'https://open.spotify.com/',
  palette,
  compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. Colours and picture brightness only: nothing is moved, hidden or animated. Covers brighten back to normal when you point at them.",
  tags: ['accessibility', 'night', 'eye-comfort', 'warm', 'dark'],
  css: (x) => `
${spotify(x, T, 1)}
${access('spotify', { ...RING, zoom: 1 })}
${dim(PICS.spotify, 'brightness(.9)')}
`,
};

// ---------------------------------------------------------------------------------------------- YouTube, Themed
const youtubeThemed = {
  site: 'youtube',
  intensity: 'themed',
  title: 'Night Comfort for YouTube · Themed',
  description: 'YouTube for the evening: deep warm brown instead of white or black, soft parchment words, amber for what you can press, thumbnails dimmer and warmer until you point at them, roomier lines in descriptions and comments, and the page’s own spinning and pulsing stopped.',
  url: 'https://www.youtube.com/results?search_query=rain+sounds+for+sleeping',
  palette,
  compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always warm and dark). YouTube's own video player is left as it is: only the page around it changes. Thumbnails brighten back to normal when you point at them.",
  tags: ['accessibility', 'night', 'eye-comfort', 'warm', 'calm'],
  css: (x) => `
${youtube(x, T, 2)}
${access('youtube', { ...RING, zoom: 1, calm: true, underline: true, spacing: { letter: '.01em', word: '.04em', line: 1.6 } })}
${dim(PICS.youtube, 'brightness(.84) sepia(.12)')}
`,
};

// ---------------------------------------------------------------------------------------------- Twitch, Bold
const twitchBold = {
  site: 'twitch',
  intensity: 'bold',
  title: 'Night Comfort for Twitch · Bold',
  description: 'Twitch at its warmest and dimmest: deep brown and soft parchment instead of glare, amber for what you can press, stream previews dimmer and warmer until you point at them, chat and text about 10% larger with roomier lines, and no spinning or pulsing animations.',
  url: 'https://www.twitch.tv/directory/category/just-chatting',
  palette,
  compatNotes: "Checked signed out on Twitch's home, a category and a channel page with chat, in Twitch's light and dark modes (the theme is always warm and dark). Streams themselves play as normal; only the page around them changes. Previews brighten back to normal when you point at them.",
  tags: ['accessibility', 'night', 'eye-comfort', 'warm', 'large-text'],
  css: (x) => `
${twitch(x, T, 2)}
${access('twitch', { ...RING, zoom: 1.1, calm: true, underline: true, spacing: { letter: '.015em', word: '.05em', line: 1.65 } })}
${dim(PICS.twitch, 'brightness(.78) sepia(.18)')}
.chat-line__message{padding-top:4px!important;padding-bottom:4px!important}
`,
};

export default {
  slug: 'night-comfort',
  name: 'Night Comfort',
  tags: ['accessibility', 'night', 'eye-comfort', 'warm', 'dark'],
  palette,
  themes: [spotifySubtle, youtubeThemed, twitchBold],
};
