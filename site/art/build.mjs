// Draws the homepage's worlds into public/worlds: node site/art/build.mjs  (only needed when a drawing changes)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
  for (const [sprite, [w, , draw]] of Object.entries(world.sprites)) await save(`${name}-${sprite}.webp`, sharp(Buffer.from(draw())).resize(Math.min(w, 520)).webp({ quality: 84, alphaQuality: 88 }));
}
console.log(`worlds drawn, ${Math.round(total / 1024)} KB in all`);

// The extension's illustrator draws with the same tools, and learns from two of these worlds (src/illustrator).
const plain = async (file) => (await readFile(path.join(here, file), 'utf8')).replaceAll('\r\n', '\n').replace(/^import .*\n/gm, '').replace(/^export /gm, '');
/** A world as the illustrator would write it. */
const lesson = async (name, scene) => {
  const text = (await plain(`${name}.mjs`)).replace(/^function scene\(\) \{/m, `pictures.${scene} = () => {`).trim();
  return `${text}\nfor (const [id, [, , draw]] of Object.entries(sprites)) pictures[id] = draw;\n`;
};
const teach = path.join(here, '../../src/illustrator');
await writeFile(path.join(teach, 'kit.txt'), (await plain('kit.mjs')).replace(/^\/\/ .*\n/, ''));
await writeFile(path.join(teach, 'lesson-night.txt'), await lesson('night', 'forest'));
await writeFile(path.join(teach, 'lesson-storybook.txt'), await lesson('storybook', 'mountains'));
