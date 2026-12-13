// The palette collections (palette.mjs builds them). Each colour was checked for contrast with check-palettes.mjs.
export const PALETTES = [
  {
    slug: 'rose-petal', name: 'Rose Petal', tags: ['pink', 'soft', 'romantic'],
    light: { page: '#fae6ec', ink: '#3d2731', accent: '#b8436a', link: '#a63a5e' },
    dusk: { page: '#2a1a22', ink: '#f6e4ea', accent: '#f08fae', link: '#f5a8c1' },
    words: { light: 'soft rose: blush pink pages, deep rose for what you can press, and warm plum words', dusk: 'rose at dusk: deep plum panels, blush-pink words and rose for what you can press' },
  },
  {
    slug: 'sage-garden', name: 'Sage Garden', tags: ['green', 'calm', 'natural'],
    light: { page: '#e9f0e1', ink: '#25302a', accent: '#4f7d4c', link: '#3f6e44' },
    dusk: { page: '#18241b', ink: '#e4ece2', accent: '#93c48b', link: '#a8d3a0' },
    words: { light: 'sage green: pale herb-green pages, leaf green for what you can press, and deep moss words', dusk: 'a garden after dark: deep moss panels, pale sage words and leaf green for what you can press' },
  },
  {
    slug: 'lavender-haze', name: 'Lavender Haze', tags: ['purple', 'soothing', 'calm'],
    light: { page: '#eee8f8', ink: '#2c2740', accent: '#6a55b5', link: '#5a46a6' },
    dusk: { page: '#201c30', ink: '#ece7f7', accent: '#b4a3f0', link: '#c4b7f5' },
    words: { light: 'soothing lavender: misty lilac pages, violet for what you can press, and deep indigo words', dusk: 'lavender at twilight: deep violet panels, pale lilac words and soft violet for what you can press' },
  },
  {
    slug: 'sea-glass', name: 'Sea Glass', tags: ['blue', 'relaxing', 'calm'],
    light: { page: '#e2f0ef', ink: '#1d3135', accent: '#2f7a80', link: '#256b70' },
    dusk: { page: '#132427', ink: '#dfeeed', accent: '#7cc6c6', link: '#98d4d3' },
    words: { light: 'relaxing sea glass: pale aqua pages, deep teal for what you can press, and ocean-dark words', dusk: 'the sea at night: deep teal panels, pale sea-foam words and aqua for what you can press' },
  },
  {
    slug: 'warm-sand', name: 'Warm Sand', tags: ['beige', 'warm', 'cozy'],
    light: { page: '#f4e9d8', ink: '#3a2f25', accent: '#a65f2c', link: '#955326' },
    dusk: { page: '#261e16', ink: '#f2e8da', accent: '#e3a571', link: '#ebb98d' },
    words: { light: 'warm sand: soft linen pages, terracotta for what you can press, and coffee-brown words', dusk: 'sand at sunset: deep coffee panels, linen words and terracotta for what you can press' },
  },
  {
    slug: 'midnight-black', name: 'Midnight Black', tags: ['black', 'dark-mode', 'oled'],
    dusk: { page: '#000000', ink: '#ececf1', accent: '#8fa6ff', link: '#a9bbff' },
    words: { light: 'true black: pure black pages (easy on night eyes and on OLED screens), soft white words and periwinkle for what you can press' },
  },
  {
    slug: 'forest-night', name: 'Forest Night', tags: ['green', 'dark-mode', 'calm'],
    dusk: { page: '#0f1914', ink: '#e1ede4', accent: '#7cc49a', link: '#98d4b0' },
    words: { light: 'a forest at night: deep pine-green pages, pale mint words and fern green for what you can press' },
  },
];
