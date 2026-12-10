import { createHash } from 'node:crypto';
import { plainWords } from '../../../src/shared/plainWords';

/**
 * Remake (docs/spec-remake.md): pictures our AI made come here from the extension and wait for an admin. Approved ones
 * are copied into the collection (frozen, and linked to nobody), where the AI finds starting points for new pictures.
 * Nothing here is ever more than the picture, its words and its counts: never the page, the chat or the person's words.
 */

/** A picture waiting for an admin: the latest version of it (each new one takes its place). */
export interface Waiting {
  /** Its own: who sent it and the id it was first made with, together (so one person cannot touch another's). */
  id: string;
  /** Who sent it ('' once their account is gone). */
  uid: string;
  kind: 'drawn' | 'painted';
  /** Changed by hand at some point: it goes to the Studio rather than to Review, and never back. */
  by: 'ai' | 'hand';
  /** How many times it was changed since it was made. */
  edits: number;
  /** How many other people's AIs made one like it (by what it shows), and a mark of each, counted once each. */
  seen: number;
  seenBy: string[];
  /** What keeps it when there is too little room: 2 × seen + edits (at most 5 of them count). */
  score: number;
  w: number;
  h: number;
  /** What it shows, in the AI's first words: it never changes after (an admin may change it). */
  description: string;
  /** What the description means, as numbers (Google's text embeddings), to find ones alike; absent when it could not be had. */
  meaning?: number[];
  /** The picture's own fingerprint (SHA-256), and where this version of it is kept. */
  hash: string;
  file: string;
  bytes: number;
  queue: 'review' | 'studio';
  /** When it came first, and when last. */
  made: number;
  at: number;
}

/** A picture in the collection: no person, no date, only what it is. */
export interface Kept {
  id: string;
  kind: 'drawn' | 'painted';
  w: number;
  h: number;
  description: string;
  labels: string[];
  /** The AI may only build on it, never use it as it is. */
  needsChange: boolean;
  edits: number;
  seen: number;
  hash: string;
  meaning?: number[];
  /** When it came into the collection. */
  keptAt?: number;
}

/** Where the waiting list can be read from next (an opaque mark, so a picture leaving meanwhile does not start it over). */
export type Cursor = { v: number; id: string };
export type Sort = 'score' | 'seen' | 'edits' | 'newest';

/** Where it all is kept: Firestore and Cloud Storage online (../remake.ts), memory in the tests. */
export interface Pool {
  collecting(): Promise<boolean>;
  tally(what: string, from: number, length: number): Promise<number>;
  /** What a text means, as numbers; null when that could not be had (then only words are matched). */
  meaning(text: string): Promise<number[] | null>;
  waiting(id: string): Promise<Waiting | null>;
  /** Whether it was decided (approved or rejected) already. */
  isDecided(id: string): Promise<boolean>;
  /**
   * Reads a waiting picture (and whether it was decided) and writes what `fn` answers, all at once: a picture, null to
   * take it away, or 'keep' to change nothing. May run `fn` again. Answers what is there now.
   */
  update(id: string, fn: (now: Waiting | null, decided: boolean) => Waiting | null | 'keep'): Promise<Waiting | null>;
  count(uid?: string): Promise<number>;
  /** The lowest scored first, of everyone's or one person's (the oldest first among equals). */
  lowest(uid: string | undefined, most: number): Promise<Waiting[]>;
  /** The one waited longest. */
  oldest(uid?: string): Promise<Waiting | null>;
  /** The closest in meaning, closest first, with how far (cosine: 0 the same, 2 opposite). */
  nearest(meaning: number[], where: 'waiting' | 'kept', most: number): Promise<{ item: Waiting | Kept; distance: number }[]>;
  saveFile(where: 'waiting' | 'kept', key: string, file: Uint8Array, type: string): Promise<void>;
  file(where: 'waiting' | 'kept', key: string): Promise<Uint8Array | null>;
  deleteFile(where: 'waiting' | 'kept', key: string): Promise<void>;
  /**
   * Decides a waiting picture, all at once: only if it is still the version the admin saw (`hash`); it is marked decided,
   * taken off the list, and (approved) its copy written into the collection. '' or why not.
   */
  decide(id: string, hash: string, now: number, keep: Kept | null): Promise<'' | 'gone' | 'changed'>;
  kept(): Promise<Kept[]>;
  change(id: string, k: Partial<Kept>): Promise<void>;
  unkeep(id: string): Promise<void>;
  list(queue: Waiting['queue'], sort: Sort, after?: Cursor): Promise<{ items: Waiting[]; next: Cursor | null }>;
}

