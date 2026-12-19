/**
 * "Adapt to this site": what a theme made for another page actually is, read from the theme itself. How rich it is
 * (its intensity) is judged from what it has, how many pictures, how much motion, with the level stored on it (or
 * named in its title, as the website's themes are) as a guide only: a stored level can be missing, or out of step
 * with what the theme became after it was edited.
 */
import { tokensIn } from '../shared/art';
import { levelOf, ULTRA_LEVEL, type Design } from '../shared/types';

/** What a theme's CSS shows of its richness. */
export interface ThemeLook {
  /** Different pictures in it (embedded ones and stored ones). */
  pictures: number;
  /** Animations it defines. */
  animations: number;
  /** The intensity that look amounts to: 1 Subtle, 2 Themed, 3 Bold (never Ultra: that is only ever asked for). */
  level: number;
}

export function themeLook(css: string, ops: unknown = []): ThemeLook {
  const text = `${css}\n${JSON.stringify(ops ?? [])}`;
  // (an SVG written into the CSS has quotes of the other kind inside it: each is read to the quote that closes it;
  // one written bare, as the sanitiser writes it, has its spaces and quotes escaped)
  const embedded = new Set(Array.from(css.matchAll(/url\(\s*(?:"(data:image\/[^"]{20,})"|'(data:image\/[^']{20,})'|(data:image\/(?:\\.|[^)\s"'\\]){20,}))/gi), (m) => m[1] ?? m[2] ?? (m[3] ?? '').replace(/\\(.)/g, '$1')));
  for (const o of Array.isArray(ops) ? ops : []) if (typeof (o as { src?: unknown })?.src === 'string' && /^data:image\//i.test((o as { src: string }).src)) embedded.add((o as { src: string }).src);
  const pictures = embedded.size + tokensIn(text).length;
  const animations = new Set(Array.from(css.matchAll(/@keyframes\s+([\w-]+)/g), (m) => m[1])).size;
  // Subtle: colours and type, at most one small ornament, nothing moves. Bold: a scene that moves. Themed: between.
  const level = pictures <= 1 && animations === 0 ? 1 : animations >= 2 || (animations >= 1 && pictures >= 3) ? 3 : 2;
  return { pictures, animations, level };
}

const NAMED: Record<string, number> = { subtle: 1, themed: 2, bold: 3, ultra: 4 };
/** The level a theme's title ends with ("… · Themed"), as the website's themes are named. */
export const namedLevel = (name: string): number | undefined => NAMED[/(?:·|-|–|:)\s*(subtle|themed|bold|ultra)\s*$/i.exec(name.trim())?.[1]?.toLowerCase() ?? ''];

/**
 * The intensity to adapt a theme at. Its own level (stored, or named in its title) is a guide: it stands unless the
 * theme plainly looks two steps away from it. With no level of its own, it is what the theme looks like.
 */
export function adaptLevel(d: Pick<Design, 'css' | 'ops' | 'name'> & Partial<Pick<Design, 'level' | 'intensity'>>): number {
  const look = themeLook(d.css, d.ops).level;
  const own = levelOf(d as Design) ?? namedLevel(d.name);
  if (own === undefined) return look;
  if (own === ULTRA_LEVEL) return look >= 2 ? own : look;
  return Math.abs(own - look) >= 2 ? look : own;
}
