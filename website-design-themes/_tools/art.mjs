// Artwork shared by the themes: the homepage's own worlds and characters (site/art), and painting them into pictures.
import * as kawaii from '../../site/art/kawaii.mjs';
import * as night from '../../site/art/night.mjs';
import * as panda from '../../site/art/panda.mjs';
import * as storybook from '../../site/art/storybook.mjs';

export const WORLDS = { panda, night, kawaii, storybook };

/** One of the homepage's characters or props, as SVG text. */
export const sprite = (world, name) => WORLDS[world].sprites[name][2]();
export const spriteSize = (world, name) => WORLDS[world].sprites[name].slice(0, 2);

/**
 * A world's whole scene painted as a picture (PNG bytes). `wash` lays a soft veil of one colour over it, from `top`
 * strength to `bottom` strength, so a page's words stay easy to read on it. `crop` = [left, top, width, height] of the 2400x1350 drawing.
 */
export async function scenePng(sharp, world, { width = 1920, wash, crop, phone = false, draw } = {}) {
  let img = sharp(Buffer.from(draw ? draw() : phone ? WORLDS[world].phone() : WORLDS[world].scene()), { density: 72 });
  if (crop) img = sharp(await img.png().toBuffer()).extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
  const base = await img.resize({ width }).png().toBuffer();
  if (!wash) return base;
  const { width: w, height: h } = await sharp(base).metadata();
  const stops = (wash.stops ?? [[0, wash.top], [1, wash.bottom]]).map(([o, a]) => `<stop offset="${o}" stop-color="${wash.color}" stop-opacity="${a}"/>`).join('');
  const veil = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`);
  return sharp(base).composite([{ input: veil }]).png().toBuffer();
}

/** Any SVG text painted as a PNG of this width. */
export const paint = (sharp, svg, width) => sharp(Buffer.from(svg)).resize({ width }).png().toBuffer();

export const svgDoc = (w, h, body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
