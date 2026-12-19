/**
 * What a design session used and about what it cost (spec §17). One record per model request, with the provider's
 * own numbers kept apart (uncached input, cached input, cache writes, output, thinking); what a provider did not
 * report stays unknown, never zero. Costs are estimates from the price table below (dated, with its source); the
 * provider's invoice is the truth, and our server bills accounts from its own table.
 *
 * Nothing of a page, a prompt or a picture is ever kept here: numbers, model names and counts only.
 */
import { PRICES as CLAUDE_PRICES } from '../shared/prices';
import type { ProviderId } from './types';
import type { ReportedUsage } from './providers/types';

export interface Price {
  /** Dollars per million tokens. */
  input: number;
  output: number;
  cachedInput: number;
  cacheWrite?: number;
  /** In force from this day (a later entry for the same model replaces an earlier one from its day on). */
  from?: string;
  source: string;
  checked: string;
}

const GEMINI_SOURCE = 'https://ai.google.dev/gemini-api/docs/pricing';
/** Standard paid tier. Thinking is billed as output. (Checked 2026-12-10; 3.8 and 3.6 Flash double on 2027-01-01.) */
export const PRICE_TABLE: Record<string, Price[]> = {
  ...Object.fromEntries(Object.entries(CLAUDE_PRICES).map(([m, p]) => [m, [{ input: p.in, output: p.out, cachedInput: p.read ?? p.in * 0.1, cacheWrite: p.in * 1.25, source: 'src/shared/prices.ts', checked: '2026-12' }]])),
  'gemini-3.8-flash': [
    { input: 0.75, output: 3.75, cachedInput: 0.075, source: GEMINI_SOURCE, checked: '2026-12-10' },
    { input: 1.5, output: 7.5, cachedInput: 0.15, from: '2027-01-01', source: GEMINI_SOURCE, checked: '2026-12-10' },
  ],
  'gemini-3.6-flash': [
    { input: 0.75, output: 3.75, cachedInput: 0.075, source: GEMINI_SOURCE, checked: '2026-12-10' },
    { input: 1.5, output: 7.5, cachedInput: 0.15, from: '2027-01-01', source: GEMINI_SOURCE, checked: '2026-12-10' },
  ],
  'gemini-helium': [{ input: 1.5, output: 7.5, cachedInput: 0.075, source: GEMINI_SOURCE, checked: '2026-12-19' }],
  'gpt-6.2-sol': [{ input: 2, output: 10, cachedInput: 0.1, cacheWrite: 2.5, source: 'https://developers.openai.com/api/docs/pricing', checked: '2026-12-19' }],
  // (not offered; read from price trackers, not the provider's own page)
  'gpt-6.1-terra': [{ input: 1, output: 5, cachedInput: 0.1, source: 'an estimate: half of Sol, from the owner’s chart', checked: '2026-12-18' }],
  'gpt-6-luna': [{ input: 0.1, output: 0.5, cachedInput: 0.01, source: 'price trackers (third party)', checked: '2026-12-18' }],
  'gemini-3.5-flash-lite': [{ input: 0.3, output: 2.5, cachedInput: 0.03, source: GEMINI_SOURCE, checked: '2026-12-10' }],
  'gemini-3.1-flash-lite': [{ input: 0.25, output: 1.5, cachedInput: 0.025, source: `${GEMINI_SOURCE} (read from a summary: confirm before relying on it)`, checked: '2026-12-10' }],
};

/** When a model has no price: the dearest known, so a budget is never thought to go further than it does. */
const DEAREST: Price = { input: 10, output: 50, cachedInput: 10, cacheWrite: 12.5, source: 'unknown model: a cautious stand-in', checked: '' };

export function priceOf(model: string, at = Date.now()): Price | null {
  if (model.startsWith('mock')) return { input: 0, output: 0, cachedInput: 0, source: 'mock', checked: '' };
  const list = PRICE_TABLE[model];
  if (!list) return null;
  const day = new Date(at).toISOString().slice(0, 10);
  return [...list].reverse().find((p) => !p.from || p.from <= day) ?? list[0];
}

/** Dollars for this use; `known`: the model has a price (otherwise the cautious stand-in was used). */
export function costOfUse(model: string, u: ReportedUsage, at = Date.now()): { usd: number; known: boolean } {
  const p = priceOf(model, at);
  const price = p ?? DEAREST;
  const usd = (u.input * price.input + (u.cachedInput ?? 0) * price.cachedInput + (u.cacheWrite ?? 0) * (price.cacheWrite ?? price.input) + (u.output + (u.thoughts ?? 0)) * price.output) / 1e6;
  return { usd, known: !!p };
}

