/**
 * The legacy multi-step workflow (agent.ts) on a Gemini model. That workflow speaks Anthropic's message format in one
 * place, sendAnthropicTurn; this is the same call for Gemini: its messages, tools and results are translated to
 * Gemini's generateContent and the answer back into Anthropic-shaped blocks, so the workflow, its tools and its
 * instructions run exactly as they do with a Claude model. Only the wire format differs.
 *
 * A model reply is kept as Gemini gave it (its parts, with their thought signatures) beside the translated blocks, and
 * goes back unchanged on the next request, as Gemini requires for tool calls.
 */
import { getEngineConfig } from '../engine/config';
import { directGemini, GEMINI_URL, geminiUsage } from '../engine/providers/gemini';
import { accountGemini, VIA_ACCOUNT, wordsFor } from './account';
import type { Usage } from '../shared/types';
import type { ToolDef } from './providers';

type Block = { type: string; [k: string]: unknown };
type Part = Record<string, unknown>;

/** The key under which a reply's own Gemini parts ride along on its first block (never sent to Anthropic). */
export const GEMINI_PARTS = '_geminiParts';

const KEPT = new Set(['type', 'description', 'properties', 'required', 'items', 'enum', 'nullable', 'minItems', 'maxItems', 'minimum', 'maximum', 'anyOf']);
/** A tool's JSON Schema as Gemini's function declarations take it (the keywords it knows; "null" in a type list is nullable). */
export function geminiSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(geminiSchema);
  if (!s || typeof s !== 'object') return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
    if (k === 'properties' && v && typeof v === 'object') out.properties = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([name, p]) => [name, geminiSchema(p)]));
    else if (k === 'type' && Array.isArray(v)) {
      out.type = v.find((t) => t !== 'null') ?? 'string';
      if (v.includes('null')) out.nullable = true;
    } else if (k === 'oneOf') out.anyOf = geminiSchema(v);
    else if (KEPT.has(k)) out[k] = k === 'items' || k === 'anyOf' ? geminiSchema(v) : v;
  }
  return out;
}

const inline = (b: Block): Part => {
  const src = (b.source ?? {}) as { media_type?: string; data?: string };
  return { inlineData: { mimeType: src.media_type ?? 'image/jpeg', data: src.data ?? '' } };
};

/** Anthropic-shaped messages as Gemini contents. */
export function geminiContents(messages: unknown[]): { role: 'user' | 'model'; parts: Part[] }[] {
  /** A tool call's name and the id Gemini gave it, by the id the workflow knows it by. */
  const calls = new Map<string, { name: string; id?: string }>();
  const out: { role: 'user' | 'model'; parts: Part[] }[] = [];
  for (const m of messages as { role: string; content: unknown }[]) {
    const blocks: Block[] = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? (m.content as Block[]) : [];
    for (const b of blocks) {
      if (b.type !== 'tool_use') continue;
      const own = (b._gemini ?? {}) as { id?: string };
      calls.set(String(b.id), { name: String(b.name), ...(own.id ? { id: own.id } : {}) });
    }
    // a reply Gemini gave goes back exactly as it came
    const kept = blocks.find((b) => Array.isArray(b[GEMINI_PARTS]))?.[GEMINI_PARTS] as Part[] | undefined;
    if (m.role === 'assistant' && kept?.length) {
      out.push({ role: 'model', parts: kept });
      continue;
    }
    const parts: Part[] = [];
    for (const b of blocks) {
      if (b.type === 'text') {
        if (b.text) parts.push({ text: String(b.text) });
      } else if (b.type === 'image') parts.push(inline(b));
      else if (b.type === 'tool_use') parts.push({ functionCall: { name: String(b.name), args: b.input && typeof b.input === 'object' ? b.input : {} } });
      else if (b.type === 'tool_result') {
        const inner: Block[] = Array.isArray(b.content) ? (b.content as Block[]) : [{ type: 'text', text: String(b.content ?? '') }];
        const text = inner.filter((x) => x.type === 'text').map((x) => String(x.text ?? '')).join('\n');
        const pictures = inner.filter((x) => x.type === 'image').map(inline);
        const call = calls.get(String(b.tool_use_id));
        parts.push({ functionResponse: { name: call?.name ?? 'tool', response: b.is_error ? { error: text } : { result: text }, ...(call?.id ? { id: call.id } : {}), ...(pictures.length ? { parts: pictures } : {}) } });
      }
    }
    if (parts.length) out.push({ role: m.role === 'assistant' ? 'model' : 'user', parts });
  }
  return out;
}

