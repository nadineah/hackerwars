import { getEngineConfig } from '../engine/config';
import { GEMINI_PARTS, sendGeminiTurn } from './geminiTurn';
import { OPENAI_ITEMS, sendOpenAITurn } from './openaiTurn';
import type { Usage, Thinking } from '../shared/types';
import { askServer, VIA_ACCOUNT, wordsFor } from './account';

/**
 * The only provider-specific code: turning one neutral request into an Anthropic or OpenAI API call
 * and reading the model's single forced tool call back out. Prompt building lives in anthropic.ts and
 * produces Anthropic-shaped messages; the OpenAI sender converts them.
 */

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** Anthropic-shaped content block (text or base64 image), as built by the prompt builder. */
export type Block =
  | { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

export interface Msg {
  role: 'user' | 'assistant';
  content: string | Block[];
}

export interface SendArgs {
  apiKey: string;
  model: string;
  system: string;
  tool: ToolDef;
  /** Anthropic only: offer several tools (the model picks one). `tool` is ignored when this is set. */
  tools?: ToolDef[];
  messages: Msg[];
  signal?: AbortSignal;
}

export interface Raw {
  /** The tool call's arguments, or null if the model did not call the tool. */
  toolInput: Record<string, unknown> | null;
  /** Which tool the model called. */
  toolName?: string;
  /** True if the output was cut off by the token limit. */
  truncated: boolean;
  usage: Usage;
}

// Thinking is always on for the current models and its tokens count toward the output limit, so too small a limit
// cuts a design off mid-CSS ("too long"). 20k stays under the size above which providers insist on streaming.
const MAX_OUTPUT_TOKENS = 20_000;

// A design is real work but not a research problem: medium effort keeps quality while leaving room in the budget.
// Sent only to models documented to accept it, because an unrecognized id could be rejected with a 400.
const DESIGN_EFFORT = 'medium';
/**
 * How hard a model thinks in the chat's tool loop. Haiku thinks before it writes a word, and at medium that was most
 * of the wait before a design began to show on the page (19 of 28 seconds, measured 2026-12-18): at low it starts sooner.
 */
const turnEffort = (model: string): 'low' | 'medium' => (/^claude-haiku/i.test(model) ? 'low' : DESIGN_EFFORT);
export const supportsClaudeEffort = (model: string): boolean => /^claude-(fable|mythos|opus|sonnet|haiku)-5/i.test(model);
export const supportsOpenAIReasoningEffort = (model: string): boolean => /^(gpt-5|o3|o4)/i.test(model);

/** Answers that mean "busy, try again soon": rate limited, overloaded (529) or a passing server fault. */
const BUSY = new Set([429, 500, 502, 503, 504, 529]);
/** How long to wait before each new try when the API says nothing (it may say, with retry-after). */
export const RETRY_WAITS_MS = [1_000, 4_000];

/** Waits, unless the request is stopped first. */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('Aborted', 'AbortError'))), { once: true });
  });
}

/**
 * Posts to a provider, trying again a couple of times when it is busy, before anything has been read: one brief
 * overload in a long run does not throw away the work and tokens spent so far.
 */
const post = (url: string, init: RequestInit & { signal?: AbortSignal }): Promise<Response> => patiently(() => fetch(url, init), init.signal);