export type Role = 'designer' | 'reviewer' | 'image';

export interface RequestRecord {
  at: number;
  role: Role;
  provider: ProviderId | 'openai';
  model: string;
  /** The model that answered, when the provider said. */
  answeredBy?: string;
  requestId?: string;
  phase: string;
  attempt: number;
  ms: number;
  status: 'ok' | 'error' | 'cancelled';
  usage: ReportedUsage | null;
  /** Estimated dollars (null: nothing was reported to price). */
  usd: number | null;
  /** The model had no price: `usd` is a cautious stand-in. */
  unpriced?: true;
  /** What it used was not reported (it failed part way, was stopped, or the provider said nothing): `usd` is the most it could have cost. */
  assumed?: true;
}

export interface Counters {
  toolCalls: number;
  executions: number;
  opsApplied: number;
  opsRefused: number;
  batchesRolledBack: number;
  /** Characters of page description and tool results sent to the designer. */
  contextChars: number;
  docsLookups: number;
  screenshotsDesigner: number;
  screenshotsReviewer: number;
  reviews: number;
  reviewIssues: number;
  reviewsSkipped: number;
  codeChars: number;
  svgBytes: number;
  assetsMade: number;
  assetEdits: number;
  qaIssues: number;
  qaFixes: number;
  sandboxMs: number;
  /** Layout operations applied (moves, sizes, hides, arrangements). */
  layoutOps: number;
  /** The sandbox was there for a picture and the model did not use it (it wrote none, or wrote SVG by hand). */
  sandboxSkipped: number;
}

export interface SessionLedger {
  session: string;
  startedAt: number;
  endedAt?: number;
  /** How it ended: done, budget, turns, cancelled, error. */
  outcome?: string;
  /** engine: the design engine; classic: the pipeline before it (recorded in development builds, for comparison). */
  pipeline: 'engine' | 'classic';
  designer: { provider: ProviderId; model: string };
  reviewer: { provider: ProviderId | 'off'; model: string };
  level: number;
  /** Milliseconds from the start to the first change shown on the page (null: none was shown). */
  firstPreviewMs: number | null;
  requests: RequestRecord[];
  counters: Counters;
}

export const emptyCounters = (): Counters => ({ toolCalls: 0, executions: 0, opsApplied: 0, opsRefused: 0, batchesRolledBack: 0, contextChars: 0, docsLookups: 0, screenshotsDesigner: 0, screenshotsReviewer: 0, reviews: 0, reviewIssues: 0, reviewsSkipped: 0, codeChars: 0, svgBytes: 0, assetsMade: 0, assetEdits: 0, qaIssues: 0, qaFixes: 0, sandboxMs: 0, sandboxSkipped: 0, layoutOps: 0 });

export interface Totals {
  requests: number;
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
  thoughts: number;
  usd: number;
  /** Requests whose use or price was not known (their cost is a stand-in or missing). */
  uncertain: number;
}

export function totalsOf(requests: RequestRecord[], role?: Role): Totals {
  const t: Totals = { requests: 0, input: 0, cachedInput: 0, cacheWrite: 0, output: 0, thoughts: 0, usd: 0, uncertain: 0 };
  for (const r of requests) {
    if (role && r.role !== role) continue;
    t.requests++;
    if (!r.usage || r.unpriced || r.assumed) t.uncertain++;
    if (r.usage) {
      t.input += r.usage.input;
      t.cachedInput += r.usage.cachedInput ?? 0;
      t.cacheWrite += r.usage.cacheWrite ?? 0;
      t.output += r.usage.output;
      t.thoughts += r.usage.thoughts ?? 0;
    }
    t.usd += r.usd ?? 0;
  }
  return t;
}

/**
 * The session's spending limit (spec §17.3), held here whatever the model does. Before a request, the most it could
 * cost is worked out (everything sent billed as new input, the whole answer used); if that would go past the limit,
 * the request is not made. Afterwards the real use replaces the guess. A request that failed without a usage report
 * is counted at its worst case: it may have been billed.
 */
