// A palette theme: colour only, at Subtle (palette.mjs, palettes.mjs).
import { paletteCollection } from '../palette.mjs';
import { PALETTES } from '../palettes.mjs';

export default paletteCollection(PALETTES.find((p) => p.slug === 'midnight-black'));
