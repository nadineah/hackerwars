// A palette theme: colour only, at Subtle (palette.mjs, palettes.mjs).
import { paletteCollection } from '../palette.mjs';
import { PALETTES } from '../palettes.mjs';

// (and Google Docs, since 2026-12-19: a subtle pink for writing)
export default paletteCollection({ ...PALETTES.find((p) => p.slug === 'rose-petal'), sites: ['youtube', 'twitch', 'roblox', 'spotify', 'docs'] });
