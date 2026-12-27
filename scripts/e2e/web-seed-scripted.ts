// For looking at the website's pages for themes with JavaScript, on the LOCAL site only (the Firestore emulator; never
// the live database): makes the given account an administrator there, then puts two themes with a script through the
// real pipeline. One is left waiting for the administrator (for the queue and the submission page), one is approved and
// published (for the public page). The script check's AI review is asked for real, through our production API with the
// test account, so the pages show what a real review looks like.
//   run with FIRESTORE_EMULATOR_HOST set (see web/.env.development.local), DATA_DIR=web/data, NODE_ENV=development
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { db } from '../../web/src/lib/server';
import * as themes from '../../web/src/lib/repo/themes';
import { processImage, storeMedia } from '../../web/src/lib/media';
import * as admin from '../../web/src/lib/review/admin';
import { realFiles } from '../../web/src/lib/review/checks';
import { devMockModerator } from '../../web/src/lib/review/openai';
import * as pipeline from '../../web/src/lib/review/pipeline';
import { TERMS_VERSION } from '../../web/src/lib/review/policy';
import { openAiScriptReviewer } from '../../web/src/lib/review/script-review';
import { noMatchProvider } from '../../tests/support/review';
import { withSaid } from '../../src/shared/script';

// Each test theme carries TWO named scripts, joined as the extension joins them (the one worked on last comes first):
// the pages show them in sections.
const BAR = "const bar = document.createElement('div');\nbar.className = 'ww-read-bar';\ndocument.body.append(bar);\nconst draw = () => {\n  const all = document.documentElement.scrollHeight - innerHeight;\n  bar.style.width = (all > 0 ? Math.round((scrollY / all) * 100) : 0) + '%';\n};\naddEventListener('scroll', draw, { signal: whimsy.signal, passive: true });\ndraw();\nwhimsy.onStop(() => bar.remove());";
const two = (a: { name: string; code: string; about: string }, b: { name: string; code: string; about: string }) => {
  const s = withSaid(withSaid(undefined, a), b)!;
  return { code: s.code, about: s.about };
};

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('This is for the local emulator only: FIRESTORE_EMULATOR_HOST is not set.');

const API = 'https://us-central1-web-whimsy.cloudfunctions.net/api';
const KEY = /const FIREBASE_WEB_KEY = '([^']+)'/.exec(fs.readFileSync('scripts/e2e/flows-lib.mjs', 'utf8'))![1];
const CANDLE = fs.readFileSync(path.join('bench-out/flows', fs.readdirSync('bench-out/flows').filter((d) => d.endsWith('js1-candle')).sort().at(-1)!, 'script.js'), 'utf8').split('\n').slice(1).join('\n');
const COUNTER = "const KEY = 'ww-links-today';\nconst today = new Date().toDateString();\nlet saved = {};\ntry { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}\nlet count = saved.date === today ? saved.count || 0 : 0;\nconst badge = document.createElement('button');\nbadge.className = 'ww-link-count';\nbadge.textContent = count + ' links today';\ndocument.body.append(badge);\ndocument.addEventListener('click', (e) => {\n  if (!e.target.closest('a[href]')) return;\n  count++;\n  badge.textContent = count + ' links today';\n  localStorage.setItem(KEY, JSON.stringify({ date: today, count }));\n}, { signal: whimsy.signal, passive: true });\nwhimsy.onStop(() => badge.remove());";

