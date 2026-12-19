// The free tier on the real server, in Firebase's emulator: real sign-in, the real database and its transactions, the
// real routes; the AI providers are played (src/fake-ai.ts), so nothing is spent. Every request here is made the way
// someone would make it who goes straight to the server, past the extension.
// Run from the repo root (after: npm --prefix server run build):
//   WW_FAKE_AI=1 npx firebase-tools emulators:exec --project demo-whimsyweb "node server/emulator-free-test.mjs"
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const project = 'demo-whimsyweb';
initializeApp({ projectId: project });
const db = getFirestore();
const base = `http://127.0.0.1:5001/${project}/us-central1/api`;
let fails = 0;
const ok = (name, cond, extra) => (cond || fails++, console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 700)));
const call = async (method, path, token, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const signIn = async (uid, email = `${uid}@example.com`) => {
  await getAuth().createUser({ uid, email, emailVerified: true, password: 'test-only-password' });
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'test-only-password', returnSecureToken: true }) });
  return (await r.json()).idToken;
};
/** The switches are remembered by the server for ten seconds. */
const settle = () => new Promise((done) => setTimeout(done, 11_000));
const account = async (uid) => (await db.collection('accounts').doc(uid).get()).data() ?? {};
const freeUse = async () => (await db.collection('caps').doc('free').get()).data() ?? { daySpent: 0, weekSpent: 0, holds: {} };
const today = async () => (await db.collection('days').doc(new Date().toISOString().slice(0, 10)).get()).data() ?? {};
const said = (r) => r.body?.content?.[0]?.text ?? r.body?.candidates?.[0]?.content?.parts?.[0]?.text ?? r.body?.output?.[0]?.content?.[0]?.text;

const DAY = 86_400_000;
const nextMidnight = Date.now() - (Date.now() % DAY) + DAY;
const days = Math.floor(Date.now() / DAY);
const nextMonday = (days - ((days + 3) % 7) + 7) * DAY;
/** A played answer uses 10 tokens in and 1000 out. */
const COST = { opus: 10 * 4 + 1000 * 20, fable: 10 * 10 + 1000 * 50 };
const claude = (more = {}) => ({ model: 'claude-opus-5-5', max_tokens: 2000, messages: [{ role: 'user', content: 'make it cosy' }], output_config: { effort: 'low' }, ...more });
const gem = (more = {}, config = {}) => ({ model: 'gemini-helium', body: { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { maxOutputTokens: 2000, ...config } }, ...more });
const gpt = (more = {}, body = {}) => ({ model: 'gpt-6.2-sol', body: { input: [{ role: 'user', content: 'hi' }], max_output_tokens: 2000, ...body }, ...more });

await db.collection('config').doc('door').set({ open: true, emails: [] });
await db.collection('config').doc('admins').set({ emails: ['boss@example.com'] });
await db.collection('config').doc('ai').set({ on: true });
const boss = await signIn('boss');
const sub = await signIn('sub');
await db.collection('accounts').doc('sub').set({ plan: 'plus', monthly: { left: 5_000_000, until: Date.now() + 30 * DAY } }, { merge: true });
const f1 = await signIn('f1');

// ---- a new account
let r = await call('GET', '/account', f1);
ok('a new account: free, 60 cents of introductory AI, two decorative themes, nothing waiting', r.status === 200 && r.body.plan === 'free' && r.body.paying === false && r.body.admin === false && r.body.left === 600_000 && r.body.intro === 600_000 && r.body.themesLeft === 2 && r.body.paused === null, r);

