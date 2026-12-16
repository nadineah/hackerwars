/**
 * The pictures inside a shared theme's CSS. Photos and fonts (whose letters can be drawn as anything) may not be embedded:
 * a real picture is uploaded on its own, where it can be looked at. Small vector drawings may be, if what they show is
 * all in them: nothing loaded, nothing nested, nothing written so that a check cannot read it.
 */
const SVG = /^data:image\/svg\+xml((?:;[\w=-]+)*),([\s\S]*)$/i;

/** The drawing in a data: address, as text; null when it is not one, or cannot be read. */
export function drawingIn(url: string): string | null {
  const m = SVG.exec(url.trim());
  if (!m) return null;
  try {
    if (!/;base64/i.test(m[1])) return decodeURIComponent(m[2].replace(/%(?![0-9a-f]{2})/gi, '%25'));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(m[2].replace(/%([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\s+/g, '')), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Why a drawing may not be in a theme, or '' when it may. */
export function drawingProblem(svg: string): string {
  if (!/^\s*(?:<\?xml[^>]*\?>\s*)?<svg[\s>]/i.test(svg)) return 'is not a plain SVG drawing';
  // written another way, the checks below could not see what it says
  if (/&#|&(?!amp;|lt;|gt;|quot;|apos;)\w+;|<!|<\?(?!xml\s)|\\/i.test(svg.replace(/^\s*<!--[\s\S]*?-->/, ''))) return 'uses codes or declarations that hide what it draws';
  if (/<\s*(?:[\w.-]+:)?(?:image|feimage|foreignobject|script|iframe|embed|object|video|audio|canvas|font|glyph|font-face|handler)\b/i.test(svg)) return 'contains something other than simple shapes';
  if (/\son\w+\s*=/i.test(svg)) return 'contains a script';
  // CSS inside it may style and animate its shapes, never bring anything in (url() and data: are checked below)
  for (const m of svg.matchAll(/<\s*(?:[\w.-]+:)?style\b[^>]*>([\s\S]*?)<\s*\/\s*(?:[\w.-]+:)?style\s*>/gi)) {
    if (/@import|@font-face|@namespace|image-set|cross-fade|\belement\s*\(|\bimage\s*\(/i.test(m[1])) return 'has CSS that loads something';
  }
  // animation may move, fade, resize and recolour its shapes, but never change a link (it could point somewhere else)
  for (const m of svg.matchAll(/<\s*(?:[\w.-]+:)?(?:animate\w*|set)\b([^>]*)>/gi)) {
    if (/\battributeName\s*=\s*["'][^"']*href/i.test(m[1])) return 'animates a link';
  }
  // a link may only point inside the drawing
  if (/(?:href|src)\s*=\s*(?!["']#[\w-]+["'])/i.test(svg) || /url\(\s*(?!["']?#)/i.test(svg) || /data:|https?:(?!\/\/www\.w3\.org\/)/i.test(svg)) return 'loads or contains another picture';
  return '';
}

/** A picture that comes with a theme, named by its fingerprint: url("ww-pic:<sha-256>"). The theme's own fingerprint covers these names. */
const PICTURE = /ww-pic:([0-9a-f]{64})/g;
export const isPictureUrl = (url: string): boolean => /^ww-pic:[0-9a-f]{64}$/.test(url.trim());
export const pictureHashes = (css: string): string[] => [...new Set([...css.matchAll(PICTURE)].map((m) => m[1]))];
export const replacePictures = (css: string, by: (hash: string) => string): string => css.replace(PICTURE, (_, h: string) => by(h));
export const MAX_PICTURES = 6;
