import type { CheckResult, CheckRun } from '../tables';

/**
 * OpenAI Moderation (omni-moderation), for the words and pictures of a submission. The key is a server secret
 * of its own (OPENAI_MODERATION_KEY, a key in a separate OpenAI project used for nothing else); without it every answer is
 * NOT_CONFIGURED, never a pass (there is no fallback to the theme-generation key). The endpoint costs nothing, so the
 * estimated cost is 0. Its categories are only a prompt for the admin (policy.ts CATEGORIES says what each is about).
 */
export const OPENAI_MODEL = 'omni-moderation-latest';
export const OPENAI_PROVIDER = 'OpenAI Moderation';

export interface ModerationAnswer {
  result: CheckResult;
  categories: CheckRun['categories'];
  /** The model that answered (a dated one, when the provider says). */
  model: string;
  error: string;
}
export type ModerationInput = { kind: 'text'; text: string; label: string } | { kind: 'image'; jpeg: Buffer; label: string };

export interface Moderator {
  name: string;
  version: string;
  configured: boolean;
  /** One text or one picture (the provider looks at one picture per request). */
  moderate(input: ModerationInput, thresholds: Record<string, number>): Promise<ModerationAnswer>;
}

/** What a provider answered, read strictly: anything unexpected is an ERROR, never a pass. */
export function readModeration(body: unknown, label: string, thresholds: Record<string, number>): ModerationAnswer {
  const b = (body ?? {}) as { model?: unknown; results?: { flagged?: unknown; categories?: Record<string, unknown>; category_scores?: Record<string, unknown> }[] };
  const r = Array.isArray(b.results) ? b.results[0] : undefined;
  const model = typeof b.model === 'string' ? b.model : OPENAI_MODEL;
  // (an answer with no categories, or one that is not a plain yes or no, says nothing was looked at: never a pass)
  const named = r && typeof r.categories === 'object' && r.categories ? Object.values(r.categories) : [];
  if (!r || typeof r.flagged !== 'boolean' || named.length === 0 || !named.every((v) => typeof v === 'boolean')) return { result: 'ERROR', categories: [], model, error: 'The moderation answer was not in the expected form.' };
  const scores = r.category_scores ?? {};
  const categories = Object.keys(r.categories ?? {}).map((name) => {
    const score = typeof scores[name] === 'number' ? (scores[name] as number) : null;
    const flagged = r.categories![name] === true || (score !== null && thresholds[name] !== undefined && score >= thresholds[name]);
    return { name, flagged, score, input: label };
  });
  return { result: categories.some((c) => c.flagged) || r.flagged ? 'FLAGGED' : 'PASSED', categories, model, error: '' };
}

export function openAiModerator(key: string | undefined, get: typeof fetch = fetch, timeoutMs = 30_000): Moderator {
  return {
    name: OPENAI_PROVIDER,
    version: OPENAI_MODEL,
    configured: !!key,
    async moderate(input, thresholds) {
      if (!key) return { result: 'NOT_CONFIGURED', categories: [], model: OPENAI_MODEL, error: 'OPENAI_MODERATION_KEY is not set: nothing was checked.' };
      const body = { model: OPENAI_MODEL, input: input.kind === 'text' ? [{ type: 'text', text: input.text.slice(0, 30_000) }] : [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${input.jpeg.toString('base64')}` } }] };
      let res: Response;
      try {
        res = await get('https://api.openai.com/v1/moderations', { method: 'POST', signal: AbortSignal.timeout(timeoutMs), headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
      } catch (e) {
        return { result: 'ERROR', categories: [], model: OPENAI_MODEL, error: `Could not reach the provider: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
      }
      // (never the key, never the whole answer: the status is enough to act on)
      if (!res.ok) return { result: 'ERROR', categories: [], model: OPENAI_MODEL, error: `The provider answered ${res.status}.` };
      try {
        return readModeration(await res.json(), input.label, thresholds);
      } catch {
        return { result: 'ERROR', categories: [], model: OPENAI_MODEL, error: 'The moderation answer could not be read.' };
      }
    },
  };
}

/**
 * For development and the tests only, and only when asked for by name (MODERATION_DEV_MOCK=1 outside production): it says
 * so in every answer ("development mock"), and flags text containing "flag-me" so that a flagged submission can be tried.
 */
export function devMockModerator(): Moderator {
  return {
    name: 'Development mock (not a real check)',
    version: 'mock-1',
    configured: true,
    async moderate(input) {
      const flag = input.kind === 'text' && /flag-me/i.test(input.text);
      return { result: flag ? 'FLAGGED' : 'PASSED', categories: [{ name: 'harassment', flagged: flag, score: flag ? 0.99 : 0.01, input: input.label }], model: 'mock-1', error: '' };
    },
  };
}

export function moderatorFrom(env: Record<string, string | undefined>): Moderator {
  if (env.MODERATION_DEV_MOCK === '1' && env.NODE_ENV !== 'production' && !env.K_SERVICE) return devMockModerator();
  return openAiModerator(env.OPENAI_MODERATION_KEY);
}