// ---- free AI, and what it may not ask for
r = await call('POST', '/ai/messages', f1, claude({ level: 2, output_config: { effort: 'high' } }));
ok('Themed without paying: answered, and thinking is sent on as low whatever was asked', r.status === 200 && said(r) === 'effort=low', r);
let a = await account('f1');
let use = await freeUse();
let day = await today();
ok('...it comes out of the introductory AI, and is counted as free use', a.intro === 600_000 - COST.opus && a.topup === 0 && Object.keys(a.holds).length === 0 && use.daySpent === COST.opus && use.weekSpent === COST.opus && Object.keys(use.holds).length === 0 && day.freeSpent === COST.opus && day.spent === COST.opus, [a, use, day]);
const { output_config: _none, ...silent } = claude();
r = await call('POST', '/ai/messages', f1, silent);
ok('saying nothing about thinking (which would mean high): low', said(r) === 'effort=low', r);
const tries = [
  await call('POST', '/ai/messages', f1, claude({ level: 3 })),
  await call('POST', '/ai/messages', f1, claude({ level: 4, output_config: { effort: 'high' } })),
  await call('POST', '/ai/messages', f1, claude({ level: 2.5 })),
  await call('POST', '/ai/gemini', f1, gem({ level: 4 })),
  await call('POST', '/ai/openai', f1, gpt({ level: 3 })),
  await call('POST', '/ai/messages', f1, claude({ level: 4, admin: true, paying: true, plan: 'plus', uid: 'boss', who: { uid: 'boss', admin: true } }), { 'x-admin': 'true', 'x-uid': 'boss', 'x-plan': 'plus' }),
  await call('POST', '/ai/messages?admin=1&level=1', f1, claude({ level: 4 })),
];
ok('Bold and Ultra without paying: refused on every provider, whatever else the request claims', tries.every((t) => t.status === 403 && t.body.code === 'plus_only'), tries);
a = await account('f1');
ok('...and a refusal costs nothing and leaves nothing set aside', a.intro === 600_000 - 2 * COST.opus && Object.keys(a.holds).length === 0 && Object.keys((await freeUse()).holds).length === 0, a);
r = await call('POST', '/ai/gemini', f1, gem({}, { thinkingConfig: { thinkingLevel: 'high' } }));
const gNone = await call('POST', '/ai/gemini', f1, gem());
ok('Gemini without paying: low, asked high or not at all', r.status === 200 && said(r) === 'effort=low' && said(gNone) === 'effort=low', [r, gNone]);
r = await call('POST', '/ai/openai', f1, gpt({}, { reasoning: { effort: 'high' } }));
const oNone = await call('POST', '/ai/openai', f1, gpt());
ok('OpenAI without paying: low, asked high or not at all', r.status === 200 && said(r) === 'effort=low' && said(oNone) === 'effort=low', [r, oNone]);
r = await call('POST', '/ai/messages', f1, claude({ level: '4', output_config: { effort: 'max' } }));
ok('a level that is not a number is no level: answered as an ordinary request, at low', r.status === 200 && said(r) === 'effort=low', r);
ok('no sign-in, or a made-up one: refused', (await call('POST', '/ai/messages', null, claude())).status === 401 && (await call('POST', '/ai/messages', 'made.up.token', claude())).status === 401);

// ---- paying, and admins
const before = { use: await freeUse(), day: await today() };
r = await call('POST', '/ai/messages', sub, claude({ level: 4, output_config: { effort: 'high' } }));
a = await account('sub');
ok('paying: Ultra, thinking as asked, out of what was paid for', r.status === 200 && said(r) === 'effort=high' && a.monthly.left === 5_000_000 - COST.opus && a.intro === 600_000, [r, a]);
r = await call('POST', '/ai/gemini', sub, gem({ level: 3 }, { thinkingConfig: { thinkingLevel: 'high' } }));
ok('...on Gemini too', r.status === 200 && said(r) === 'effort=high', r);
use = await freeUse();
ok('...and none of it is free use', use.daySpent === before.use.daySpent && ((await today()).freeSpent ?? 0) === (before.day.freeSpent ?? 0), use);
r = await call('GET', '/account', sub);
ok('...the extension is told they pay', r.body.paying === true && r.body.themesLeft === null && r.body.paused === null, r);
const dayBefore = await today();
r = await call('POST', '/ai/messages', boss, claude({ level: 4, output_config: { effort: 'high' } }));
day = await today();
ok('an admin: Ultra, thinking as asked', r.status === 200 && said(r) === 'effort=high', r);
ok('...counted apart: not in the day’s spending, not as free use', day.adminSpent === COST.opus && day.spent === dayBefore.spent && (day.freeSpent ?? 0) === (dayBefore.freeSpent ?? 0) && (await freeUse()).daySpent === use.daySpent, [day, dayBefore]);
r = await call('GET', '/account', boss);
ok('...the extension is told so', r.body.admin === true && r.body.paying === true && r.body.themesLeft === null, r);
r = await call('GET', '/admin', boss);
ok('the dashboard shows free use today and this week, the limits, and admins’ use apart', r.status === 200 && r.body.freeDayCapUsd === 15 && r.body.freeWeekCapUsd === 75 && r.body.freeUse.day === use.daySpent && r.body.freeUse.week === use.weekSpent && r.body.freeUse.held === 0 && r.body.adminToday === COST.opus, r.body);
ok('...which is only for admins, as is changing them', (await call('GET', '/admin', f1)).status === 403 && (await call('POST', '/admin/settings', f1, { freeDayCapUsd: 1000 })).status === 403 && (await call('POST', '/admin/settings', sub, { freeWeekCapUsd: 7000 })).status === 403);
ok('...and only to amounts that make sense', (await call('POST', '/admin/settings', boss, { freeDayCapUsd: -1 })).status === 400 && (await call('POST', '/admin/settings', boss, { freeWeekCapUsd: '75' })).status === 400);

