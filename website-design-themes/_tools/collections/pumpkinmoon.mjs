// Pumpkin Moon: a cosy, never scary Halloween, a black kitten in a little witch hat, pumpkins, a friendly ghost, a cauldron.
// Painted by Codex (paint/pumpkin-moon.mjs); built by painted.mjs.
import { dots, paintedCollection } from '../painted.mjs';

const stars = { name: 'stars', svg: dots('#fff1c9', 1, true) };

export default paintedCollection({
  slug: 'pumpkin-moon',
  name: 'Pumpkin Moon',
  tags: ['halloween', 'holiday', 'watercolour', 'cat', 'cozy', 'autumn'],
  set: 'pumpkin-moon',
  day: { page: '#faf3e6', ink: '#3a2a3e', accent: '#a9531f', link: '#6e4a72' },
  dusk: { page: '#231a2c', ink: '#f3ebf5', accent: '#f2a66a', link: '#d9c2ea' },
  pics: {
    bats: ['bats', 200], jack: ['jack', 140], pumpkins: ['pumpkins', 200], 'kitten-sit': ['kitten-sit', 200], 'kitten-sleep': ['kitten-sleep', 220],
    ghost: ['ghost', 120], cauldron: ['cauldron', 140], candy: ['candy', 140], mushrooms: ['mushrooms', 160], candle: ['candle', 110],
    branch: ['branch', 400], 'brush-orange': ['brush-orange', 500], 'brush-plum': ['brush-plum', 300], 'scene-day': ['scene-day'], 'scene-night': ['scene-night'],
  },
  themes: [
    {
      site: 'youtube', intensity: 'subtle', logo: 'bats',
      title: 'Pumpkin Moon for YouTube · Subtle',
      description: 'YouTube for Halloween, cosy rather than spooky: candle-cream pages, pumpkin orange for what you can press, plum links, storybook headings and two little bats beside the logo.',
      url: 'https://www.youtube.com/results?search_query=cozy+halloween',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The bats never take a click and do not move.",
      tags: ['halloween', 'holiday', 'light'],
    },
    {
      site: 'roblox', intensity: 'themed', titlePic: 'jack', shelf: [['pumpkins', 8, 50], ['kitten-sit', 92, 72], ['candy', 150, 48], ['mushrooms', 208, 54]],
      title: 'Pumpkin Moon for Roblox · Themed',
      description: 'Roblox on Halloween: candle-cream pages, pumpkin orange and plum, a smiling jack-o-lantern beside the page title, and above it a shelf with pumpkins, a black kitten in a witch hat, a trick-or-treat pail and plum toadstools.',
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The pictures sit in the page above its title and never take a click.",
      tags: ['halloween', 'holiday', 'cat'],
    },
    {
      site: 'twitch', intensity: 'bold', scene: 'scene-day', side: 'kitten-sit', brush: 'brush-orange', cup: 'cauldron', banner: 'branch', sideBg: '#f4ede8',
      title: 'Pumpkin Moon for Twitch · Bold',
      description: 'Twitch in a pumpkin patch: a watercolour October afternoon behind the streams, candle-cream cards, a black kitten in a witch hat at the foot of your channel list, sleepy bats hanging over the category banner and its name on a pumpkin brush stroke beside a bubbling cauldron.',
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The pictures never take a click or cover anything; the cauldron's steam and the kitten's breathing stop when your device asks for reduced motion.",
      tags: ['halloween', 'holiday', 'cat', 'autumn'],
    },
    {
      site: 'spotify', intensity: 'ultra', scene: 'scene-night', layer: stars, bar: ['candle', 'kitten-sleep'], barRim: true, flameAt: [24, 0],
      title: 'Pumpkin Moon for Spotify · Ultra',
      description: 'Spotify on Halloween night: a watercolour pumpkin patch under a big soft moon behind everything with stars drifting, plum panels and pumpkin orange, and up in the top bar a candle flickering beside a sleeping black kitten.',
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The candle and the kitten sit in the top bar on wide windows only; nothing takes a click, and the stars and the flame stop when your device asks for reduced motion.",
      tags: ['halloween', 'holiday', 'cat', 'night', 'dark'],
    },
  ],
});

