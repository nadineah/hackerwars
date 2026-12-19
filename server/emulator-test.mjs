// The real server in Firebase's emulator: sign-in, the database and Stripe's signature (no real keys, nothing is charged).
// Run from the repo root: npx firebase-tools emulators:exec --project demo-whimsyweb "node server/emulator-test.mjs"
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import Stripe from 'stripe';

const project = 'demo-whimsyweb';
initializeApp({ projectId: project });
const base = `http://127.0.0.1:5001/${project}/us-central1/api`;
let fails = 0;
const ok = (name, cond, extra) => (cond || fails++, console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)));
const call = async (method, path, token, body, headers = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json', ...headers }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const signIn = async (uid, emailVerified) => {
  await getAuth().createUser({ uid, email: `${uid}@example.com`, emailVerified, password: 'test-only-password' });
  const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${uid}@example.com`, password: 'test-only-password', returnSecureToken: true }) });
  return (await r.json()).idToken;
};
const ask = { model: 'claude-sonnet-5-5', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }] };

const token = await signIn('ann', true);
const unverified = await signIn('bob', false);
let r = await call('GET', '/account', token);
ok('before it opens, someone not on the list is kept out', r.status === 403 && r.body.code === 'not_open', r);
const joined = [await call('POST', '/waitlist', null, { email: 'New@Example.com' }), await call('POST', '/api/waitlist', null, { email: 'new@example.com' }), await call('POST', '/waitlist', null, { email: 'x' })];
const list = await getFirestore().collection('waitlist').get();
ok('...and can join the waitlist, once', joined.map((j) => j.status).join() === '200,200,400' && list.size === 1 && list.docs[0].get('email') === 'new@example.com' && list.docs[0].get('hello') === 'pending', joined);
await getFirestore().collection('config').doc('door').set({ open: false, emails: ['ANN@example.com', 'bob@example.com'] });
await new Promise((done) => setTimeout(done, 11_000)); // (it is remembered for ten seconds)
r = await call('GET', '/account');
ok('not signed in: refused', r.status === 401, r);
r = await call('GET', '/account', 'made.up.token');
ok('a made-up sign-in: refused', r.status === 401, r);
r = await call('GET', '/account', unverified);
ok('an unconfirmed email: refused', r.status === 401, r);
r = await call('GET', '/account', token);
ok('signed in: a free account with its introductory AI', r.status === 200 && r.body.plan === 'free' && r.body.left === 600_000 && r.body.paying === false, r);
await getFirestore().collection('accounts').doc('ann').set({ intro: 0 }, { merge: true });
r = await call('POST', '/ai/messages', token, ask);
ok('...and with that used up, no AI', r.status === 402 && r.body.code === 'no_allowance', r);
r = await call('POST', '/billing/topup5', token);
ok('(nothing here has a real Stripe key)', r.status === 500, r);

await getFirestore().collection('customers').doc('cus_ann').set({ uid: 'ann' });
const event = (id) => JSON.stringify({ id, object: 'event', type: 'invoice.paid', data: { object: { customer: 'cus_ann', amount_paid: 750, lines: { data: [{ price: 'price_plan', period: { end: Math.floor(Date.now() / 1000) + 2_592_000 } }] } } } });
r = await call('POST', '/stripe', null, event('evt_1'), { 'stripe-signature': 't=1,v1=forged' });
ok('a forged payment: refused', r.status === 400, r);
const signed = (body) => ({ 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_fake' }) });
r = await call('POST', '/stripe', null, event('evt_1'), signed(event('evt_1')));
const again = await call('POST', '/stripe', null, event('evt_1'), signed(event('evt_1')));
ok('a real one counts, once', r.body?.result === 'done' && again.body?.result === 'again', [r, again]);
r = await call('GET', '/account', token);
ok('...and the account has its month', r.body.plan === 'plus' && r.body.left === 5_000_000 && r.body.renews > Date.now(), r);
r = await call('POST', '/ai/messages', token, { ...ask, model: 'claude-mythos-5-2' });
ok('a model that is not offered: refused', r.status === 400, r);

// the admin dashboard
const boss = await signIn('boss', true);
r = await call('GET', '/admin', token);
ok('the dashboard is only for admins', r.status === 403 && (await call('POST', '/admin/suspend', token, { uid: 'bob', on: true })).status === 403 && (await call('POST', '/admin/settings', token, { admins: ['ann@example.com'] })).status === 403, r);
await getFirestore().collection('config').doc('admins').set({ emails: ['boss@example.com'] });
r = await call('GET', '/admin', boss);
ok('an admin sees it (and gets past the closed door)', r.status === 200 && r.body.waitlist.count === 1 && r.body.admins.length === 1 && (await call('GET', '/account', boss)).status === 200, r);
const [fresh] = r.body.waitlist.latest;
ok('...and who is new on the waitlist, until it was seen', fresh.email === 'new@example.com' && fresh.at > r.body.waitlist.seen && (await call('POST', '/admin/seen', boss, { until: fresh.at })).status === 200 && (await call('GET', '/admin', boss)).body.waitlist.seen === fresh.at, r.body.waitlist);
r = await call('POST', '/admin/settings', boss, { admins: ['someone@example.com'] });
ok('...cannot remove themselves', r.status === 400, r);
r = await call('POST', '/admin/people', boss, { email: 'ann@example.com' });
ok('...finds people', r.body.people?.[0]?.plan === 'plus', r);
r = await call('POST', '/admin/suspend', boss, { uid: 'ann', on: true });
const frozen = await call('POST', '/ai/messages', token, ask);
// (an admin's suspension stops sharing; their plan and AI go on: account.ts noSharing. Here Claude refuses the fake key.)
ok('...suspends them: no sharing, their AI goes on', r.status === 200 && (await getFirestore().collection('accounts').doc('ann').get()).get('noSharing') === true && frozen.status !== 403, [r, frozen]);
ok('...but not an admin', (await call('POST', '/admin/suspend', boss, { uid: 'boss', on: true })).status === 400);
await call('POST', '/admin/suspend', boss, { uid: 'ann', on: false });
await call('POST', '/admin/settings', boss, { dailyCapUsd: 40, emails: [' Ann@Example.com ', 'cara@example.com'] });
r = await call('GET', '/admin', boss);
ok('...and changes the settings, all of it written down', r.body.dailyCapUsd === 40 && r.body.emails.join() === 'ann@example.com,cara@example.com' && r.body.log.length === 3, r.body);

// the extension's way in: the website's one-time pass
const custom = await getAuth().createCustomToken('ann');
const ext = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) })).json();
r = await call('GET', '/account', ext.idToken);
ok('the extension, signed in through the website, is the same account', r.status === 200 && r.body.plan === 'plus', [r, ext]);
const renewed = await (await fetch('http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: ext.refreshToken }) })).json();
r = await call('GET', '/account', renewed.id_token);
ok('...and stays it when its pass is renewed', r.status === 200, [r, renewed]);

// ten at once: no more may start than are allowed, and the money adds up
await getFirestore().collection('config').doc('ai').set({ on: true });
const many = await Promise.all(Array.from({ length: 10 }, () => call('POST', '/ai/messages', token, ask)));
const after = (await getFirestore().collection('accounts').doc('ann').get()).data();
ok('ten at once: none is lost, nothing stays set aside, nothing was charged (Claude refused the fake key)', many.every((m) => [429, 500, 503].includes(m.status)) && Object.keys(after.holds).length === 0 && after.monthly.left === 5_000_000, [many.map((m) => m.status), after]);

// a browser going straight to the database
const direct = await fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/accounts/ann`, { headers: { authorization: `Bearer ${token}` } });
ok('nobody can read or change a balance directly', direct.status === 403, direct.status);
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
