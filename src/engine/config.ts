/**
 * The engine's switches and limits (docs/engine/CONFIG.md). Stored on this device under one key; nothing here is a
 * secret (keys live with the other keys, or on our server). Off by default: the classic pipeline stays the product's
 * path until the owner turns the engine on.
 */
import type { EngineConfig, Limits, ProviderId } from './types';

export const ENGINE_KEY = 'engine';

/** Hard ceilings no setting can raise (security limits are not preferences). */
export const HARD: Limits = {
  maxTurns: 30,
  maxSessionUsd: 5,
  maxExecutions: 40,
  maxReviews: 8,
  maxReviewFixRounds: 3,
  maxPrimaryScreenshots: 8,
  maxOutputTokens: 20_000,
  sandboxMs: 8000,
  sandboxMemoryMb: 256,
  maxLayoutOps: 80,
  maxMoves: 24,
  maxCodeChars: 64_000,
  maxAssets: 24,
  maxSvgChars: 512_000,
  maxSvgElements: 5000,
  maxAttachments: 40,
  maxStyleOps: 200,
  maxCssChars: 40_000,
  maxToolResultChars: 6000,
  screenshotEdge: 1568,
};

export const DEFAULT_LIMITS: Limits = {
  maxTurns: 12,
  maxSessionUsd: 0.6,
  maxExecutions: 14,
  maxReviews: 3,
  maxReviewFixRounds: 2,
  maxPrimaryScreenshots: 2,
  maxOutputTokens: 12_000,
  sandboxMs: 4000,
  sandboxMemoryMb: 64,
  maxLayoutOps: 24,
  maxMoves: 8,
  maxCodeChars: 40_000,
  maxAssets: 12,
  maxSvgChars: 400_000,
  maxSvgElements: 4000,
  maxAttachments: 24,
  maxStyleOps: 120,
  maxCssChars: 20_000,
  maxToolResultChars: 2400,
  screenshotEdge: 1024,
};

export const DEFAULT_CONFIG: EngineConfig = {
  enabled: false,
  // the model already configured for the product; changed only by the owner, in the development settings
  designer: { provider: 'anthropic', model: '' },
  reviewer: { provider: 'off', model: '' },
  reviewConsent: false,
  reviewAt: 'stages',
  limits: DEFAULT_LIMITS,
  trace: false,
  structure: 'asked',
  // (the first live run thought for twice as many tokens as it wrote, at the default)
  thinking: 'low',
  reviewPasses: 0,
  imagePasses: 0,
};

/** The most passes of either kind (a review pass is one review and one fix round, so at most HARD.maxReviewFixRounds). */
export const MAX_PASSES = 3;

const PROVIDERS: ProviderId[] = ['anthropic', 'gemini', 'mock'];
const MODEL_ID = /^[a-z0-9][a-z0-9.:_-]{1,80}$/i;

const num = (v: unknown, usual: number, hard: number, min = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hard, Math.max(min, n)) : usual;
};

