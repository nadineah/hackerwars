import { drawingIn, drawingProblem, LIMITS, MAX_PICTURES, pictureHashes, replacePictures } from '../../theme-core/src';
import { artKey, isArtDataUrl, newArtToken, tokensIn, type ArtRecord } from '../shared/art';

/** Pictures travelling with shared themes: out with a theme being shared, and in with one being installed. */

const MAX_BYTES = 1_500_000;
/** Nothing at all, in place of a picture that cannot come along. No quotes or spaces: it must fit url(...) written any way. */
const NOTHING = 'data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27/%3E';

/** A design's CSS to share, and the pictures the website is to take in for it (named by their tokens until it has). */
export function forSharing(css: string, art: Map<string, ArtRecord>): { css: string; pictures: { token: string; data: string }[]; left: string[] } {
  const pictures: { token: string; data: string }[] = [];
  const left: string[] = [];
  let out = css;
  for (const token of tokensIn(css)) {
    const data = art.get(token)?.data ?? '';
    const drawing = drawingIn(data);
    const photo = /^data:image\/(webp|png|jpeg);base64,/.test(data);
    if (photo && pictures.length < MAX_PICTURES) {
      pictures.push({ token, data });
      continue;
    }
    const problem = drawing === null ? null : drawingProblem(drawing);
    const why = !data
      ? 'A picture is missing from the extension (it may have been deleted).'
      : photo
        ? `A painted picture was left out: a theme can have up to ${MAX_PICTURES}.`
        : problem === null
          ? 'A picture was left out: only painted pictures and drawings can be shared.'
          : problem
            ? `A drawing was left out: it ${problem}.`
            : data.length > LIMITS.dataUriChars
              ? `A drawing was left out: it is too detailed to share (${Math.round(data.length / 1000)} KB, the limit is ${LIMITS.dataUriChars / 1000} KB).`
              : '';
    if (why) left.push(why);
    out = out.split(token).join(why ? NOTHING : data);
  }
  return { css: out, pictures, left };
}

const hex = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

/** A theme's pictures, downloaded and checked against their fingerprints, by fingerprint; not kept yet. */
export type Pictures = Map<string, ArtRecord>;

export async function fetchPictures(hashes: string[], origin: string, get: typeof fetch): Promise<Pictures> {
  if (hashes.length > MAX_PICTURES) throw new Error('too many pictures');
  const pictures: Pictures = new Map();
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
      pictures.set(hash, { data, w: 0, h: 0, prompt: 'A picture that came with a shared theme' });
    }),
  );
  return pictures;
}

/** Pictures sent with a theme (base64), each checked as a downloaded one is: size, and that it is the picture its hash names. */
export async function readPictures(given: { hash?: unknown; data?: unknown }[]): Promise<Pictures> {
  if (given.length > MAX_PICTURES) throw new Error('too many pictures');
  const pictures: Pictures = new Map();
  for (const g of given) {
    if (typeof g.hash !== 'string' || !/^[0-9a-f]{64}$/.test(g.hash) || typeof g.data !== 'string' || g.data.length > (MAX_BYTES * 4) / 3 + 4) throw new Error('a picture could not be read');
    const bin = atob(g.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length > MAX_BYTES || (await hex(bytes)) !== g.hash) throw new Error('a picture is not the one that was submitted');
    const data = `data:image/webp;base64,${g.data}`;
    if (!isArtDataUrl(data)) throw new Error('a picture could not be read');
    pictures.set(g.hash, { data, w: 0, h: 0, prompt: 'A picture that came with a submitted theme' });
  }
  return pictures;
}

/** A theme's CSS naming its pictures as this browser does, and those pictures by that name. */
export function placePictures(css: string, pictures: Pictures): { css: string; art: Map<string, ArtRecord> } {
  const tokens = new Map<string, string>();
  const art = new Map<string, ArtRecord>();
  for (const hash of pictureHashes(css)) {
    const picture = pictures.get(hash);
    if (!picture) throw new Error('a picture is missing');
    const token = newArtToken();
    tokens.set(hash, token);
    art.set(token, picture);
  }
  return { css: replacePictures(css, (h) => tokens.get(h)!), art };
}

/** Keeps a theme's pictures in this browser; the CSS then names them as it does. */
export async function bringIn(css: string, pictures: Pictures, save: (items: Record<string, ArtRecord>) => Promise<void>): Promise<string> {
  const placed = placePictures(css, pictures);
  if (placed.art.size) await save(Object.fromEntries([...placed.art].map(([token, picture]) => [artKey(token), picture])));
  return placed.css;
}
