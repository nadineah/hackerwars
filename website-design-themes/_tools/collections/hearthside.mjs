// Hearthside Christmas: a cosy cottage Christmas, a reindeer fawn with a gold bell, a little tree, gifts and cocoa.
// Painted by Codex (paint/hearthside-christmas.mjs); built by painted.mjs.
import { dots, paintedCollection } from '../painted.mjs';

const snow = { name: 'snow', svg: dots('#ffffff', 0) };

export default paintedCollection({
  slug: 'hearthside-christmas',
  name: 'Hearthside Christmas',
  tags: ['christmas', 'holiday', 'watercolour', 'reindeer', 'cozy', 'winter'],
  set: 'hearthside-christmas',
  day: { page: '#fbf5ea', ink: '#2f2a26', accent: '#a83a3d', link: '#97353a' },
  dusk: { page: '#1c2a2b', ink: '#f1ede4', accent: '#f0a0a0', link: '#f4b8b6' },
  pics: {
    holly: ['holly', 160], wreath: ['wreath', 160], tree: ['tree', 160], gifts: ['gifts', 180],
    'fawn-sit': ['fawn-sit', 200], 'fawn-sleep': ['fawn-sleep', 220], gingerbread: ['gingerbread', 160], cookies: ['cookies', 180],
    cocoa: ['cocoa', 140], candle: ['candle', 110], garland: ['garland', 400], 'brush-pine': ['brush-pine', 300],
    'scene-day': ['scene-day'], 'scene-night': ['scene-night'],
  },
  themes: [
    {
      site: 'twitch', intensity: 'subtle', titlePic: 'holly',
      title: 'Hearthside Christmas for Twitch · Subtle',
      description: 'Twitch dressed for Christmas: warm cream pages, holly red for what you can press, storybook headings and a little sprig of holly beside the category name.',
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The holly never takes a click and does not move.",
      tags: ['christmas', 'holiday', 'light'],
    },
    {
      site: 'spotify', intensity: 'themed', bar: ['candle', 'fawn-sleep'], barW: 150, flameAt: [22, 0],
      title: 'Hearthside Christmas for Spotify · Themed',
      description: 'Spotify on Christmas Eve: deep pine-green instead of black, cream words and soft holly pink, and up in the top bar a red candle flickering beside a sleeping reindeer fawn.',
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The candle and the fawn sit in the top bar on wide windows only; nothing takes a click, and the flame stops when your device asks for reduced motion.",
      tags: ['christmas', 'holiday', 'reindeer', 'dark'],
    },
    {
      site: 'roblox', intensity: 'bold', scene: 'scene-day', titlePic: 'wreath', shelf: [['tree', 8, 72], ['fawn-sit', 70, 70], ['gifts', 146, 52], ['gingerbread', 214, 60]],
      title: 'Hearthside Christmas for Roblox · Bold',
      description: 'Roblox on Christmas morning: a watercolour snowy cottage behind the games, cream cards and holly red, a wreath beside the page title and above it a shelf with a little tree, a reindeer fawn, presents and a gingerbread house.',
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The pictures sit in the page above its title and never take a click.",
      tags: ['christmas', 'holiday', 'reindeer', 'snow'],
    },
    {
      site: 'youtube', intensity: 'ultra', scene: 'scene-day', logo: 'holly', chip: 'brush-pine', shelf: [['fawn-sit', 8, 70], ['cookies', 76, 42], ['cocoa', 150, 44]], shelfSteam: 162, drift: snow,
      title: 'Hearthside Christmas for YouTube · Ultra',
      description: 'YouTube moves into a snowy Christmas cottage: a watercolour winter morning behind your videos with snow drifting down, cream cards and holly red, holly beside the logo, the chosen filter on a pine-green brush stroke, and a shelf with a reindeer fawn, cookies and steaming cocoa above the results.',
      url: 'https://www.youtube.com/results?search_query=christmas+cottage',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The shelf shows on search and browse pages, not on watch pages; nothing takes a click, and the snow and the steam stop when your device asks for reduced motion. YouTube's own video player is left as it is.",
      tags: ['christmas', 'holiday', 'reindeer', 'snow'],
    },
  ],
});