async function patiently(send: () => Promise<Response>, signal?: AbortSignal): Promise<Response> {
  for (let i = 0; ; i++) {
    const res = await send();
    if (!BUSY.has(res.status) || i >= RETRY_WAITS_MS.length) return res;
    const asked = Number(res.headers?.get?.('retry-after'));
    await wait(asked > 0 ? Math.min(asked * 1000, 30_000) : RETRY_WAITS_MS[i], signal);
  }
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body?.error?.message ?? wordsFor(body?.code, body?.resets);
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------------------- Anthropic

export async function sendAnthropic(a: SendArgs): Promise<Raw> {
  const res = await post('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: a.signal,
    headers: {
      'content-type': 'application/json',
      'x-api-key': a.apiKey,
      'anthropic-version': '2023-06-01',
      // Required for requests from a browser. Each person brings their own key, which never leaves their device.
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: a.model,
      max_tokens: MAX_OUTPUT_TOKENS,
      ...(supportsClaudeEffort(a.model) ? { output_config: { effort: DESIGN_EFFORT } } : {}),
      // Cache breakpoint 1: tools + the (static) system prompt.
      ...(a.system.trim() ? { system: [{ type: 'text', text: a.system, cache_control: { type: 'ephemeral' } }] } : {}),
      tools: a.tools ?? [a.tool],
      messages: a.messages,
    }),
  });
  if (!res.ok) {
    const detail = await errorDetail(res);
    throw new Error(`Anthropic API error ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await res.json();
  const block = (data.content as Array<{ type: string; name?: string; input?: Record<string, unknown> }>).find((b) => b.type === 'tool_use');
  return {
    toolInput: block?.input ?? null,
    toolName: block?.name,
    truncated: data.stop_reason === 'max_tokens',
    usage: {
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      cacheReadTokens: data.usage?.cache_read_input_tokens ?? 0,
      cacheWriteTokens: data.usage?.cache_creation_input_tokens ?? 0,
    },
  };
}

/**
 * One turn of a tool-use loop (the Claude box): several tools, any number of calls, and Claude's own blocks returned
 * as they came (thinking included), so they go back unchanged with the tool results. The last message is a cache
 * breakpoint, so each step reads the steps before it from the cache.
 */
/**
 * One streamed answer read as it comes (server-sent events), put back together as the plain answer would be: every
 * block as it came (thinking with its signature, tool calls with their input). `onDoing` hears a tool call's "doing"
 * words as soon as they are written, long before a big call (a whole design) is finished.
 */
async function readStream(res: Response, onDoing?: (words: string) => void, onText?: (piece: string) => void): Promise<{ content?: unknown[]; stop_reason?: string; usage?: Record<string, number> }> {
  const blocks: Record<string, unknown>[] = [];
  const json: string[] = [];
  const told = new Set<number>();
  let usage: Record<string, number> = {};
  let stop = '';
  /** message_stop came: the whole answer is here. */
  let ended = false;
  /** A tool call was cut off mid-input (the output limit). */
  let cutOff = false;
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const onEvent = (raw: string) => {
    const line = raw.split('\n').find((l) => l.startsWith('data:'));
    if (!line) return;
    const d = JSON.parse(line.slice(5).trim()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (d.type === 'error') throw new Error(`Anthropic API error: ${d.error?.message ?? 'stream error'}`);
    if (d.type === 'message_start') usage = { ...(d.message?.usage ?? {}) };
    else if (d.type === 'message_stop') ended = true;
    else if (d.type === 'message_delta') {
      stop = d.delta?.stop_reason ?? stop;
      usage = { ...usage, ...(d.usage ?? {}) };
    } else if (d.type === 'content_block_start') {
      blocks[d.index] = { ...d.content_block };
      if (d.content_block?.type === 'tool_use') json[d.index] = '';
    } else if (d.type === 'content_block_delta') {
      const b = blocks[d.index];
      const x = d.delta ?? {};
      if (!b) return;
      if (x.type === 'text_delta') {
        b.text = String(b.text ?? '') + x.text;
        // (its words as it writes them: a design's CSS is shown on the page while it is written, liveCss.ts)
        if (typeof x.text === 'string' && x.text) onText?.(x.text);
      }
      else if (x.type === 'thinking_delta') b.thinking = String(b.thinking ?? '') + x.thinking;
      else if (x.type === 'signature_delta') b.signature = String(b.signature ?? '') + x.signature;
      else if (x.type === 'input_json_delta') {
        json[d.index] += x.partial_json ?? '';
        if (!told.has(d.index)) {
          const m = /"doing"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(json[d.index]);
          if (m) {
            told.add(d.index);
            try {
              onDoing?.(JSON.parse(`"${m[1]}"`));
            } catch {
              /* not words after all */
            }
          }
        }
      }
    } else if (d.type === 'content_block_stop') {
      const b = blocks[d.index];
      if (b?.type !== 'tool_use') return;
      try {
        b.input = json[d.index] ? JSON.parse(json[d.index]) : {};
      } catch {
        // cut off mid-call: the stop reason that follows says why; the call is never made
        b.input = {};
        cutOff = true;
      }
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      onEvent(buf.slice(0, cut).replace(/\r/g, ''));
      buf = buf.slice(cut + 2);
    }
    if (done) break;
  }
  buf += decoder.decode();
  if (buf.trim()) onEvent(buf.replace(/\r/g, ''));
  if (cutOff) return { content: [], stop_reason: stop || 'max_tokens', usage };
  // a connection that closed early is not a whole answer (its tool calls would have no input)
  if (!ended) throw new Error('The connection to Anthropic closed before the answer was finished. Try again.');
  return { content: blocks.filter(Boolean), stop_reason: stop, usage };
}

export async function sendAnthropicTurn(a: { apiKey: string; model: string; system: string; tools: ToolDef[]; messages: unknown[]; signal?: AbortSignal; onDoing?: (words: string) => void; onText?: (piece: string) => void; maxTokens?: number; effort?: Thinking; level?: number }): Promise<{ content: unknown[]; stop: string; usage: Usage; id?: string; model?: string }> {
  // a Gemini model: the same turn, in Gemini's format (geminiTurn.ts)
  if (/^gemini-/i.test(a.model)) return sendGeminiTurn(a);
  // an OpenAI model: the same turn, in OpenAI's format (openaiTurn.ts)
  if (/^gpt-/i.test(a.model)) return sendOpenAITurn(a);
  const messages = a.messages.map((m, i) => {
    if (i !== a.messages.length - 1) return m;
    const msg = m as { role: string; content: unknown };
    if (!Array.isArray(msg.content) || !msg.content.length) return m;
    const content = [...msg.content];
    content[content.length - 1] = { ...(content[content.length - 1] as object), cache_control: { type: 'ephemeral' } };
    return { ...msg, content };
  });
  // (a reply a Gemini model gave earlier in the conversation carries its own parts along: they are not Anthropic's)
  const own = (k: string, v: unknown) => (k === GEMINI_PARTS || k === '_gemini' || k === OPENAI_ITEMS ? undefined : v);
  const body = JSON.stringify({
    // (for our server only: the intensity level this request is for; the fuller ones come with paying)
    ...(a.apiKey === VIA_ACCOUNT && a.level ? { level: a.level } : {}),
    model: a.model,
    max_tokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(256, a.maxTokens ?? MAX_OUTPUT_TOKENS)),
    ...(supportsClaudeEffort(a.model) ? { output_config: { effort: a.effort ?? turnEffort(a.model) } } : {}),
    system: [{ type: 'text', text: a.system, cache_control: { type: 'ephemeral' } }],
    // (a request with no tools at all: the engine's reviewer)
    ...(a.tools.length ? { tools: a.tools } : {}),
    messages,
    // streamed when someone wants Claude's words as it works (and a long answer never waits on one silent request)
    ...(a.onDoing || a.onText ? { stream: true } : {}),
  }, own);
  const viaAccount = a.apiKey === VIA_ACCOUNT;
  const res = viaAccount
    ? await patiently(() => askServer('/ai/messages', { body, signal: a.signal }), a.signal)
    : await post('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: a.signal,
        // (the last is required for requests from a browser)
        headers: { 'content-type': 'application/json', 'x-api-key': a.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body,
      });
  if (!res.ok) {
    const detail = await errorDetail(res);
    // (the status goes with it, for callers that sort failures: busy, refused, a bad request)
    if (viaAccount) throw Object.assign(new Error(detail || 'Web Whimsy’s AI could not answer. Try again in a moment.'), { status: res.status });
    throw Object.assign(new Error(`Anthropic API error ${res.status}${detail ? `: ${detail}` : ''}`), { status: res.status });
  }
  const streamed = (a.onDoing || a.onText) && res.body && (res.headers?.get('content-type') ?? '').includes('text/event-stream');
  const data = streamed ? await readStream(res, a.onDoing, a.onText) : await res.json();
  return {
    content: Array.isArray(data.content) ? data.content : [],
    stop: String(data.stop_reason ?? ''),
    usage: {
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      cacheReadTokens: data.usage?.cache_read_input_tokens ?? 0,
      cacheWriteTokens: data.usage?.cache_creation_input_tokens ?? 0,
    },
    ...(typeof data.id === 'string' ? { id: data.id } : {}),
    ...(typeof data.model === 'string' ? { model: data.model } : {}),
  };
}

// ---------------------------------------------------------------------------------------- OpenAI

type OpenAIPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

/** Anthropic-shaped messages -> OpenAI chat messages (cache_control is dropped: OpenAI caches prefixes itself). */
export function toOpenAIMessages(system: string, messages: Msg[]): Array<{ role: string; content: string | OpenAIPart[] }> {
  const out: Array<{ role: string; content: string | OpenAIPart[] }> = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    const parts: OpenAIPart[] = m.content.map((b) =>
      b.type === 'text'
        ? { type: 'text', text: b.text }
        : { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } },
    );
    out.push({ role: m.role, content: parts });
  }
  return out;
}

/** Anthropic-shaped messages -> Responses API input items. */
export function toResponsesInput(messages: Msg[]): Array<{ role: string; content: string | Array<Record<string, unknown>> }> {
  return messages.map((m) => {
    if (typeof m.content === 'string') return { role: m.role, content: m.content };
    return {
      role: m.role,
      content: m.content.map((b) =>
        b.type === 'text'
          ? { type: m.role === 'assistant' ? 'output_text' : 'input_text', text: b.text }
          : { type: 'input_image', image_url: `data:${b.source.media_type};base64,${b.source.data}` },
      ),
    };
  });
}

/**
 * Reasoning models (GPT-5 and the o-series) cannot combine function tools with reasoning on the chat completions
 * endpoint, so they go through the Responses API, where thinking and a forced tool call work together.
 */
async function sendOpenAIResponses(a: SendArgs): Promise<Raw> {
  const base = {
    model: a.model,
    ...(a.system.trim() ? { instructions: a.system } : {}),
    input: toResponsesInput(a.messages),
    max_output_tokens: MAX_OUTPUT_TOKENS,
    reasoning: { effort: DESIGN_EFFORT },
    store: false, // do not keep the conversation (it can contain page content) on OpenAI's side
    // strict is off because the design schema has optional fields (strict mode needs every field required).
    tools: [{ type: 'function', name: a.tool.name, description: a.tool.description, parameters: a.tool.input_schema, strict: false }],
  };
  const send = (extra: Record<string, unknown>) =>
    post('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: a.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${a.apiKey}` },
      body: JSON.stringify({ ...base, ...extra }),
    });
  let res = await send({ tool_choice: { type: 'function', name: a.tool.name } });
  if (res.status === 400) {
    const detail = await errorDetail(res.clone());
    if (/tool_choice/i.test(detail)) res = await send({});
  }
  if (!res.ok) {
    const detail = await errorDetail(res);
    throw new Error(`OpenAI API error ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await res.json();
  let toolInput: Record<string, unknown> | null = null;
  const call = Array.isArray(data.output) ? data.output.find((o: { type?: string; name?: string }) => o?.type === 'function_call' && o.name === a.tool.name) : undefined;
  if (call && typeof call.arguments === 'string') {
    try {
      const parsed = JSON.parse(call.arguments);
      if (parsed && typeof parsed === 'object') toolInput = parsed;
    } catch {
      /* truncated or malformed JSON: treated as "no design returned" */
    }
  }
  const cached = data.usage?.input_tokens_details?.cached_tokens ?? 0;
  return {
    toolInput,
    truncated: data.status === 'incomplete' && data.incomplete_details?.reason === 'max_output_tokens',
    usage: {
      inputTokens: Math.max(0, (data.usage?.input_tokens ?? 0) - cached),
      outputTokens: data.usage?.output_tokens ?? 0,
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
    },
  };
}

/** A Gemini model, reached through Google's OpenAI-compatible address with the Gemini key (the classic pipeline on Gemini). */
const isGemini = (model: string): boolean => /^gemini-/i.test(model);
const GEMINI_CHAT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

export async function sendOpenAI(a: SendArgs): Promise<Raw> {
  if (supportsOpenAIReasoningEffort(a.model)) return sendOpenAIResponses(a);
  // (Gemini thinks as much as the design engine has it think, the level chosen in the development bar: thinking is
  // billed as output; no level set leaves it to the model)
  const thinking = isGemini(a.model) ? await getEngineConfig(true).then((c) => c.thinking, () => 'low' as const) : '';
  const base = {
    model: a.model,
    ...(thinking ? { reasoning_effort: thinking } : {}),
    // Newer OpenAI models reject the older `max_tokens` name.
    max_completion_tokens: MAX_OUTPUT_TOKENS,
    messages: toOpenAIMessages(a.system, a.messages),
    tools: [{ type: 'function', function: { name: a.tool.name, description: a.tool.description, parameters: a.tool.input_schema } }],
  };
  const send = (extra: Record<string, unknown>) =>
    post(isGemini(a.model) ? GEMINI_CHAT : 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: a.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${a.apiKey}` },
      body: JSON.stringify({ ...base, ...extra }),
    });

  // Force the design tool; if a model rejects forced tool choice, retry letting it choose.
  let res = await send({ tool_choice: { type: 'function', function: { name: a.tool.name } } });
  if (res.status === 400) {
    const detail = await errorDetail(res.clone());
    if (/tool_choice/i.test(detail)) res = await send({});
  }
  if (!res.ok) {
    const detail = await errorDetail(res);
    throw new Error(`OpenAI API error ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await res.json();
  const choice = data.choices?.[0];
  let toolInput: Record<string, unknown> | null = null;
  const args = choice?.message?.tool_calls?.[0]?.function?.arguments;
  if (typeof args === 'string') {
    try {
      const parsed = JSON.parse(args);
      if (parsed && typeof parsed === 'object') toolInput = parsed;
    } catch {
      /* truncated or malformed JSON: treated as "no design returned" */
    }
  }
  const cached = data.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    toolInput,
    truncated: choice?.finish_reason === 'length',
    usage: {
      // prompt_tokens includes the cached portion; report it the way the panel expects (uncached + cached).
      inputTokens: Math.max(0, (data.usage?.prompt_tokens ?? 0) - cached),
      // (thinking is billed as output; where it is not inside completion_tokens, the total shows it)
      outputTokens: Math.max(data.usage?.completion_tokens ?? 0, (data.usage?.total_tokens ?? 0) - (data.usage?.prompt_tokens ?? 0)),
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
    },
  };
}