export const LIMITS = {
  /** All that may wait, and one person's share of it. */
  waiting: 5000,
  perPerson: 150,
  /** The collection: an admin makes room in it, nothing goes by itself. */
  kept: 2000,
  /** What one person may send. */
  perHour: 60,
  perDay: 300,
  /** How large a picture may be. */
  drawnChars: 300_000,
  paintedBytes: 2_500_000,
  /** How long a new picture has to gather a score before it can be let go to make room. */
  graceMs: 14 * 24 * 3_600_000,
  /** How close in meaning (cosine distance) two pictures are to count as the same kind of picture. */
  sameKind: 0.12,
  /** How close a kept picture has to be to what the AI asks for (to tune once there are real ones). */
  findWithin: 0.35,
  /** How much nearer a picture is taken to be for how wanted and cared for it is (its score), at most. */
  findBoost: 0.04,
};
const HOUR = 3_600_000;

export const typeOf = (kind: Waiting['kind']): string => (kind === 'drawn' ? 'image/svg+xml' : 'image/webp');
export const scoreOf = (seen: number, edits: number): number => 2 * seen + Math.min(5, edits);

export type Received = 'ok' | 'off' | 'bad' | 'too_many' | 'decided' | 'same';

const oneLine = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
const fingerprint = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
export const waitingId = (uid: string, madeId: string): string => createHash('sha256').update(`${uid}:${madeId}`).digest('hex').slice(0, 32);
/** A mark of a person that says nothing about them, to count them once. */
export const markOf = (uid: string): string => createHash('sha256').update(`remake-seen:${uid}`).digest('hex').slice(0, 16);

/** What a picture is, from what was sent; null when it is not one. */
export function readPicture(raw: unknown): { madeId: string; by: Waiting['by']; edits: number; kind: Waiting['kind']; w: number; h: number; description: string; file: Uint8Array } | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const madeId = typeof r.id === 'string' && /^[a-f0-9]{12,32}$/.test(r.id) ? r.id : '';
  const by = r.by === 'ai' || r.by === 'hand' ? r.by : null;
  const edits = Number.isInteger(r.edits) && Number(r.edits) >= 0 ? Math.min(999, Number(r.edits)) : -1;
  const w = Math.round(Number(r.w));
  const h = Math.round(Number(r.h));
  if (!madeId || !by || edits < 0 || !(w >= 1 && w <= 4096 && h >= 1 && h <= 4096) || typeof r.data !== 'string') return null;
  const description = oneLine(r.description, 300) || 'A picture';
  if (r.kind === 'drawn') {
    const svg = r.data.trim();
    if (svg.length > LIMITS.drawnChars || !/^<svg[\s>]/i.test(svg) || !/<\/svg>$/i.test(svg)) return null;
    return { madeId, by, edits, kind: 'drawn', w, h, description, file: new TextEncoder().encode(svg) };
  }
  if (r.kind === 'painted') {
    if (!/^[A-Za-z0-9+/=]+$/.test(r.data) || r.data.length > (LIMITS.paintedBytes * 4) / 3 + 4) return null;
    const file = Uint8Array.from(Buffer.from(r.data, 'base64'));
    // a WebP (RIFF....WEBP), the only kind the extension keeps them as
    if (file.length < 16 || Buffer.from(file.subarray(0, 4)).toString('latin1') !== 'RIFF' || Buffer.from(file.subarray(8, 12)).toString('latin1') !== 'WEBP') return null;
    return { madeId, by, edits, kind: 'painted', w, h, description, file };
  }
  return null;
}

/**
 * A picture from the extension. A new one always gets in (making room, if there is none, by letting go of the lowest
 * scored that had its two weeks); a newer version of one takes its place, keeping its first description. Answers what
 * became of it.
 */
