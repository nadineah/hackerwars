// Several screenshots on one sheet, two to a row, each labelled: for looking over a batch at once.
//   node sheet.mjs out.jpg a.png b.png ... [--width 720]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.join(here, '../../web/package.json'))('sharp');
const args = process.argv.slice(2);
const wi = args.indexOf('--width');
const W = wi >= 0 ? Number(args.splice(wi, 2)[1]) : 720;
const [out, ...files] = args;
const cols = files.length === 1 ? 1 : 2;
const tiles = [];
for (const f of files) {
  const img = sharp(f).resize({ width: W });
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
  tiles.push({ data, h: info.height, label: path.basename(f).replace(/\.(png|jpg)$/, '') });
}
const rowH = [];
for (let i = 0; i < tiles.length; i += cols) rowH.push(Math.max(...tiles.slice(i, i + cols).map((t) => t.h)) + 26);
const H = rowH.reduce((a, b) => a + b, 0);
const comp = [];
let y = 0;
tiles.forEach((t, i) => {
  const x = (i % cols) * (W + 8);
  if (i && i % cols === 0) y += rowH[i / cols - 1];
  const esc = t.label.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  comp.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="24"><rect width="100%" height="100%" fill="#222"/><text x="8" y="17" font-family="Segoe UI,Arial" font-size="14" fill="#fff">${esc}</text></svg>`), left: x, top: y });
  comp.push({ input: t.data, left: x, top: y + 24 });
});
await sharp({ create: { width: cols * W + (cols - 1) * 8, height: H, channels: 3, background: '#444' } }).composite(comp).jpeg({ quality: 82 }).toFile(out);
console.log(out);
