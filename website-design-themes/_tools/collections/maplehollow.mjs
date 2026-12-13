// Maple Hollow: an autumn woodland, a red fox cub in a mustard scarf, toadstools, acorns and warm cider.
// Painted by Codex (paint/maple-hollow.mjs); built by painted.mjs.
import { leaves, paintedCollection } from '../painted.mjs';

const fall = { name: 'leaves', svg: leaves(['#e59a5b', '#c4633f', '#dcb054', '#d9824e']) };

export default paintedCollection({
  slug: 'maple-hollow',
  name: 'Maple Hollow',
  tags: ['autumn', 'watercolour', 'fox', 'cozy', 'woodland'],
  set: 'maple-hollow',
  day: { page: '#f7efe2', ink: '#3b2e25', accent: '#9e4f2d', link: '#934829' },
  dusk: { page: '#2e2226', ink: '#f5ebe0', accent: '#f0a774', link: '#f4bd92' },
  pics: {
    leaf: ['leaf', 140], acorns: ['acorns', 220], mushrooms: ['mushrooms', 180], 'fox-sit': ['fox-sit', 200], 'fox-sleep': ['fox-sleep', 220],
    cider: ['cider', 160], basket: ['basket', 160], branch: ['branch', 400], 'brush-pumpkin': ['brush-pumpkin', 500], 'scene-day': ['scene-day'],
  },
  themes: [
    {
      site: 'spotify', intensity: 'subtle', bar: ['leaf'],
      title: 'Maple Hollow for Spotify · Subtle',
      description: 'Spotify on an autumn evening: deep plum-brown instead of black, warm cream words, pumpkin orange for what you can press, and one painted maple leaf in the top bar.',
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The leaf sits in the top bar on wide windows only, never takes a click and does not move.",
      tags: ['autumn', 'watercolour', 'dark'],
    },
    {
      site: 'twitch', intensity: 'themed', side: 'fox-sit', brush: 'brush-pumpkin', cup: 'cider', banner: 'branch', sideBg: '#f3e8d6',
      title: 'Maple Hollow for Twitch · Themed',
      description: 'Twitch in an autumn wood: oat-cream pages and maple red, a fox cub in a mustard scarf at the foot of your channel list, an autumn branch over the category banner, and its name on a pumpkin brush stroke beside a mug of steaming cider.',
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The pictures never take a click or cover anything; the steam and the fox's breathing stop when your device asks for reduced motion.",
      tags: ['autumn', 'watercolour', 'fox'],
    },
    {
      site: 'youtube', intensity: 'bold', scene: 'scene-day', logo: 'acorns', chip: 'brush-pumpkin', shelf: [['mushrooms', 8, 56], ['fox-sleep', 76, 58], ['cider', 160, 44]], shelfSteam: 178,
      title: 'Maple Hollow for YouTube · Bold',
      description: 'YouTube in an autumn woodland hollow: a watercolour wood behind your videos, every video on oat-cream paper, acorns beside the logo, the chosen filter on a pumpkin brush stroke, and a little shelf of toadstools, a sleeping fox cub and a mug of steaming cider above the results.',
      url: 'https://www.youtube.com/results?search_query=autumn+forest+walk',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The shelf shows on search and browse pages, not on watch pages; nothing takes a click, and the motion stops when your device asks for reduced motion. YouTube's own video player is left as it is.",
      tags: ['autumn', 'watercolour', 'fox', 'woodland'],
    },
    {
      site: 'roblox', intensity: 'ultra', scene: 'scene-day', titlePic: 'leaf', shelf: [['basket', 8, 50], ['fox-sit', 76, 74], ['mushrooms', 156, 54]], drift: fall,
      title: 'Maple Hollow for Roblox · Ultra',
      description: 'Roblox moves into an autumn woodland: a watercolour wood behind the games, leaves drifting down, oat-cream cards and maple red, a maple leaf beside the page title and above it a shelf with apples, a fox cub and toadstools.',
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The pictures sit in the page and never take a click; the falling leaves stop when your device asks for reduced motion.",
      tags: ['autumn', 'watercolour', 'fox', 'woodland'],
    },
  ],
});
