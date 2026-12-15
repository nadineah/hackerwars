/**
 * Project Arachnid Shield (Canadian Centre for Child Protection): recognises known child sexual abuse material, and known
 * harmful or abusive material of children, by exact and near (perceptual) fingerprint. Written against its OpenAPI spec
 * (https://shield.projectarachnid.com/openapi.json, v1.1.0, read 2026-12-15) and checked against the live service with a
 * harmless generated picture the same day:
 *   - HTTP Basic auth (401 without it); POST /v1/media with the raw file as the body and its image/* type;
 *   - 200: { size_bytes, sha1_base32, sha256_hex, classification, match_type, near_match_details[] }
 *     classification: csam | harmful-abusive-material | test | no-known-match; match_type: exact | near | null;
 *   - 422 { detail } for a file it will not take (e.g. empty), 500 for one it cannot read; 429 when rate limited, with
 *     IETF RateLimit headers ("burst";r=…;t=<seconds>) and possibly Retry-After;
 *   - GET /v1/version: the database's last update, which checks the credentials without scanning anything.
 * Only images are ever sent (Web Whimsy accepts no video). Nothing found means only that: never that a picture is safe.
 */
export const SHIELD_BASE = 'https://shield.projectarachnid.com';
export const SHIELD_NAME = 'Arachnid Shield';

export type ShieldClassification = 'csam' | 'harmful-abusive-material' | 'test' | 'no-known-match';
const CLASSES: ShieldClassification[] = ['csam', 'harmful-abusive-material', 'test', 'no-known-match'];
/** What blocks publication and starts an incident. (`test`: the provider's harmless test media, for drills.) */
export const QUALIFYING: ShieldClassification[] = ['csam', 'harmful-abusive-material'];

/** What one scan of one picture said, as recorded. Hashes are of the picture as sent; never the picture itself. */
export interface ShieldScan {
  state: 'NO_MATCH' | 'MATCH' | 'ERROR';
  classification: ShieldClassification | '';
  matchType: 'exact' | 'near' | null;
  /** The provider's own test media: blocks like a match, but is never reported or treated as real material. */
  test: boolean;
  sha256: string;
  sha1Base32: string;
  sizeBytes: number;
  /** The classifications of near matches (their hashes stay with the provider's answer, which is not kept). */
  nearMatches: string[];
  httpStatus: number;
  attempts: number;
  ms: number;
  at: number;
  error: string;
}

