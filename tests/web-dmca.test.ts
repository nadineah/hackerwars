// The DMCA designated agent and registration (web/src/lib/dmca.ts): one source, what is public, renewal reminders, and saving.
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import { contact } from '../web/src/lib/contact';
import { DMCA_DEFAULTS, dmca, dmcaFrom, dmcaHealth, dmcaReminders, publicDmca, saveDmca, today } from '../web/src/lib/dmca';
import { mailboxesFrom } from '../web/src/lib/inbox/sync';

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x).slice(0, 400)); };
const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T12:00:00Z`);

(async () => {
  // as registered, until set in the dashboard
  const d = dmcaFrom(undefined);
  ok('the registered details are used until something is set', d.registration.number === 'DMCA-1090084' && d.provider.legalName === 'WEB WHIMSY LLC' && d.agent.email === 'copyright@webwhimsy.com');
  ok('...with the new telephone number', d.agent.phone === '+1 (313) 451-4982', d.agent.phone);
  ok('...the registered address, both for the provider and the agent', d.agent.street === '40900 Woodward Ave. Suite 100' && d.agent.city === 'Bloomfield Hills' && d.agent.zip === '48304' && d.provider.state === 'Michigan');
  ok('...the alternate names and the renewal deadline', d.registration.alternateNames.join('|') === 'Web Whimsy|webwhimsy.com' && d.registration.renewBy === '2029-12-17' && d.registration.effectiveDate === '2026-12-17');

  // malformed input keeps the registered values
  const bad = dmcaFrom({ agent: { email: 'not an email', phone: '' }, registration: { renewBy: '2029-02-31x', status: 'forever', directoryUrl: 'https://evil.example/dmca' } });
  ok('a bad email, date, status or directory address keeps the registered one', bad.agent.email === DMCA_DEFAULTS.agent.email && bad.agent.phone === DMCA_DEFAULTS.agent.phone && bad.registration.renewBy === '2029-12-17' && bad.registration.status === 'active' && bad.registration.directoryUrl.startsWith('https://dmca.copyright.gov/'), bad);

  // what the public sees
  const pub = JSON.stringify(publicDmca({ ...d, notes: 'private note', updatedBy: 'uid-1' }));
  ok('the public part has the agent, the provider, the number and the directory', pub.includes('copyright@webwhimsy.com') && pub.includes('DMCA-1090084') && pub.includes('dmca.copyright.gov') && pub.includes('WEB WHIMSY LLC'));
  ok('...and not the notes, who changed it, the renewal deadline or when it was checked', !pub.includes('private note') && !pub.includes('uid-1') && !pub.includes('2029-12-17') && !pub.includes('verifiedOn'));

  // renewal and checking
  ok('years away: fine', dmcaHealth(d, at('2027-06-01')).renewal.level === 'ok' && dmcaHealth(d, at('2027-06-01')).active);
  ok('within 180 days: soon', dmcaHealth(d, at('2029-08-01')).renewal.level === 'soon');
  ok('within 30 days: urgent', dmcaHealth(d, at('2029-12-01')).renewal.level === 'urgent');
  ok('after the deadline: overdue, and not counted as active', dmcaHealth(d, at('2029-12-20')).renewal.level === 'overdue' && !dmcaHealth(d, at('2029-12-20')).active);
  ok('the directory is due a look a year after it was checked', !dmcaHealth(d, at('2027-06-01')).verification.stale && dmcaHealth(d, at('2028-01-01')).verification.stale);
  // (days are counted where the business is: US Eastern, as the copyright deadlines; 05:00 UTC is midnight there in December)
  ok('the deadline day itself is not past, from its first to its last minute there', dmcaHealth(d, Date.parse('2029-12-17T05:01:00Z')).renewal.days === 0 && dmcaHealth(d, Date.parse('2029-12-18T04:59:00Z')).renewal.level !== 'overdue' && dmcaHealth(d, Date.parse('2029-12-18T05:01:00Z')).renewal.level === 'overdue', [dmcaHealth(d, Date.parse('2029-12-17T05:01:00Z')).renewal, dmcaHealth(d, Date.parse('2029-12-18T05:01:00Z')).renewal]);
  ok('late in the evening there is still that day (not tomorrow in UTC)', today(Date.parse('2026-12-18T02:00:00Z')) === '2026-12-17');
  ok('a date that does not exist (Feb 30) keeps the one there was', dmcaFrom({ registration: { renewBy: '2030-02-30' } }).registration.renewBy === '2029-12-17');
  ok('a registration recorded as expired is never active', !dmcaHealth({ ...d, registration: { ...d.registration, status: 'expired' } }, at('2027-01-01')).active);

  // one source: the contact record and the inbox use it
  const db = testDb();
  await db.put('config', { id: 'admins', emails: ['mod@example.com'] });
  await db.put('config', { id: 'contact', copyright: 'abuse@webwhimsy.com', safety: 'abuse@webwhimsy.com' });
  const c = await contact(db);
  ok('the copyright address comes from the registration, whatever else is set', c.copyright === 'copyright@webwhimsy.com' && c.safety === 'abuse@webwhimsy.com', c);
  ok('...with the agent’s details', c.agent.includes('Copyright Compliance') && c.agent.includes('+1 (313) 451-4982') && c.agent.includes('Bloomfield Hills'));
  ok('mail to the copyright address is sorted as copyright', mailboxesFrom(c).get('copyright@webwhimsy.com') === 'copyright');

  // saving: admins only, kept, audited
  const mod = await accounts.createUser(db, { email: 'mod@example.com' });
  const someone = await accounts.createUser(db, { email: 'someone@example.com' });
  let refused = false;
  try {
    await saveDmca(db, someone.id, { agent: { phone: '000' } });
  } catch {
    refused = true;
  }
  ok('only admins can change it', refused && (await dmca(db)).agent.phone === '+1 (313) 451-4982');
  await saveDmca(db, mod.id, { registration: { renewBy: '2032-12-17', verifiedOn: '2029-12-10' }, agent: { phone: '+1 (313) 000-0000' } }, at('2029-12-10'));
  const saved = await dmca(db);
  ok('a renewal changes the deadline, and the rest is kept', saved.registration.renewBy === '2032-12-17' && saved.registration.number === 'DMCA-1090084' && saved.agent.phone === '+1 (313) 000-0000' && saved.updatedBy === mod.id, saved);
  const trail = await db.find('adminActions', ['targetId', '==', 'dmca']);
  ok('the change is in the audit trail, with what changed', trail.length === 1 && trail[0].adminId === mod.id && trail[0].reason.includes('registration.renewBy') && trail[0].after.includes('2032-12-17'), trail);
  ok('the contact record follows at once', (await contact(db)).agent.includes('+1 (313) 000-0000'));

  // reminders on the to-do list
  await saveDmca(db, mod.id, { registration: { renewBy: '2030-01-30', verifiedOn: '2029-12-10' } }, at('2029-12-10'));
  await dmcaReminders(db, at('2029-12-20'));
  await dmcaReminders(db, at('2029-12-21'));
  let tasks = (await db.find('tasks', null)).filter((t) => t.source.id.startsWith('dmca-renew-'));
  ok('41 days before: one reminder, at the 90 day step, not repeated', tasks.length === 1 && tasks[0].kind === 'at-90' && tasks[0].priority === 'normal', tasks.map((t) => [t.kind, t.priority]));
  await dmcaReminders(db, at('2030-01-05'));
  tasks = (await db.find('tasks', null)).filter((t) => t.source.id.startsWith('dmca-renew-'));
  ok('25 days before: an urgent one', tasks.some((t) => t.kind === 'at-30' && t.priority === 'urgent'), tasks.map((t) => t.kind));
  await dmcaReminders(db, at('2030-02-02'));
  tasks = (await db.find('tasks', null)).filter((t) => t.source.id.startsWith('dmca-renew-'));
  ok('after the deadline: a reminder of its own that it expired', tasks.some((t) => t.kind === 'expired' && /expired/.test(t.title)), tasks.map((t) => [t.kind, t.title]));
  await dmcaReminders(db, at('2031-01-01'));
  ok('a year after the directory was checked: a reminder to look again', (await db.find('tasks', null)).some((t) => t.source.id === 'dmca-verify-2029-12-10'));
  await saveDmca(db, mod.id, { registration: { status: 'inactive' } }, at('2031-01-02'));
  await dmcaReminders(db, at('2031-01-02'));
  ok('recorded as not active: an urgent task at once', (await db.find('tasks', null)).some((t) => t.source.id.startsWith('dmca-status-') && t.priority === 'urgent'));

  // a renewal settles the reminders it answers
  await saveDmca(db, mod.id, { registration: { renewBy: '2034-12-17', verifiedOn: '2031-01-03', status: 'active' } }, at('2031-01-03'));
  const stillOpen = (await db.find('tasks', null)).filter((t) => t.source.id.startsWith('dmca-') && t.status === 'open');
  ok('renewed, checked and active again: its open reminders are settled', stillOpen.length === 0, stillOpen.map((t) => t.source.id));

  if (fails) process.exit(1);
})();
