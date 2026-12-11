/**
 * Gemini (spec §14), over the Gemini Developer API's generateContent. Checked against the documentation on
 * 2026-12-10 (docs/engine/GEMINI.md): function declarations take JSON Schema with lowercase types; a function call
 * comes with an id and, on the first call of a step, a thoughtSignature that must go back exactly as it came (the
 * model's content is returned unchanged, so it does); results go back as functionResponse parts in a user content,
 * all of a step's results together, in the calls' order.
 *
 * `send` posts one request body and returns the response: straight to Google with a key in a development build, or
 * through our server (which holds the key and bills) with an account. Nothing here knows which.
 */
import type { Call, Designer, ReportedUsage, Stop, Turn, TurnRequest, TurnResponse, Vision, VisionRequest } from './types';
import { ProviderError } from './types';

export type GeminiSend = (model: string, body: Record<string, unknown>, signal?: AbortSignal) => Promise<Response>;

export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODEL = /^gemini-[a-z0-9.-]{1,60}$/;

/** A request straight to Google with the person's own key (development builds). The key goes in a header, never in the address. */
export const directGemini = (apiKey: string, fetcher: typeof fetch = fetch): GeminiSend => (model, body, signal) =>
  fetcher(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body) });

interface GPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string; parts?: GPart[] };
}

/** The neutral turns as Gemini contents. A model turn goes back exactly as it came. */
export function toContents(turns: Turn[]): { role: 'user' | 'model'; parts: GPart[] }[] {
  const out: { role: 'user' | 'model'; parts: GPart[] }[] = [];
  /** The ids Gemini gave its calls (ours are made up when it gave none: those are not sent back). */
  let given = new Map<string, string | undefined>();
  for (const t of turns) {
    if (t.role === 'assistant') {
      const raw = t.raw as { role?: string; parts?: GPart[] } | null;
      const parts = Array.isArray(raw?.parts) && raw!.parts.length ? raw!.parts : [{ text: t.text || '(no words)' }];
      given = new Map();
      let n = 0;
      for (const p of parts) if (p.functionCall) given.set(t.calls[n++]?.id ?? '', p.functionCall.id);
      out.push({ role: 'model', parts });
      continue;
    }
    const parts: GPart[] = [];
    for (const r of t.results ?? []) {
      const id = given.get(r.id);
      parts.push({
        functionResponse: {
          name: r.name,
          response: r.error ? { error: r.text } : { result: r.text },
          ...(id ? { id } : {}),
          ...(r.images?.length ? { parts: r.images.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } })) } : {}),
        },
      });
    }
    // (pictures before the words about them, as the documentation advises)
    for (const p of t.parts) if ('image' in p) parts.push({ inlineData: { mimeType: p.image.mediaType, data: p.image.data } });
    for (const p of t.parts) if ('text' in p && p.text) parts.push({ text: p.text });
    if (parts.length) out.push({ role: 'user', parts });
  }
  return out;
}

/** What Gemini reported, kept apart: cached input is inside promptTokenCount, thinking is beside candidatesTokenCount. */
export function geminiUsage(u: unknown): ReportedUsage {
  const m = (u && typeof u === 'object' ? u : {}) as Record<string, unknown>;
  const n = (k: string): number | null => (typeof m[k] === 'number' && Number.isFinite(m[k]) && (m[k] as number) >= 0 ? (m[k] as number) : null);
  // (no usage at all is not "nothing was used")
  if (!u || typeof u !== 'object' || n('promptTokenCount') === null) return { input: 0, cachedInput: null, cacheWrite: null, output: 0, thoughts: null, missing: true };
  const cached = n('cachedContentTokenCount');
  const prompt = (n('promptTokenCount') ?? 0) + (n('toolUsePromptTokenCount') ?? 0);
  return { input: Math.max(0, prompt - (cached ?? 0)), cachedInput: cached, cacheWrite: null, output: n('candidatesTokenCount') ?? 0, thoughts: n('thoughtsTokenCount') };
}