// ---- themes
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
for (const n of [1, 2, 3]) await db.collection('themes').doc(id(n)).set({ status: 'published', tags: ['forest', 'cosy'] });
for (const n of [11, 12, 13, 14]) await db.collection('themes').doc(id(n)).set({ status: 'published', tags: ['clear-view', 'accessibility', 'high-contrast'] });
await db.collection('themes').doc(id(20)).set({ status: 'draft', tags: ['accessibility'] });
const take = (token, n) => call('POST', `/themes/${id(n)}`, token);
const took = [await take(f1, 1), await take(f1, 2), await take(f1, 3)];
ok('without paying: two decorative themes, the third is refused', took.map((t) => t.status).join() === '200,200,402' && took[2].body.code === 'theme_limit', took);
ok('...getting one of the two again is free, as often as they like', (await take(f1, 1)).status === 200 && (await take(f1, 2)).status === 200 && (await take(f1, 1)).status === 200);
const easy = [await take(f1, 11), await take(f1, 12), await take(f1, 13), await take(f1, 14), await take(f1, 11)];
a = await account('f1');
ok('accessibility themes: every one, never counted', easy.every((t) => t.status === 200) && a.themes.had.length === 6 && a.themes.open.length === 4, [easy.map((t) => t.status), a.themes]);
r = await call('GET', '/account', f1);
ok('...the extension is told none of the two are left', r.body.themesLeft === 0, r);
const none = [await take(f1, 20), await take(f1, 99)];
ok('a theme that is not in the library (a draft, or none at all) is not taken: nothing is used up by asking', none.every((t) => t.status === 404) && (await account('f1')).themes.had.length === 6, none);
ok('...a decorative theme is still refused afterwards', (await take(f1, 3)).status === 402);
ok('paying: more than two', (await take(sub, 1)).status === 200 && (await take(sub, 2)).status === 200 && (await take(sub, 3)).status === 200);
ok('an admin: any', (await take(boss, 1)).status === 200 && (await take(boss, 2)).status === 200 && (await take(boss, 3)).status === 200 && (await take(boss, 11)).status === 200);

// an account from before the free tier: three accessibility themes and one decorative one, never sorted
const old = await signIn('old');
await db.collection('accounts').doc('old').set({ themes: { had: [id(11), id(12), id(13), id(1)], month: '2026-11', count: 1 } }, { merge: true });
r = await take(old, 2);
a = await account('old');
ok('an account from before: its accessibility themes are sorted out and not counted, so a second decorative theme is theirs', r.status === 200 && a.themes.sorted === true && a.themes.open.length === 3 && a.themes.had.length === 5 && (await take(old, 3)).status === 402 && (await call('GET', '/account', old)).body.themesLeft === 0, [r, a.themes]);

// ---- the introductory AI, used up
const f2 = await signIn('f2');
let answered = 0;
for (; answered < 40; answered++) {
  r = await call('POST', '/ai/messages', f2, claude({ model: 'claude-fable-5-1' }));
  if (r.status !== 200) break;
}
a = await account('f2');
ok('60 cents of introductory AI is 12 of these answers; then it is refused, and stays refused', answered === 12 && r.status === 402 && r.body.code === 'no_allowance' && a.intro === 0 && (await call('POST', '/ai/image', f2, { prompt: 'a lake', size: '1024x1024', quality: 'low' })).status === 402, [answered, r, a]);
r = await call('GET', '/account', f2);
ok('...the extension is told nothing is left (and nothing is "waiting")', r.body.left === 0 && r.body.intro === 0 && r.body.paused === null, r);

