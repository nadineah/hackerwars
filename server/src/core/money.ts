/** Money is whole millionths of a dollar (so it adds up exactly). A price per million tokens in dollars is also micros per token. */
export type Micro = number;
export const usd = (dollars: number): Micro => Math.round(dollars * 1_000_000);

/** What the plans give. Change them here. */
export const PLAN = {
  /**
   * Decorative themes from the library. Without paying: this many, ever (getting one again is free). Paying: this many
   * new ones in a calendar month, which is only there to stop copying the lot. Accessibility themes are never counted.
   */
  themes: { free: 2, plus: 200 },
  /** AI everyone gets once, without paying, to try it (50 cents since 2026-12-27; 60 before: accounts keep what they have left). */
  intro: usd(0.5),
  /** The intensity levels there are without paying (1 Subtle, 2 Themed); 3 Bold and 4 Ultra come with paying. */
  freeLevels: 2,
  /** The most introductory AI all accounts together may use in a day and in a week, until the dashboard says otherwise. */
  freeCaps: { day: usd(15), week: usd(75) },
  /** AI included in each paid month; what is left at the end of it is not carried over. */
  monthly: usd(5),
  /** AI in each top-up, by its price in dollars (less than that: the card fee comes out of it). It does not expire. */
  topup: { '5': usd(4), '10': usd(8.5) },
  /** AI an admin has each calendar month, with no plan or top-up (account.ts adminMonth). */
  admin: usd(100),
};
export type TopupSize = keyof typeof PLAN.topup;
export const isTopupSize = (v: unknown): v is TopupSize => typeof v === 'string' && Object.hasOwn(PLAN.topup, v);

interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Prompts over this many tokens cost this many times as much. */
  long?: { over: number; times: number };
  /** From this moment on, these prices instead (a price change the provider announced). */
  later?: { from: number; input: number; output: number; cacheRead: number; cacheWrite: number };
}

/** The models people may use, in dollars per million tokens. One not listed here is refused. (Checked 2026-12.) */
export const MODELS: Record<string, Price> = {
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, long: { over: 100_000, times: 5 } },
};
/**
 * Gemini models (the design engine: docs/engine/GEMINI.md), standard paid tier, checked 2026-12-10 against
 * ai.google.dev/gemini-api/docs/pricing. Thinking is billed as output; there is no charge for writing to the implicit
 * cache (so writing costs what input costs). One not listed here is refused.
 */
export const GEMINI_MODELS: Record<string, Price> = {
  'gemini-3.8-flash': { input: 0.75, output: 3.75, cacheRead: 0.075, cacheWrite: 0.75, later: { from: Date.UTC(2027, 0, 1), input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 1.5 } },
  'gemini-3.6-flash': { input: 0.75, output: 3.75, cacheRead: 0.075, cacheWrite: 0.75, later: { from: Date.UTC(2027, 0, 1), input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 1.5 } },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, cacheRead: 0.03, cacheWrite: 0.3 },
  // (checked 2026-12-19 against ai.google.dev/gemini-api/docs/pricing and Google's announcement: implicit caching only)
  'gemini-helium': { input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: 1.5 },
};
/**
 * OpenAI text models (the Responses API), standard rates, checked 2026-12-19 against developers.openai.com/api/docs/pricing:
 * cached input at a twentieth, a 30-minute cache write at 1.25 times input; over 272K tokens of input everything costs
 * up to twice as much (charged as twice). One not listed here is refused.
 */
export const OPENAI_MODELS: Record<string, Price> = {
  'gpt-6.2-sol': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, long: { over: 272_000, times: 2 } },
};
export const IMAGE_MODEL = 'gpt-image-2.5-flare';
const IMAGE = { text: 5, image: 8, output: 30 };

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export function textCost(model: string, t: Tokens, now = Date.now()): Micro {
  const listed = MODELS[model] ?? GEMINI_MODELS[model] ?? OPENAI_MODELS[model];
  if (!listed) throw new Error(`No price for ${model}`);
  const p = listed.later && now >= listed.later.from ? { ...listed, ...listed.later } : listed;
  const times = p.long && t.input + t.cacheRead + t.cacheWrite > p.long.over ? p.long.times : 1;
  return Math.ceil(times * (t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite));
}

/** The most a text request can plausibly cost, before it is made: everything new, the whole answer used. */
export const worstTextCost = (model: string, inputTokens: number, maxOutput: number, now = Date.now()): Micro => textCost(model, { input: 0, output: maxOutput, cacheRead: 0, cacheWrite: inputTokens }, now);

/**
 * What a painting cost. `fallbackPicture`: the tokens a reference picture sent with the request is taken to be when the
 * answer does not say what it read (never charged at nothing).
 */
export function imageCost(usage: { input_tokens?: unknown; output_tokens?: unknown; input_tokens_details?: { text_tokens?: unknown } } | undefined, fallbackOutput: number, fallbackPicture = 0): Micro {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const text = Math.min(n(usage?.input_tokens), n(usage?.input_tokens_details?.text_tokens));
  const pictures = n(usage?.input_tokens) ? n(usage?.input_tokens) - text : fallbackPicture;
  return Math.ceil(text * IMAGE.text + pictures * IMAGE.image + (n(usage?.output_tokens) || fallbackOutput) * IMAGE.output);
}
