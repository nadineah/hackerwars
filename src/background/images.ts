import { madeNext, MAX_ART_DATA_CHARS, MAX_ART_PER_DESIGN, type ArtRecord } from '../shared/art';
import type { Usage } from '../shared/types';
import { askServer, VIA_ACCOUNT } from './account';
import { failed, watched, whenThereIsRoom } from './net';

/**
 * Illustration generation (OpenAI's image model, asked for by Claude or by an OpenAI model). The design model describes the pictures it wants; this turns
 * those descriptions into small, locally stored images. Nothing from the page is sent: only the model's descriptions.
 */
/** OpenAI's current image models: gpt-image-2.5-flare (fast, high-quality everyday generation) and gpt-image-2.5-sunburst (editing precision). gpt-image-1 was shut down. */
export const IMAGE_MODEL = 'gpt-image-2.5-flare';

export type Shape = 'wide' | 'tall' | 'square';
/** Image quality: the main cost lever (low is several times cheaper than medium). */
export type Quality = 'low' | 'medium' | 'high';
/** How large the picture shows on the page; decides how small it is stored (and sent back to the design model). */
export type DisplaySize = 'small' | 'medium' | 'large';

export interface IllustrationSpec {
  /** The name the design model gave it (lowercase letters, digits, hyphens). */
  id: string;
  prompt: string;
  shape: Shape;
  transparent: boolean;
  /** Defaults to medium. */
  quality?: Quality;
  /** Defaults to the long edge for its shape (large). */
  size?: DisplaySize;
  /** Where and how the design model will use it (for the design model's second look). */
  use?: string;
  /** An existing picture's token (ww-asset-art:...) to change instead of painting from scratch. */
  editOf?: string;
  /**
   * The user's own picture this one is painted from (base64 JPEG, made small: index.ts referencePhoto). It goes to the
   * image model beside the words (owner, 2026-12-31: a pet was painted from a description alone).
   */
  photo?: string;
}

/** Said with a painting that is made from the user's own picture. */
export const PAINT_FROM_PHOTO =
  "The attached photo is the reference. What the description takes from it (a subject, its colours, its style, its mood), take from the photo itself. A subject from it is painted so that it is recognisably the same one (its colours and markings, its proportions, what makes it itself), in the style described. Paint only what is described: not the photo's background or anything else in it, unless the description asks for it.";

const SIZES: Record<Shape, string> = { wide: '1536x1024', tall: '1024x1536', square: '1024x1024' };
/** High quality (a page background): as large as the image model paints reliably, so it stays sharp across a whole window. */
const HIGH_SIZES: Record<Shape, string> = { wide: '2560x1440', tall: '1440x2560', square: '1536x1536' };
export const paintSize = (shape: Shape, quality?: Quality): string => (quality === 'high' ? HIGH_SIZES : SIZES)[shape];
/** How lightly OpenAI compresses what it sends (it is compressed once more to be stored). */
const RECEIVED_QUALITY = 95;
/** The long edge a stored picture is shrunk to, by shape. */
const MAX_EDGE: Record<Shape, number> = { wide: 1536, tall: 1536, square: 1024 };
/** The same when the design model says how large it shows (large: all that was painted). */
const SIZE_EDGE: Record<DisplaySize, number> = { small: 512, medium: 1024, large: 2560 };
const edgeFor = (shape: Shape, size?: DisplaySize, quality?: Quality) => (size ? SIZE_EDGE[size] : quality === 'high' ? SIZE_EDGE.large : MAX_EDGE[shape]);

/** Cleans what the model asked for: valid names only, at most MAX_ART_PER_DESIGN, plain-text prompts. */
export function cleanSpecs(raw: unknown, max: number = MAX_ART_PER_DESIGN): IllustrationSpec[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: IllustrationSpec[] = [];
  for (const r of raw) {
    if (out.length >= max) break;
    const o = r as Record<string, unknown>;
    const id = typeof o?.id === 'string' ? o.id.trim().toLowerCase() : '';
    const prompt = typeof o?.prompt === 'string' ? o.prompt.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 900) : '';
    if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(id) || seen.has(id) || prompt.length < 8) continue;
    const shape: Shape = o.shape === 'tall' || o.shape === 'square' ? o.shape : 'wide';
    seen.add(id);
    const quality: Quality = o.quality === 'low' || o.quality === 'high' ? o.quality : 'medium';
    const size: DisplaySize | undefined = o.size === 'small' || o.size === 'medium' || o.size === 'large' ? o.size : undefined;
    const use = typeof o.use === 'string' ? o.use.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    const editOf = typeof o.edit_of === 'string' && /^ww-asset-art:[a-f0-9]{12}$/.test(o.edit_of.trim()) ? o.edit_of.trim() : undefined;
    out.push({ id, prompt, shape, transparent: o.transparent === true, quality, ...(size ? { size } : {}), ...(use ? { use } : {}), ...(editOf ? { editOf } : {}) });
  }
  return out;
}