export async function receive(pool: Pool, uid: string, raw: unknown, now: number): Promise<Received> {
  if (!(await pool.collecting())) return 'off';
  const p = readPicture(raw);
  if (!p) return 'bad';
  if ((await pool.tally(`remake-${uid}`, now - (now % HOUR), HOUR)) > LIMITS.perHour) return 'too_many';
  if ((await pool.tally(`remake-day-${uid}`, now - (now % (24 * HOUR)), 24 * HOUR)) > LIMITS.perDay) return 'too_many';
  const id = waitingId(uid, p.madeId);
  const hash = fingerprint(p.file);
  const was = await pool.waiting(id);
  if (was?.hash === hash) return 'same';
  // (before anything is stored or let go for it)
  if (!was && (await pool.isDecided(id))) return 'decided';
  // (each version is its own file: a version that is not taken never touches the one that is)
  const file = `${id}/${hash}`;
  await pool.saveFile('waiting', file, p.file, typeOf(p.kind));
  // what it means is worked out once, from its first description (or when it is not known yet: Vertex AI was off)
  const meaning = was?.meaning ? undefined : ((await pool.meaning(was?.description ?? p.description)) ?? undefined);
  if (!was) await makeRoom(pool, uid, now);
  let decided = false;
  /** The version this one takes the place of, as it was when it did. */
  let replaced = '';
  const after = await pool.update(id, (cur, isDecided) => {
    decided = isDecided;
    replaced = '';
    // (an older version that came late: each version is changed once more than the last)
    if (isDecided || cur?.hash === hash || (cur && p.edits < cur.edits)) return 'keep';
    replaced = cur?.file ?? '';
    const by: Waiting['by'] = cur?.by === 'hand' || p.by === 'hand' ? 'hand' : 'ai';
    const edits = Math.max(cur?.edits ?? 0, p.edits);
    const seen = cur?.seen ?? 0;
    return {
      id, uid, kind: p.kind, by, edits, seen, seenBy: cur?.seenBy ?? [], score: scoreOf(seen, edits), w: p.w, h: p.h,
      description: cur?.description ?? p.description, ...((cur?.meaning ?? meaning) ? { meaning: cur?.meaning ?? meaning } : {}),
      hash, file, bytes: p.file.length, queue: by === 'hand' ? 'studio' : 'review', made: cur?.made ?? now, at: now,
    };
  });
  if (after?.file !== file) await pool.deleteFile('waiting', file);
  else if (replaced && replaced !== file) await pool.deleteFile('waiting', replaced);
  if (decided) return 'decided';
  if (after?.file !== file) return 'same';
  // a new picture of a kind others' AIs made too: theirs counts this person, once
  if (!was?.meaning && meaning) await countAlike(pool, uid, id, meaning);
  return 'ok';
}

/** The waiting pictures that show the same kind of thing as a new one, made for other people. */
async function countAlike(pool: Pool, uid: string, id: string, meaning: number[]): Promise<void> {
  const mark = markOf(uid);
  for (const { item, distance } of await pool.nearest(meaning, 'waiting', 40)) {
    const w = item as Waiting;
    if (distance > LIMITS.sameKind || w.id === id || w.uid === uid) continue;
    await pool.update(w.id, (cur) => (cur && !cur.seenBy.includes(mark) ? { ...cur, seen: cur.seen + 1, seenBy: [...cur.seenBy, mark].slice(-500), score: scoreOf(cur.seen + 1, cur.edits) } : 'keep'));
  }
  // (kept pictures keep the count they came with: counting people there would need a mark of each, linked to them)
}

/**
 * Room for one more, of a person's share and of the whole: the lowest scored picture that had its two weeks goes (the
 * oldest of equals); if none had, the one waited longest. Only if it is still as it was when it was chosen.
 */
async function makeRoom(pool: Pool, uid: string, now: number): Promise<void> {
  for (const [whose, most] of [[uid, LIMITS.perPerson], [undefined, LIMITS.waiting]] as const) {
    if ((await pool.count(whose)) < most) continue;
    const settled = (await pool.lowest(whose, 400)).find((w) => now - w.made >= LIMITS.graceMs);
    const victim = settled ?? (await pool.oldest(whose));
    if (!victim) continue;
    const gone = await pool.update(victim.id, (cur) => (cur && cur.at === victim.at ? null : 'keep'));
    if (!gone) await pool.deleteFile('waiting', victim.file);
  }
}

export interface Decision {
  approve: boolean;
  /** The version the admin saw (its fingerprint): a newer one that came meanwhile is not decided unseen. */
  version?: unknown;
  labels?: unknown;
  description?: unknown;
  needsChange?: unknown;
  /** The admin's own changed drawing, to keep instead. */
  svg?: unknown;
  /** A painting's small picture (a JPEG, base64, made by the dashboard), for the AI to see when it searches. */
  thumb?: unknown;
}

/** What a kept picture means: what it shows, and what the admin labelled it. */
export const keptText = (description: string, labels: string[]): string => (labels.length ? `${description} (${labels.join(', ')})` : description);

/** A painting's small picture, as the dashboard made it: a JPEG, not too large; null otherwise. */
export function readThumb(raw: unknown): Uint8Array | null {
  if (typeof raw !== 'string' || raw.length > 200_000 || !/^[A-Za-z0-9+/=]+$/.test(raw)) return null;
  const file = Uint8Array.from(Buffer.from(raw, 'base64'));
  return file[0] === 0xff && file[1] === 0xd8 ? file : null;
}

