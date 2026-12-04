// Claude's answer streamed (server-sent events): put back together exactly as the plain answer (thinking with its
// signature, text, tool calls with their input), and a tool call's "doing" words heard as soon as they are written.
import { sendAnthropicTurn } from '../src/background/providers';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const ev = (type: string, data: Record<string, unknown>) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const events = [
  ev('message_start', { message: { usage: { input_tokens: 120, output_tokens: 1, cache_read_input_tokens: 30 } } }),
  ev('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } }),
  ev('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'Pandas ' } }),
  ev('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'need ears.' } }),
  ev('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'sig123' } }),
  ev('content_block_stop', { index: 0 }),
  ev('content_block_start', { index: 1, content_block: { type: 'tool_use', id: 't1', name: 'submit_design', input: {} } }),
  ev('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '{"doing": "Painting the pa' } }),
  ev('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: 'nda \\"ears\\"", "css": "a { color: red }"' } }),
  ev('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '}' } }),
  ev('content_block_stop', { index: 1 }),
  ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 77 } }),
  ev('message_stop', {}),
].join('');

let heard: string[] = [];
let whenHeard = -1;
let sent = '';
(globalThis as unknown as { fetch: unknown }).fetch = async (_url: string, init: { body: string }) => {
  sent = init.body;
  // delivered in small pieces, split anywhere (even inside an event)
  const bytes = new TextEncoder().encode(events);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, at + 37));
      at += 37;
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
};

(async () => {
  const r = await sendAnthropicTurn({ apiKey: 'k', model: 'claude-opus-5-5', system: 's', tools: [], messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], onDoing: (w) => { heard.push(w); whenHeard = heard.length; } });
  ok('asked for a stream only when someone wants the words', JSON.parse(sent).stream === true);
  const [think, use] = r.content as Record<string, unknown>[];
  ok('thinking comes back whole, with its signature', think?.type === 'thinking' && think.thinking === 'Pandas need ears.' && think.signature === 'sig123', think);
  ok('the tool call comes back with its whole input', use?.type === 'tool_use' && use.id === 't1' && (use.input as { css?: string }).css === 'a { color: red }', use);
  ok('its doing words were heard once, unescaped', heard.length === 1 && heard[0] === 'Painting the panda "ears"' && whenHeard === 1, heard);
  ok('stop reason and usage', r.stop === 'tool_use' && r.usage.inputTokens === 120 && r.usage.outputTokens === 77 && r.usage.cacheReadTokens === 30, r);

  // without a listener: no stream, the plain answer
  heard = [];
  (globalThis as unknown as { fetch: unknown }).fetch = async (_url: string, init: { body: string }) => {
    sent = init.body;
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 2 } }) };
  };
  const plain = await sendAnthropicTurn({ apiKey: 'k', model: 'claude-opus-5-5', system: 's', tools: [], messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] });
  ok('no listener: not streamed', !('stream' in JSON.parse(sent)) && (plain.content[0] as { text: string }).text === 'Done.');

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