const toBase64 = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Shrinks and re-encodes the picture as WebP (keeping transparency) so it stays small enough to store. */
export async function shrinkArt(b64: string, shape: Shape, size?: DisplaySize, quality?: Quality): Promise<{ data: string; w: number; h: number }> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bin]));
  const fit = Math.min(1, edgeFor(shape, size, quality) / Math.max(bmp.width, bmp.height));
  try {
    // too large to keep: a little smaller before much more compressed (a 2048 picture at 85% looks better than a
    // 2560 one at 45%); the last steps as before, so a picture is kept whenever it was
    for (const [step, qs] of [[1, [0.92, 0.85, 0.75]], [0.8, [0.85, 0.75]], [0.64, [0.85, 0.75, 0.62, 0.45]]] as const) {
      const w = Math.max(1, Math.round(bmp.width * fit * step));
      const h = Math.max(1, Math.round(bmp.height * fit * step));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w, h);
      for (const q of qs) {
        const blob = await canvas.convertToBlob({ type: 'image/webp', quality: q });
        const data = `data:image/webp;base64,${toBase64(await blob.arrayBuffer())}`;
        if (data.length <= MAX_ART_DATA_CHARS) return { data, w, h };
      }
    }
  } finally {
    bmp.close();
  }
  throw new Error('The picture was too large to keep.');
}

export interface ImageDeps {
  fetch?: typeof fetch;
  shrink?: typeof shrinkArt;
  /** Called with each image's token usage as soon as OpenAI reports it (so it is counted even if the rest fails). */
  onUsage?: (usage: Usage) => void;
  /** One art-direction paragraph written by the design model; put in front of EVERY picture's prompt so they match. */
  styleSpec?: string;
  /** Make the first picture alone, then paint the rest as new assets in the same style, using it as a reference image. */
  referenceFirst?: boolean;
  /** Existing pictures by token, for specs that edit one (editOf). */
  existing?: Map<string, { data: string; made?: unknown; prompt?: string }>;
  }

interface MadeImage {
  record: ArtRecord;
  b64: string;
  /** The format OpenAI returned it in, needed to send it back as a reference. */
  type: 'image/webp' | 'image/jpeg';
}

/** What OpenAI documents per image by quality and shape (high: scaled up to the size it is painted at), used only if a response carries no usage of its own. */
const FALLBACK_OUTPUT_TOKENS: Record<Quality, Record<Shape, number>> = {
  low: { square: 272, wide: 408, tall: 408 },
  medium: { square: 1056, wide: 1584, tall: 1584 },
  high: { square: 9360, wide: 14600, tall: 14600 },
};

/**
 * Dollars for one image request's use (gpt-image-2.5-flare, OpenAI's model page, read 2026-12-11: image output $30
 * and image input $8 per million tokens; a prompt's text is counted at the input price here).
 */
export const imageCost = (u: Usage): number => (u.inputTokens * 8 + u.outputTokens * 30) / 1e6;

/** Token usage of one image response: what OpenAI reported, or the documented size when it reported nothing. */
export function imageUsage(body: unknown, shape: Shape, quality: Quality = 'medium'): Usage {
  const u = (body as { usage?: { input_tokens?: unknown; output_tokens?: unknown } } | null)?.usage;
  const input = Number(u?.input_tokens);
  const output = Number(u?.output_tokens);
  if (Number.isFinite(output) && output > 0) return { inputTokens: Number.isFinite(input) && input > 0 ? input : 0, outputTokens: output };
  return { inputTokens: 0, outputTokens: FALLBACK_OUTPUT_TOKENS[quality][shape] };
}

export interface IllustrationResult {
  /** Generated pictures by the name the design model gave them. */
  made: Map<string, ArtRecord>;
  /** Why some were not made (a short, plain sentence), empty when all worked. */
  problems: string[];
}

const NO_TEXT = 'No text, letters, numbers, logos or watermarks anywhere in the image.';
/**
 * The look a new picture gets when its description names no medium of its own (owner, 2026-12-23: the painted accents
 * looked machine-made; the pictures that looked right were soft watercolour scenes). The design engine's house style,
 * kept for the chat's pictures too; a picture described as photographic, digital, pixel art or the like keeps that.
 */
const MEDIUM = /watercolou?r|gouache|oil paint|acrylic|\bink\b|pencil|charcoal|crayon|chalk|photo|pixel|vector|cel[- ]shad|anime|\b3d\b|render|paper ?cut|collage|woodcut|linocut|engraving|digital|painterly|painted|embroider|stained glass|mosaic|claymation|sketch/i;
export const houseStyle = (prompt: string): string => (MEDIUM.test(prompt) ? '' : '\n\nStyle: soft hand-painted watercolour storybook illustration, gentle pastel colours, visible paper texture.');