export const cleanLabels = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.map((l) => oneLine(l, 30).toLowerCase()).filter(Boolean))].slice(0, 12) : []);

/** An admin approves (it is copied into the collection, frozen) or rejects a waiting picture; '' or why not. */
export async function decide(pool: Pool, id: string, d: Decision, newId: () => string, now: number): Promise<string> {
  const w = await pool.waiting(id);
  if (!w) return 'That picture is no longer waiting.';
  if (typeof d.version !== 'string' || d.version !== w.hash) return 'A newer version of it came while it was open: open it again.';
  let keep: Kept | null = null;
  let thumb: Uint8Array | null = null;
  if (d.approve) {
    if ((await pool.kept()).length >= LIMITS.kept) return `The collection is full (${LIMITS.kept}). Remove some from it first.`;
    let file = await pool.file('waiting', w.file);
    if (typeof d.svg === 'string' && d.svg.trim()) {
      if (w.kind !== 'drawn') return 'Only drawn pictures can be changed here.';
      const svg = d.svg.trim();
      if (svg.length > LIMITS.drawnChars || !/^<svg[\s>]/i.test(svg)) return 'That drawing could not be kept.';
      file = new TextEncoder().encode(svg);
    }
    if (!file) return 'The picture itself is missing.';
    const description = oneLine(d.description, 300) || w.description;
    const labels = cleanLabels(d.labels);
    const meaning = (await pool.meaning(keptText(description, labels))) ?? (description === w.description ? w.meaning : undefined);
    thumb = w.kind === 'painted' ? readThumb(d.thumb) : null;
    keep = { id: newId(), kind: w.kind, w: w.w, h: w.h, description, labels, needsChange: d.needsChange === true, edits: w.edits, seen: w.seen, hash: fingerprint(file), keptAt: now, ...(meaning ? { meaning } : {}) };
    await pool.saveFile('kept', keep.id, file, typeOf(w.kind));
    if (thumb) await pool.saveFile('kept', `${keep.id}.thumb`, thumb, 'image/jpeg');
  }
  const why = await pool.decide(id, w.hash, now, keep);
  if (why) {
    if (keep) await Promise.all([pool.deleteFile('kept', keep.id), pool.deleteFile('kept', `${keep.id}.thumb`)]);
    return why === 'changed' ? 'A newer version of it came while it was open: open it again.' : 'That picture is no longer waiting.';
  }
  await pool.deleteFile('waiting', w.file);
  return '';
}

const STOP = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'in', 'on', 'with', 'for', 'to', 'at', 'by', 'from', 'that', 'this', 'is', 'it', 'its', 'some', 'very', 'picture', 'image', 'drawing']);
const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1 && !STOP.has(x));

/** The kept pictures with words that fit what was asked for, best first: labels count most, then the description. */
export function search(kept: Kept[], query: string, most = 4): Kept[] {
  const asked = [...new Set(words(query))];
  if (!asked.length) return [];
  const scored = kept.map((k) => {
    const labels = new Set(k.labels.flatMap((l) => words(l)));
    const said = words(k.description);
    let score = 0;
    for (const q of asked) {
      if (labels.has(q)) score += 3;
      else if (said.includes(q)) score += 2;
      else if (said.some((x) => x.length > 3 && (x.startsWith(q) || q.startsWith(x)))) score += 1;
    }
    return { k, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || b.k.seen - a.k.seen || b.k.edits - a.k.edits).slice(0, most).map((s) => s.k);
}

/** For the AI: the kept pictures closest in meaning to what it asks for, then any that only share its words. */
export async function find(pool: Pool, query: string, most = 4): Promise<Kept[]> {
  const q = plainWords(query);
  if (!q) return [];
  const kept = await pool.kept();
  const meaning = await pool.meaning(q);
  // the closest (a few more than wanted), and of those nearly as close, the most wanted and cared for first
  const near = meaning ? (await pool.nearest(meaning, 'kept', most * 3)).filter((n) => n.distance <= LIMITS.findWithin) : [];
  const boost = (k: Kept) => (LIMITS.findBoost * Math.min(12, scoreOf(k.seen, k.edits))) / 12;
  const close = near.map((n) => ({ k: n.item as Kept, rank: n.distance - boost(n.item as Kept) })).sort((a, b) => a.rank - b.rank).slice(0, most).map((n) => n.k);
  const byWords = search(kept, q, most);
  const out = [...close];
  for (const k of byWords) if (out.length < most && !out.some((x) => x.id === k.id)) out.push(k);
  return out;
}
