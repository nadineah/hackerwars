import sharp from 'sharp';
import { newId, type Db, type Reads } from './db';
import { getFile, putFile } from './files';
import { AppError, forbidden, notFound } from './validation';

import { MAX_UPLOAD_BYTES } from './upload-limits';
export { MAX_UPLOAD_BYTES };
export const MAX_PIXELS = 40_000_000; // guards against decompression bombs
const PREVIEW_MAX_EDGE = 1600;
/** Artwork in a theme may fill a whole window; it has to fit in what the extension keeps. */
const ART_MAX_EDGE = 2560;
const ART_MAX_BYTES = 1_400_000;
const AVATAR_EDGE = 256;

export interface ProcessedImage {
  data: Buffer;
  mime: 'image/webp';
  width: number;
  height: number;
}

/** Identifies the real format from magic bytes; the filename and declared type are never trusted. */
export function sniffImage(buf: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null; // includes SVG, GIF, PDF, HTML, executables...
}

/** Common video containers, by their magic bytes (MP4/MOV/3GP, WebM/MKV, AVI, Ogg, MPEG, FLV, ASF/WMV). Only still pictures are taken. */
export function looksLikeVideo(buf: Buffer): boolean {
  const at = (o: number, s: string) => buf.length >= o + s.length && buf.subarray(o, o + s.length).toString('latin1') === s;
  return at(4, 'ftyp') || (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) || (at(0, 'RIFF') && at(8, 'AVI ')) || at(0, 'OggS') || (buf.length >= 4 && (buf.readUInt32BE(0) === 0x000001ba || buf.readUInt32BE(0) === 0x000001b3)) || at(0, 'FLV') || (buf.length >= 4 && buf.readUInt32BE(0) === 0x3026b275);
}

/** An animated PNG (an acTL chunk before the picture data) or WebP (an ANIM chunk, or the VP8X animation flag). */
export function isAnimated(buf: Buffer): boolean {
  const kind = sniffImage(buf);
  if (kind === 'png') {
    for (let o = 8; o + 8 <= buf.length; ) {
      const len = buf.readUInt32BE(o);
      const type = buf.subarray(o + 4, o + 8).toString('latin1');
      if (type === 'acTL') return true;
      if (type === 'IDAT' || type === 'IEND') return false;
      o += 12 + len;
    }
    return false;
  }
  if (kind === 'webp') {
    if (buf.length >= 21 && buf.subarray(12, 16).toString('latin1') === 'VP8X' && (buf[20] & 0x02) !== 0) return true;
    for (let o = 12; o + 8 <= buf.length; ) {
      const type = buf.subarray(o, o + 4).toString('latin1');
      if (type === 'ANIM' || type === 'ANMF') return true;
      o += 8 + buf.readUInt32LE(o + 4) + (buf.readUInt32LE(o + 4) % 2);
    }
  }
  return false;
}

/**
 * Validates and RE-ENCODES an uploaded raster image: always decoded and written fresh as WebP, which
 * drops EXIF/location/other metadata and any payload hidden in the original file. SVG is not accepted.
 */
export async function processImage(input: Buffer, kind: 'preview' | 'avatar' | 'art'): Promise<ProcessedImage> {
  if (input.length === 0) throw new AppError(400, 'That file is empty.');
  if (input.length > MAX_UPLOAD_BYTES) throw new AppError(413, `Images can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  if (looksLikeVideo(input)) throw new AppError(415, 'Videos aren’t accepted. Please upload a still PNG, JPEG or WebP picture.');
  if (!sniffImage(input)) throw new AppError(415, 'Please upload a PNG, JPEG or WebP image. (SVG and other formats are not accepted.)');
  if (isAnimated(input)) throw new AppError(415, 'Animated pictures aren’t accepted. Please upload a still PNG, JPEG or WebP picture.');
  try {
    const meta = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata();
    if (!meta.width || !meta.height) throw new Error('no dimensions');
    if ((meta.pages ?? 1) > 1) throw new AppError(415, 'Animated pictures aren’t accepted. Please upload a still PNG, JPEG or WebP picture.');
    if (kind === 'preview' && (meta.width < 320 || meta.height < 200)) {
      throw new AppError(400, 'Preview images should be at least 320 by 200 pixels so they are readable.');
    }
    const pipeline =
      kind === 'avatar'
        ? sharp(input, { limitInputPixels: MAX_PIXELS }).rotate().resize(AVATAR_EDGE, AVATAR_EDGE, { fit: 'cover' })
        : sharp(input, { limitInputPixels: MAX_PIXELS }).rotate().resize({ width: kind === 'art' ? ART_MAX_EDGE : PREVIEW_MAX_EDGE, height: kind === 'art' ? ART_MAX_EDGE : PREVIEW_MAX_EDGE, fit: 'inside', withoutEnlargement: true });
    // No .withMetadata(): sharp strips metadata by default.
    let { data, info } = await pipeline.clone().webp({ quality: kind === 'art' ? 90 : 82 }).toBuffer({ resolveWithObject: true });
    for (const quality of [80, 65, 45]) {
      if (kind !== 'art' || data.length <= ART_MAX_BYTES) break;
      ({ data, info } = await pipeline.clone().webp({ quality }).toBuffer({ resolveWithObject: true }));
    }
    if (kind === 'art' && data.length > ART_MAX_BYTES) throw new AppError(413, 'That picture is too detailed to share. Try a simpler one.');
    return { data, mime: 'image/webp', width: info.width, height: info.height };
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(400, 'That image could not be read. Try saving it again as a PNG or JPEG.');
  }
}

/** Keeps a picture; `hash` for artwork, which themes name it by. */
export async function storeMedia(db: Db, ownerId: string, img: ProcessedImage, hash: string | null = null): Promise<{ id: string }> {
  const id = newId();
  await putFile(id, img.data);
  await db.tx(async (t) => {
    const known = hash ? await t.get('pictures', hash) : null;
    t.set('media', { id, ownerId, mime: img.mime, width: img.width, height: img.height, bytes: img.data.length, hash, createdAt: Date.now() });
    if (hash && !known) t.set('pictures', { id: hash, mediaId: id });
  });
  return { id };
}

export async function readMedia(db: Reads, id: string): Promise<{ data: Buffer; mime: string } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const m = await db.get('media', id);
  // (held: nobody sees it, whoever they are)
  const data = m && !m.heldBy && (await getFile(id));
  return data ? { data, mime: m.mime } : null;
}

/** A user may only attach media they uploaded themselves. */
export async function requireOwnMedia(db: Reads, userId: string, mediaId: string): Promise<void> {
  const m = await db.get('media', mediaId);
  if (!m) throw notFound('That image');
  if (m.ownerId !== userId) throw forbidden('You can only use images you uploaded.');
}