/** Added to every new picture, whatever its style (owner, 2026-12-12: image models overdo it when left alone). */
export const RESTRAINT = "Keep it restrained, like a skilled illustrator's work: a few clear shapes, little fine detail, nothing crowded. Not glossy, airbrushed, plastic or 3D-rendered; no glow, sparkles, lens flare or dramatic lighting, unless the style above asks for it.";

function formatFor(spec: IllustrationSpec): { output_format: 'webp' | 'jpeg'; type: MadeImage['type'] } {
  // WebP keeps transparency and is much smaller than PNG; JPEG for opaque scenery.
  return spec.transparent ? { output_format: 'webp', type: 'image/webp' } : { output_format: 'jpeg', type: 'image/jpeg' };
}

async function failure(res: Response, viaServer: boolean): Promise<Error> {
  // (in words for the person: our server's own, or what kind of trouble the image model has; never its raw message)
  return failed('openai', res, viaServer);
}

/** One picture, under a watch (net.ts): a request the image model never answers is given up on, and said to have been. */
const oneImage = (spec: IllustrationSpec, apiKey: string, parent: AbortSignal | undefined, deps: ImageDeps, ref?: { b64: string; type: MadeImage['type'] }): Promise<MadeImage> =>
  // (turned down for now by our server, one of several pictures made together: asked again when there is room)
  whenThereIsRoom(() => watched(parent, (watch) => paintImage(spec, apiKey, watch.signal, deps, ref)), parent);