async function failure(res: Response): Promise<ProviderError> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: unknown }; message?: unknown };
    detail = String(body?.error?.message ?? body?.message ?? '').slice(0, 300);
  } catch {
    /* no body */
  }
  const kind = res.status === 429 ? 'rate' : res.status === 401 || res.status === 403 || res.status === 402 ? 'auth' : res.status >= 500 ? 'busy' : res.status === 400 || res.status === 404 ? 'bad' : 'other';
  // (what is said never holds the key: it is not in the address, and Google's messages do not repeat it)
  return new ProviderError(`Gemini API error ${res.status}${detail ? `: ${detail}` : ''}`, kind, res.status);
}

async function ask(send: GeminiSend, model: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
  if (!MODEL.test(model)) throw new ProviderError('That is not a Gemini model id.', 'bad');
  let res: Response;
  try {
    res = await send(model, body, signal);
  } catch (e) {
    if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw new ProviderError('Stopped.', 'gone');
    throw new ProviderError('Gemini could not be reached.', 'busy');
  }
  if (!res.ok) throw await failure(res);
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') throw new ProviderError('Gemini answered with something that is not an answer.', 'other');
  return data;
}

const stopOf = (reason: unknown, calls: number): Stop =>
  calls ? 'tool' : reason === 'STOP' ? 'end' : reason === 'MAX_TOKENS' ? 'length' : /SAFETY|RECITATION|BLOCKLIST|PROHIBITED|SPII/.test(String(reason)) ? 'refusal' : 'other';

export function geminiDesigner(send: GeminiSend, opts: { thinkingLevel?: string } = {}): Designer {
  return {
    provider: 'gemini',
    async turn(req: TurnRequest): Promise<TurnResponse> {
      const body: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: toContents(req.turns),
        ...(req.tools.length ? { tools: [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }], toolConfig: { functionCallingConfig: { mode: req.requireTool ? 'ANY' : 'AUTO' } } } : {}),
        generationConfig: { maxOutputTokens: req.maxOutputTokens, ...(opts.thinkingLevel ? { thinkingConfig: { thinkingLevel: opts.thinkingLevel } } : {}) },
      };
      const data = await ask(send, req.model, body, req.signal);
      const cand = (Array.isArray(data.candidates) ? data.candidates[0] : null) as { content?: { role?: string; parts?: GPart[] }; finishReason?: unknown } | null;
      const blocked = (data.promptFeedback as { blockReason?: unknown } | undefined)?.blockReason;
      const parts = Array.isArray(cand?.content?.parts) ? cand!.content!.parts : [];
      const calls: Call[] = [];
      for (const p of parts) {
        const fc = p.functionCall;
        // a call is only made whole: a name, and arguments that are an object
        if (fc && typeof fc.name === 'string' && fc.name) calls.push({ id: typeof fc.id === 'string' && fc.id ? fc.id : `c${req.turns.length}-${calls.length}`, name: fc.name, input: fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args) ? fc.args : {} });
      }
      const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
      return {
        raw: { role: 'model', parts },
        calls,
        text,
        stop: blocked ? 'refusal' : stopOf(cand?.finishReason, calls.length),
        usage: geminiUsage(data.usageMetadata),
        ...(typeof data.responseId === 'string' ? { requestId: data.responseId } : {}),
        ...(typeof data.modelVersion === 'string' ? { model: data.modelVersion } : {}),
      };
    },
  };
}

export function geminiVision(send: GeminiSend, opts: { thinkingLevel?: string } = {}): Vision {
  return {
    provider: 'gemini',
    async look(req: VisionRequest) {
      const body = {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [...req.images.map((i) => ({ inlineData: { mimeType: i.mediaType, data: i.data } })), { text: req.text }] }],
        generationConfig: { maxOutputTokens: req.maxOutputTokens, responseMimeType: 'application/json', responseJsonSchema: req.schema, ...(opts.thinkingLevel ? { thinkingConfig: { thinkingLevel: opts.thinkingLevel } } : {}) },
      };
      const data = await ask(send, req.model, body, req.signal);
      const cand = (Array.isArray(data.candidates) ? data.candidates[0] : null) as { content?: { parts?: GPart[] } } | null;
      const text = (cand?.content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      return { text, usage: geminiUsage(data.usageMetadata), ...(typeof data.responseId === 'string' ? { requestId: data.responseId } : {}), ...(typeof data.modelVersion === 'string' ? { model: data.modelVersion } : {}) };
    },
  };
}
