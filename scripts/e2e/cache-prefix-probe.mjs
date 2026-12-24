// What makes Gemini's automatic (implicit) cache hit on the FIRST request of a turn? Gemini Helium has no explicit
// caching (Google's docs, 2026-12-24): a request is read from the cache when it begins with something cached before
// (tools, then the system instruction, then the conversation). This sends the real tools and instructions of a saved
// run with tiny new questions, a few seconds apart, through our server, in three ways, and prints how much of each
// request was read from the cache. About 2 cents for a request that misses, far less for one that hits.
//   node scripts/e2e/cache-prefix-probe.mjs bench-out/flows/<run folder> [A,B,C]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [dir, which = 'A,B,C'] = process.argv.slice(2);
if (!dir) throw new Error('say which saved run to take the tools and instructions from');
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
if (!signIn.idToken) throw new Error('could not sign in with account.txt');

const t = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
const first = t.find((c) => /\/ai\/gemini/.test(String(c.url)));
const sent = typeof first.sent === 'string' ? JSON.parse(first.sent) : first.sent;
const { systemInstruction, tools, toolConfig, generationConfig } = sent.body;
const whole = systemInstruction.parts.map((p) => p.text).join('');
const cut = whole.indexOf('REQUEST SETTINGS');
if (cut < 0) throw new Error('the saved run has no settings block in its instructions');
const shared = whole.slice(0, cut).trimEnd();
const settings = whole.slice(cut);
// (another turn's settings: a follow-up where the saved run was a first design)
const otherSettings = settings.replace(/This is the first design[\s\S]*?The user can refine it later\./, 'This is a follow-up on a design the user already has: change what was asked and nothing else.');
console.log(`model ${sent.model}; instructions ${whole.length} chars (shared ${shared.length}, settings ${settings.length}); ${JSON.stringify(tools).length} chars of tools; thinking ${JSON.stringify(generationConfig?.thinkingConfig ?? {})}`);