(async () => {
  const [email, password] = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'account.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim());
  const d = db();
  // an administrator, and let in, on the local site (asked for alone with the argument "door", before the first sign-in:
  // the local site lets in only who is on its list)
  for (const id of ['admins', 'door']) {
    const c = (await d.get('config', id)) ?? { id, emails: [] };
    if (!(c.emails ?? []).includes(email.toLowerCase())) await d.tx(async (t) => t.set('config', { ...c, id, emails: [...(c.emails ?? []), email.toLowerCase()] } as never));
  }
  if (process.argv[2] === 'door') {
    console.log(JSON.stringify({ door: true }));
    process.exit(0);
  }
  const me = (await d.find('people', ['email', '==', email.toLowerCase()]))[0];
  if (!me) throw new Error('Sign in on the local site once first: the account has no profile there yet.');
  const got = (await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) })).json()) as { idToken?: string };
  // the same request the website would send to OpenAI, sent through our production API (it holds the key)
  const viaApi = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    return fetch(`${API}/ai/openai`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${got.idToken}` }, body: JSON.stringify({ model: body.model, body }) });
  }) as unknown as typeof fetch;
  const deps = { moderator: devMockModerator(), scripts: openAiScriptReviewer('through-our-api', 'gpt-6.2-sol', viaApi), hash: noMatchProvider(), files: realFiles, now: Date.now };
  const shot = async (color: string) => (await storeMedia(d, me.id, await processImage(await sharp({ create: { width: 960, height: 600, channels: 3, background: color } }).png().toBuffer(), 'preview'))).id;
  const stamp = Date.now().toString(36).slice(-4);
  const make = async (title: string, hostname: string, description: string, script: { code: string; about: string }, color: string) => {
    const t = await themes.createDraft(d, me.id, { title, description, hostname, tags: ['themed'], appearance: 'light' }, { css: 'body{background:#faf6ee;color:#3b2f3f}.ww-link-count{position:fixed;right:16px;bottom:16px;padding:6px 12px;border-radius:999px;border:1px solid #b89b6a;background:#fff8ea;color:#3b2f1a}', pathScope: { mode: 'all' }, script });
    await themes.addPreview(d, me.id, t.id, await shot(color), 'after', 'With the theme');
    const sub = await pipeline.submitTheme(d, me.id, t.id, { permissionConfirmed: true, acceptTerms: true } as never);
    await pipeline.processSubmission(d, sub.id, deps as never);
    return { t, sub: (await d.get('submissions', sub.id))! };
  };
  void TERMS_VERSION;
  const waiting = await make(`TEST Typing Candle ${stamp}`, 'docs.google.com', 'A castle study for writers, with a candle that answers your typing. (A test theme: safe to delete.)', two({ name: 'typing-candle', code: CANDLE, about: 'Notices when a key is pressed (never what you type) and speeds up the candle while you type, then slows it down when you pause.' }, { name: 'reading-bar', code: BAR, about: 'Draws a thin bar along the top that grows as you scroll down the page.' }), '#d9c7a3');
  const live = await make(`TEST Link Counter ${stamp}`, 'en.wikipedia.org', 'Counts the links you click on Wikipedia each day. (A test theme: safe to delete.)', two({ name: 'link-counter', code: COUNTER, about: 'Counts how many links you click each day, keeps the count in your browser, and shows it on a small button.' }, { name: 'reading-bar', code: BAR, about: 'Draws a thin bar along the top that grows as you scroll down the page.' }), '#cfe3d4');
  const p = await admin.approvalProblems(d, live.sub, {});
  const r = await admin.approveSubmission(d, me.id, live.sub.id, { packageHash: live.sub.packageHash, overrides: Object.fromEntries(p.needReason.map((c) => [c, 'A local test theme, read by hand.'])), scriptRead: true });
  const run = async (id: string) => (await pipeline.latestRuns(d, id)).get('script');
  const w = await run(waiting.sub.id);
  console.log(JSON.stringify({ waiting: { id: waiting.sub.id, status: waiting.sub.status, script: w?.result, findings: w?.findings.map((f) => `${f.severity}:${f.code}`), costUsd: w?.costUsd, error: w?.error }, live: { slug: (await themes.getThemeForOwner(d, me.id, live.t.id)).slug, status: r.status, error: r.error, blocking: p.blocking, script: (await run(live.sub.id))?.result }, editSlug: (await themes.getThemeForOwner(d, me.id, waiting.t.id)).slug }));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
