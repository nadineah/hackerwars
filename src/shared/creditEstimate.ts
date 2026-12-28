/**
 * About how many credits a model's counted use comes to: for showing which AI a person's credits go to (Settings,
 * "Credits by AI model"). An estimate, from this browser's own counts and the prices the extension knows; what the
 * account was really charged is the account's own figure (the Account card). Null: no price is known for the model.
 */
import { costOfUse } from '../engine/ledger';
import { ART_MODELS, DESIGNER_MODELS, EDITOR_DESIGNER_MODELS, type UsageTotals } from './types';

/** The model that paints pictures (background/images.ts IMAGE_MODEL and its prices: $8 in, $30 out a million tokens). */
export const PAINTER = 'gpt-image-2.5-flare';

export function creditsAbout(model: string, t: UsageTotals): number | null {
  if (model === PAINTER) return ((t.inputTokens * 8 + t.outputTokens * 30) / 1e6) * 100;
  const c = costOfUse(model, { input: t.inputTokens, cachedInput: t.cacheReadTokens, cacheWrite: t.cacheWriteTokens, output: t.outputTokens, thoughts: null });
  return c.known ? c.usd * 100 : null;
}

/** A model's name as the pickers show it ("Gemini Helium"); the painter is "Painted pictures"; an unknown one, its id. */
export const modelName = (id: string): string => (id === PAINTER ? 'Painted pictures' : [...DESIGNER_MODELS, ...ART_MODELS, ...EDITOR_DESIGNER_MODELS].find((m) => m.id === id)?.name ?? id);
