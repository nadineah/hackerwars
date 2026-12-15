import sharp from 'sharp';
import { drawingIn, drawingProblem } from '../../../../theme-core/src';

/** The detailed drawings in a theme's CSS, side by side in one picture, for the check before publishing; null without any. */
const DETAILED = 1500;
const MOST = 16;
const EDGE = 320;

/**
 * A url() as the CSS check writes it back (theme-core: the stored CSS is its normal form): characters such as spaces and
 * quotes escaped with a backslash. Undone here, or no drawing would be found in stored CSS at all.
 */
const unescapeUrl = (u: string): string => u.replace(/\\([^0-9a-fA-F\n])/g, '$1');

/** Every drawing in a theme's CSS that a browser would draw (the ones the CSS check allows), each once. */
export function drawingsOf(css: string): string[] {
  return [...new Set([...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]))]
    .map((u) => drawingIn(unescapeUrl(u)))
    .filter((s): s is string => s !== null && !drawingProblem(s));
}

export async function drawingsPicture(css: string): Promise<Buffer | null> {
  const svgs = [...new Set([...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/g)].map((m) => m[1] ?? m[2] ?? m[3]))]
    .map((u) => drawingIn(unescapeUrl(u)))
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