export interface ShieldOptions {
  username: string;
  password: string;
  base?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  tries?: number;
  /** Waits between tries (tests make this instant). */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const MAX_WAIT_MS = 30_000;

/** How long the provider asked us to wait, from Retry-After or the IETF RateLimit header's `t` (seconds). */
export function waitFrom(h: Headers): number | null {
  const after = h.get('retry-after');
  if (after && /^\d+$/.test(after.trim())) return Number(after) * 1000;
  const t = /(?:^|;)\s*t=(\d+)/.exec(h.get('ratelimit') ?? '')?.[1];
  return t ? Number(t) * 1000 : null;
}

/** A 200 answer read strictly: anything not exactly as documented is an error, never "no match". */
export function readScan(body: unknown): Omit<ShieldScan, 'httpStatus' | 'attempts' | 'ms' | 'at' | 'error'> | null {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return null;
  const c = b.classification as ShieldClassification;
  if (!CLASSES.includes(c) || typeof b.sha256_hex !== 'string' || typeof b.sha1_base32 !== 'string' || typeof b.size_bytes !== 'number' || !Array.isArray(b.near_match_details)) return null;
  if (b.match_type !== null && b.match_type !== undefined && b.match_type !== 'exact' && b.match_type !== 'near') return null;
  const near = (b.near_match_details as { classification?: unknown }[]).map((d) => (d && typeof d === 'object' ? d.classification : undefined));
  if (near.some((x) => !CLASSES.includes(x as ShieldClassification))) return null;
  // the strongest of the answer itself and its near matches counts (a near match to known material is a match)
  const worst = (['csam', 'harmful-abusive-material', 'test'] as const).find((x) => c === x || near.includes(x));
  const classification: ShieldClassification = worst ?? 'no-known-match';
  return {
    state: worst ? 'MATCH' : 'NO_MATCH',
    classification,
    matchType: (b.match_type as 'exact' | 'near' | null | undefined) ?? (worst && c !== worst ? 'near' : null),
    test: worst === 'test',
    sha256: b.sha256_hex.toLowerCase(),
    sha1Base32: b.sha1_base32,
    sizeBytes: b.size_bytes,
    nearMatches: near as string[],
  };
}

export interface ShieldClient {
  scan(image: Buffer, contentType: string): Promise<ShieldScan>;
  /** Checks the credentials and that it answers, without scanning anything. */
  version(): Promise<{ ok: boolean; lastUpdated: string; detail: string }>;
}

export function shieldClient(o: ShieldOptions): ShieldClient {
  const base = (o.base ?? SHIELD_BASE).replace(/\/$/, '');
  const get = o.fetch ?? fetch;
  const auth = `Basic ${Buffer.from(`${o.username}:${o.password}`).toString('base64')}`;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const tries = Math.max(1, o.tries ?? 3);
  const timeoutMs = o.timeoutMs ?? 20_000;

  return {
    async scan(image, contentType) {
      const started = now();
      const done = (s: Partial<ShieldScan> & Pick<ShieldScan, 'state'>, attempts: number, httpStatus: number): ShieldScan => ({ classification: '', matchType: null, test: false, sha256: '', sha1Base32: '', sizeBytes: image.length, nearMatches: [], error: '', ...s, httpStatus, attempts, ms: now() - started, at: now() });
      if (!/^image\/[a-z0-9.+-]+$/i.test(contentType)) return done({ state: 'ERROR', error: 'Only images are scanned (no video).' }, 0, 0);
      if (!image.length) return done({ state: 'ERROR', error: 'There was nothing to scan (empty file).' }, 0, 0);
      let last = { status: 0, error: '' };
      for (let attempt = 1; attempt <= tries; attempt++) {
        let r: Response;
        try {
          r = await get(`${base}/v1/media`, { method: 'POST', headers: { authorization: auth, 'content-type': contentType }, body: new Uint8Array(image), signal: AbortSignal.timeout(timeoutMs) });
        } catch (e) {
          const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
          last = { status: 0, error: timedOut ? `No answer within ${timeoutMs / 1000}s.` : `Could not reach the service: ${e instanceof Error ? e.message : String(e)}` };
          if (attempt < tries) await sleep(500 * 3 ** (attempt - 1));
          continue;
        }
        if (r.ok) {
          let body: unknown = null;
          try {
            body = await r.json();
          } catch {
            /* read below as not understood */
          }
          const read = readScan(body);
          if (read) return done(read, attempt, r.status);
          last = { status: r.status, error: 'The answer was not in the documented form.' };
          // (not tried again: the same request would get the same answer)
          break;
        }
        const detail = await r.text().then((t) => (/"detail"\s*:\s*"([^"]{0,160})"/.exec(t)?.[1] ?? '').trim()).catch(() => '');
        last = { status: r.status, error: `${r.status === 401 || r.status === 403 ? 'The credentials were refused' : r.status === 429 ? 'Rate limited' : `The service answered ${r.status}`}${detail ? `: ${detail}` : ''}.` };
        if (r.status === 429 || r.status >= 500) {
          if (attempt < tries) await sleep(Math.min(MAX_WAIT_MS, (r.status === 429 ? waitFrom(r.headers) : null) ?? 1000 * 2 ** (attempt - 1)));
          continue;
        }
        // 4xx: our request, or our credentials; asking again would not change it
        return done({ state: 'ERROR', error: last.error }, attempt, r.status);
      }
      return done({ state: 'ERROR', error: last.error || 'It could not be scanned.' }, tries, last.status);
    },
    async version() {
      try {
        const r = await get(`${base}/v1/version`, { headers: { authorization: auth }, signal: AbortSignal.timeout(timeoutMs) });
        if (r.status === 401 || r.status === 403) return { ok: false, lastUpdated: '', detail: `The credentials were refused (${r.status}).` };
        if (!r.ok) return { ok: false, lastUpdated: '', detail: `The service answered ${r.status}.` };
        const j = (await r.json()) as { last_updated_at?: unknown };
        if (typeof j.last_updated_at !== 'string') return { ok: false, lastUpdated: '', detail: 'The answer was not in the documented form.' };
        return { ok: true, lastUpdated: j.last_updated_at, detail: `Credentials accepted. Database updated ${j.last_updated_at}.` };
      } catch (e) {
        return { ok: false, lastUpdated: '', detail: `Could not reach the service: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200) };
      }
    },
  };
}

/** From the environment (Secret Manager, through function.cjs); null when not set up. */
export function shieldFrom(env: Record<string, string | undefined>, extra: Partial<ShieldOptions> = {}): ShieldClient | null {
  const username = env.ARACHNID_SHIELD_USERNAME?.trim();
  const password = env.ARACHNID_SHIELD_PASSWORD?.trim();
  return username && password ? shieldClient({ username, password, ...extra }) : null;
}
