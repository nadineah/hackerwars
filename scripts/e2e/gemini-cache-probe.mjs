// Does Gemini reuse the chat's instructions between conversations? A measurement, with real requests (a few cents).
//
// The chat's instructions are the shared text (sharedPrompt.ts) followed by REQUEST SETTINGS (anthropic.ts
// agentSettings). In recorded runs the first request of a conversation and its first follow-up got no cached tokens;
// only a request whose instructions were the same as a whole did. This sends the opening requests of two recorded
// conversations twice: as they were sent, and with the settings moved out of the instructions to the front of the
// user's message, and prints what Gemini says it read from its cache.
//
//   node scripts/e2e/gemini-cache-probe.mjs <run folder A> <run folder B>     (folders with a transcript.json)
//
// Each request asks for almost no answer, so it costs its input only. The picture of the page is left out and the
// texts of the user's message are cut short.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [dirA, dirB] = process.argv.slice(2);
if (!dirA || !dirB) throw new Error('two run folders, please');
const key = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'gemini.key'), 'utf8').trim();
const PRICE = { input: 1.5, cacheRead: 0.075, output: 7.5 }; // per million tokens (server/src/core/money.ts)
const WAIT_MS = 30_000;
/** Of each text of the user's message (the request, the page as read): the question is about what comes before them. */
const PAGE_CHARS = 2000;

/** The first request of a recorded conversation. */
function opening(dir) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
  const sent = JSON.parse(t.find((e) => /\/ai\/gem/.test(e.url)).sent);
  const body = sent.body;
  for (const c of body.contents) c.parts = c.parts.filter((p) => !p.inlineData).map((p) => (typeof p.text === 'string' ? { ...p, text: p.text.slice(0, PAGE_CHARS) } : p));
  return { model: sent.model, body: { ...body, generationConfig: { ...body.generationConfig, maxOutputTokens: 16 } } };
}

/** The same request with REQUEST SETTINGS at the front of the user's message instead of the end of the instructions. */
function moved({ model, body }) {
  const system = body.systemInstruction.parts.map((p) => p.text).join('');
  const at = system.lastIndexOf('REQUEST SETTINGS\n\nAllow Artwork:');
  if (at < 0) throw new Error('no REQUEST SETTINGS in the instructions');
  const [first, ...rest] = body.contents;
  return { model, shared: at, body: { ...body, systemInstruction: { parts: [{ text: system.slice(0, at).trimEnd() }] }, contents: [{ ...first, parts: [{ text: system.slice(at) }, ...first.parts] }, ...rest] } };
}

let usd = 0;
async function ask(label, { model, body }) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${label}: ${res.status} ${text.slice(0, 300)}`);
  let u = {};
  for (const line of text.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    try { const j = JSON.parse(line.slice(6)); if (j.usageMetadata) u = j.usageMetadata; } catch { /* not a whole piece */ }
  }
  const prompt = u.promptTokenCount ?? 0;
  const cached = u.cachedContentTokenCount ?? 0;
  const out = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  const cost = ((prompt - cached) * PRICE.input + cached * PRICE.cacheRead + out * PRICE.output) / 1e6;
  usd += cost;
  console.log(`${label}: read ${prompt} tokens, ${cached} of them from cache; wrote ${out}; $${cost.toFixed(4)}`);
  return { prompt, cached };
}
const wait = () => new Promise((r) => setTimeout(r, WAIT_MS));

const a = opening(dirA);
const b = opening(dirB);
const sysA = a.body.systemInstruction.parts[0].text;
const sysB = b.body.systemInstruction.parts[0].text;
let same = 0;
while (same < sysA.length && sysA[same] === sysB[same]) same++;
console.log(`instructions: ${sysA.length} and ${sysB.length} characters, the same for the first ${same}; tools the same: ${JSON.stringify(a.body.tools) === JSON.stringify(b.body.tools)}`);

// "again": only conversation B with the settings moved, once more (the same request as the last one of a full run:
// whether a request sent twice is read from cache at all here)
if (process.argv[4] === 'again') {
  await ask('conversation B, settings moved, the same request again', moved(b));
  process.exit(0);
}

console.log('\nAs sent today (settings at the end of the instructions):');
await ask('  conversation A opens', a);
await wait();
const asIs = await ask('  conversation B opens', b);

const ma = moved(a);
const mb = moved(b);
console.log(`\nSettings moved into the user's message (instructions: the shared ${ma.shared} characters, the same for both: ${ma.body.systemInstruction.parts[0].text === mb.body.systemInstruction.parts[0].text}):`);
await wait();
await ask('  conversation A opens', ma);
await wait();
const after = await ask('  conversation B opens', mb);

console.log(`\nConversation B from cache: ${asIs.cached} tokens as sent today, ${after.cached} with the settings moved. Spent $${usd.toFixed(4)}.`);
