/**
 * The multi-step workflow (agent.ts) on an OpenAI model, as geminiTurn.ts is for Gemini: its Anthropic-shaped
 * messages, tools and results are translated to OpenAI's Responses API and the answer back into Anthropic-shaped
 * blocks, so the workflow, its tools and its instructions run as they do with a Claude model. Only the wire format
 * differs. For trying OpenAI models as designer or illustrator (docs/spec-claude-agent.md): with one's own key
 * only; our server does not carry them.
 *
 * A reply is kept as OpenAI gave it (its output items, with the model's own reasoning sealed) beside the translated
 * blocks, and goes back unchanged on the next request: a tool call is only read well with the reasoning that led to it.
 */
import type { Usage } from '../shared/types';
import { accountOpenAI, VIA_ACCOUNT } from './account';
import { failed, patiently, watched, type Watch } from './net';
import type { ToolDef } from './providers';

type Block = { type: string; [k: string]: unknown };
type Item = Record<string, unknown>;

/** The key under which a reply's own output items ride along on its first block (never sent to another provider). */
export const OPENAI_ITEMS = '_openaiItems';
const URL = 'https://api.openai.com/v1/responses';

const imageUrl = (b: Block): string => {
  const src = (b.source ?? {}) as { media_type?: string; data?: string };
  return `data:${src.media_type ?? 'image/jpeg'};base64,${src.data ?? ''}`;
};

/** Anthropic-shaped messages as the Responses API's input items. */
export function openaiInput(messages: unknown[]): Item[] {
  const out: Item[] = [];
  for (const m of messages as { role: string; content: unknown }[]) {
    const blocks: Block[] = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? (m.content as Block[]) : [];
    // a reply OpenAI gave goes back exactly as it came
    const kept = blocks.find((b) => Array.isArray(b[OPENAI_ITEMS]))?.[OPENAI_ITEMS] as Item[] | undefined;
    if (m.role === 'assistant' && kept?.length) {
      out.push(...kept);
      continue;
    }
    if (m.role === 'assistant') {
      // (a reply another model gave earlier in the conversation)
      const text = blocks.filter((b) => b.type === 'text' && typeof b.text === 'string' && b.text).map((b) => b.text as string).join('\n');
      if (text) out.push({ role: 'assistant', content: [{ type: 'output_text', text }] });
      for (const b of blocks) if (b.type === 'tool_use') out.push({ type: 'function_call', call_id: String(b.id), name: String(b.name), arguments: JSON.stringify(b.input ?? {}) });
      continue;
    }
    // the person's turn: answers to tool calls first (each in its own item), then what else is said or shown
    const said: Item[] = [];
    for (const b of blocks) {
      if (b.type === 'tool_result') {
        const inner: Block[] = typeof b.content === 'string' ? [{ type: 'text', text: b.content }] : Array.isArray(b.content) ? (b.content as Block[]) : [];
        const text = inner.filter((x) => x.type === 'text').map((x) => String(x.text ?? '')).join('\n');
        out.push({ type: 'function_call_output', call_id: String(b.tool_use_id), output: text || (b.is_error ? 'It failed.' : 'Done.') });
        // (a picture that came with an answer is shown after the answers)
        for (const x of inner) if (x.type === 'image') said.push({ type: 'input_image', image_url: imageUrl(x) });
      } else if (b.type === 'text' && typeof b.text === 'string' && b.text) said.push({ type: 'input_text', text: b.text });
      else if (b.type === 'image') said.push({ type: 'input_image', image_url: imageUrl(b) });
    }
    if (said.length) out.push({ role: 'user', content: said });
  }
  return out;
}

/** The output items of a reply as Anthropic-shaped blocks; the items themselves ride on the first block. */
export function openaiBlocks(items: Item[]): Block[] {
  const blocks: Block[] = [];
  for (const it of items) {
    if (it.type === 'message') {
      for (const c of (Array.isArray(it.content) ? it.content : []) as Item[]) {
        if (c.type === 'output_text' && typeof c.text === 'string' && c.text) blocks.push({ type: 'text', text: c.text });
        else if (c.type === 'refusal') blocks.push({ type: 'text', text: String(c.refusal ?? '') });
      }
    } else if (it.type === 'function_call') {
      let input: unknown = {};
      try {
        input = JSON.parse(String(it.arguments ?? '{}'));
      } catch {
        input = {};
      }
      blocks.push({ type: 'tool_use', id: String(it.call_id), name: String(it.name), input });
    }
  }
  if (!blocks.length) blocks.push({ type: 'text', text: '' });
  blocks[0] = { ...blocks[0], [OPENAI_ITEMS]: items };
  return blocks;
}