// ---- the limits on everyone's free use together
use = await freeUse();
const rush = await Promise.all(Array.from({ length: 12 }, (_, i) => signIn(`r${i}`)));
// room for three and a half requests' worst case (a request of this kind is thought to cost about 4 cents at most)
const worst = 2000 * 20 + 100;
r = await call('POST', '/admin/settings', boss, { freeDayCapUsd: (use.daySpent + Math.floor(worst * 3.5)) / 1_000_000 });
ok('an admin sets the day’s limit on free AI (no deploy)', r.status === 200, r);
await settle();
const cap = use.daySpent + Math.floor(worst * 3.5);
const all = await Promise.all(rush.map((t) => call('POST', '/ai/messages', t, claude())));
const through = all.filter((x) => x.status === 200).length;
const stopped = all.filter((x) => x.status === 402 && x.body.code === 'free_cap_day');
use = await freeUse();
// (three fit at once by their worst case; one that ends frees the half it did not use, so one that arrives later may fit:
// at most as many as the room holds at their real cost)
const most = Math.floor((worst * 3.5) / COST.opus);
ok('twelve people at once with room for three at a time: a few are answered, the rest refused', through >= 3 && through <= most && through + stopped.length === 12, all.map((x) => [x.status, x.body?.code]));
ok('...the limit is not passed, every answer is counted, and nothing stays set aside', use.daySpent <= cap && use.daySpent === cap - Math.floor(worst * 3.5) + through * COST.opus && Object.keys(use.holds).length === 0, [use, cap, through]);
ok('...a refusal says when the limit starts afresh: midnight (UTC)', stopped.every((x) => x.body.resets === nextMidnight), stopped[0]);
const kept = await Promise.all(Array.from({ length: 12 }, (_, i) => account(`r${i}`)));
ok('...the credit of those refused is safe', kept.filter((k) => (k.intro ?? 600_000) === 600_000).length === stopped.length && kept.every((k) => Object.keys(k.holds ?? {}).length === 0), kept.map((k) => k.intro));

r = await call('POST', '/admin/settings', boss, { freeDayCapUsd: use.daySpent / 1_000_000 });
await settle();
const waiting = rush[all.findIndex((x) => x.status === 402)];
r = await call('POST', '/ai/messages', waiting, claude({ model: 'claude-haiku-5-5', max_tokens: 10 }));
ok('at the limit: even the smallest request waits', r.status === 402 && r.body.code === 'free_cap_day' && r.body.resets === nextMidnight, r);
ok('...a picture too', (await call('POST', '/ai/image', waiting, { prompt: 'a lake', size: '1024x1024', quality: 'low' })).body?.code === 'free_cap_day');
r = await call('GET', '/account', waiting);
ok('...the extension is told free AI is waiting, until when, and that the credit is there', r.body.paused?.kind === 'day' && r.body.paused.resets === nextMidnight && r.body.left === 600_000, r);
ok('...someone paying goes on', (await call('POST', '/ai/messages', sub, claude({ level: 3 }))).status === 200);
ok('...an admin goes on', (await call('POST', '/ai/messages', boss, claude({ level: 4 }))).status === 200);
ok('...and so does everything that is not AI', (await take(waiting, 11)).status === 200 && (await take(waiting, 1)).status === 200 && (await call('GET', '/account', waiting)).status === 200);
r = await call('GET', '/admin', boss);
ok('the dashboard shows the day at its limit', r.body.freeUse.day === use.daySpent && r.body.freeDayCapUsd === use.daySpent / 1_000_000, r.body.freeUse);

// midnight: the record is of another day
await db.collection('caps').doc('free').set({ day: '2000-01-01' }, { merge: true });
r = await call('POST', '/ai/messages', waiting, claude());
const next = await freeUse();
ok('a new day starts at nothing: the request is answered, the week’s count goes on', r.status === 200 && next.daySpent === COST.opus && next.weekSpent === use.weekSpent + COST.opus && next.day === new Date().toISOString().slice(0, 10), [r, next]);

// the week
r = await call('POST', '/admin/settings', boss, { freeDayCapUsd: 15, freeWeekCapUsd: next.weekSpent / 1_000_000 });
await settle();
r = await call('POST', '/ai/messages', waiting, claude());
ok('the week’s limit: refused until Monday (UTC)', r.status === 402 && r.body.code === 'free_cap_week' && r.body.resets === nextMonday, r);
r = await call('GET', '/account', waiting);
ok('...and the extension is told so', r.body.paused?.kind === 'week' && r.body.paused.resets === nextMonday, r);
await db.collection('caps').doc('free').set({ day: '2000-01-08' }, { merge: true });
ok('...a new day does not lift it', (await call('POST', '/ai/messages', waiting, claude())).body?.code === 'free_cap_week');
await db.collection('caps').doc('free').set({ week: '2000-01-03' }, { merge: true });
r = await call('POST', '/ai/messages', waiting, claude());
ok('...a new week does', r.status === 200 && (await freeUse()).weekSpent === COST.opus, r);

