/**
 * What the AI costs, for the running cost shown while it works: dollars per million tokens for the models Web Whimsy
 * uses, priced the way the API bills: cache writes at 1.25 times input, cache reads at each model's own price
 * (Opus 5.5 $0.20, Sonnet 5.5 $0.10 per million; Haiku 5.5's is not published: a tenth of input is assumed).
 * A model not listed here shows tokens only.
 */
import type { Usage } from './types';

export const PRICES: Record<string, { in: number; out: number; read?: number }> = {
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1 },
  // (for prompts up to 100K tokens; above that $0.50 / $2.50)
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
};

/** The cost of this much use of a model, in dollars; null when its price is not known. */
export function costOf(u: Usage, model: string): number | null {
  const p = PRICES[model];
  if (!p) return null;
  return (u.inputTokens * p.in + (u.cacheReadTokens ?? 0) * (p.read ?? p.in * 0.1) + (u.cacheWriteTokens ?? 0) * p.in * 1.25 + u.outputTokens * p.out) / 1e6;
}

/** "$0.14" (or "<$0.01"), for the progress line. */
export const dollars = (n: number): string => (n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