/** A streamed answer: its text is told as it comes; the finished response is what the last event carries. */
export async function readOpenAIStream(res: Response, onText: (piece: string) => void): Promise<Item> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let done: Item | null = null;
  let failed = '';
  const onEvent = (raw: string): void => {
    const data = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
    if (!data || data === '[DONE]') return;
    let e: Item;
    try {
      e = JSON.parse(data) as Item;
    } catch {
      return;
    }
    if (e.type === 'response.output_text.delta' && typeof e.delta === 'string') onText(e.delta);
    else if (e.type === 'response.completed' || e.type === 'response.incomplete') done = (e.response ?? null) as Item | null;
    else if (e.type === 'response.failed' || e.type === 'error') failed = String(((e.response as Item | undefined)?.error as Item | undefined)?.message ?? (e as { message?: unknown }).message ?? 'The answer failed.');
  };
  for (;;) {
    const { value, done: end } = await reader.read();
    if (value) {
      buf += decoder.decode(value, { stream: true }).replace(/\r/g, '');
      let cut;
      while ((cut = buf.indexOf('\n\n')) >= 0) {
        onEvent(buf.slice(0, cut));
        buf = buf.slice(cut + 2);
      }
    }
    if (end) break;
  }
  if (buf.trim()) onEvent(buf);
  if (failed) throw new Error(`OpenAI: ${failed.slice(0, 300)}`);
  if (!done) throw new Error('The connection to OpenAI closed before the answer was finished. Try again.');
  return done;
}

export const sendOpenAITurn = (a: Parameters<typeof openaiTurn>[0]): ReturnType<typeof openaiTurn> => watched(a.signal, (watch) => openaiTurn(a, watch));

async function openaiTurn(a: { apiKey: string; model: string; system: string; tools: ToolDef[]; messages: unknown[]; signal?: AbortSignal; maxTokens?: number; onText?: (piece: string) => void; effort?: 'low' | 'medium' | 'high'; level?: number }, watch: Watch): Promise<{ content: unknown[]; stop: string; usage: Usage; id?: string; model?: string }> {
  if (!a.apiKey) throw new Error('Add your OpenAI API key in Settings first.');
  const viaAccount = a.apiKey === VIA_ACCOUNT;
  const live = !!a.onText;
  const body = (reasoning: boolean): string =>
    JSON.stringify({
      model: a.model,
      instructions: a.system,
      input: openaiInput(a.messages),
      ...(a.tools.length ? { tools: a.tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema, strict: false })) } : {}),
      max_output_tokens: Math.min(20_000, Math.max(256, a.maxTokens ?? 20_000)),
      // (nothing is kept at OpenAI: the model's reasoning comes back sealed and is sent again with the conversation)
      store: false,
      ...(reasoning ? { reasoning: { effort: a.effort ?? 'low' }, include: ['reasoning.encrypted_content'] } : {}),
      ...(live ? { stream: true } : {}),
    });
  // signed in: through our server (it holds the key, and takes the same body); with one's own key: straight to OpenAI
  const post = (reasoning: boolean): Promise<Response> =>
    viaAccount ? accountOpenAI(a.model, JSON.parse(body(reasoning)) as Record<string, unknown>, watch.signal, live, a.level) : fetch(URL, { method: 'POST', signal: watch.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${a.apiKey}` }, body: body(reasoning) });
  // (asked again a couple of times when it is busy; through our server only when that is OpenAI's own busy answer,
  // passed on and not charged: a request that got no answer may have been paid for, and is never asked twice: net.ts)
  const ask = (reasoning: boolean): Promise<Response> => patiently(() => post(reasoning), watch.signal, { viaServer: viaAccount });
  let answer = await ask(true);
  if (answer.status === 400) {
    // (a model that takes no reasoning setting is asked again without one)
    const why = await answer.clone().json().then((d) => String(d?.error?.message ?? ''), () => '');
    if (/reasoning|encrypted_content|include/i.test(why)) answer = await ask(false);
  }
  if (!answer.ok) throw await failed('openai', answer, viaAccount);
  const res = watch.wrap(answer);
  const streamed = live && !!res.body && (res.headers?.get('content-type') ?? '').includes('text/event-stream');
  const data = streamed ? await readOpenAIStream(res, a.onText!) : ((await res.json()) as Item);
  const items = (Array.isArray(data.output) ? data.output : []) as Item[];
  const content = openaiBlocks(items);
  const called = content.some((b) => b.type === 'tool_use');
  const refused = items.some((it) => it.type === 'message' && (Array.isArray(it.content) ? (it.content as Item[]) : []).some((c) => c.type === 'refusal'));
  const cut = data.status === 'incomplete' && (data.incomplete_details as { reason?: unknown } | undefined)?.reason === 'max_output_tokens';
  const u = (data.usage ?? {}) as { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } };
  const cached = u.input_tokens_details?.cached_tokens ?? 0;
  const written = u.input_tokens_details?.cache_write_tokens ?? 0;
  return {
    content,
    stop: refused ? 'refusal' : called ? 'tool_use' : cut ? 'max_tokens' : 'end_turn',
    // (OpenAI counts what it read from its cache, and wrote to it, inside the input: here they are apart, as for the other providers)
    usage: { inputTokens: Math.max(0, (u.input_tokens ?? 0) - cached - written), outputTokens: u.output_tokens ?? 0, cacheReadTokens: cached, cacheWriteTokens: written },
    ...(typeof data.id === 'string' ? { id: data.id } : {}),
    ...(typeof data.model === 'string' ? { model: data.model } : {}),
  };
}