const PRICE = { in: 1.5, cached: 0.075, out: 7.5 };
let spent = 0;
async function ask(label, body) {
  const res = await fetch(`${API}/ai/gemini`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signIn.idToken}` }, body: JSON.stringify({ model: sent.model, body: { ...body, generationConfig: { maxOutputTokens: 200, thinkingConfig: generationConfig?.thinkingConfig ?? { thinkingLevel: 'low' } } } }) });
  const got = await res.json().catch(() => ({}));
  const u = got.usageMetadata ?? {};
  const prompt = u.promptTokenCount ?? 0;
  const cached = u.cachedContentTokenCount ?? 0;
  const usd = ((prompt - cached) * PRICE.in + cached * PRICE.cached + ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * PRICE.out) / 1e6;
  spent += usd;
  console.log(`${label}: status ${res.status}, ${prompt} tokens in, ${cached} read from the cache (${prompt ? Math.round((cached / prompt) * 100) : 0}%), $${usd.toFixed(4)}`);
  await new Promise((r) => setTimeout(r, 7000));
}
const question = (n) => ({ role: 'user', parts: [{ text: `Probe ${n} at ${Date.now()}: answer with the one word "ok" and call no tool.` }] });
const run = which.split(',');

// A: as the extension sends it now (the settings at the end of the system instruction), the same settings each time
if (run.includes('A')) {
  console.log('\nA. As now: settings inside the system instruction, the same each time; a new conversation each time');
  for (let i = 1; i <= 3; i++) await ask(`A${i}`, { systemInstruction, tools, toolConfig, contents: [question(`A${i}`)] });
}
// B: as now, but the settings differ from request to request (a first design, then a follow-up, as turns do)
if (run.includes('B')) {
  console.log('\nB. As now, but the settings change between requests (a first design, a follow-up, a first design)');
  for (const [i, s] of [settings, otherSettings, settings].entries()) await ask(`B${i + 1}`, { systemInstruction: { parts: [{ text: `${shared}\n\n${s}` }] }, tools, toolConfig, contents: [question(`B${i + 1}`)] });
}
// C: the system instruction is the shared text alone, and the settings open the conversation
if (run.includes('C')) {
  console.log('\nC. The shared text alone as the system instruction; the settings as the first words of the conversation, changing each time');
  for (const [i, s] of [settings, otherSettings, settings].entries()) await ask(`C${i + 1}`, { systemInstruction: { parts: [{ text: shared }] }, tools, toolConfig, contents: [{ role: 'user', parts: [{ text: s }, question(`C${i + 1}`).parts[0]] }] });
}
// D: as A, but 45 seconds apart (does a cache entry need time before it can be read?)
if (run.includes('D')) {
  console.log('\nD. As A, 45 seconds apart');
  await ask('D1', { systemInstruction, tools, toolConfig, contents: [question('D1')] });
  await new Promise((r) => setTimeout(r, 38_000));
  await ask('D2', { systemInstruction, tools, toolConfig, contents: [question('D2')] });
}
// E: the same conversation going on (the earlier request, whole, begins the next), as within a turn
if (run.includes('E')) {
  console.log('\nE. One conversation going on: the second request begins with the whole first one and adds a long message');
  const filler = Array.from({ length: 420 }, (_, i) => `Line ${i}: the quick brown fox ${i * 7} jumps over the lazy dog near the old stone bridge.`).join('\n');
  const q1 = { role: 'user', parts: [{ text: `${filler}\nAnswer with the one word "ok" and call no tool. (${Date.now()})` }] };
  await ask('E1', { systemInstruction, tools, toolConfig, contents: [q1] });
  await ask('E2', { systemInstruction, tools, toolConfig, contents: [q1, { role: 'model', parts: [{ text: 'ok' }] }, { role: 'user', parts: [{ text: `${filler.split('fox').join('cat')}\nAnswer "ok" again.` }] }] });
  // F: a NEW conversation that begins as E1 did (tools and instructions) and then says something else at length
  console.log('\nF. A new conversation after E: the same tools and instructions, then a different long message');
  await ask('F1', { systemInstruction, tools, toolConfig, contents: [{ role: 'user', parts: [{ text: `${filler.split('dog').join('owl')}\nAnswer with the one word "ok" and call no tool. (${Date.now()})` }] }] });
}
// G and H: what a turn's first request really is: a NEW conversation each time, the same tools and instructions, then
// a long message of its own (a page's context is 5,000 tokens or so). G as the extension sends it now, with the same
// settings each time; H with the shared text alone as the system instruction and the settings, changing each time,
// as the first words of the conversation (so every kind of turn would begin with the same tools and instructions).
const long = (n) => Array.from({ length: 110 }, (_, i) => `Part ${n}.${i}: a ${['card', 'row', 'chip', 'banner'][(i + n) % 4]} ${i * (n + 3)}px wide beside the ${['header', 'sidebar', 'feed', 'footer'][(i * n) % 4]}.`).join('\n');
if (run.includes('G')) {
  console.log('\nG. New conversations, as now (settings in the system instruction, the same each time), each with a long message of its own');
  for (let i = 1; i <= 4; i++) await ask(`G${i}`, { systemInstruction, tools, toolConfig, contents: [{ role: 'user', parts: [{ text: `${long(i)}\nAnswer with the one word "ok" and call no tool. (${Date.now()})` }] }] });
}
if (run.includes('H')) {
  console.log('\nH. New conversations, the shared text alone as the system instruction; the settings (changing each time) open the conversation');
  for (const [i, s] of [settings, otherSettings, settings, otherSettings].entries()) await ask(`H${i + 1}`, { systemInstruction: { parts: [{ text: shared }] }, tools, toolConfig, contents: [{ role: 'user', parts: [{ text: s }, { text: `${long(i + 11)}\nAnswer with the one word "ok" and call no tool. (${Date.now()})` }] }] });
}
console.log(`\nspent about $${spent.toFixed(4)}`);
