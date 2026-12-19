// A sign-in for the tester's account without its password: with the project's admin access on this machine, a
// one-time pass is made for that account and exchanged for an ordinary sign-in (the same exchange the extension makes
// when the website signs it in). Used by the tests only; nothing is printed of the pass or the sign-in.
//   import { testerSignIn } from './tester-token.mjs'   ->   { uid, email, refreshToken, idToken }
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const need = createRequire(new URL('../../server/package.json', import.meta.url));
const FIREBASE_WEB_KEY = 'AIzaSyD2KNTjKrHX1m66Mdm0DZ4jcp-81Jdmx7U'; // public by design (build.mjs)
const PROJECT = 'web-whimsy';

/** The tester's address: the first line of %USERPROFILE%\.webwhimsy\tester.txt (kept out of the repository). */
export function testerEmail() {
  const file = path.join(os.homedir(), '.webwhimsy', 'tester.txt');
  if (!fs.existsSync(file)) throw new Error(`Put the tester's email address on the first line of ${file}`);
  return fs.readFileSync(file, 'utf8').split(/\r?\n/)[0].trim().toLowerCase();
}

let app;
function admin() {
  const { initializeApp, applicationDefault } = need('firebase-admin/app');
  const { getAuth } = need('firebase-admin/auth');
  app ??= initializeApp({ credential: applicationDefault(), projectId: PROJECT, ...(process.env.WW_SIGNER ? { serviceAccountId: process.env.WW_SIGNER } : {}) }, 'tester-token');
  return getAuth(app);
}

export async function testerSignIn(email = testerEmail()) {
  const auth = admin();
  const user = await auth.getUserByEmail(email);
  const custom = await auth.createCustomToken(user.uid);
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${FIREBASE_WEB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
  const got = await r.json();
  if (!got.refreshToken) throw new Error(`The pass was not accepted (${got.error?.message ?? r.status})`);
  return { uid: user.uid, email, refreshToken: got.refreshToken, idToken: got.idToken };
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  testerSignIn().then((s) => console.log('a sign-in for the tester was made:', { uid: `${s.uid.slice(0, 4)}…`, hasRefreshToken: !!s.refreshToken, hasIdToken: !!s.idToken }), (e) => (console.log('could not:', String(e.message ?? e).slice(0, 300)), process.exit(1)));
}