export class Budget {
  private spent = 0;
  private held = 0;
  constructor(readonly maxUsd: number) {}
  get spentUsd(): number {
    return this.spent;
  }
  get leftUsd(): number {
    return Math.max(0, this.maxUsd - this.spent - this.held);
  }
  /** The worst a request can cost: `chars` of input (generously counted), pictures, and a full answer. */
  static worst(model: string, chars: number, images: number, maxOutput: number): number {
    const p = priceOf(model) ?? DEAREST;
    // (an estimate on the generous side: two characters a token, a large picture; a provider may still count more,
    // which is why the limit stops the NEXT request once it is reached, and why it is called an estimate)
    const input = Math.ceil(chars / 2) + images * 2600;
    return (input * Math.max(p.input, p.cacheWrite ?? 0) + maxOutput * p.output) / 1e6;
  }
  /** Sets the worst case aside; false when the limit does not allow it. */
  reserve(worstUsd: number): boolean {
    if (this.spent + this.held + worstUsd > this.maxUsd + 1e-9) return false;
    this.held += worstUsd;
    return true;
  }
  /** What it really cost (null: unknown, so the worst case stands). */
  settle(worstUsd: number, actualUsd: number | null): void {
    this.held = Math.max(0, this.held - worstUsd);
    this.spent += actualUsd ?? worstUsd;
  }
  /** A request that was never sent. */
  release(worstUsd: number): void {
    this.held = Math.max(0, this.held - worstUsd);
  }
}

// ---- keeping and exporting --------------------------------------------------------------------------------------

export const LEDGER_KEY = 'engineLedger';
const KEEP = 100;

/** One write at a time: two sessions ending together both keep their record. */
let writing: Promise<void> = Promise.resolve();
export function saveLedger(l: SessionLedger): Promise<void> {
  writing = writing.then(() => writeLedger(l), () => writeLedger(l));
  return writing;
}
async function writeLedger(l: SessionLedger): Promise<void> {
  const got = await chrome.storage.local.get(LEDGER_KEY).catch(() => ({}) as Record<string, unknown>);
  const list = Array.isArray(got[LEDGER_KEY]) ? (got[LEDGER_KEY] as SessionLedger[]) : [];
  await chrome.storage.local.set({ [LEDGER_KEY]: [...list.filter((x) => x.session !== l.session), l].slice(-KEEP) }).catch(() => undefined);
}

export async function readLedgers(): Promise<SessionLedger[]> {
  const got = await chrome.storage.local.get(LEDGER_KEY).catch(() => ({}) as Record<string, unknown>);
  return Array.isArray(got[LEDGER_KEY]) ? (got[LEDGER_KEY] as SessionLedger[]) : [];
}

/** One line per session, for a spreadsheet. */
export function ledgersCsv(list: SessionLedger[]): string {
  const cols = ['session', 'pipeline', 'started', 'outcome', 'designer', 'reviewer', 'level', 'seconds', 'first_preview_s', 'designer_requests', 'designer_input', 'designer_cached', 'designer_output', 'designer_thoughts', 'designer_usd', 'reviewer_requests', 'reviewer_usd', 'total_usd', 'uncertain_requests', ...Object.keys(emptyCounters())];
  const rows = list.map((l) => {
    const d = totalsOf(l.requests, 'designer');
    const r = totalsOf(l.requests, 'reviewer');
    const all = totalsOf(l.requests);
    const usd = (n: number) => n.toFixed(5);
    return [l.session, l.pipeline, new Date(l.startedAt).toISOString(), l.outcome ?? '', `${l.designer.provider}:${l.designer.model}`, `${l.reviewer.provider}${l.reviewer.model ? `:${l.reviewer.model}` : ''}`, l.level, l.endedAt ? Math.round((l.endedAt - l.startedAt) / 100) / 10 : '', l.firstPreviewMs === null ? '' : Math.round(l.firstPreviewMs / 100) / 10, d.requests, d.input, d.cachedInput, d.output, d.thoughts, usd(d.usd), r.requests, usd(r.usd), usd(all.usd), all.uncertain, ...Object.values(l.counters)].join(',');
  });
  return [cols.join(','), ...rows].join('\n');
}

/** A few words for the development panel. */
export function ledgerLine(l: SessionLedger): string {
  const all = totalsOf(l.requests);
  const d = totalsOf(l.requests, 'designer');
  return `${l.pipeline === 'classic' ? 'classic · ' : ''}${l.designer.model}: ${d.requests} design calls, ${l.counters.executions} runs, ${l.counters.reviews} reviews, ${Math.round((all.input + all.cachedInput) / 100) / 10}k in / ${Math.round((all.output + all.thoughts) / 100) / 10}k out, about $${all.usd.toFixed(3)}${all.uncertain ? ' (partly unknown)' : ''}${l.outcome ? `, ${l.outcome}` : ''}`;
}
