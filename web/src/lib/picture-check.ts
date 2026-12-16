import sharp from 'sharp';
import { textCost } from '../../../server/src/core/money';
import { moderatorFrom, type Moderator } from './review/openai';
import { moderationSettings } from './review/policy';
import { isProduction } from './mail';
import { db } from './server';
import { spentOnChecks } from './stats';
import { AppError } from './validation';

/**
 * Every picture people upload (account photos, previews, artwork in themes) is looked at by OpenAI Moderation before it is kept (checkPicture).
 * When it cannot be checked, it is not kept. It is a first line, not a guarantee: anyone can still report a theme.
 */
export type PictureKind = 'avatar' | 'preview' | 'art';
export interface Verdict {
  ok: boolean;
  reason: string;
  /** It seems to show someone's private information (the person is warned; it is their call). */
  mayBePrivate: boolean;
}

const MODEL = 'claude-haiku-5-5';
const REASONS = ['fine', 'sexual', 'child_safety', 'violence', 'hate', 'self_harm', 'illegal', 'scam', 'harassment'] as const;

const WORDS: Record<string, string> = {
  sexual: 'it looks sexual', violence: 'it looks too violent', hate: 'it looks hateful', self_harm: 'it seems to be about self-harm', illegal: 'it seems to show something illegal',
  scam: 'it looks like a scam or a fake of a real service', harassment: 'it seems to target someone',
};


type Deps = { key?: string; fetch?: typeof fetch };

/** OpenAI's moderation categories, as the reasons a picture is turned down (the first that is flagged; a child first). */
const CATEGORY_REASON: [RegExp, string][] = [
  [/^sexual\/minors$/, 'child_safety'],
  [/^sexual/, 'sexual'],
  [/^violence/, 'violence'],
  [/^hate/, 'hate'],
  [/^self-harm/, 'self_harm'],
  [/^illicit/, 'illegal'],
  [/^harassment/, 'harassment'],
];

/**
 * Every uploaded picture (avatars, screenshots, painted pictures in themes) is looked at by OpenAI Moderation, the same
 * free check submissions get (review/openai.ts), with the thresholds set on the moderation settings page. Anything it
 * flags is refused; when it cannot answer, nothing is kept.
 */
export async function checkPicture(webp: Buffer, kind: PictureKind, deps: { moderator?: Moderator; thresholds?: Record<string, number> } = {}): Promise<Verdict> {
  const m = deps.moderator ?? moderatorFrom(process.env);
  if (!m.configured) {
    if (isProduction()) throw new AppError(503, 'Sharing is not available right now. Please try again later.');
    console.warn('[check] OPENAI_MODERATION_KEY is not set: not checked (development only)');
    return { ok: true, reason: 'fine', mayBePrivate: false };
  }
  const jpeg = await sharp(webp).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
  const thresholds = deps.thresholds ?? (await moderationSettings(db())).thresholds;
  const a = await m.moderate({ kind: 'image', jpeg, label: kind }, thresholds);
  if (a.result === 'PASSED') return { ok: true, reason: 'fine', mayBePrivate: false };
  if (a.result !== 'FLAGGED') {
    console.error('[check]', a.error || a.result);
    throw new AppError(503, 'We could not check that just now. Please try again in a moment.');
  }
  const flagged = a.categories.filter((c) => c.flagged).map((c) => c.name);
  const reason = CATEGORY_REASON.find(([re]) => flagged.some((n) => re.test(n)))?.[1] ?? 'unclear';
  return { ok: false, reason, mayBePrivate: false };
}

/** Asks Claude whether some words may be shown (share.ts: the words of a shared theme). */
export async function askAi(system: string, content: unknown[], deps: Deps = {}): Promise<Verdict> {
  const key = deps.key ?? process.env.ANTHROPIC_API_KEY;
  if (!key) {
    if (isProduction()) throw new AppError(503, 'Sharing is not available right now. Please try again later.');
    console.warn('[check] ANTHROPIC_API_KEY is not set: not checked (development only)');
    return { ok: true, reason: 'fine', mayBePrivate: false };
  }
  let body: unknown;
  try {
    const res = await (deps.fetch ?? fetch)('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 3000,
        system,
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['allowed', 'reason', 'may_be_private'], properties: { allowed: { type: 'boolean' }, reason: { type: 'string', enum: [...REASONS] }, may_be_private: { type: 'boolean' } } } },
        },
        messages: [{ role: 'user', content }],
      }),
    });
    if (!res.ok) throw new Error(`the check answered ${res.status}`);
    body = await res.json();
  } catch (e) {
    console.error('[check]', e instanceof Error ? e.message : e);
    throw new AppError(503, 'We could not check that just now. Please try again in a moment.');
  }
  const u = ((body as { usage?: Record<string, unknown> } | null)?.usage ?? {}) as Record<string, number | undefined>;
  await spentOnChecks(db(), textCost(MODEL, { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 }));
  return readVerdict(body);
}

/** The answer, read strictly: anything but a clear yes is a no. */
export function readVerdict(body: unknown): Verdict {
  const b = (body ?? {}) as { stop_reason?: unknown; content?: { type?: unknown; text?: unknown }[] };
  const no = { ok: false, reason: 'unclear', mayBePrivate: false };
  if (b.stop_reason !== 'end_turn' || !Array.isArray(b.content)) return no; // (it declined to look, or was cut off)
  try {
    const v = JSON.parse(b.content.filter((c) => c.type === 'text').map((c) => String(c.text)).join('')) as { allowed?: unknown; reason?: unknown; may_be_private?: unknown };
    const ok = v.allowed === true && v.reason === 'fine';
    return { ok, reason: ok ? 'fine' : v.allowed === false && typeof v.reason === 'string' && v.reason !== 'fine' ? v.reason : 'unclear', mayBePrivate: v.may_be_private === true };
  } catch {
    return no;
  }
}

/** What to say about a picture that was turned down. */
export const refusal = (reason: string): string => `We can't use that picture${WORDS[reason] ? `: ${WORDS[reason]}` : ''}. Please choose another.`;
