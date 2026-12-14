// The business inbox (web/src/lib/inbox, repo/inbox.ts): read only, safe text, sorted by address, kept once, nothing
// missed, failures alerted. Synthetic mail only; Zoho is a fake fetch (no network).
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-test-'));

import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as inbox from '../web/src/lib/repo/inbox';
import { mockProvider, type MailDetail, type MailSummary } from '../web/src/lib/inbox/provider';
import { ALERT_AFTER, classify, mailboxesFrom, syncHealth, syncInbox } from '../web/src/lib/inbox/sync';
import { parseAddresses, safeText } from '../web/src/lib/inbox/text';
import { headersFrom, zohoFrom } from '../web/src/lib/inbox/zoho';
import { contactFrom } from '../server/src/core/contact';
import { taskId } from '../web/src/lib/repo/tasks';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
async function throwsStatus(name: string, status: number, fn: () => unknown) {
  try {
    await fn();
    ok(name, false, 'did not throw');
  } catch (e) {
    ok(name, e instanceof AppError && e.status === status, e instanceof AppError ? `${e.status} ${e.message}` : String(e));
  }
}

(async () => {
  // --- safe text
  const evil = '<html><head><title>x</title><style>body{background:url(https://track.example/p.gif)}</style><script>alert(1)</script></head><body><p>Hello&nbsp;there &amp; welcome</p><img src="https://track.example/pixel.gif"><a href="https://phish.example/login">Click here</a><!-- hidden --><div>Line two‮​</div><iframe src="https://x.example"></iframe></body></html>';
  const t = safeText(evil);
  ok('scripts, styles and the head are dropped', !t.includes('alert') && !t.includes('background') && !t.includes('<'), t);
  ok('images are never loaded: only a note is left', t.includes('[image not shown]') && !t.includes('pixel.gif'), t);
  ok('a link stays as text, with where it really goes', t.includes('Click here (https://phish.example/login)'), t);
  ok('entities decoded, hidden and direction characters removed', t.includes('Hello there & welcome') && !/[‮​]/.test(t), t);
  ok('safety mail loses its links altogether', !safeText(evil, { restricted: true }).includes('phish.example') && safeText(evil, { restricted: true }).includes('[link removed]'));
  ok('broken HTML is still only text', !safeText('<p>open <b>never closed <script>x').includes('<'));
  ok('a script alone is still dropped (any tag makes it HTML)', safeText('<script>secret()</script>Hi') === 'Hi');
  ok('an unclosed comment or script hides the rest, never shows it', safeText('<p>Hi</p><!-- secret') === 'Hi' && safeText('<div>Hi</div><script>secret') === 'Hi');
  ok('a ">" inside a quoted attribute does not leak the rest of the tag', safeText('<p title="a > b secret">Hi</p>') === 'Hi', safeText('<p title="a > b secret">Hi</p>'));
  ok('an address in angle brackets in plain text stays', safeText('From: Ada <ada@example.com>') === 'From: Ada <ada@example.com>');
  const links = safeText('See bad.example/x, mailto:x@y.test, data:text/html,hi, HTTPS://Up.Example, www.w.example and ftp://f.example. Write to ada@example.com', { restricted: true });
  ok('safety mail: bare domains and every scheme removed, the sender\'s address kept', !/bad\.example|mailto|data:|up\.example|w\.example|f\.example/i.test(links) && links.includes('ada@example.com'), links);
  ok('long mail is cut, and says so', safeText('a'.repeat(30_000)).endsWith('[cut: the rest is in Zoho]'));
  const parsed = parseAddresses('&quot;Rebecca, R.&quot;&lt;Rebecca@Zylker.com&gt;, bob@example.com');
  ok('addresses as Zoho lists them (escaped, a comma in a name)', parsed.length === 2 && parsed[0].address === 'rebecca@zylker.com' && parsed[0].name === 'Rebecca, R.' && parsed[1].address === 'bob@example.com', parsed);
  ok('headers from raw text or a map', headersFrom('Message-ID: <a@x>\r\nReferences: <b@x>\r\n <c@x>\r\nX-Other: 1').references === '<b@x> <c@x>' && headersFrom({ 'Message-Id': '<a@x>' })['message-id'] === '<a@x>');

  // --- which address: Delivered-To first, then To and CC; safety wins; unknown is other
  const contact = contactFrom({ support: 'help@webwhimsy.test', safety: 'abuse@webwhimsy.test', copyright: 'copyright@webwhimsy.test', waitlist: 'hello@webwhimsy.test' });
  const boxes = mailboxesFrom(contact, [{ address: 'billing@webwhimsy.test', category: 'billing' }, { address: 'x@y.test', category: 'nonsense' }]);
  ok('configured addresses, extra ones too, nonsense ignored', boxes.get('billing@webwhimsy.test') === 'billing' && !boxes.has('x@y.test') && boxes.size === 5);
  ok('a message to two addresses: safety wins', classify(boxes, ['help@webwhimsy.test', 'abuse@webwhimsy.test'], [], '').category === 'safety');
  ok('Delivered-To decides over the visible To (an alias, a BCC)', classify(boxes, ['someone@else.test'], [], 'copyright@webwhimsy.test').mailbox === 'copyright@webwhimsy.test');
  ok('CC counts', classify(boxes, ['someone@else.test'], ['help@webwhimsy.test'], '').category === 'support');
  ok('to none of ours: other, no address', JSON.stringify(classify(boxes, ['someone@else.test'], [], '')) === '{"mailbox":"","category":"other"}');
  ok('the default (copyright and safety both abuse@) is restricted', mailboxesFrom(contactFrom({})).get('abuse@webwhimsy.com') === 'safety');

  // --- sync
  const db = testDb();
  await db.put('config', { id: 'admins', emails: ['mod@example.com'] });
  const mod = await accounts.createUser(db, { email: 'mod@example.com' });
  const someone = await accounts.createUser(db, { email: 'someone@example.com' });
  const now = Date.UTC(2026, 11, 14, 12);
  const mail: (MailSummary & MailDetail)[] = [];
  const add = (n: number, over: Partial<MailSummary & MailDetail> = {}) => {
    mail.push({ accountId: 'acc1', folderId: 'f1', messageId: `m${n}`, receivedAt: now - n * 60_000, from: `sender${n}@example.com`, fromName: `Sender ${n}`, to: ['help@webwhimsy.test'], cc: [], subject: `Hello ${n}`, hasAttachments: false, body: `<p>Message ${n}</p>`, headers: { 'message-id': `<m${n}@example.com>` }, ...over });
  };
  for (let i = 1; i <= 5; i++) add(i);
  add(6, { to: ['abuse@webwhimsy.test'], subject: 'A theme I saw', body: '<p>See https://bad.example/x</p>', hasAttachments: true });
  add(7, { to: ['copyright@webwhimsy.test'], subject: 'DMCA notice' });
  add(8, { headers: { 'message-id': '<m8@example.com>', 'in-reply-to': '<m5@example.com>', references: '<m5@example.com>' }, subject: 'Re: Hello 5' });
  let failWith: string | null = null;
  const provider = mockProvider([{ id: 'acc1', addresses: [{ address: 'help@webwhimsy.test', alias: false }] }], mail, () => failWith);
  const alerts: string[] = [];
  const alert = async (s: string, text: string) => void alerts.push(`${s}\n${text}`);

  const first = await syncInbox(db, provider, boxes, { now, alert });
  ok('the first pass keeps every message', first.added === 8 && first.accounts[0].ok && first.accounts[0].caughtUp === true, first);
  const all = await db.find('inbox', null);
  const safety = all.find((m) => m.messageId === 'm6')!;
  ok('safety mail is restricted, its link removed, attachments only noted', safety.restricted && safety.category === 'safety' && !safety.text.includes('bad.example') && safety.hasAttachments);
  ok('...the owner is alerted at once, with no content', alerts.length === 1 && !alerts[0].includes('A theme I saw') && !alerts[0].includes('bad.example'), alerts);
  ok('...and an urgent task to read it', (await db.get('tasks', taskId({ kind: 'email', id: safety.id }, 'read')))?.priority === 'urgent');
  const cr = all.find((m) => m.messageId === 'm7')!;
  ok('copyright mail gives a task to read it (not a finding)', cr.category === 'copyright' && (await db.get('tasks', taskId({ kind: 'email', id: cr.id }, 'read')))?.status === 'open');
  const reply = all.find((m) => m.messageId === 'm8')!;
  ok('a reply joins its conversation by its headers', reply.threadId === all.find((m) => m.messageId === 'm5')!.threadId);
  ok('every body is plain text', all.every((m) => !m.text.includes('<')));

  const again = await syncInbox(db, provider, boxes, { now: now + 60_000, alert });
  ok('running again keeps nothing twice', again.added === 0 && (await db.find('inbox', null)).length === 8, again);
  add(0, { messageId: 'm0', receivedAt: now + 30_000, headers: { 'message-id': '<m1@example.com>' } });
  ok('the same Message-ID at the same address is kept once', (await syncInbox(db, provider, boxes, { now: now + 120_000 })).added === 0);

  // a burst bigger than one pass: carried on next time; the checkpoint moves only once the old one is reached
  for (let i = 0; i < 620; i++) mail.push({ accountId: 'acc1', folderId: 'f1', messageId: `b${i}`, receivedAt: now + 200_000 + i * 1000, from: 'bulk@example.com', fromName: '', to: ['help@webwhimsy.test'], cc: [], subject: `Bulk ${i}`, hasAttachments: false, body: 'x', headers: {} });
  const burst1 = await syncInbox(db, provider, boxes, { now: now + 900_000 });
  const st1 = (await db.find('inboxSync', null)).find((s) => s.id === 'mock:acc1')!;
  ok('a pass reads at most its share, and remembers where it stopped', burst1.added === 410 && st1.resume !== null && burst1.accounts[0].caughtUp === false, { burst1, st1 });
  ok('...and the page says it is catching up', (await syncHealth(db, now + 900_000)).some((h) => h.behind));
  const burst2 = await syncInbox(db, provider, boxes, { now: now + 960_000 });
  const st2 = (await db.find('inboxSync', null)).find((s) => s.id === 'mock:acc1')!;
  ok('the next pass reads the rest: nothing missed', burst2.added === 210 && st2.resume === null && (await db.find('inbox', null)).length === 628, { burst2, st2 });

  // mail deleted in Zoho between passes shifts the pages: the overlaps catch what moved up
  for (let i = 0; i < 300; i++) mail.push({ accountId: 'acc1', folderId: 'f1', messageId: `d${i}`, receivedAt: now + 700_000 + i * 1000, from: 'bulk@example.com', fromName: '', to: ['help@webwhimsy.test'], cc: [], subject: `Shift ${i}`, hasAttachments: false, body: 'x', headers: {} });
  for (let i = 0; i < 600; i++) mail.push({ accountId: 'acc1', folderId: 'f1', messageId: `e${i}`, receivedAt: now + 1_100_000 + i * 1000, from: 'bulk@example.com', fromName: '', to: ['help@webwhimsy.test'], cc: [], subject: `More ${i}`, hasAttachments: false, body: 'x', headers: {} });
  await syncInbox(db, provider, boxes, { now: now + 1_800_000 });
  // 30 messages already read are deleted in Zoho: everything older moves up by 30
  for (let i = 0; i < 30; i++) mail.splice(mail.findIndex((m) => m.messageId === `e${599 - i}`), 1);
  const drain = async (at: number) => {
    for (let i = 0; i < 10; i++) if ((await syncInbox(db, provider, boxes, { now: at + i * 1000 })).accounts.every((a) => a.caughtUp !== false)) return;
  };
  await drain(now + 1_860_000);
  const kept = new Set((await db.find('inbox', null)).map((m) => m.messageId));
  ok('nothing is skipped when mail is deleted in Zoho between passes', mail.every((m) => kept.has(m.messageId) || m.messageId === 'm0'), mail.filter((m) => !kept.has(m.messageId)).map((m) => m.messageId).slice(0, 5));

  // a message whose details cannot be read is tried again (not skipped), and the others are still kept
  let brokenOnce = true;
  const flaky = { ...provider, detail: async (m: MailSummary) => {
    if (m.messageId === 'f1' && brokenOnce) throw new Error('header call failed: access_token="SECRET123"');
    return provider.detail(m);
  } };
  mail.push({ accountId: 'acc1', folderId: 'f1', messageId: 'f1', receivedAt: now + 2_000_000, from: 'x@example.com', fromName: '', to: ['help@webwhimsy.test'], cc: [], subject: 'Flaky', hasAttachments: false, body: 'x', headers: {} });
  mail.push({ accountId: 'acc1', folderId: 'f1', messageId: 'f2', receivedAt: now + 2_001_000, from: 'x@example.com', fromName: '', to: ['help@webwhimsy.test'], cc: [], subject: 'Fine', hasAttachments: false, body: 'x', headers: {} });
  const flak = await syncInbox(db, flaky, boxes, { now: now + 2_100_000 });
  const stF = (await db.find('inboxSync', null)).find((x) => x.id === 'mock:acc1')!;
  ok('one unreadable message: the others are kept, it is reported, without the secret', flak.added === 1 && !flak.accounts[0].ok && stF.failures === 1 && stF.retryFrom === now + 2_000_000 && !JSON.stringify(stF).includes('SECRET123'), { flak, stF });
  brokenOnce = false;
    let picked = 0;
  for (let i = 0; i < 10; i++) {
    const r = await syncInbox(db, flaky, boxes, { now: now + 2_160_000 + i * 1000 });
    picked += r.added;
    if (r.accounts.every((a) => a.caughtUp !== false)) break;
  }
  // (a pass that carried on a backlog keeps it; one that reads from the top down to it clears it)
  for (let i = 0; i < 10 && (await db.get('inboxSync', 'mock:acc1'))?.retryFrom != null; i++) await syncInbox(db, flaky, boxes, { now: now + 2_170_000 + i * 1000 });
  ok('...and the next pass picks it up; once read through from the top it is forgotten', picked === 1 && !!(await db.get('inbox', 'mock:acc1:f1')) && (await db.find('inboxSync', null)).find((x) => x.id === 'mock:acc1')?.retryFrom === null, { picked, st: (await db.find('inboxSync', null)).find((x) => x.id === 'mock:acc1') });
  mail.push({ accountId: 'acc1', folderId: 'f1', messageId: 'u1', receivedAt: now + 2_170_000, from: 'x@example.com', fromName: '', to: ['someone@else.test'], cc: [], subject: 'BCC?', hasAttachments: false, body: 'see bad.example', headers: { 'message-id': '<u1@x>' } });
  await syncInbox(db, provider, boxes, { now: now + 2_180_000 });
  const u1 = (await db.get('inbox', 'mock:acc1:u1'))!;
  ok('mail to none of our addresses, with no Delivered-To, is restricted (it may be a BCC to safety)', u1.restricted && u1.category === 'other' && !u1.text.includes('bad.example'));

  // two passes at once never read one account together
  const st0 = (await db.find('inboxSync', null)).find((x) => x.id === 'mock:acc1')!;
  await db.put('inboxSync', { ...st0, leaseUntil: now + 9_999_999 });
  ok('a pass skips an account another pass holds', (await syncInbox(db, provider, boxes, { now: now + 2_200_000 })).accounts.some((a) => a.skipped));
  await db.put('inboxSync', { ...st0, leaseUntil: null });

  // failures: counted, alerted after a few, not every pass; mail stays in Zoho
  failWith = 'Zoho answered 500';
  alerts.length = 0;
  for (let i = 0; i < ALERT_AFTER + 2; i++) await syncInbox(db, provider, boxes, { now: now + 1_000_000 + i * 300_000, alert });
  ok('failures alert once, after a few in a row', alerts.length === 1 && alerts[0].includes('failed'), alerts);
  ok('...and show on the page', (await syncHealth(db, now + 3_000_000)).some((h) => !h.ok && h.error.includes('500')));
  failWith = null;
  await syncInbox(db, provider, boxes, { now: now + 3_000_000 });
  ok('a pass that works clears it', (await syncHealth(db, now + 3_000_000)).every((h) => h.ok));

  // a safety alert that could not be sent is tried again on the next pass (and only marked once it went)
  mail.push({ accountId: 'acc1', folderId: 'f1', messageId: 's2', receivedAt: now + 3_100_000, from: 'r@example.com', fromName: '', to: ['abuse@webwhimsy.test'], cc: [], subject: 'Another', hasAttachments: false, body: 'x', headers: {} });
  await syncInbox(db, provider, boxes, { now: now + 3_200_000, alert: async () => { throw new Error('mail down'); } });
  ok('an alert that could not go stays pending', (await db.get('inbox', 'mock:acc1:s2'))?.alertPending === true);
  alerts.length = 0;
  await syncInbox(db, provider, boxes, { now: now + 3_260_000, alert });
  ok('...and goes on the next pass', alerts.length === 1 && (await db.get('inbox', 'mock:acc1:s2'))?.alertPending === false, alerts);

  // --- the admin's view: moderators only, never a restricted text in the list
  await throwsStatus('only moderators see the inbox', 403, () => inbox.listInbox(db, someone.id));
  const view = await inbox.listInbox(db, mod.id, { box: 'all' });
  ok('counts by box', view.unread.safety === 2 && view.unread.copyright === 1 && view.unread.all === (await db.find('inbox', null)).filter((m) => m.unread && !m.archived).length, view.unread);
  const safetyBox = await inbox.listInbox(db, mod.id, { box: 'safety' });
  ok('the list never shows a restricted message\'s text', safetyBox.rows.length === 2 && safetyBox.rows.every((r) => r.preview === '') && !('text' in safetyBox.rows[0]) && view.rows.length === 200);
  ok('search reads safe fields only', (await inbox.listInbox(db, mod.id, { q: 'dmca' })).rows.length === 1);
  const opened = await inbox.openMessage(db, mod.id, reply.id);
  ok('opening shows the conversation and marks it read', opened.thread.length === 2 && (await db.get('inbox', reply.id))?.unread === false);
  await inbox.changeMessage(db, mod.id, cr.id, { what: 'replied', note: 'sent from Zoho 14 Dec' }, now);
  const replied = (await db.get('inbox', cr.id))!;
  ok('replied is what the admin says, with their note; its task closes', replied.repliedAt === now && replied.repliedNote === 'sent from Zoho 14 Dec' && (await db.get('tasks', taskId({ kind: 'email', id: cr.id }, 'read')))?.status === 'dismissed');
  await inbox.changeMessage(db, mod.id, safety.id, { what: 'category', category: 'support' });
  ok('safety mail stays restricted wherever it is moved', (await db.get('inbox', safety.id))?.restricted === true);
  const plain = all.find((m) => m.messageId === 'm2')!;
  await db.put('inbox', { ...(await db.get('inbox', plain.id))!, text: 'Look at https://bad.example/x now' });
  await inbox.changeMessage(db, mod.id, plain.id, { what: 'category', category: 'safety' });
  const moved = (await db.get('inbox', plain.id))!;
  ok('mail moved to Safety becomes restricted, its links removed', moved.restricted && !moved.text.includes('bad.example'), moved.text);
  await throwsStatus('linking needs a real case', 404, () => inbox.changeMessage(db, mod.id, cr.id, { what: 'link', kind: 'copyright', caseId: 'nope' }));
  await inbox.changeMessage(db, mod.id, cr.id, { what: 'archive' });
  ok('archived mail leaves the inbox', !(await inbox.listInbox(db, mod.id)).rows.some((r) => r.id === cr.id) && (await inbox.listInbox(db, mod.id, { archived: true })).rows.some((r) => r.id === cr.id));

  // --- Zoho: not set up, nothing at all; set up, only reads, with its token in the header, never in the address
  ok('without its secrets there is no Zoho (fail closed)', zohoFrom({}) === null && zohoFrom({ ZOHO_CLIENT_ID: 'a', ZOHO_CLIENT_SECRET: 'b' }) === null);
  let threw = false;
  try {
    zohoFrom({ ZOHO_CLIENT_ID: 'a', ZOHO_CLIENT_SECRET: 'b', ZOHO_REFRESH_TOKEN: 'c', ZOHO_MAIL_API: 'https://evil.example/api' });
  } catch {
    threw = true;
  }
  ok('only https Zoho addresses are called', threw);
  const calls: { url: string; method: string; auth: string }[] = [];
  const fake: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', auth: String((init?.headers as Record<string, string> | undefined)?.authorization ?? '') });
    const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
    if (url.includes('/oauth/v2/token')) return json({ access_token: 'ACCESS', expires_in: 3600 });
    if (url.endsWith('/api/accounts')) return json({ data: [{ accountId: 123, emailAddress: [{ mailId: 'help@webwhimsy.test', isAlias: false }, { mailId: 'copyright@webwhimsy.test', isAlias: true }] }] });
    if (url.includes('/folders') && !url.includes('/messages')) return json({ data: [{ folderId: 9, folderName: 'Inbox', folderType: 'Inbox' }, { folderId: 10, folderName: 'Sent' }] });
    if (url.includes('/messages/view')) return json({ data: [{ messageId: '555', folderId: '9', receivedTime: String(now), fromAddress: 'ada@example.com', sender: 'Ada', toAddress: '&quot;Copyright&quot;&lt;copyright@webwhimsy.test&gt;', ccAddress: '', subject: 'Notice', hasAttachment: '0' }] });
    if (url.endsWith('/content')) return json({ data: { content: '<div>Body <img src="https://x.example/i.png"></div>' } });
    if (url.includes('/header')) return json({ data: { headerContent: 'Message-ID: <z1@example.com>\nDelivered-To: copyright@webwhimsy.test' } });
    return new Response('{}', { status: 404 });
  };
  const zoho = zohoFrom({ ZOHO_CLIENT_ID: 'id', ZOHO_CLIENT_SECRET: 'secret', ZOHO_REFRESH_TOKEN: 'refresh' }, fake)!;
  const accs = await zoho.accounts();
  const listed = await zoho.list(accs[0].id, { start: 0, limit: 50 });
  const detail = await zoho.detail(listed[0]);
  ok('accounts and aliases are read', accs[0].id === '123' && accs[0].addresses.some((a) => a.alias && a.address === 'copyright@webwhimsy.test'));
  ok('the inbox is listed newest first, from the start, with To', calls.some((c) => c.url.includes('folderId=9') && c.url.includes('start=1') && c.url.includes('sortorder=false') && c.url.includes('includeto=true')) && listed[0].to[0] === 'copyright@webwhimsy.test' && listed[0].receivedAt === now);
  ok('body and headers are read', detail.body.includes('Body') && detail.headers['delivered-to'] === 'copyright@webwhimsy.test');
  ok('every mail call only reads, with the token as Zoho asks', calls.filter((c) => !c.url.includes('oauth')).every((c) => c.method === 'GET' && c.auth === 'Zoho-oauthtoken ACCESS'));
  const tokenCalls = calls.filter((c) => c.url.includes('oauth')).length;
  const odd: typeof fetch = async (input, init) => (String(input).includes('/header') ? new Response(JSON.stringify({ data: { something: 'else' } }), { status: 200 }) : fake(input, init));
  const zodd = zohoFrom({ ZOHO_CLIENT_ID: 'id', ZOHO_CLIENT_SECRET: 'secret', ZOHO_REFRESH_TOKEN: 'refresh' }, odd)!;
  let oddThrew = false;
  try {
    await zodd.detail(listed[0]);
  } catch {
    oddThrew = true;
  }
  ok('headers in a form not understood fail the message (never read as none)', oddThrew);
  const denied: typeof fetch = async (input, init) => (String(input).includes('/content') ? new Response('{"client_secret":"LEAK","access_token":"LEAK2"}', { status: 401 }) : fake(input, init));
  let msg = '';
  try {
    await zohoFrom({ ZOHO_CLIENT_ID: 'id', ZOHO_CLIENT_SECRET: 'secret', ZOHO_REFRESH_TOKEN: 'refresh' }, denied)!.detail(listed[0]);
  } catch (e) {
    msg = String(e);
  }
  ok('an error never carries what Zoho answered, nor ids', msg.includes('401') && !msg.includes('LEAK') && !msg.includes('555') && !msg.includes('123'), msg);
  ok('the token is fetched once, and never put in a mail address', tokenCalls === 1 && calls.every((c) => !c.url.includes('ACCESS')));

  if (fails) {
    console.log(`\n${fails} failed`);
    process.exit(1);
  }
  console.log('\nall passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
