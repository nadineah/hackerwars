/**
 * One shape for every model provider (spec §14). The orchestrator speaks only this; each adapter turns it into its
 * provider's request and back. A model's own reply is kept exactly as it came (`raw`) and goes back unchanged on the
 * next request, so whatever the provider needs in it (thinking blocks, thought signatures, call ids) is never lost.
 */
import type { ProviderId } from '../types';

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema (lowercase types; objects always list their properties). */
  parameters: Record<string, unknown>;
}

export type Part = { text: string } | { image: { data: string; mediaType: string } };

export interface Call {
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface CallResult {
  id: string;
  name: string;
  text: string;
  /** Pictures with it (base64 JPEG). */
  images?: string[];
  error?: boolean;
}

export type Turn =
  /** What the person (or the engine) says, after the results of the calls the model was waiting for. */
  | { role: 'user'; results?: CallResult[]; parts: Part[] }
  | { role: 'assistant'; raw: unknown; calls: Call[]; text: string };

/** What a request used, as the provider reported it. null: not reported (never counted as zero). */
export interface ReportedUsage {
  /** Input tokens billed at the full input price (not served from a cache). */
  input: number;
  cachedInput: number | null;
  cacheWrite: number | null;
  /** Output tokens, without thinking when the provider counts that apart. */
  output: number;
  /** Thinking tokens counted apart from output (billed as output); null when they are inside `output` or not reported. */
  thoughts: number | null;
  /** The provider reported nothing at all about this request's use: its cost is not known (never taken as zero). */
  missing?: true;
}

export type Stop = 'tool' | 'end' | 'length' | 'refusal' | 'other';

export interface TurnRequest {
  model: string;
  system: string;
  tools: ToolSpec[];
  turns: Turn[];
  maxOutputTokens: number;
  signal?: AbortSignal;
  /** The reply must call a tool (where the provider can insist; otherwise the orchestrator asks again once). */
  requireTool?: boolean;
  /** A tool call's "doing" words as soon as they are written (providers that stream). */
  onDoing?: (words: string) => void;
}

export interface TurnResponse {
  raw: unknown;
  calls: Call[];
  text: string;
  stop: Stop;
  usage: ReportedUsage;
  /** The provider's id for the request, and the model that answered, when it says. */
  requestId?: string;
  model?: string;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    /** rate: asked to slow down; busy: a passing fault; auth: the key or account; bad: the request itself; gone: stopped. */
    readonly kind: 'rate' | 'busy' | 'auth' | 'bad' | 'gone' | 'other',
    readonly status = 0,
  ) {
    super(message);
  }
}

export interface Designer {
  provider: ProviderId;
  turn(req: TurnRequest): Promise<TurnResponse>;
}

/** One picture looked at by a cheap model, answered as JSON text (the reviewer: review.ts). */
export interface VisionRequest {
  model: string;
  system: string;
  text: string;
  images: { data: string; mediaType: string }[];
  /** JSON Schema the answer must follow (where the provider can hold it to one). */
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  signal?: AbortSignal;
}
export interface Vision {
  provider: ProviderId;
  look(req: VisionRequest): Promise<{ text: string; usage: ReportedUsage; requestId?: string; model?: string }>;
}