async function paintImage(spec: IllustrationSpec, apiKey: string, signal: AbortSignal | undefined, deps: ImageDeps, ref?: { b64: string; type: MadeImage['type'] }): Promise<MadeImage> {
  const f = deps.fetch ?? fetch;
  const fmt = formatFor(spec);
  const style = deps.styleSpec?.trim() ? `Art direction shared by every picture of this website: ${deps.styleSpec.trim()}\n\n` : '';
  let res: Response | undefined;
  const base = spec.editOf ? deps.existing?.get(spec.editOf) : undefined;
  const baseMatch = base ? /^data:(image\/(?:webp|png|jpeg));base64,(.+)$/.exec(base.data) : null;
  if (spec.photo && !base) {
    // Painted from the user's own picture: the picture goes with the words. Through our server (it takes the picture
    // and charges what reading it costs: server/src/core/ai.ts image), or with one's own key straight to the image model.
    const prompt = `${style}${spec.prompt}${style ? '' : houseStyle(spec.prompt)}\n\n${PAINT_FROM_PHOTO}\n\n${RESTRAINT} ${NO_TEXT}`;
    const common = { model: IMAGE_MODEL, size: paintSize(spec.shape, spec.quality), quality: spec.quality ?? 'medium', background: spec.transparent ? 'transparent' : 'auto', output_format: fmt.output_format };
    if (apiKey === VIA_ACCOUNT) {
      res = await askServer('/ai/image', { body: JSON.stringify({ ...common, prompt, n: 1, output_compression: RECEIVED_QUALITY, reference: spec.photo }), signal });
    } else {
      const fd = new FormData();
      for (const [k, v] of Object.entries(common)) fd.append(k, v);
      fd.append('image[]', new Blob([Uint8Array.from(atob(spec.photo), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }), 'reference.jpg');
      fd.append('prompt', prompt);
      fd.append('n', '1');
      fd.append('output_compression', String(RECEIVED_QUALITY));
      const r = await f('https://api.openai.com/v1/images/edits', { method: 'POST', signal, headers: { authorization: `Bearer ${apiKey}` }, body: fd });
      // (refused with the picture: said so, as our server does. Painted from the words alone it would be charged for
      // and shown as the picture of their pet, without being it.)
      if (!r.ok) throw await failure(r, false);
      res = r;
    }
  } else if (baseMatch && apiKey !== VIA_ACCOUNT) {
    const bin = Uint8Array.from(atob(baseMatch[2]), (c) => c.charCodeAt(0));
    const fd = new FormData();
    fd.append('model', IMAGE_MODEL);
    fd.append('image[]', new Blob([bin], { type: baseMatch[1] }), baseMatch[1] === 'image/webp' ? 'picture.webp' : baseMatch[1] === 'image/png' ? 'picture.png' : 'picture.jpg');
    fd.append('prompt', `${style}Edit this picture. Keep what is not mentioned. The change: ${spec.prompt}\n\n${NO_TEXT}`);
    fd.append('size', paintSize(spec.shape, spec.quality));
    fd.append('quality', spec.quality ?? 'medium');
    fd.append('n', '1');
    fd.append('background', spec.transparent ? 'transparent' : 'auto');
    fd.append('output_format', fmt.output_format);
    fd.append('output_compression', String(RECEIVED_QUALITY));
    const r = await f('https://api.openai.com/v1/images/edits', { method: 'POST', signal, headers: { authorization: `Bearer ${apiKey}` }, body: fd });
    if (!r.ok) throw await failure(r, apiKey === VIA_ACCOUNT);
    res = r;
  } else if (ref && apiKey !== VIA_ACCOUNT) {
    // A new asset painted in the same hand as the first picture, using that picture as the reference.
    const bin = Uint8Array.from(atob(ref.b64), (c) => c.charCodeAt(0));
    const fd = new FormData();
    fd.append('model', IMAGE_MODEL);
    fd.append('image[]', new Blob([bin], { type: ref.type }), ref.type === 'image/webp' ? 'reference.webp' : 'reference.jpg');
    fd.append('prompt', `${style}Create a NEW, separate asset in exactly the same art style, palette, materials, lighting and level of detail as the reference image. Do not copy its composition or scene. The new asset: ${spec.prompt}\n\n${RESTRAINT} ${NO_TEXT}`);
    fd.append('size', paintSize(spec.shape, spec.quality));
    fd.append('quality', spec.quality ?? 'medium');
    fd.append('n', '1');
    fd.append('background', spec.transparent ? 'transparent' : 'auto');
    fd.append('output_format', fmt.output_format);
    fd.append('output_compression', String(RECEIVED_QUALITY));
    const r = await f('https://api.openai.com/v1/images/edits', { method: 'POST', signal, headers: { authorization: `Bearer ${apiKey}` }, body: fd });
    if (r.ok) res = r;
    // otherwise fall back to a plain generation that still carries the shared style text
  }
  if (!res) {
    const body = JSON.stringify({
        model: IMAGE_MODEL,
        prompt: `${style}${spec.prompt}${style ? '' : houseStyle(spec.prompt)}\n\n${RESTRAINT} ${NO_TEXT}`,
        size: paintSize(spec.shape, spec.quality),
        quality: spec.quality ?? 'medium',
        n: 1,
        background: spec.transparent ? 'transparent' : 'auto',
        output_format: fmt.output_format,
        output_compression: RECEIVED_QUALITY,
    });
    res =
      apiKey === VIA_ACCOUNT
        ? await askServer('/ai/image', { body, signal })
        : await f('https://api.openai.com/v1/images/generations', { method: 'POST', signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }, body });
  }
  if (!res.ok) throw await failure(res, apiKey === VIA_ACCOUNT);
  const body = await res.json();
  // An image was made and billed whether or not it can be kept, so count it right away.
  deps.onUsage?.(imageUsage(body, spec.shape, spec.quality));
  const b64 = body?.data?.[0]?.b64_json;
  if (typeof b64 !== 'string' || !b64) throw new Error('OpenAI returned no image.');
  const small = await (deps.shrink ?? shrinkArt)(b64, spec.shape, spec.size, spec.quality);
  // (a picture changed keeps saying what it shows, not the change: "make it blue")
  // for Remake: a new picture, or a version of one our AI made; one changed from the person's own picture is theirs, never sent
  // (one painted from the person's own picture is theirs too)
  const made = spec.photo && !base ? undefined : !spec.editOf ? madeNext(undefined, 'ai') : base?.made ? madeNext(base.made, 'ai') : undefined;
  return { record: { ...small, prompt: (base?.prompt || spec.prompt).slice(0, 200), ...(made ? { made } : {}) }, b64, type: fmt.type };
}

/** Makes every requested picture in parallel. One failing never loses the others or the design. */
export async function generateIllustrations(specs: IllustrationSpec[], apiKey: string, signal?: AbortSignal, deps: ImageDeps = {}): Promise<IllustrationResult> {
  let results: PromiseSettledResult<MadeImage>[];
  if (deps.referenceFirst && specs.length > 1) {
    const first = (await Promise.allSettled([oneImage(specs[0], apiKey, signal, deps)]))[0];
    const ref = first.status === 'fulfilled' ? { b64: first.value.b64, type: first.value.type } : undefined;
    const rest = await Promise.allSettled(specs.slice(1).map((sp) => oneImage(sp, apiKey, signal, deps, ref)));
    results = [first, ...rest];
  } else {
    results = await Promise.allSettled(specs.map((sp) => oneImage(sp, apiKey, signal, deps)));
  }
  const made = new Map<string, ArtRecord>();
  const problems: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') made.set(specs[i].id, r.value.record);
    else if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    else problems.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
  });
  return { made, problems: Array.from(new Set(problems)) };
}