// ---- what is free is free once for each person
const kim = await signIn('kim1', 'kim.lee@gmail.com');
r = await call('GET', '/account', kim);
ok('the first account of an address has its free credit and themes', r.body.intro === 600_000 && r.body.themesLeft === 2, r);
await call('POST', '/ai/messages', kim, claude());
await take(kim, 1);
const twin = await signIn('kim2', 'K.i.m.Lee+promo@googlemail.com');
r = await call('GET', '/account', twin);
ok('a second account for the same mailbox (dots, a +tag, Gmail’s other domain) starts with nothing free', r.status === 200 && r.body.intro === 0 && r.body.left === 0 && r.body.themesLeft === 0, r);
ok('...no free AI, no free decorative theme; accessibility themes as for anyone', (await call('POST', '/ai/messages', twin, claude())).body?.code === 'no_allowance' && (await take(twin, 2)).status === 402 && (await take(twin, 11)).status === 200);
const claims = await db.collection('claims').where('uid', '==', 'kim1').get();
ok('the record is kept under a mark of the address, never the address', claims.size === 1 && /^[0-9a-f]{40}$/.test(claims.docs[0].id) && !/lee|gmail|@/i.test(claims.docs[0].id + JSON.stringify(claims.docs[0].data())), claims.docs.map((d) => [d.id, d.data()]));
// the account is deleted, as the website does it (web/src/lib/close-account.ts): the record is left word, the account goes
const had = await account('kim1');
await claims.docs[0].ref.set({ uid: '', intro: had.intro, themes: had.themes.had.length - (had.themes.open?.length ?? 0) + (had.themes.before ?? 0), at: Date.now(), gone: new Date(Date.now() + 365 * DAY) });
await db.collection('accounts').doc('kim1').delete();
await getAuth().deleteUser('kim1');
const again = await signIn('kim3', 'kimlee@gmail.com');
r = await call('GET', '/account', again);
ok('made again with the same address: it goes on from what the deleted account had left', r.body.intro === 600_000 - COST.opus && r.body.left === 600_000 - COST.opus && r.body.themesLeft === 1, r);
const now3 = (await db.collection('claims').doc(claims.docs[0].id).get()).data();
ok('...and holds the record from then on (with no day on which it is deleted)', now3.uid === 'kim3' && now3.gone === undefined, now3);
ok('...one more decorative theme, then none', (await take(again, 2)).status === 200 && (await take(again, 3)).status === 402);
// its address changes: it holds the new address's record too, and keeps what it has
await getAuth().updateUser('kim3', { email: 'kim.new@example.com', emailVerified: true });
const moved = (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'kim.new@example.com', password: 'test-only-password', returnSecureToken: true }) })).json()).idToken;
r = await call('GET', '/account', moved);
const held = await db.collection('claims').where('uid', '==', 'kim3').get();
ok('an account whose address changes keeps what it has and holds both addresses’ records', r.status === 200 && r.body.intro === 600_000 - COST.opus && held.size === 2, [r.body, held.size]);
const oldAddress = await signIn('kim4', 'kim.lee@gmail.com');
r = await call('GET', '/account', oldAddress);
ok('...so a new account with the old address gets nothing free', r.body.intro === 0 && r.body.themesLeft === 0, r.body);

// ---- a browser going straight to the database
const direct = await Promise.all(['caps/free', 'config/ai', 'accounts/f1', `claims/${claims.docs[0].id}`].map((doc) => fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/${doc}`, { headers: { authorization: `Bearer ${f1}` } }).then((x) => x.status)));
const write = await fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/accounts/f1?updateMask.fieldPaths=intro`, { method: 'PATCH', headers: { authorization: `Bearer ${f1}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: { intro: { integerValue: '999000000' } } }) });
ok('nobody can read the limits or a balance directly, or give themselves credit', direct.every((s) => s === 403) && write.status === 403 && (await account('f1')).intro < 600_000, [direct, write.status]);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
