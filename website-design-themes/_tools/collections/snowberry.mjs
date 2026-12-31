// Snowberry Lane: a snowy village lane in winter, a little white bunny in a berry-red scarf, cocoa and pine.
// Painted by Codex (paint/snowberry-lane.mjs); built by painted.mjs.
import { dots, paintedCollection } from '../painted.mjs';

const snow = { name: 'snow', svg: dots('#ffffff', 0) };

export default paintedCollection({
  slug: 'snowberry-lane',
  name: 'Snowberry Lane',
  tags: ['winter', 'watercolour', 'bunny', 'cozy', 'snow'],
  set: 'snowberry-lane',
  day: { page: '#f4f7fa', ink: '#2b3240', accent: '#a8404b', link: '#963a45' },
  dusk: { page: '#1f2a44', ink: '#eef2f8', accent: '#f0a6ae', link: '#f5bfc5' },
  pics: {
    berries: ['berries', 220], pine: ['pine', 160], mittens: ['mittens', 140], 'bunny-sit': ['bunny-sit', 200], 'bunny-sleep': ['bunny-sleep', 200],
    cocoa: ['cocoa', 160], snowman: ['snowman', 160], lantern: ['lantern', 110], garland: ['garland', 400], 'brush-berry': ['brush-berry', 500],
    'scene-day': ['scene-day'], 'scene-night': ['scene-night'],
  },
  themes: [
    {
      site: 'youtube', intensity: 'subtle', logo: 'berries',
      title: 'Snowberry Lane for YouTube · Subtle',
      description: 'YouTube on a snowy morning: frost-white pages, berry red for what you can press, soft storybook headings and a little sprig of snowberries beside the logo.',
      url: 'https://www.youtube.com/results?search_query=winter+cabin',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The snowberries never take a click and do not move.",
      tags: ['winter', 'watercolour', 'light'],
    },
    {
      site: 'roblox', intensity: 'themed', titlePic: 'pine', shelf: [['mittens', 8, 46], ['bunny-sit', 84, 72], ['cocoa', 172, 44], ['snowman', 236, 68]],
      title: 'Snowberry Lane for Roblox · Themed',
      description: 'Roblox in a snowy village: frost-white pages and berry red, storybook headings with a little pine beside the title, and above it a windowsill with mittens, a white bunny in a red scarf, a mug of cocoa and a snowman.',
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The pictures sit in the page above its title and never take a click.",
      tags: ['winter', 'watercolour', 'bunny'],
    },
    {
      site: 'twitch', intensity: 'bold', scene: 'scene-day', layer: snow, side: 'bunny-sit', brush: 'brush-berry', cup: 'cocoa', banner: 'garland', bannerFlip: false, sideBg: '#eef3f8',
      title: 'Snowberry Lane for Twitch · Bold',
      description: 'Twitch in a snowy village lane: a watercolour winter village behind the streams, frost-white cards, a white bunny in a red scarf at the foot of your channel list, a pine garland in the category banner and its name on a berry brush stroke beside a mug of steaming cocoa.',
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The pictures never take a click or cover anything; the steam and the bunny's breathing stop when your device asks for reduced motion.",
      tags: ['winter', 'watercolour', 'bunny', 'snow'],
    },
    {
      site: 'spotify', intensity: 'ultra', scene: 'scene-night', layer: snow, bar: ['lantern', 'bunny-sleep'], flameAt: [10, 30],
      title: 'Snowberry Lane for Spotify · Ultra',
      description: 'Spotify on a snowy night: a watercolour village under a deep blue sky behind everything with snow drifting through it, night-blue panels and berry pink, and up in the top bar a little street lantern glowing beside a sleeping white bunny.',
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The lantern and the bunny sit in the top bar on wide windows only; nothing takes a click, and the snow and the flame stop when your device asks for reduced motion.",
      tags: ['winter', 'watercolour', 'night', 'dark'],
    },
  ],
});
