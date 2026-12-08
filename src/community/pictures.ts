import { drawingIn, drawingProblem, LIMITS, MAX_PICTURES, pictureHashes, replacePictures } from '../../theme-core/src';
import { artKey, isArtDataUrl, newArtToken, tokensIn, type ArtRecord } from '../shared/art';

/** Pictures travelling with shared themes: out with a theme being shared, and in with one being installed. */

const MAX_BYTES = 1_500_000;
/** Nothing at all, in place of a picture that cannot come along. */
const NOTHING = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";

/** A design's CSS to share, and the pictures the website is to take in for it (named by their tokens until it has). */
export function forSharing(css: string, art: Map<string, ArtRecord>): { css: string; pictures: { token: string; data: string }[] } {
  const pictures: { token: string; data: string }[] = [];
  let out = css;
  for (const token of tokensIn(css)) {
    const data = art.get(token)?.data ?? '';
    const drawing = drawingIn(data);
    const photo = /^data:image\/(webp|png|jpeg);base64,/.test(data);
    if (photo && pictures.length < MAX_PICTURES) pictures.push({ token, data });
    else out = out.split(token).join(drawing !== null && !drawingProblem(drawing) && data.length <= LIMITS.dataUriChars ? data : NOTHING);
  }
  return { css: out, pictures };
}

const hex = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Downloads a theme's pictures, checks each against its fingerprint, and keeps them; the CSS then names them as this browser does. */
export async function bringIn(css: string, origin: string, get: typeof fetch, save: (items: Record<string, ArtRecord>) => Promise<void>): Promise<string> {
  const hashes = pictureHashes(css);
  if (!hashes.length) return css;
  if (hashes.length > MAX_PICTURES) throw new Error('too many pictures');
  const tokens = new Map<string, string>();
  const items: Record<string, ArtRecord> = {};
  await Promise.all(
    hashes.map(async (hash) => {
      const res = await get(`${origin}/api/v1/pictures/${hash}`, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000) });
      if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('a picture could not be downloaded');
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_BYTES || (await hex(bytes)) !== hash) throw new Error('a picture is not the one that was published');
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const data = `data:image/webp;base64,${btoa(s)}`;
      if (!isArtDataUrl(data)) throw new Error('a picture could not be read');
      const token = newArtToken();
      tokens.set(hash, token);
      items[artKey(token)] = { data, w: 0, h: 0, prompt: 'A picture that came with a shared theme' };
    }),
  );
  await save(items);
  return replacePictures(css, (h) => tokens.get(h)!);
}
