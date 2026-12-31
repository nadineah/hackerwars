// Salt & Seashells: a seaside morning, a pale-grey seal pup, shells, a lighthouse and a little sailboat.
// Painted by Codex (paint/salt-seashells.mjs); built by painted.mjs.
import { svgDoc } from '../art.mjs';
import { dots, paintedCollection } from '../painted.mjs';

/** A few soft bubbles, far apart, tiled. */
const bubbles = { name: 'bubbles', svg: svgDoc(640, 720, [[80, 90, 7], [420, 230, 5], [250, 480, 9], [560, 600, 6], [140, 660, 4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#7fc3c6" stroke-width="1.6" opacity=".7"/><circle cx="${x - r / 3}" cy="${y - r / 3}" r="${r / 4}" fill="#ffffff" opacity=".8"/>`).join('')) };
const stars = { name: 'stars', svg: dots('#fff6d8', 1, true) };

export default paintedCollection({
  slug: 'salt-and-seashells',
  name: 'Salt & Seashells',
  tags: ['seaside', 'watercolour', 'seal', 'beach', 'calm'],
  set: 'salt-seashells',
  day: { page: '#f6f4ee', ink: '#22343f', accent: '#2a7279', link: '#256870' },
  dusk: { page: '#172a3a', ink: '#e8f1f4', accent: '#8fd0cf', link: '#a9dcdb' },
  pics: {
    shells: ['shells', 220], gull: ['gull', 160], kelp: ['kelp', 140], 'seal-sit': ['seal-sit', 200], 'seal-sleep': ['seal-sleep', 220],
    lemonade: ['lemonade', 140], lighthouse: ['lighthouse', 110], 'brush-aqua': ['brush-aqua', 300], 'brush-coral': ['brush-coral', 500],
    'scene-day': ['scene-day'], 'scene-night': ['scene-night'],
  },
  themes: [
    {
      site: 'roblox', intensity: 'subtle', titlePic: 'shells',
      title: 'Salt & Seashells for Roblox · Subtle',
      description: 'Roblox by the sea: soft sand-cream pages, sea-teal for what you can press, storybook headings and a little cluster of painted seashells beside the page title.',
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The shells never take a click and do not move.",
      tags: ['seaside', 'watercolour', 'light'],
    },
    {
      site: 'youtube', intensity: 'themed', logo: 'gull', chip: 'brush-aqua', shelf: [['kelp', 8, 70], ['seal-sit', 56, 64], ['lemonade', 146, 52], ['shells', 196, 34]],
      title: 'Salt & Seashells for YouTube · Themed',
      description: 'YouTube on a seaside morning: sand-cream pages and sea-teal, a seagull gliding beside the logo, the chosen filter on an aqua brush stroke, and above the results a little shelf with sea grass, a seal pup, pink lemonade and seashells.',
      url: 'https://www.youtube.com/results?search_query=seaside+cottage',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The shelf shows on search and browse pages, not on watch pages; nothing takes a click. YouTube's own video player is left as it is.",
      tags: ['seaside', 'watercolour', 'seal'],
    },
    {
      site: 'spotify', intensity: 'bold', scene: 'scene-night', layer: stars, bar: ['lighthouse', 'seal-sleep'],
      title: 'Salt & Seashells for Spotify · Bold',
      description: 'Spotify by the sea at night: a watercolour shore under a navy sky behind everything with soft stars drifting, deep-sea panels and sea-foam, and up in the top bar a little lighthouse beside a sleeping seal pup.',
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The lighthouse and the seal sit in the top bar on wide windows only; nothing takes a click, and the stars stop drifting when your device asks for reduced motion.",
      tags: ['seaside', 'watercolour', 'night', 'dark'],
    },
    {
      site: 'twitch', intensity: 'ultra', scene: 'scene-day', side: 'seal-sit', brush: 'brush-coral', banner: 'kelp', bannerAt: 'bottom', bannerFlip: false, drift: bubbles, sideBg: '#eef4f2',
      title: 'Salt & Seashells for Twitch · Ultra',
      description: 'Twitch moves to the seaside: a watercolour shore with a lighthouse behind the streams, bubbles drifting, sand-cream cards and sea-teal, a seal pup at the foot of your channel list, sea grass swaying up from the bottom of the category banner and its name on a coral brush stroke.',
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The pictures never take a click or cover anything; the bubbles and the seal's breathing stop when your device asks for reduced motion.",
      tags: ['seaside', 'watercolour', 'seal', 'beach'],
    },
  ],
});