/** A config from storage or a settings form: only known fields, within the hard ceilings. `allowMock`: development builds. */
export function normalizeConfig(raw: unknown, allowMock = false): EngineConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = (v: unknown): { provider: ProviderId; model: string } | null => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    const provider = PROVIDERS.find((p) => p === o.provider);
    if (!provider || (provider === 'mock' && !allowMock)) return null;
    const model = typeof o.model === 'string' && MODEL_ID.test(o.model.trim()) ? o.model.trim() : '';
    return { provider, model };
  };
  const rawLimits = (r.limits && typeof r.limits === 'object' ? r.limits : {}) as Record<string, unknown>;
  const limits = Object.fromEntries((Object.keys(HARD) as (keyof Limits)[]).map((k) => [k, num(rawLimits[k], DEFAULT_LIMITS[k], HARD[k], k === 'maxSessionUsd' ? 0.01 : k === 'sandboxMemoryMb' ? 8 : 1)])) as unknown as Limits;
  for (const k of Object.keys(limits) as (keyof Limits)[]) if (k !== 'maxSessionUsd') limits[k] = Math.round(limits[k]);
  const reviewerRaw = (r.reviewer && typeof r.reviewer === 'object' ? r.reviewer : {}) as Record<string, unknown>;
  const reviewer = reviewerRaw.provider === 'off' ? null : pick(r.reviewer);
  return {
    enabled: r.enabled === true,
    designer: pick(r.designer) ?? DEFAULT_CONFIG.designer,
    reviewer: reviewer ?? { provider: 'off', model: '' },
    reviewConsent: r.reviewConsent === true,
    reviewAt: r.reviewAt === 'finish' || r.reviewAt === 'self' ? r.reviewAt : 'stages',
    limits,
    trace: r.trace === true,
    structure: r.structure === 'open' || r.structure === 'off' ? r.structure : 'asked',
    thinking: r.thinking === '' || r.thinking === 'medium' || r.thinking === 'high' ? r.thinking : 'low',
    reviewPasses: Math.round(num(r.reviewPasses, 0, MAX_PASSES)),
    imagePasses: Math.round(num(r.imagePasses, 0, MAX_PASSES)),
  };
}

/**
 * The config a session runs with. Review passes make the designer's own model the visual reviewer (the model under AI
 * models when the designer names none), with one review and one fix round a pass; the screenshots go to the provider
 * the designer already sends its own to. No passes: no reviewer.
 */
export function effectiveConfig(cfg: EngineConfig, settingsModel: string): EngineConfig {
  const off: EngineConfig = { ...cfg, reviewer: { provider: 'off', model: '' } };
  if (cfg.reviewPasses < 1) return off;
  const model = cfg.designer.provider === 'mock' ? (cfg.reviewer.provider === 'mock' && cfg.reviewer.model) || 'mock-reviewer' : cfg.designer.model || (cfg.designer.provider === 'anthropic' ? settingsModel : '');
  if (!model) return off;
  const passes = Math.min(cfg.reviewPasses, HARD.maxReviewFixRounds);
  return { ...cfg, reviewer: { provider: cfg.designer.provider, model }, reviewConsent: true, limits: { ...cfg.limits, maxReviews: passes, maxReviewFixRounds: passes } };
}

export async function getEngineConfig(allowMock = false): Promise<EngineConfig> {
  const got = await chrome.storage.local.get(ENGINE_KEY).catch(() => ({}) as Record<string, unknown>);
  return normalizeConfig(got[ENGINE_KEY], allowMock);
}

/** The engine's settings are no longer shown (docs/engine/CONFIG.md), so a switch that was left on is turned off. */
export async function parkEngine(): Promise<void> {
  const got = await chrome.storage.local.get(ENGINE_KEY).catch(() => ({}) as Record<string, unknown>);
  const raw = got[ENGINE_KEY];
  if (raw && typeof raw === 'object' && (raw as { enabled?: unknown }).enabled === true) await chrome.storage.local.set({ [ENGINE_KEY]: { ...raw, enabled: false } });
}

// Every write in this page goes one at a time, so a quick change cannot restore another one's older value.
let writes: Promise<unknown> = Promise.resolve();
const queued = <T>(run: () => Promise<T>): Promise<T> => {
  const next = writes.then(run);
  writes = next.catch(() => undefined);
  return next;
};

export function saveEngineConfig(next: EngineConfig, allowMock = false): Promise<EngineConfig> {
  return queued(async () => {
    const clean = normalizeConfig(next, allowMock);
    await chrome.storage.local.set({ [ENGINE_KEY]: clean });
    return clean;
  });
}

/** Changes only these fields of the stored config (read when the write's turn comes), and returns the result. */
export function updateEngineConfig(patch: Partial<EngineConfig>, allowMock = false): Promise<EngineConfig> {
  return queued(async () => {
    const clean = normalizeConfig({ ...(await getEngineConfig(allowMock)), ...patch }, allowMock);
    await chrome.storage.local.set({ [ENGINE_KEY]: clean });
    return clean;
  });
}
