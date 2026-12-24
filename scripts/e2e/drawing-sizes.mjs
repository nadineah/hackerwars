// How much does each illustrator write for a drawing, at each thinking level? Asked through our server as the
// extension asks (signed in from %USERPROFILE%\.webwhimsy\account.txt), with the illustrator's own instructions and
// the full most of 16,000 tokens, so the real size shows. For setting a lower most per illustrator and level
// (src/background/illustrator.ts MEASURED; docs/todo.md). Spends real money: a few cents a drawing, Opus the most.
//   node scripts/e2e/drawing-sizes.mjs model:level[:count] ...     e.g. claude-opus-5-5:low:2 gemini-helium:medium:1
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// (model:level:count:from, where from is which subject to begin with, so a later run draws others than an earlier one)
const PLAN = process.argv.slice(2).map((a) => a.split(':')).map(([model, level, count, from]) => ({ model, level: level || 'low', count: Number(count) || 1, from: Number(from) || 0 }));
if (!PLAN.length) throw new Error('say what to measure: model:level[:count] ...');
// (dollars per million tokens: input, output; server/src/core/money.ts)
const PRICE = { 'gpt-6.2-sol': [2, 10], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'claude-opus-5-5': [4, 20], 'gemini-helium': [1.5, 7.5] };
// (the largest kind of drawing first: a whole-page backdrop; then an accent, as a design names them)
const SUBJECTS = [
  { prompt: 'A cozy autumn cabin interior as a soft backdrop: a stone fireplace with a low fire, a plaid armchair, a window with falling leaves, shelves with books and a lantern, warm amber light. Colours: #f4e8d4, #c9772d, #7a3e1d, #3f5a3c, #e8b04a.', w: 1440, h: 900 },
  { prompt: 'A garland of maple leaves, acorns and small pine cones on a thin branch, in russet #b5532a, amber #e0a03a and forest green #3f5a3c.', w: 1100, h: 90 },
  { prompt: 'A night market street as a backdrop: paper lanterns on strings, food stalls with striped awnings, steam rising, a cat on a crate, cobblestones, distant rooftops and a crescent moon. Colours: #1c2340, #e2603a, #f2c14e, #f6efe1, #3d6b5e.', w: 1440, h: 900 },
  { prompt: 'An enchanted library corner: tall shelves with a rolling ladder, an armchair, a globe, stacked books, a potted fern, floating candles and dust motes in a shaft of light. Colours: #f3ead7, #6b4a2e, #9c6b3f, #2f4a3c, #d9a441.', w: 1440, h: 900 },
  { prompt: 'A seaside backdrop: layered waves, a distant lighthouse on a cliff, gulls, sea glass pebbles and driftwood on the sand in the foreground. Colours: #e8f3f1, #7abfb6, #e38d79, #d5c3ae, #2f5d62.', w: 1440, h: 900 },
];
const SYSTEM = 'You are an illustrator who writes SVG by hand.';
const MOTION = 'Motion, only when it is asked for: write it with SVG animation elements placed inside the part that moves. The picture must look complete while nothing moves.';
const ask = (s) => `Draw this as an SVG illustration: ${s.prompt}\nIt is shown on a web page, about ${s.w}px wide (viewBox 0 0 ${s.w} ${s.h}).\nA detailed, charming illustration, not an icon; transparent background; no text. Put each part of the subject in its own <g id="…"> with a plain name (teapot, cup, steam), so a part can be changed later. Keep the whole SVG under about 12,000 characters (repeat a shape with <use> rather than writing it again). Reply with the SVG only.\n${MOTION}`;

const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
if (!signIn.idToken) throw new Error('could not sign in with account.txt');
const post = (route, body) => fetch(`${API}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signIn.idToken}` }, body: JSON.stringify(body) });

const MOST = 16000;
async function draw(model, level, s) {
  const started = Date.now();
  let output = 0, thinking = 0, input = 0, cut = false, text = '', status = 0;
  if (model.startsWith('gemini')) {
    const res = await post('/ai/gemini', { model, level: 4, body: { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: ask(s) }] }], generationConfig: { maxOutputTokens: MOST, thinkingConfig: { thinkingLevel: level } } } });
    status = res.status;
    const d = await res.json();
    text = (d.candidates?.[0]?.content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    input = d.usageMetadata?.promptTokenCount ?? 0;
    thinking = d.usageMetadata?.thoughtsTokenCount ?? 0;
    output = (d.usageMetadata?.candidatesTokenCount ?? 0) + thinking;
    cut = d.candidates?.[0]?.finishReason === 'MAX_TOKENS';
  } else if (model.startsWith('gpt')) {
    const res = await post('/ai/openai', { model, level: 4, body: { model, instructions: SYSTEM, input: [{ role: 'user', content: [{ type: 'input_text', text: ask(s) }] }], max_output_tokens: MOST, store: false, reasoning: { effort: level } } });
    status = res.status;
    const d = await res.json();
    text = (d.output ?? []).flatMap((it) => (it.type === 'message' ? it.content ?? [] : [])).map((c) => c.text ?? '').join('');
    input = d.usage?.input_tokens ?? 0;
    output = d.usage?.output_tokens ?? 0;
    thinking = d.usage?.output_tokens_details?.reasoning_tokens ?? 0;
    cut = d.status === 'incomplete';
  } else {
    const res = await post('/ai/messages', { model, level: 4, max_tokens: MOST, system: SYSTEM, messages: [{ role: 'user', content: ask(s) }], output_config: { effort: level } });
    status = res.status;
    const d = await res.json();
    text = (d.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
    input = d.usage?.input_tokens ?? 0;
    output = d.usage?.output_tokens ?? 0;
    cut = d.stop_reason === 'max_tokens';
  }
  const [pin, pout] = PRICE[model] ?? [0, 0];
  return { model, level, w: s.w, h: s.h, status, seconds: Math.round((Date.now() - started) / 1000), input, output, thinking, cut, svg: /<svg[\s\S]*<\/svg>/i.test(text), chars: text.length, usd: Math.round(((input * pin + output * pout) / 1e6) * 10000) / 10000 };
}

const out = path.join('bench-out', 'flows', 'drawing-sizes.json');
const all = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : [];
let spent = 0;
for (const p of PLAN) {
  // (together: they are separate requests, and the wait is what takes long)
  const rows = await Promise.all(SUBJECTS.slice(p.from, p.from + p.count).map((s) => draw(p.model, p.level, s).catch((e) => ({ model: p.model, level: p.level, error: e.message }))));
  for (const r of rows) {
    all.push({ ...r, at: new Date().toISOString() });
    spent += r.usd ?? 0;
    console.log(JSON.stringify(r));
  }
  fs.writeFileSync(out, JSON.stringify(all, null, 1));
}
console.log(`spent about $${spent.toFixed(4)}; saved in ${out}`);
