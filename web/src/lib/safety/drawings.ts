import { Resvg } from '@resvg/resvg-js';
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

/** Moves in it: SMIL elements, or CSS animation and transitions. */
export const isAnimated = (svg: string): boolean =>
  /<\s*(?:[\w.-]+:)?(?:animate\w*|set)\b|@keyframes|\banimation\s*:|\btransition\s*:/i.test(
    // (the extension adds a rule to every drawing that stops motion for people who ask for less; it moves nothing)
    svg.replace('@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}', ''),
  );

/**
 * A drawing as the checks look at it. A still picture sees one moment, so a moving drawing could fade something in later:
 * its animation is taken out, every part is made fully visible, and its frame is widened to everything it draws (wholeDrawing),
 * so what it can show later, faded in or slid in from outside, is in the one picture.
 * (Admins also see it moving on the review page.)
 */
export function forReview(svg: string): string {
  if (!isAnimated(svg)) return svg;
  const still = svg
    .replace(/<\s*((?:[\w.-]+:)?(?:animate\w*|set))\b[^>]*\/\s*>/gi, '')
    .replace(/<\s*((?:[\w.-]+:)?(?:animate\w*|set))\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  const show = '<style>*{opacity:1!important;fill-opacity:1!important;stroke-opacity:1!important;visibility:visible!important;animation:none!important;transition:none!important}</style>';
  return wholeDrawing(still.replace(/<\s*\/\s*(?:[\w.-]+:)?svg\s*>\s*$/i, `${show}$&`));
}

type Box = { x: number; y: number; w: number; h: number };

/** Its visible frame (viewBox, else width and height), and the box around everything it draws, wherever that is. */
export function extent(svg: string): { frame: Box | null; whole: Box | null } {
  const root = svg.match(/<\s*(?:[\w.-]+:)?svg\b[^>]*>/i)?.[0] ?? '';
  const attr = (n: string) => root.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  const vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const [w, h] = [parseFloat(attr('width') ?? ''), parseFloat(attr('height') ?? '')];
  const frame = vb?.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : w > 0 && h > 0 ? { x: 0, y: 0, w, h } : null;
  let whole: Box | null = null;
  try {
    const b = new Resvg(svg, { font: { loadSystemFonts: false } }).getBBox();
    if (b && b.width > 0 && b.height > 0) whole = { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch {
    /* one that cannot be measured is drawn as it is */
  }
  return { frame, whole };
}

/** How much bigger than its frame everything it draws is (1 when it all fits): far outside is worth a look. */
export function spread(svg: string): number {
  const { frame, whole } = extent(svg);
  if (!frame || !whole) return 1;
  const x0 = Math.min(frame.x, whole.x), y0 = Math.min(frame.y, whole.y);
  const x1 = Math.max(frame.x + frame.w, whole.x + whole.w), y1 = Math.max(frame.y + frame.h, whole.y + whole.h);
  return Math.max((x1 - x0) / frame.w, (y1 - y0) / frame.h);
}

/**
 * The drawing with its frame widened to show everything it draws: a moving drawing can keep shapes outside its frame
 * and slide them in later, and the still picture the checks see must have them too.
 */
export function wholeDrawing(svg: string): string {
  const { frame, whole } = extent(svg);
  if (!whole) return svg;
  const f = frame ?? whole;
  const x0 = Math.min(f.x, whole.x), y0 = Math.min(f.y, whole.y);
  const w = Math.max(f.x + f.w, whole.x + whole.w) - x0, h = Math.max(f.y + f.h, whole.y + whole.h) - y0;
  if (frame && x0 === frame.x && y0 === frame.y && w === frame.w && h === frame.h) return svg;
  const scale = 1024 / Math.max(w, h);
  return svg.replace(/<\s*((?:[\w.-]+:)?svg)\b([^>]*)>/i, (_m, tag: string, attrs: string) =>
    `<${tag}${attrs.replace(/\s(?:viewBox|width|height|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/gi, '')} viewBox="${x0} ${y0} ${w} ${h}" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}">`,
  );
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
      tiles.push(await sharp(Buffer.from(forReview(s)), { limitInputPixels: 40_000_000 }).resize(EDGE, EDGE, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer());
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
