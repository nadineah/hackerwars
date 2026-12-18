// Does Gemini's automatic caching reach across conversations? Sends the real system prompt and tools of a saved run
// with a tiny new question, several times a few seconds apart, through our server, and prints how much of each
// request was read from the cache. Costs about a cent a request.
// Run: node scripts/e2e/cache-probe.mjs bench-out/live/<run> [times] [seconds between]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [dir, times = '3', gap = '8'] = process.argv.slice(2);
if (!dir) {
  console.log('Usage: node scripts/e2e/cache-probe.mjs bench-out/live/<run> [times] [seconds between]');
  process.exit(2);
}
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
if (!signIn.idToken) {
  console.log('BLOCKED: could not sign in with account.txt');
  process.exit(2);
}
const first = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'))[0].sent;
const { systemInstruction, tools, toolConfig } = first.body;
for (let i = 0; i < Number(times); i++) {
  const body = { systemInstruction, tools, toolConfig, contents: [{ role: 'user', parts: [{ text: `Probe ${i} at ${Date.now()}: answer with the one word "ok" and call no tool.` }] }], generationConfig: { maxOutputTokens: 256, thinkingConfig: { thinkingLevel: 'low' } } };
  const res = await fetch(`${API}/ai/gemini`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signIn.idToken}` }, body: JSON.stringify({ model: first.model, body }) });
  const got = await res.json().catch(() => ({}));
  const u = got.usageMetadata ?? {};
  console.log(`request ${i + 1}: status ${res.status}, prompt ${u.promptTokenCount ?? '?'} tokens, read from cache ${u.cachedContentTokenCount ?? 0}`);
  if (i < Number(times) - 1) await new Promise((r) => setTimeout(r, Number(gap) * 1000));
}
