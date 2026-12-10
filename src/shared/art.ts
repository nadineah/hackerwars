/**
 * Generated illustrations. A picture made by the image model is stored once, locally, under `art:<id>`, and designs
 * refer to it by a short token (`ww-asset-art:<id>`) instead of carrying the picture inside their CSS. The token is
 * resolved to the real image only inside the page, at apply time. A token on its own is not a web address, so it can
 * never make a network request, and only ids that exist in storage resolve to anything.
 */
export interface ArtRecord {
  /** A small `data:image/webp;base64,...` (png/jpeg also accepted, and a cleaned SVG Claude drew). */
  data: string;
  /** A drawn picture that moves: the same without its SMIL animation, shown to people who ask for less motion. */
  still?: string;
  w: number;
  h: number;
  /** What the picture shows (the model's description), so a later turn can tell what is available to reuse. */
  prompt: string;
  /** Made by our AI (or changed from such a picture): for Remake (docs/spec-remake.md). Pictures of the person's own have none. */
  made?: Made;
}

/**
 * Where a picture came from, for Remake: the id it was first made with (its versions keep it), whether a person changed
 * it by hand at some point (then it stays "hand"), and how many times it was changed since it was made.
 */
export interface Made {
  id: string;
  by: 'ai' | 'hand';
  edits: number;
}
const isMade = (v: unknown): v is Made => {
  const m = v as Made;
  return !!m && typeof m === 'object' && /^[a-f0-9]{12,32}$/.test(m.id) && (m.by === 'ai' || m.by === 'hand') && Number.isInteger(m.edits) && m.edits >= 0;
};
/** A new version of a picture (or a new one, with no parent): who changed it decides what it is now. */
export function madeNext(parent: unknown, by: Made['by']): Made {
  if (!isMade(parent)) return { id: Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, '0')).join(''), by, edits: 0 };
  return { id: parent.id, by: parent.by === 'hand' || by === 'hand' ? 'hand' : 'ai', edits: Math.min(999, parent.edits + 1) };
}

export const ART_PREFIX = 'ww-asset-art:';
const ART_ID = '[a-f0-9]{12}';
const ART_TOKEN = new RegExp(`${ART_PREFIX}${ART_ID}`, 'g');
const ART_TOKEN_EXACT = new RegExp(`^${ART_PREFIX}${ART_ID}$`);

/** Most pictures one design may ask for, and the size limits of a stored picture. */
export const MAX_ART_PER_DESIGN = 4;
export const MAX_ART_DATA_CHARS = 2_000_000;

export const isArtToken = (s: string): boolean => ART_TOKEN_EXACT.test(s.trim());
export const artKey = (token: string): string => `art:${token.slice(ART_PREFIX.length)}`;
export const isArtKey = (k: string): boolean => /^art:[a-f0-9]{12}$/.test(k);

export const isArtDataUrl = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= MAX_ART_DATA_CHARS && /^data:image\/(webp|png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]{20,}$/.test(v);

export const isArtRecord = (v: unknown): v is ArtRecord => {
  const r = v as ArtRecord;
  return !!r && typeof r === 'object' && isArtDataUrl(r.data) && (r.still === undefined || isArtDataUrl(r.still)) && Number.isFinite(r.w) && Number.isFinite(r.h) && (r.made === undefined || isMade(r.made));
};

/** A fresh random token. Only the extension makes these: the model can never name a stored picture. */
export function newArtToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return ART_PREFIX + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Every art token mentioned in some text (CSS, or JSON of ops), without duplicates. */
export function tokensIn(text: string): string[] {
  return Array.from(new Set(text.match(ART_TOKEN) ?? []));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The model names the pictures it asks for (`ww-asset-candy-village`). Once they exist, those names become real
 * tokens. Only names that were actually generated are replaced; an unknown name is left as it is, and the CSS
 * sanitizer then removes it. Tokens that already exist (`ww-asset-art:<id>`) are never touched.
 */
export function bindArtNames(text: string, names: Map<string, string>): string {
  let out = text;
  for (const [name, token] of names) {
    out = out.replace(new RegExp(`ww-asset-${escapeRe(name)}(?![\\w:-])`, 'g'), token);
  }
  return out;
}

/** Replaces tokens with the real image data (used inside the page, after the CSS was sanitized). */
export function resolveArtTokens(text: string, lookup: ReadonlyMap<string, string>): string {
  if (!text.includes(ART_PREFIX)) return text;
  return text.replace(ART_TOKEN, (t) => lookup.get(t) ?? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==');
}

