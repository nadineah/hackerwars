// Walks a theme through many pages and states of its website (tours.mjs) and photographs each, as the extension would show it.
//   node tour.mjs <theme id part> <out folder> [--dark] [--only a,b]
// Writes <out>/<theme>-<step>.png and contact sheets <out>/<theme>-sheet<N>.jpg (four steps a sheet).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTheme, loadCollections, themeId, withPictures } from './build.mjs';
import { launch, sleep } from './cdp.mjs';
import { asExtension } from './extension.mjs';
import { TOURS } from './tours.mjs';

const args = process.argv.slice(2);
const rules = await import(pathToFileURL(path.join(import.meta.dirname, '.cache/theme-core.mjs')).href);
let found = null;
for (const c of await loadCollections()) for (const t of c.themes) if (themeId(c, t).includes(args[0])) found ??= [c, t];
const [c, t] = found;
const id = themeId(c, t);
const css = asExtension(withPictures(await buildTheme(c, t, rules)));
const out = args[1];
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
fs.mkdirSync(out, { recursive: true });
const steps = TOURS[t.site].filter((s) => !only || only.includes(s.name));
const b = await launch({ width: 1280, height: 800 });
const { page } = b;
const shots = [];
try {
  await page.scheme(args.includes('--dark') ? true : args.includes('--light') ? false : !!(t.palette ?? c.palette).dark);
  for (const s of steps) {
    try {
      await Promise.race([
        (async () => {
          await page.goto(s.url, s.wait ?? 6000);
          await page.css(css);
          await sleep(1200);
          // (a headless page has no running clock: end the fades the theme starts, as a real screen would)
          await page.eval(`document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish())`).catch(() => {});
          if (s.scroll) { await page.wheel(s.scroll); await sleep(1500); }
          if (s.js) { const r = await page.eval(s.js); if (r !== undefined && r !== true) console.log(`  ${s.name}: ${JSON.stringify(r)}`); await sleep(s.after ?? 1500); }
          if (s.type) { await page.type(s.type); await sleep(1800); }
          const file = path.join(out, `${id}-${s.name}.png`);
          await page.eval(`document.getAnimations().filter((a) => a instanceof CSSTransition).forEach((a) => a.finish())`).catch(() => {});
          await page.shot(file);
          shots.push([s.name, file]);
        })(),
        sleep(70_000).then(() => { throw new Error('timed out'); }),
      ]);
    } catch (e) {
      console.log(`  ${s.name}: FAILED ${e.message}`);
    }
  }
} finally {
  await b.close();
}
const sharp = createRequire(path.join(import.meta.dirname, '../../web/package.json'))('sharp');
for (let i = 0; i < shots.length; i += 4) {
  const part = shots.slice(i, i + 4);
  const tiles = await Promise.all(part.map(async ([, file], k) => ({ input: await sharp(file).resize(800).toBuffer(), left: (k % 2) * 800, top: Math.floor(k / 2) * 500 })));
  await sharp({ create: { width: 1600, height: part.length > 2 ? 1000 : 500, channels: 3, background: '#888' } }).composite(tiles).jpeg({ quality: 84 }).toFile(path.join(out, `${id}-sheet${i / 4}.jpg`));
  console.log(`${id}-sheet${i / 4}: ${part.map(([n]) => n).join(', ')}`);
}
