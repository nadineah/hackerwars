// Inviting people from the waitlist, and telling ourselves about costs.
import { createHash } from 'node:crypto';
import { testDb } from './support/library-db';
import { tellOfCosts } from '../web/src/lib/costs';
import { invitation, sendInvites, sendWelcomes, tellOfSignups, welcome } from '../web/src/lib/invites';
import type { MailMessage } from '../web/src/lib/mail';
import * as accounts from '../web/src/lib/repo/accounts';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const idOf = (email: string) => createHash('sha256').update(email).digest('hex');

(async () => {
  const db = testDb();
  let sent: MailMessage[] = [];
  let trouble = '';
  const send = async (m: MailMessage) => {
    if (trouble) throw new Error(trouble);
    sent.push(m);
  };
  const run = () => sendInvites(db, 'https://site.example', send, 0);
  const wait = (email: string, over: object = {}) => db.put('waitlist', { id: idOf(email), email, invitedAt: 5, mail: 'pending', tries: 0, leave: 'key-1', ...over });
  const state = async (email: string) => (await db.get('waitlist', idOf(email)))!;

  await db.put('waitlist', { id: idOf('later@example.com'), email: 'later@example.com' });
  await wait('a@example.com');
  ok('only who was invited may sign in, however they write their address', (await accounts.letIn(db, ' A@Example.com ')) && !(await accounts.letIn(db, 'later@example.com')));
  trouble = 'Email provider rejected the message (500).';
  await run();
  ok('an email that fails is tried again', (await state('a@example.com')).mail === 'pending' && (await state('a@example.com')).tries === 1);
  trouble = 'Email provider rejected the message (429).';
  for (let i = 0; i < 9; i++) await run();
  ok('too many emails for now: they wait, however long', (await state('a@example.com')).mail === 'pending');
  trouble = '';
  await run();
  await run();
  ok('they are told once, and nobody else is', sent.length === 1 && sent[0].to === 'a@example.com' && sent[0].from === 'Web Whimsy <hello@webwhimsy.com>' && sent[0].once === `invite-${idOf('a@example.com')}-5` && (await state('a@example.com')).mail === 'sent', sent);
  sent = [];
  await wait('b@example.com', { mail: 'off' });
  await run();
  ok('someone who wants no emails gets none', sent.length === 0);
  await wait('c@example.com');
  trouble = 'no such address';
  for (let i = 0; i < 9; i++) await run();
  ok('one that never arrives is given up on', (await state('c@example.com')).mail === 'failed');
  const m = invitation('<x>@example.com', 'https://site.example', 'k1', 'h@x.co', '1 Main St\nTown');
  ok('it says where to go, how to stop, and who we are', m.text.includes('https://site.example/install') && m.text.includes('leave?k=k1') && m.html.includes('1 Main St, Town') && !m.html.includes('<x>'));

  // ---- someone joins
  sent = [];
  trouble = '';
  const join = (email: string) => db.put('waitlist', { id: idOf(email), email, leave: 'key-2', hello: 'pending', news: 'pending' });
  await join('d@example.com');
  await join('e@example.com');
  const greet = async () => {
    await tellOfSignups(db, 'https://site.example', send).catch(() => undefined);
    await sendWelcomes(db, 'https://site.example', send, 0);
  };
  trouble = 'Email provider rejected the message (429).';
  for (let i = 0; i < 9; i++) await greet();
  ok('no emails to be had: nothing is forgotten', (await state('d@example.com')).hello === 'pending' && (await state('d@example.com')).news === 'pending');
  trouble = '';
  await greet();
  await greet();
  const ours = sent.filter((m) => m.to === 'hello@webwhimsy.com');
  ok('we hear who joined, in one email, once', ours.length === 1 && ours[0].text.includes('d@example.com') && ours[0].text.includes('e@example.com'), sent);
  ok('each of them hears that they are on it, once, from the hello address', sent.length === 3 && sent.filter((m) => /^[de]@/.test(m.to)).every((m) => m.from === 'Web Whimsy <hello@webwhimsy.com>') && (await state('e@example.com')).hello === 'sent', sent);
  ok('people from before this are left alone', (await state('later@example.com')).hello === undefined);
  ok('it says how to stop', welcome('x@y.co', 'https://site.example', 'k2', 'h@x.co').text.includes('leave?k=k2'));

  // ---- costs
  const now = Date.UTC(2026, 11, 8, 12);
  const told: string[] = [];
  const tell = () => tellOfCosts(db, now, async (s) => void told.push(s));
  const spend = (usd: number) => db.put('days', { id: '2026-12-08', spent: usd * 1_000_000 });
  await tell();
  await spend(12);
  await tell();
  ok('below half of the daily limit: nothing', told.length === 0);
  await spend(13);
  await tell();
  await tell();
  ok('past half: told, once', told.length === 1 && told[0].includes('$13.00 of $25.00'));
  await spend(25);
  await tell();
  await tell();
  ok('reached: told, urgently', told.length === 2 && told[1].startsWith('URGENT'));
  await tellOfCosts(db, now + 86_400_000, async (s) => void told.push(s));
  ok('a new day starts over', told.length === 2);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
