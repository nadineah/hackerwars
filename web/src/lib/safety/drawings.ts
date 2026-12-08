import sharp from 'sharp';
import { drawingIn, drawingProblem } from '../../../../theme-core/src';

/** The detailed drawings in a theme's CSS, side by side in one picture, for the check before publishing; null without any. */
const DETAILED = 1500;
const MOST = 16;
const EDGE = 320;

export async function drawingsPicture(css: string): Promise<Buffer | null> {
  const svgs = [...new Set([...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]))]
    .map((u) => drawingIn(u.replace(/\\(["'()])/g, '$1')))
    .filter((s): s is string => s !== null && s.length >= DETAILED && !drawingProblem(s))
    .sort((a, b) => b.length - a.length)
    .slice(0, MOST);
  const tiles: Buffer[] = [];
  for (const s of svgs) {
    try {
      tiles.push(await sharp(Buffer.from(s), { limitInputPixels: 40_000_000 }).resize(EDGE, EDGE, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer());
    } catch {
      /* one that cannot be drawn shows nothing in a browser either */
    }
  }
  if (!tiles.length) return null;
  const across = Math.ceil(Math.sqrt(tiles.length));
  return sharp({ create: { width: across * EDGE, height: Math.ceil(tiles.length / across) * EDGE, channels: 3, background: '#ffffff' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % across) * EDGE, top: Math.floor(i / across) * EDGE })))
    .webp({ quality: 85 })
    .toBuffer();
}
