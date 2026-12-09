// Draws the homepage's worlds into public/worlds: node site/art/build.mjs  (only needed when a drawing changes)
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kawaii from './kawaii.mjs';
import * as night from './night.mjs';
import * as panda from './panda.mjs';
import * as storybook from './storybook.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.join(here, '../../web/package.json'))('sharp');
const out = path.join(here, '../public/worlds');
await mkdir(out, { recursive: true });
let total = 0;
const save = async (name, img) => {
  const data = await img.toBuffer();
  total += data.length;
  await writeFile(path.join(out, name), data);
};
for (const [name, world] of Object.entries({ panda, storybook, kawaii, night })) {
  const scene = Buffer.from(world.scene());
  await save(`${name}.webp`, sharp(scene).resize(2000).webp({ quality: 78 }));
  await save(`${name}-small.webp`, sharp(scene).resize(720).webp({ quality: 74 }));
  // (the middle of it)
  const square = await sharp(Buffer.from(world.phone())).extract({ left: 625, top: 200, width: 1150, height: 1150 }).toBuffer();
  await save(`${name}-phone.webp`, sharp(square).resize(900).webp({ quality: 78 }));
  if (world.outside) await save(`${name}-outside.webp`, sharp(Buffer.from(world.outside())).resize(2000).webp({ quality: 78 }));
  for (const [sprite, [w, , draw]] of Object.entries(world.sprites)) await save(`${name}-${sprite}.webp`, sharp(Buffer.from(draw())).resize(Math.min(w, 520)).webp({ quality: 84, alphaQuality: 88 }));
}
// some of them in a row, for emails (which want a PNG): each cut to what is drawn, all standing on the same line
const row = [[panda.sprites.sit, 220, 0], [night.sprites.owl, 185, 0], [storybook.sprites.balloon, 200, 0], [kawaii.sprites.neko, 220, 0]];
const friends = await Promise.all(row.map(async ([[, , draw], height, up], i) => {
  const drawn = await sharp(Buffer.from(draw())).png().trim().toBuffer();
  const { data, info } = await sharp(drawn).resize({ height }).png().toBuffer({ resolveWithObject: true });
  return { input: data, left: Math.round(120 + i * 240 - info.width / 2), top: 270 - height - up };
}));
await writeFile(path.join(here, '../public/friends.png'), await sharp({ create: { width: 960, height: 276, channels: 4, background: '#0000' } }).composite(friends).png({ palette: true, quality: 90 }).toBuffer());
console.log(`worlds drawn, ${Math.round(total / 1024)} KB in all`);
