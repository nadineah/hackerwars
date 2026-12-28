// Palette themes: colour only, at Subtle, no pictures and nothing moving. One collection per palette, on every site
// we can check signed out (YouTube, Twitch, Roblox, Spotify). Spotify is always dark, so a light palette brings a
// dusky twin of itself for it.
//   palette({ slug, name, tags, light: { page, ink, accent, link }, dusk: { page, ink, accent, link }, words })
import { contrast, hexa, mix, print } from './color.mjs';
import { roblox } from './kits/roblox.mjs';
import { spotify } from './kits/spotify.mjs';
import { twitch } from './kits/twitch.mjs';
import { youtube } from './kits/youtube.mjs';
import { docs } from './kits/docs.mjs';

const hex = (rgb) => print(rgb);
const between = (a, b, t) => hex(mix(a, b, t));

/** The ramp recolor.mjs follows from ink (0) to the page (1). */
export const ramp = ({ page, ink }) => [[0, ink], [0.35, between(ink, page, 0.22)], [0.5, between(ink, page, 0.36)], [0.75, between(ink, page, 0.62)], [0.87, between(ink, page, 0.8)], [0.93, between(ink, page, 0.89)], [0.965, between(ink, page, 0.945)], [1, page]];

/** Words on the accent: whichever of white, the ink and the page reads best. */
const onAccent = (c) => ['#ffffff', c.ink, c.page].reduce((best, k) => (contrast(c.accent, k) > contrast(c.accent, best) ? k : best));

/** Everything the site kits ask for, worked out from four colours. */
export function tokens(c, dark) {
  const paper = dark ? between(c.page, c.ink, 0.05) : between(c.page, '#ffffff', 0.6);
  const T = {
    ink: c.ink, page: c.page, paper, muted: between(c.ink, c.page, 0.3),
    line: between(c.page, c.ink, dark ? 0.16 : 0.13), lineDeep: between(c.page, c.ink, dark ? 0.24 : 0.2),
    hover: between(c.page, c.accent, dark ? 0.14 : 0.09), active: between(c.page, c.accent, dark ? 0.24 : 0.16),
    accent: c.accent, accentHover: between(c.accent, dark ? '#ffffff' : c.ink, 0.14), accentDeep: between(c.accent, dark ? '#000000' : c.ink, 0.28), accentInk: onAccent(c),
    soft: between(c.page, c.accent, dark ? 0.08 : 0.05), softHover: between(c.page, c.accent, dark ? 0.14 : 0.1),
    shade: dark ? '#000000' : between(c.ink, '#000000', 0.4), link: c.link ?? c.accent,
    chipOn: c.accent, chipOnInk: onAccent(c), scroll: between(c.page, c.accent, 0.55),
    tooltip: dark ? between(c.page, c.ink, 0.85) : c.ink, tooltipInk: c.page, progress: c.accent,
    menu: dark ? between(c.page, c.ink, 0.08) : paper,
    r: { card: 12, chip: 10, btn: 18, thumb: 12, menu: 12 },
    mainGlow: `linear-gradient(${hexa(c.accent, dark ? 0.18 : 0.12)},transparent)`,
  };
  return T;
}

export const recolorPalette = (c, dark) => ({ dark, accent: c.accent, link: c.link ?? c.accent, ramp: ramp(c) });

const SITES = {
  youtube: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=slow+living', kit: (x, T) => youtube(x, T, 1), checked: "Checked signed out on YouTube's home, search and watch pages, in YouTube's light and dark modes" },
  twitch: { name: 'Twitch', url: 'https://www.twitch.tv/directory/category/art', kit: (x, T) => `${twitch(x, T, 1)}
.top-nav a.navigation-link,.top-nav a.navigation-link p,.top-nav [data-a-target="browse-link"] p{color:${T.accent}!important}
.top-nav .navigation-link__active-indicator{background:${T.accent}!important}`, checked: "Checked signed out on Twitch's home, a category and a channel page, in Twitch's light and dark modes" },
  roblox: { name: 'Roblox', url: 'https://www.roblox.com/charts', kit: (x, T) => roblox(x, T, 1), checked: "Checked signed out on Roblox's charts and a game's page, in Roblox's light and dark modes" },
  // (signed in: the test document and Docs' home page; the public address is Docs' home page)
  docs: { name: 'Google Docs', url: 'https://docs.google.com/document/u/0/', kit: (x, T) => docs(x, T, 1), checked: "Checked signed in on a document (its menus, the toolbar's lists, comments and the Share dialog) and on the Docs home page" },
  spotify: { name: 'Spotify', url: 'https://open.spotify.com/', kit: (x, T) => spotify(x, T, 1), checked: "Checked signed out on the Spotify web player's home, search and an album page" },
};

export function paletteCollection({ slug, name, tags, light, dusk, words, sites = ['youtube', 'twitch', 'roblox', 'spotify'] }) {
  const themes = sites.map((site) => {
    const s = SITES[site];
    // (Spotify is always dark: a light palette goes there as its dusky twin)
    const dark = !light || site === 'spotify';
    const c = dark ? dusk : light;
    const T = tokens(c, dark);
    return {
      site,
      intensity: 'subtle',
      title: `${name} for ${s.name} · Subtle`,
      description: `${s.name} in ${dark && light ? words.dusk : words.light}. Colours only: the layout, type and pictures stay as they are.`,
      url: s.url,
      palette: recolorPalette(c, dark),
      appearance: dark ? 'dark' : 'light',
      compatNotes: `${s.checked}. Colours only: nothing is moved, hidden or animated, and photos and videos keep their own colours.`,
      tags: ['palette', 'colours-only', dark ? 'dark' : 'light', ...tags].slice(0, 6),
      css: (x) => `
${s.kit(x, T)}
`,
    };
  });
  return { slug, name, tags: ['palette', 'colours-only', ...tags], palette: recolorPalette(light ?? dusk, !light), themes };
}
