// Sweetheart Post: Valentine's Day, a little hedgehog hugging a heart, love letters, roses, chocolates and pink tea.
// Painted by Codex (paint/sweetheart-post.mjs); built by painted.mjs.
import { svgDoc } from '../art.mjs';
import { paintedCollection } from '../painted.mjs';

/** A few small soft hearts, far apart, tiled. */
const heart = (x, y, s, r, c) => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 4C-2-1-9-1-9 4C-9 8-4 11 0 14C4 11 9 8 9 4C9-1 2-1 0 4Z" fill="${c}" opacity=".7"/>`;
const hearts = { name: 'hearts', svg: svgDoc(640, 720, [[80, 90, 1, -12, '#e892a6'], [420, 230, 0.8, 18, '#c94a5c'], [250, 480, 1.2, -6, '#f2b8c4'], [560, 610, 0.9, 10, '#e892a6'], [140, 660, 0.7, -20, '#c94a5c']].map((h) => heart(...h)).join('')) };

export default paintedCollection({
  slug: 'sweetheart-post',
  name: 'Sweetheart Post',
  tags: ['valentines', 'holiday', 'watercolour', 'hedgehog', 'love', 'pink'],
  set: 'sweetheart-post',
  day: { page: '#fdf6f3', ink: '#3d2a2e', accent: '#b23d55', link: '#a3384e' },
  dusk: { page: '#2c1d27', ink: '#f8eef1', accent: '#f2a2b4', link: '#f6bcc8' },
  pics: {
    heart: ['heart', 120], letter: ['letter', 200], roses: ['roses', 160], chocolates: ['chocolates', 180], cupcake: ['cupcake', 140], teacup: ['teacup', 160],
    balloon: ['balloon', 110], 'hog-sit': ['hog-sit', 200], 'hog-sleep': ['hog-sleep', 220], bunting: ['bunting', 400],
    'brush-pink': ['brush-pink', 500], 'brush-red': ['brush-red', 300], 'scene-day': ['scene-day'],
  },
  themes: [
    {
      site: 'spotify', intensity: 'subtle', bar: ['roses'],
      title: "Sweetheart Post for Spotify · Subtle",
      description: "Spotify for Valentine's Day: deep plum-rose instead of black, soft cream words, rose pink for what you can press, and a little painted bouquet of roses in the top bar.",
      url: 'https://open.spotify.com/',
      compatNotes: "Checked signed out on the Spotify web player's home, search and an album page. The roses sit in the top bar on wide windows only, never takes a click and does not move.",
      tags: ['valentines', 'holiday', 'dark'],
    },
    {
      site: 'twitch', intensity: 'themed', side: 'hog-sit', brush: 'brush-pink', cup: 'teacup', banner: 'bunting', bannerFlip: false, sideBg: '#fbeef0',
      title: "Sweetheart Post for Twitch · Themed",
      description: "Twitch for Valentine's Day: milk-cream pages and strawberry red, a little hedgehog hugging a heart at the foot of your channel list, a string of fabric hearts over the category banner, and its name on a pink brush stroke beside a cup of steaming rose tea.",
      url: 'https://www.twitch.tv/directory/category/art',
      compatNotes: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes (the theme is always light). The pictures never take a click or cover anything; the steam and the hedgehog's breathing stop when your device asks for reduced motion.",
      tags: ['valentines', 'holiday', 'hedgehog'],
    },
    {
      site: 'youtube', intensity: 'bold', scene: 'scene-day', logo: 'letter', chip: 'brush-pink', shelf: [['roses', 8, 60], ['hog-sleep', 62, 50], ['teacup', 124, 40]], shelfSteam: 136,
      title: "Sweetheart Post for YouTube · Bold",
      description: "YouTube in a little rose garden: a watercolour spring morning behind your videos, every video on milk-cream paper, a love letter beside the logo, the chosen filter on a pink brush stroke, and a shelf of roses, a sleeping hedgehog and a cup of steaming rose tea above the results.",
      url: 'https://www.youtube.com/results?search_query=valentines+baking',
      compatNotes: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes (the theme is always light). The shelf shows on search and browse pages, not on watch pages; nothing takes a click, and the steam stops when your device asks for reduced motion. YouTube's own video player is left as it is.",
      tags: ['valentines', 'holiday', 'hedgehog', 'roses'],
    },
    {
      site: 'roblox', intensity: 'ultra', scene: 'scene-day', titlePic: 'heart', shelf: [['balloon', 10, 74], ['hog-sit', 50, 70], ['chocolates', 128, 42], ['cupcake', 196, 50]], drift: hearts,
      title: "Sweetheart Post for Roblox · Ultra",
      description: "Roblox moves into a rose garden for Valentine's Day: a watercolour garden behind the games with little hearts drifting down, milk-cream cards and strawberry red, a heart beside the page title and above it a shelf with a heart balloon, a hedgehog, chocolates and a cupcake.",
      url: 'https://www.roblox.com/charts',
      compatNotes: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes (the theme is always light). The pictures sit in the page and never take a click; the drifting hearts stop when your device asks for reduced motion.",
      tags: ['valentines', 'holiday', 'hedgehog', 'roses'],
    },
  ],
});
