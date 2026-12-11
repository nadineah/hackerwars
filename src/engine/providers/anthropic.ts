/**
 * Claude through the same sender the classic pipeline uses (background/providers.ts: a key in a development build, our
 * server with an account), so the engine adds no second path to Anthropic. Claude's own blocks go back as they came.
 */
import { sendAnthropicTurn, type ToolDef } from '../../background/providers';
import type { Designer, Stop, Turn, TurnRequest, TurnResponse, Vision, VisionRequest } from './types';
import { ProviderError } from './types';

/** The neutral turns as Anthropic messages. */
export function toMessages(turns: Turn[]): unknown[] {
  return turns.map((t) => {
    if (t.role === 'assistant') return { role: 'assistant', content: Array.isArray(t.raw) && t.raw.length ? t.raw : [{ type: 'text', text: t.text || '(no words)' }] };
    const content: unknown[] = [];
    for (const r of t.results ?? []) {
      content.push({ type: 'tool_result', tool_use_id: r.id, content: [{ type: 'text', text: r.text }, ...(r.images ?? []).map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }))], ...(r.error ? { is_error: true } : {}) });
    }
    for (const p of t.parts) content.push('text' in p ? { type: 'text', text: p.text } : { type: 'image', source: { type: 'base64', media_type: p.image.mediaType, data: p.image.data } });
    return { role: 'user', content };
  });
}

/** What went wrong, sorted: the sender says it in words with the status in them. */
function sorted(e: unknown, signal?: AbortSignal): ProviderError {
  if (e instanceof ProviderError) return e;
  if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) return new ProviderError('Stopped.', 'gone');
  const message = e instanceof Error ? e.message : String(e);
  const status = Number((e as { status?: unknown } | null)?.status) || Number(/\berror (\d{3})\b/.exec(message)?.[1] ?? 0);
  const kind = status === 429 ? 'rate' : status === 401 || status === 403 ? 'auth' : status >= 500 ? 'busy' : status === 400 ? 'bad' : 'other';
  return new ProviderError(message.slice(0, 400), kind, status);
}

const stopOf = (stop: string, calls: number): Stop => (calls ? 'tool' : stop === 'end_turn' || stop === 'stop_sequence' ? 'end' : stop === 'max_tokens' ? 'length' : stop === 'refusal' ? 'refusal' : 'other');

export function anthropicDesigner(apiKey: string): Designer {
  return {
    provider: 'anthropic',
    async turn(req: TurnRequest): Promise<TurnResponse> {
      const tools: ToolDef[] = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
      try {
        const res = await sendAnthropicTurn({ apiKey, model: req.model, system: req.system, tools, messages: toMessages(req.turns), signal: req.signal, maxTokens: req.maxOutputTokens, ...(req.onDoing ? { onDoing: req.onDoing } : {}) });
        const blocks = res.content as { type: string; id?: string; name?: string; input?: unknown; text?: string }[];
        const calls = blocks.filter((b) => b.type === 'tool_use' && b.id && b.name).map((b) => ({ id: b.id!, name: b.name!, input: b.input && typeof b.input === 'object' && !Array.isArray(b.input) ? (b.input as Record<string, unknown>) : {} }));
        const text = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(' ').replace(/\s+/g, ' ').trim();
        // (Anthropic's output count has its thinking in it)
        return { raw: res.content, calls, text, stop: stopOf(res.stop, calls.length), usage: { input: res.usage.inputTokens, cachedInput: res.usage.cacheReadTokens ?? 0, cacheWrite: res.usage.cacheWriteTokens ?? 0, output: res.usage.outputTokens, thoughts: null }, ...(res.id ? { requestId: res.id } : {}), ...(res.model ? { model: res.model } : {}) };
      } catch (e) {
        throw sorted(e, req.signal);
      }
    },
  };
}

export function anthropicVision(apiKey: string): Vision {
  return {
    provider: 'anthropic',
    async look(req: VisionRequest) {
      try {
        const res = await sendAnthropicTurn({
          apiKey,
          model: req.model,
          system: `${req.system}\n\nAnswer with one JSON object and nothing else, following this JSON Schema:\n${JSON.stringify(req.schema)}`,
          tools: [],
          messages: [{ role: 'user', content: [...req.images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } })), { type: 'text', text: req.text }] }],
          signal: req.signal,
          maxTokens: req.maxOutputTokens,
        });
        const text = (res.content as { type: string; text?: string }[]).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
        return { text, usage: { input: res.usage.inputTokens, cachedInput: res.usage.cacheReadTokens ?? 0, cacheWrite: res.usage.cacheWriteTokens ?? 0, output: res.usage.outputTokens, thoughts: null }, ...(res.id ? { requestId: res.id } : {}), ...(res.model ? { model: res.model } : {}) };
      } catch (e) {
        throw sorted(e, req.signal);
      }
    },
  };
}