/** Gemini's answer as Anthropic-shaped blocks (its own parts kept on the first one). */
export function geminiBlocks(parts: Part[], turn: number): Block[] {
  const blocks: Block[] = [];
  parts.forEach((p, i) => {
    const fc = p.functionCall as { name?: unknown; args?: unknown; id?: unknown } | undefined;
    if (fc && typeof fc.name === 'string' && fc.name) {
      blocks.push({ type: 'tool_use', id: typeof fc.id === 'string' && fc.id ? `g-${fc.id}` : `g${turn}-${i}`, name: fc.name, input: fc.args && typeof fc.args === 'object' && !Array.isArray(fc.args) ? fc.args : {}, _gemini: typeof fc.id === 'string' && fc.id ? { id: fc.id } : {} });
    } else if (typeof p.text === 'string' && p.text && p.thought !== true) blocks.push({ type: 'text', text: p.text });
  });
  if (!blocks.length) blocks.push({ type: 'text', text: '' });
  blocks[0] = { ...blocks[0], [GEMINI_PARTS]: parts };
  return blocks;
}

const WAITS_MS = [1500, 5000];

/** Straight to Google with one's own key, the answer streamed as it is written (server-sent events). */
const streamGemini = (apiKey: string) => (model: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> =>
  fetch(`${GEMINI_URL}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body) });

/**
 * One streamed Gemini answer read as it comes, put back together as the whole answer would be. Its text comes in many
 * small pieces (each is told to `onText` as it arrives, and they are joined into one part again); a tool call comes
 * whole, in one piece. Every part keeps what Gemini put on it (its thought signature), as it must go back unchanged.
 */
export async function readGeminiStream(res: Response, onText: (piece: string) => void): Promise<Record<string, unknown>> {
  const parts: Part[] = [];
  const whole: Record<string, unknown> = {};
  let finish = '';
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const onEvent = (raw: string): void => {
    const line = raw.split('\n').find((l) => l.startsWith('data:'));
    if (!line) return;
    const d = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
    if (d.error) throw new Error(`Gemini API error: ${String((d.error as { message?: unknown }).message ?? 'stream error')}`);
    for (const k of ['usageMetadata', 'promptFeedback', 'responseId', 'modelVersion']) if (d[k] !== undefined) whole[k] = d[k];
    const cand = (Array.isArray(d.candidates) ? d.candidates[0] : null) as { content?: { parts?: Part[] }; finishReason?: unknown } | null;
    if (cand?.finishReason) finish = String(cand.finishReason);
    for (const p of cand?.content?.parts ?? []) {
      const last = parts[parts.length - 1];
      const words = typeof p.text === 'string' && !p.functionCall;
      // a piece of the same text as the part before it (its thoughts and its answer are kept apart)
      if (words && last && typeof last.text === 'string' && !last.functionCall && (last.thought === true) === (p.thought === true)) {
        last.text = `${last.text as string}${p.text as string}`;
        if (p.thoughtSignature) last.thoughtSignature = p.thoughtSignature;
      } else parts.push({ ...p });
      if (words && p.thought !== true && p.text) onText(p.text as string);
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true }).replace(/\r/g, '');
    let cut: number;
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      onEvent(buf.slice(0, cut));
      buf = buf.slice(cut + 2);
    }
    if (done) break;
  }
  buf += decoder.decode();
  if (buf.trim()) onEvent(buf.replace(/\r/g, ''));
  // a connection that closed early is not a whole answer (and nothing was blocked: that says so itself)
  if (!finish && !whole.promptFeedback) throw new Error('The connection to Gemini closed before the answer was finished. Try again.');
  return { ...whole, candidates: [{ content: { parts }, finishReason: finish }] };
}

export async function sendGeminiTurn(a: { apiKey: string; model: string; system: string; tools: ToolDef[]; messages: unknown[]; signal?: AbortSignal; maxTokens?: number; onText?: (piece: string) => void; effort?: 'low' | 'medium' | 'high'; level?: number }): Promise<{ content: unknown[]; stop: string; usage: Usage; id?: string; model?: string }> {
  // how much it thinks is the design engine's setting (low unless changed; thinking is billed as output)
  // (a design's turns say how hard to think, from Settings; anything else uses the engine's setting)
  const thinking = a.effort ?? (await getEngineConfig(true).then((c) => c.thinking, () => 'low' as const));
  const body = {
    systemInstruction: { parts: [{ text: a.system }] },
    contents: geminiContents(a.messages),
    ...(a.tools.length ? { tools: [{ functionDeclarations: a.tools.map((t) => ({ name: t.name, description: t.description, parameters: geminiSchema(t.input_schema) })) }], toolConfig: { functionCallingConfig: { mode: 'AUTO' } } } : {}),
    generationConfig: { maxOutputTokens: Math.min(20_000, Math.max(256, a.maxTokens ?? 20_000)), ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) },
  };
  // signed in: through our server (it holds the key); with one's own key (development): straight to Google
  // (streamed when someone wants its words as it writes them: a design shown on the page while it is written)
  const live = !!a.onText;
  const send = a.apiKey === VIA_ACCOUNT ? (m: string, b: Record<string, unknown>, s?: AbortSignal) => accountGemini(m, b, s, live, a.level) : live ? streamGemini(a.apiKey) : directGemini(a.apiKey);
  let res: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    res = await send(a.model, body, a.signal);
    // (through our server, never asked twice: it may have billed the first answer even when the reply did not arrive)
    if (res.ok || a.apiKey === VIA_ACCOUNT || !(res.status === 429 || res.status >= 500) || attempt >= WAITS_MS.length) break;
    await new Promise((r) => setTimeout(r, WAITS_MS[attempt]));
    if (a.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }
  if (!res.ok) {
    // (Google says { error: { message } }; our server says { code, message }: its words for the person, when it has them)
    const detail = await res.json().then((d) => String(d?.error?.message || wordsFor(d?.code, d?.resets) || d?.message || '').slice(0, 300), () => '');
    if (a.apiKey === VIA_ACCOUNT && detail) throw Object.assign(new Error(detail), { status: res.status });
    throw Object.assign(new Error(`Gemini API error ${res.status}${detail ? `: ${detail}` : ''}`), { status: res.status });
  }
  const streamed = live && !!res.body && (res.headers?.get('content-type') ?? '').includes('text/event-stream');
  const data = streamed ? await readGeminiStream(res, a.onText!) : ((await res.json()) as Record<string, unknown>);
  const cand = (Array.isArray(data.candidates) ? data.candidates[0] : null) as { content?: { parts?: Part[] }; finishReason?: unknown } | null;
  const parts = Array.isArray(cand?.content?.parts) ? cand!.content!.parts! : [];
  const blocked = (data.promptFeedback as { blockReason?: unknown } | undefined)?.blockReason;
  const content = geminiBlocks(parts, a.messages.length);
  const called = content.some((b) => b.type === 'tool_use');
  const reason = String(cand?.finishReason ?? '');
  const u = geminiUsage(data.usageMetadata);
  return {
    content,
    stop: blocked || /SAFETY|RECITATION|BLOCKLIST|PROHIBITED|SPII/.test(reason) ? 'refusal' : called ? 'tool_use' : reason === 'MAX_TOKENS' ? 'max_tokens' : 'end_turn',
    usage: { inputTokens: u.input, outputTokens: u.output + (u.thoughts ?? 0), cacheReadTokens: u.cachedInput ?? 0, cacheWriteTokens: 0 },
    ...(typeof data.responseId === 'string' ? { id: data.responseId } : {}),
    ...(typeof data.modelVersion === 'string' ? { model: data.modelVersion } : {}),
  };
}
