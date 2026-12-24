// How many requests does our server take at once from one account? Sends N tiny requests at the same moment (signed
// in from %USERPROFILE%\.webwhimsy\account.txt) and prints how each was answered. An account that pays (or an admin)
// may have eight running; the ninth is told "too_many". A fraction of a cent.
//   node scripts/e2e/at-once.mjs [how many = 9] [model = claude-haiku-5-5]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const N = Number(process.argv[2]) || 9;
const MODEL = process.argv[3] || 'claude-haiku-5-5';
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((r) => r.json());
if (!signIn.idToken) throw new Error('could not sign in with account.txt');

const started = Date.now();
// (each writes a few hundred words, so that all are still running when the last one arrives)
const one = async (i) => {
  const res = await fetch(`${API}/ai/messages`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${signIn.idToken}` }, body: JSON.stringify({ model: MODEL, max_tokens: 700, system: 'You write plainly.', messages: [{ role: 'user', content: `Write about 350 words on the history of the number ${i + 3}.` }], output_config: { effort: 'low' } }) });
  const body = await res.json().catch(() => ({}));
  return { i: i + 1, status: res.status, code: body.code ?? '', seconds: Math.round((Date.now() - started) / 100) / 10, out: body.usage?.output_tokens ?? 0 };
};
const rows = await Promise.all(Array.from({ length: N }, (_, i) => one(i)));
for (const r of rows) console.log(`request ${r.i}: status ${r.status}${r.code ? ` (${r.code})` : ''}, ${r.seconds}s${r.out ? `, wrote ${r.out} tokens` : ''}`);
const ok = rows.filter((r) => r.status === 200).length;
const refused = rows.filter((r) => r.code === 'too_many').length;
console.log(`${ok} answered, ${refused} told "too many at once", ${rows.length - ok - refused} other`);
