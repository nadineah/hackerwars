// The legacy workflow's messages in Gemini's format and back (src/background/geminiTurn.ts): what goes out for a
// conversation with tool calls, results and pictures, and what a Gemini answer becomes.
import { GEMINI_PARTS, geminiBlocks, geminiContents, geminiSchema, sendGeminiTurn } from '../src/background/geminiTurn';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};

// ---- a Gemini answer as the workflow reads it
const answer = [{ thought: true, text: 'thinking…' }, { text: 'I will look first.' }, { functionCall: { name: 'look', args: { what: 'page' }, id: 'abc' }, thoughtSignature: 'SIG' }, { functionCall: { name: 'submit_design', args: { css: 'a{}' } } }];
const blocks = geminiBlocks(answer, 1);
ok('an answer becomes text and tool calls the workflow knows (thinking is not shown as words)', blocks.length === 3 && blocks[0].type === 'text' && blocks[0].text === 'I will look first.' && blocks[1].type === 'tool_use' && blocks[1].name === 'look' && (blocks[1].input as { what: string }).what === 'page' && blocks[2].name === 'submit_design' && blocks[1].id !== blocks[2].id, blocks);
ok('…and carries Gemini\'s own parts along, signatures and all', (blocks[0][GEMINI_PARTS] as unknown[]) === answer);

// ---- the conversation going back out
const messages = [
  { role: 'user', content: [{ type: 'text', text: 'Make it pink' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] },
  { role: 'assistant', content: blocks },
  { role: 'user', content: [
    { type: 'tool_result', tool_use_id: blocks[1].id, content: [{ type: 'text', text: 'the page' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } }] },
    { type: 'tool_result', tool_use_id: blocks[2].id, content: [{ type: 'text', text: 'not valid' }], is_error: true },
    { type: 'text', text: '(For you only, not for your reply: this request has used about 3k tokens so far.)' },
  ] },
];
const out = geminiContents(messages);
ok('the person\'s words and picture go as a user turn', out[0].role === 'user' && out[0].parts[0].text === 'Make it pink' && (out[0].parts[1].inlineData as { mimeType: string }).mimeType === 'image/png', out[0]);
ok('a reply Gemini gave goes back exactly as it came', out[1].role === 'model' && out[1].parts === answer);
const r1 = out[2].parts[0].functionResponse as { name: string; id?: string; response: Record<string, string>; parts?: unknown[] };
const r2 = out[2].parts[1].functionResponse as { name: string; id?: string; response: Record<string, string> };
ok('each tool result answers its call by name (and by Gemini\'s id when it gave one), pictures with it, an error as an error', r1.name === 'look' && r1.id === 'abc' && r1.response.result === 'the page' && r1.parts?.length === 1 && r2.name === 'submit_design' && r2.id === undefined && r2.response.error === 'not valid' && out[2].parts[2].text?.toString().includes('3k tokens'), out[2]);
// a reply made by a Claude model earlier in the conversation (no Gemini parts) is translated block by block
const claude = geminiContents([{ role: 'assistant', content: [{ type: 'text', text: 'Looking.' }, { type: 'tool_use', id: 'toolu_1', name: 'look', input: { what: 'page' } }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'seen' }] }]);
ok('a Claude reply earlier in the conversation is translated too, and its result finds its call', claude[0].role === 'model' && (claude[0].parts[1].functionCall as { name: string }).name === 'look' && (claude[1].parts[0].functionResponse as { name: string; response: { result: string } }).response.result === 'seen', claude);

// ---- a tool's schema
const s = geminiSchema({ type: 'object', additionalProperties: false, properties: { css: { type: ['string', 'null'], description: 'x', pattern: '^a' }, ops: { type: 'array', items: { oneOf: [{ type: 'object', properties: { op: { type: 'string', enum: ['a', 'b'], default: 'a' } }, required: ['op'] }] } } }, required: ['css'], $schema: 'x' }) as Record<string, any>;
ok('a tool schema keeps what Gemini knows and drops the rest', s.type === 'object' && !('additionalProperties' in s) && !('$schema' in s) && s.properties.css.type === 'string' && s.properties.css.nullable === true && !('pattern' in s.properties.css) && s.properties.ops.items.anyOf[0].properties.op.enum.length === 2 && !('default' in s.properties.ops.items.anyOf[0].properties.op) && s.required[0] === 'css', s);

// ---- sending: with one's own key, straight to Google (the key in a header, never in the address)
(async () => {
  const seen: { url: string; key: string | null; body: any }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    seen.push({ url: String(url), key: init.headers['x-goog-api-key'] ?? null, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'done' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 } }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await sendGeminiTurn({ apiKey: 'own-key', model: 'gemini-3.8-flash', system: 'be brief', tools: [], messages: [{ role: 'user', content: 'hi' }] });
    ok("one's own key: straight to Google, in a header", seen.length === 1 && seen[0].url === 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent' && seen[0].key === 'own-key' && !seen[0].url.includes('own-key'), seen);
    ok('...with the system text and the messages, and the answer read back', seen[0].body.systemInstruction.parts[0].text === 'be brief' && seen[0].body.contents.length === 1 && r.stop === 'end_turn' && r.usage.inputTokens === 10, { body: seen[0].body, r });
  } finally {
    globalThis.fetch = real;
  }
  if (fails) process.exit(1);
})();
