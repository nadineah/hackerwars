// Makes the waitlist page's card pictures (site/public/showcase/<look>/<card>.webp) from the themes' final screenshots.
// The cards per look are the collection's own themes (site/src/home/showcase.ts CARDS keeps the same list, with labels);
// `plain` is the websites as they usually are: the before pictures. 16:9, cut from the top of the 1440x900 screenshot.
//   node showcase.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT } from './build.mjs';
import { themeFolders } from './audit.mjs';

const REPO = path.join(ROOT, '..');
const sharp = createRequire(path.join(REPO, 'web/package.json'))('sharp');
const OUT = path.join(REPO, 'site/public/showcase');

/** [theme id, before|after] per card, in the order of CARDS in site/src/home/showcase.ts. */
const CARDS = {
  plain: [['panda-tea-house-ultra-youtube', 'before'], ['panda-tea-house-bold-twitch', 'before'], ['kawaii-dream-subtle-roblox', 'before'], ['storybook-sunrise-subtle-spotify', 'before']],
  panda: ['panda-tea-house-ultra-youtube', 'panda-tea-house-bold-twitch', 'panda-tea-house-subtle-calendar', 'panda-youtube'],
  night: ['enchanted-night-subtle-youtube', 'enchanted-night-themed-twitch', 'enchanted-night-bold-roblox', 'enchanted-night-ultra-spotify'],
  kawaii: ['kawaii-dream-bold-youtube', 'kawaii-dream-themed-twitch', 'kawaii-dream-ultra-pinterest', 'kawaii-dream-subtle-roblox'],
  storybook: ['storybook-sunrise-themed-calendar', 'storybook-sunrise-ultra-twitch', 'storybook-sunrise-bold-roblox', 'storybook-sunrise-subtle-spotify'],
};

const folders = themeFolders();
let made = 0;
for (const [look, cards] of Object.entries(CARDS)) {
  fs.mkdirSync(path.join(OUT, look), { recursive: true });
  for (const [i, card] of cards.entries()) {
    const [id, role] = Array.isArray(card) ? card : [card, 'after'];
    const file = path.join(folders.get(id) ?? '', 'screenshots', `${role}.png`);
    const out = path.join(OUT, look, `${i}.webp`);
    if (!fs.existsSync(file)) { console.log('missing', look, i, id, role); fs.rmSync(out, { force: true }); continue; }
    const { width } = await sharp(file).metadata();
    await sharp(file).extract({ left: 0, top: 0, width, height: Math.round((width * 9) / 16) }).resize({ width: 1280 }).webp({ quality: 82 }).toFile(out);
    made++;
  }
}
console.log(`${made} card pictures in site/public/showcase`);
