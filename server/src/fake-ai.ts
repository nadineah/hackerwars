/**
 * The AI providers, played: for tests of the whole server in Firebase's emulator (server/emulator-free-test.mjs), where
 * money has to be "spent" without any being spent. Only ever used in the emulator, and only when asked for (index.ts:
 * FUNCTIONS_EMULATOR and WW_FAKE_AI). Every answer takes a moment (so requests overlap), uses a fixed number of tokens,
 * and says back how hard it was asked to think.
 */
// (well under what a request with max_tokens 2000 is thought to cost at most, as a real answer is)
const USED = { input: 10, output: 1000 };
const WAIT_MS = 600;

export const fakeAi: typeof fetch = async (input, init) => {
  const url = String(input);
  const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, any>;
  await new Promise((done) => setTimeout(done, WAIT_MS));
  if (url.includes('api.anthropic.com')) return Response.json({ content: [{ type: 'text', text: `effort=${body.output_config?.effort ?? 'none'}` }], stop_reason: 'end_turn', usage: { input_tokens: USED.input, output_tokens: USED.output } });
  if (url.includes('generativelanguage.googleapis.com')) return Response.json({ candidates: [{ content: { parts: [{ text: `effort=${body.generationConfig?.thinkingConfig?.thinkingLevel ?? 'none'}` }] } }], usageMetadata: { promptTokenCount: USED.input, candidatesTokenCount: USED.output } });
  if (url.includes('api.openai.com/v1/responses')) return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: `effort=${body.reasoning?.effort ?? 'none'}` }] }], usage: { input_tokens: USED.input, output_tokens: USED.output } });
  if (url.includes('api.openai.com/v1/images')) return Response.json({ data: [{ b64_json: 'AA' }], usage: { input_tokens: 50, input_tokens_details: { text_tokens: 50 }, output_tokens: 1000 } });
  return Response.json({ error: { message: 'not played' } }, { status: 500 });
};
