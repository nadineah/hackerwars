// Copyright (DMCA) cases: notice -> takedown -> counter-notice -> restoration in the business-day window, with the
// owner's email tasks (sent from Zoho) and every hold respected. Synthetic people and themes only.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-test-'));

import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as themes from '../web/src/lib/repo/themes';
import { publishViaReview } from './support/review';
import * as moderation from '../web/src/lib/repo/moderation';
import * as copyright from '../web/src/lib/repo/copyright';
import { listTasks, taskId } from '../web/src/lib/repo/tasks';
import { tellOfNotices } from '../web/src/lib/safety/worker';
import { restorationWindow } from '../web/src/lib/business-days';
import { processImage, storeMedia } from '../web/src/lib/media';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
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
  const db = testDb();
  await db.put('config', { id: 'admins', emails: ['mod@example.com'] });
  await db.put('config', { id: 'moderation', moderation: { perDay: 500, outstanding: 100 } });
  const maker = await accounts.createUser(db, { email: 'maker@example.com' });
  const mod = await accounts.createUser(db, { email: 'mod@example.com' });
  const stranger = await accounts.createUser(db, { email: 'someone@example.com' });
  const png = async () => sharp({ create: { width: 800, height: 500, channels: 3, background: '#fff' } }).png().toBuffer();
  const pub = async (title: string, css = 'body{color:#222}') => {
    const t = await themes.createDraft(db, maker.id, { title, description: 'A test theme.', hostname: 'en.wikipedia.org', tags: ['test'], appearance: 'light', compatNotes: '' }, { css, pathScope: { mode: 'all' }, changeNotes: '' });
    await themes.addPreview(db, maker.id, t.id, (await storeMedia(db, maker.id, await processImage(await png(), 'preview'))).id, 'after', '');
    return publishViaReview(db, maker.id, t.id, { permissionConfirmed: true });
  };
  const visible = async (slug: string) => (await themes.getPublishedThemeBySlug(db, slug)) !== null;
  const notice = { work: 'My illustration, used as the header', name: 'Ada Painter', email: 'ada@example.com', contact: '555 010 0100', signature: 'Ada Painter', goodFaith: true, perjury: true };
  const counterIn = { name: 'Max Maker', address: '2 Example Road, Springfield', phone: '555 0100', email: 'maker@example.com', material: 'The theme “Header Art”, at its page on Web Whimsy', signature: 'Max Maker', mistake: true, jurisdiction: true, service: true };
  const caseOf = async (themeId: string) => (await db.find('copyrightCases', ['themeId', '==', themeId]))[0];
  const task = async (c: { id: string }, kind: string) => db.get('tasks', taskId({ kind: 'copyright', id: c.id }, kind));

  // --- a notice through the form opens a case, hides the theme provisionally, and asks the owner to look
  const t1 = await pub('Header Art');
  await throwsStatus('a notice without a phone number is refused', 400, () => moderation.reportCopyright(db, stranger.id, t1.id, { ...notice, contact: '' }));
  await throwsStatus('...or with something that is not one', 400, () => moderation.reportCopyright(db, stranger.id, t1.id, { ...notice, contact: 'call me' }));
  await throwsStatus('a notice without a phone number is refused', 400, () => moderation.reportCopyright(db, stranger.id, t1.id, { ...notice, contact: '' }));
  await throwsStatus('...or with something that is not one', 400, () => moderation.reportCopyright(db, stranger.id, t1.id, { ...notice, contact: 'call me' }));
  await moderation.reportCopyright(db, stranger.id, t1.id, notice);
  let c = await caseOf(t1.id);
  ok('a notice opens a case', c?.status === 'notice' && c.source === 'form' && c.claim.name === 'Ada Painter' && c.ownerId === maker.id);
  ok('the theme is hidden at once (provisionally)', !(await visible(t1.slug)));
  ok('the owner has a task to check the notice', (await task(c, 'review-notice'))?.status === 'open');
  await throwsStatus('only moderators handle cases', 403, () => copyright.confirmTakedown(db, stranger.id, c.id, 'https://x.example'));

  // --- confirmed: takedown stands, the maker is to be told (from Zoho), the report is answered
  await copyright.confirmTakedown(db, mod.id, c.id, 'https://x.example');
  c = await caseOf(t1.id);
  const tell = await task(c, 'tell-maker');
  ok('takedown confirmed', c.status === 'taken_down' && c.takenDownAt !== null);
  ok('a task holds the email to the maker, to their address', tell?.status === 'open' && tell.to === 'maker@example.com' && tell.text.includes('counter-notice') && tell.text.includes('Header Art'), tell);
  ok('the email is not marked sent until the owner says so', tell?.doneAt === null);
  ok('the notice\'s report is answered (not handled twice)', (await db.find('reports', ['themeId', '==', t1.id]))[0].status === 'actioned');
  ok('the review task is closed', (await task(c, 'review-notice'))?.status === 'dismissed');
  await throwsStatus('a takedown is not confirmed twice', 409, () => copyright.confirmTakedown(db, mod.id, c.id, 'https://x.example'));

  // --- counter-notice: complete or not, by the maker only
  for (const [missing, over] of Object.entries({ name: { name: '' }, address: { address: 'x' }, phone: { phone: '12' }, statement: { mistake: false }, jurisdiction: { jurisdiction: false }, service: { service: false }, signature: { signature: 'Someone' } }))
    await throwsStatus(`a counter-notice without ${missing} is not one`, 400, () => copyright.submitCounter(db, maker.id, c.id, { ...counterIn, ...over }));
  await throwsStatus('nobody else can send one for the theme', 404, () => copyright.submitCounter(db, stranger.id, c.id, counterIn));
  const received = Date.UTC(2026, 11, 14, 15); // Monday 14 Dec 2026, 10:00 New York
  await copyright.submitCounter(db, maker.id, c.id, counterIn, received);
  c = await caseOf(t1.id);
  ok('a counter-notice is recorded with when it was received', c.status === 'counter_received' && c.counter?.receivedAt === received);
  ok('...and the owner is asked to check it, urgently', (await task(c, 'check-counter-1'))?.priority === 'urgent');

  // --- accepted three days later: the window still runs from receipt
  const accepted = received + 3 * 86_400_000;
  await copyright.acceptCounter(db, mod.id, c.id, accepted);
  c = await caseOf(t1.id);
  const w = restorationWindow(received);
  ok('the window runs from receipt, not from when it was checked', c.restoreEarliest === w.earliest && c.restoreLatest === w.latest && c.counterValidAt === accepted, [c.restoreEarliest, w.earliest]);
  ok('the earliest day is after the 10th business day (Wed 30 Dec 2026, New York)', new Date(c.restoreEarliest!).toISOString() === '2026-12-30T05:00:00.000Z', new Date(c.restoreEarliest!).toISOString());
  const fwd = await task(c, 'forward-counter');
  ok('a task holds the counter-notice to send on to the claimant, with the dates', fwd?.to === 'ada@example.com' && fwd.priority === 'urgent' && fwd.text.includes('Max Maker') && fwd.text.includes('2 Example Road') && fwd.text.includes('512(g)'), fwd);

  // --- the worker: not before the window; not if never sent on; then back
  ok('nothing happens before the window', (await copyright.restoreDue(db, 'https://x.example', c.restoreEarliest! - 1)).restored.length === 0 && !(await visible(t1.slug)));
  await copyright.markSent(db, mod.id, fwd!.id, 'sent from Zoho', accepted + 3600_000);
  c = await caseOf(t1.id);
  ok('marking the email sent records that the counter-notice went on', c.forwardedAt === accepted + 3600_000 && (await db.get('tasks', fwd!.id))?.status === 'done');
  const done = await copyright.restoreDue(db, 'https://x.example', c.restoreEarliest! + 2000);
  c = await caseOf(t1.id);
  ok('then it is put back', done.restored.includes(c.id) && c.status === 'restored' && (await visible(t1.slug)), done);
  ok('...and both are to be told (from Zoho)', (await task(c, 'tell-restored-maker'))?.status === 'open' && (await task(c, 'tell-restored-claimant'))?.to === 'ada@example.com');
  ok('running the worker again changes nothing', (await copyright.restoreDue(db, 'https://x.example', c.restoreEarliest! + 5000)).restored.length === 0);

  // --- a court notice stops it
  const t2 = await pub('Second Header');
  await moderation.reportCopyright(db, stranger.id, t2.id, notice);
  let c2 = await caseOf(t2.id);
  await copyright.confirmTakedown(db, mod.id, c2.id, 'https://x.example');
  await throwsStatus('a court case cannot be withdrawn into a restoration before it exists', 409, () => copyright.decide(db, mod.id, c2.id, 'restore', 'too early'));
  await copyright.submitCounter(db, maker.id, c2.id, counterIn, received);
  await copyright.acceptCounter(db, mod.id, c2.id, received + 1000);
  await copyright.markSent(db, mod.id, (await task(c2, 'forward-counter'))!.id, '', received + 2000);
  await copyright.courtNotice(db, mod.id, c2.id, 'claimant filed suit');
  c2 = await caseOf(t2.id);
  ok('a court notice holds the theme and asks for legal review', c2.status === 'court_hold' && (await task(c2, 'legal-review'))?.priority === 'urgent');
  ok('...and the worker does not put it back', (await copyright.restoreDue(db, 'https://x.example', Date.UTC(2027, 1, 1))).restored.length === 0 && !(await visible(t2.slug)));
  await throwsStatus('a withdrawal cannot lift a court hold', 409, () => copyright.withdraw(db, mod.id, c2.id));
  await throwsStatus('a decision needs its reason', 400, () => copyright.decide(db, mod.id, c2.id, 'keep_down', ''));
  ok('counsel\'s decision ends the court hold, recorded', (await copyright.decide(db, mod.id, c2.id, 'keep_down', 'counsel: keep down while the suit runs')) === 'kept' && (await caseOf(t2.id)).status === 'kept_down' && !(await visible(t2.slug)));
  await db.put('reports', { id: 'r-t2', themeId: t2.id, reporterId: stranger.id, reason: 'broken', detail: '', status: 'open', createdAt: received, resolvedBy: null, resolvedAt: null, resolutionNote: null, hid: true });
  await moderation.resolveReport(db, mod.id, 'r-t2', 'dismiss', 'fine');
  ok('a theme kept down stays down when another report is dismissed', !(await visible(t2.slug)));

  // --- another hold is never lifted by a copyright restoration
  const t3 = await pub('Third Header');
  await moderation.reportCopyright(db, stranger.id, t3.id, notice);
  let c3 = await caseOf(t3.id);
  await copyright.confirmTakedown(db, mod.id, c3.id, 'https://x.example');
  await copyright.submitCounter(db, maker.id, c3.id, counterIn, received);
  await copyright.acceptCounter(db, mod.id, c3.id, received + 1000);
  await copyright.markSent(db, mod.id, (await task(c3, 'forward-counter'))!.id, '', received + 2000);
  const held = (await db.get('themes', t3.id))!;
  await db.put('themes', { ...held, heldBy: 'incident-test' });
  const blocked = await copyright.restoreDue(db, 'https://x.example', (await caseOf(t3.id)).restoreEarliest! + 1000);
  c3 = await caseOf(t3.id);
  ok('a child safety hold keeps it hidden: the case settles (no longer holds it), the theme stays down', blocked.held.includes(c3.id) && c3.status === 'settled' && !(await visible(t3.slug)) && (await task(c3, 'still-held'))?.status === 'open', blocked);

  // --- dismissed or withdrawn notices
  const t4 = await pub('Fourth Header');
  await moderation.reportCopyright(db, stranger.id, t4.id, notice);
  const c4 = await caseOf(t4.id);
  ok('an incomplete notice can be followed up', (await copyright.askClaimant(db, mod.id, c4.id), (await task(c4, 'ask-claimant'))?.to === 'ada@example.com'));
  ok('a dismissed notice puts the theme back when nothing else holds it', (await copyright.dismissNotice(db, mod.id, c4.id, 'not about this theme')) === 'restored' && (await visible(t4.slug)));
  const t5 = await pub('Fifth Header');
  await moderation.reportCopyright(db, stranger.id, t5.id, notice);
  const c5 = await caseOf(t5.id);
  // --- repeat infringement: a review, never an automatic closure, and only while enough takedowns still count
  const reviews = async () => (await listTasks(db, mod.id)).open.filter((x) => x.source.id === `repeat-${maker.id}`);
  ok('a theme put back after a counter-notice no longer counts: the review it caused is closed', (await reviews()).length === 0 && (await db.get('tasks', taskId({ kind: 'system', id: `repeat-${maker.id}` }, 'review-2')))?.status === 'dismissed');
  await copyright.confirmTakedown(db, mod.id, c5.id, 'https://x.example');
  const repeat = await reviews();
  ok('a maker taken down repeatedly gives the owner a review task again (no automatic closure)', repeat.length === 1 && repeat[0].kind === 'review-2' && repeat[0].priority === 'urgent' && (await accounts.getUserById(db, maker.id)) !== null, repeat);
  ok('a withdrawn notice puts the theme back', (await copyright.withdraw(db, mod.id, c5.id)) === 'restored' && (await visible(t5.slug)) && (await caseOf(t5.id)).status === 'withdrawn');
  ok('...and the review it caused is closed: only one of their themes still counts', (await reviews()).length === 0);

  // --- a notice by email
  const t6 = await pub('Sixth Header');
  const emailIn = { work: 'my logo', name: 'Bea Brand', email: 'bea@example.com', contact: '+1 555 010 0199', location: 'the header image', goodFaith: true, perjury: false, signature: 'Bea Brand', reference: 'Zoho: "DMCA notice", 10 Dec' };
  await throwsStatus('a notice by email needs where the original is', 400, () => copyright.openFromEmail(db, mod.id, t6.id, { ...emailIn, reference: '' }, Date.UTC(2026, 11, 10)));
  const viaEmail = await copyright.openFromEmail(db, mod.id, t6.id, emailIn, Date.UTC(2026, 11, 10));
  ok('a notice entered from an email opens a case and hides the theme, with when it arrived', viaEmail.source === 'email' && viaEmail.noticeAt === Date.UTC(2026, 11, 10) && !(await visible(t6.slug)));
  await throwsStatus('an email from the future is refused', 400, () => copyright.openFromEmail(db, mod.id, t6.id, emailIn, Date.now() + 86_400_000));
  ok('what an emailed notice lacks is shown', copyright.missingFromNotice(viaEmail).join() === 'the accuracy and authority statement, under penalty of perjury');
  ok('...and a phone number is one of the things it needs', copyright.missingFromNotice({ ...viaEmail, claim: { ...viaEmail.claim, contact: 'no number given' } }).includes('a phone number'));
  await throwsStatus('...and it cannot be confirmed until it has it', 409, () => copyright.confirmTakedown(db, mod.id, viaEmail.id, 'https://x.example'));
  await copyright.askClaimant(db, mod.id, viaEmail.id);
  const completed = await copyright.updateNotice(db, mod.id, viaEmail.id, { work: '', name: '', email: '', contact: '', location: '', goodFaith: false, perjury: true, signature: '', reference: 'Zoho: "Re: DMCA notice", 12 Dec' });
  ok('the claimant\'s reply completes it (nothing else lost), and the ask is closed', completed.status === 'notice' && copyright.missingFromNotice(completed).length === 0 && completed.noticeChecks?.goodFaith === true && completed.noticeChecks.reference.includes('12 Dec') && (await task(viaEmail, 'ask-claimant'))?.status === 'dismissed');
  await copyright.confirmTakedown(db, mod.id, viaEmail.id, 'https://x.example');
  ok('...and it can then be confirmed', (await caseOf(t6.id)).status === 'taken_down');

  // --- a counter-notice returned as incomplete, then a corrected one; an emailed one cannot predate the takedown
  const t7 = await pub('Seventh Header');
  await moderation.reportCopyright(db, stranger.id, t7.id, notice);
  let c7 = await caseOf(t7.id);
  await copyright.confirmTakedown(db, mod.id, c7.id, 'https://x.example', received - 86_400_000);
  await throwsStatus('an emailed counter-notice from before the takedown is refused', 400, () => copyright.counterFromEmail(db, mod.id, c7.id, counterIn, received - 2 * 86_400_000, received));
  await copyright.submitCounter(db, maker.id, c7.id, counterIn, received);
  await throwsStatus('returning one needs what is missing', 400, () => copyright.returnCounter(db, mod.id, c7.id, ''));
  await copyright.returnCounter(db, mod.id, c7.id, 'Say which theme was removed.', received + 1000);
  c7 = await caseOf(t7.id);
  ok('a returned counter-notice goes back to the maker, who is told why', c7.status === 'taken_down' && c7.counter === null && (await task(c7, 'ask-maker-1'))?.text.includes('Say which theme') === true);
  const later = received + 86_400_000;
  await copyright.submitCounter(db, maker.id, c7.id, counterIn, later);
  c7 = await caseOf(t7.id);
  ok('a corrected one is checked again, its window from its own receipt', c7.status === 'counter_received' && c7.counter?.receivedAt === later && (await task(c7, 'check-counter-2'))?.status === 'open');

  // --- the worker never restores late: forwarded late, or the window passed
  await copyright.acceptCounter(db, mod.id, c7.id, later + 1000);
  c7 = await caseOf(t7.id);
  await copyright.markSent(db, mod.id, (await task(c7, 'forward-counter'))!.id, '', c7.restoreEarliest! + 500);
  const lateFwd = await copyright.restoreDue(db, 'https://x.example', c7.restoreEarliest! + 1000);
  ok('sent on after the window opened: not put back automatically, a person decides', lateFwd.waiting.includes(c7.id) && !(await visible(t7.slug)) && (await task(c7, 'manual-restore'))?.priority === 'urgent' && (await caseOf(t7.id)).status === 'decision', lateFwd);
  ok('...and it leaves the worker\'s queue', (await copyright.restoreDue(db, 'https://x.example', c7.restoreEarliest! + 9000)).waiting.length === 0);
  await copyright.withdraw(db, mod.id, c7.id, c7.restoreEarliest! + 10_000);
  ok('a withdrawal then puts it back, and closes the open decision task', (await visible(t7.slug)) && (await task(c7, 'manual-restore'))?.status === 'dismissed');
  const t8 = await pub('Eighth Header');
  await moderation.reportCopyright(db, stranger.id, t8.id, notice);
  let c8 = await caseOf(t8.id);
  await copyright.confirmTakedown(db, mod.id, c8.id, 'https://x.example', received - 1000);
  await copyright.submitCounter(db, maker.id, c8.id, counterIn, received);
  await copyright.acceptCounter(db, mod.id, c8.id, received + 1000);
  await copyright.markSent(db, mod.id, (await task(await caseOf(t8.id), 'forward-counter'))!.id, '', received + 2000);
  c8 = await caseOf(t8.id);
  const missed = await copyright.restoreDue(db, 'https://x.example', c8.restoreLatest! + 1);
  ok('after the window has passed: not put back automatically', missed.waiting.includes(c8.id) && !(await visible(t8.slug)), missed);
  ok('a person can then decide to put it back, recorded', (await copyright.decide(db, mod.id, c8.id, 'restore', 'counsel: put back late', c8.restoreLatest! + 5000)) === 'restored' && (await visible(t8.slug)));
  ok('...and the maker and the claimant are both to be told it is back', !!(await task(c8, 'tell-restored-maker')) && !!(await task(c8, 'tell-restored-claimant')));

  // --- other paths never lift a copyright hold; a cleared version is hidden again by a new notice
  ok('a theme put back is cleared (this version)', (await db.get('themes', t8.id))?.clearedVersionId === (await db.get('themes', t8.id))?.currentVersionId);
  await moderation.reportCopyright(db, stranger.id, t8.id, notice);
  ok('a new notice hides even a cleared version', !(await visible(t8.slug)));
  const other = { id: 'unrelated-report', themeId: t8.id, reporterId: stranger.id, reason: 'broken', detail: 'unrelated', status: 'open' as const, createdAt: received, resolvedBy: null, resolvedAt: null, resolutionNote: null };
  await db.put('reports', other);
  await moderation.resolveReport(db, mod.id, other.id, 'dismiss', 'not spam');
  ok('dismissing an unrelated report does not put back a theme held by a copyright case', !(await visible(t8.slug)) && (await db.find('copyrightCases', ['themeId', '==', t8.id])).some((x) => x.status === 'notice'));
  const cr = (await db.find('reports', ['themeId', '==', t8.id])).find((r) => r.claim && r.status === 'open')!;
  await throwsStatus('a copyright notice is not resolved as a plain report', 409, () => moderation.resolveReport(db, mod.id, cr.id, 'dismiss', 'x'));

  // --- two notices on one theme: each answered by its own case; both must clear
  const t9 = await pub('Ninth Header');
  await moderation.reportCopyright(db, stranger.id, t9.id, notice);
  await moderation.reportCopyright(db, stranger.id, t9.id, { ...notice, name: 'Cy Second', signature: 'Cy Second', email: 'cy@example.com' });
  const [n1, n2] = await db.find('copyrightCases', ['themeId', '==', t9.id]);
  for (const x of [n1, n2]) await copyright.confirmTakedown(db, mod.id, x.id, 'https://x.example', received - 1000);
  ok('the maker sees each case separately', (await copyright.casesForMaker(db, maker.id, t9.id)).length === 2);
  ok('...and no claimant details', !JSON.stringify(await copyright.casesForMaker(db, maker.id, t9.id)).includes('example.com'));
  await copyright.submitCounter(db, maker.id, n1.id, counterIn, received);
  ok('a counter-notice answers only the case it was sent to', (await db.get('copyrightCases', n1.id))?.status === 'counter_received' && (await db.get('copyrightCases', n2.id))?.status === 'taken_down');
  await copyright.acceptCounter(db, mod.id, n1.id, received + 1000);
  await copyright.markSent(db, mod.id, taskId({ kind: 'copyright', id: n1.id }, 'forward-counter'), '', received + 2000);
  const one = await copyright.restoreDue(db, 'https://x.example', (await db.get('copyrightCases', n1.id))!.restoreEarliest! + 1000);
  ok('one case cleared, the other not: it stays hidden', one.held.includes(n1.id) && !(await visible(t9.slug)), one);
  await copyright.submitCounter(db, maker.id, n2.id, counterIn, received);
  await copyright.acceptCounter(db, mod.id, n2.id, received + 3000);
  await copyright.markSent(db, mod.id, taskId({ kind: 'copyright', id: n2.id }, 'forward-counter'), '', received + 4000);
  const both = await copyright.restoreDue(db, 'https://x.example', (await db.get('copyrightCases', n1.id))!.restoreEarliest! + 2000);
  ok('the second case clears too: it is put back (the settled one does not block it)', both.restored.includes(n2.id) && (await db.get('copyrightCases', n1.id))?.status === 'settled' && (await visible(t9.slug)), both);

  // --- never sent on by the time the window opens: a person decides
  const t11 = await pub('Eleventh Header');
  await moderation.reportCopyright(db, stranger.id, t11.id, notice);
  let c11 = await caseOf(t11.id);
  await copyright.confirmTakedown(db, mod.id, c11.id, 'https://x.example', received - 1000);
  await copyright.submitCounter(db, maker.id, c11.id, counterIn, received);
  await copyright.acceptCounter(db, mod.id, c11.id, received + 1000);
  c11 = await caseOf(t11.id);
  const never = await copyright.restoreDue(db, 'https://x.example', c11.restoreEarliest! + 1000);
  ok('in the window, but never sent on: not put back, and an urgent task says why', never.waiting.includes(c11.id) && !(await visible(t11.slug)) && (await task(c11, 'manual-restore'))?.priority === 'urgent' && (await caseOf(t11.id)).status === 'decision', never);

  // --- a report that never hid the theme does not hold it; an unpublishing that was not a hiding does
  const t10 = await pub('Tenth Header');
  await db.put('reports', { id: 'r-t10', themeId: t10.id, reporterId: stranger.id, reason: 'broken', detail: '', status: 'open', createdAt: received, resolvedBy: null, resolvedAt: null, resolutionNote: null, hid: false });
  await moderation.reportCopyright(db, stranger.id, t10.id, notice);
  ok('a dismissed notice is put back despite a report that never hid it', (await copyright.dismissNotice(db, mod.id, (await caseOf(t10.id)).id, 'not theirs')) === 'restored' && (await visible(t10.slug)));
  await moderation.reportCopyright(db, stranger.id, t10.id, notice);
  await moderation.moderatorUnpublish(db, mod.id, t10.id, 'unrelated decision');
  const c10 = (await db.find('copyrightCases', ['themeId', '==', t10.id])).find((x) => x.status === 'notice')!;
  ok('a moderator\'s own unpublishing is not undone by a copyright step, nor called restored', (await copyright.dismissNotice(db, mod.id, c10.id, 'not theirs')) === 'held' && !(await visible(t10.slug)));

  // --- every notice reaches the admins by email, however fast it was handled; letters sent are in the audit trail
  const fast = await pub('Fast Case', 'body{color:#135}');
  await moderation.reportCopyright(db, stranger.id, fast.id, notice);
  const c9 = await caseOf(fast.id);
  await copyright.confirmTakedown(db, mod.id, c9.id, 'https://x.example');
  const mailed: string[] = [];
  await tellOfNotices(db, { mail: async (subject, text) => void mailed.push(`${subject}
${text}`), warn: () => undefined, siteUrl: 'https://x.example' });
  ok('a notice taken down within the minute is still emailed, saying it was handled', mailed.some((m) => m.includes('Copyright notice about Fast Case') && m.includes('already handled')), mailed);
  const letter = (await db.find('tasks', null)).find((x) => x.source.id === c9.id && x.kind === 'tell-maker');
  await copyright.markSent(db, mod.id, letter!.id, 'sent from Zoho');
  ok('marking a letter sent puts it in the audit trail', (await db.find('modLog', ['themeId', '==', fast.id])).some((l) => l.action === 'copyright letter sent (tell-maker)' && l.note.includes('maker@example.com')), (await db.find('modLog', ['themeId', '==', fast.id])).map((l) => l.action + ' | ' + l.note));

  // --- the task list
  const list = await listTasks(db, mod.id, Date.UTC(2027, 5, 1));
  ok('open tasks come urgent first, and late ones are counted', list.open.length > 0 && list.open[0].priority === 'urgent' && list.overdue.length > 0);
  await throwsStatus('only moderators see tasks', 403, () => listTasks(db, maker.id));

  if (fails) {
    console.log(`\n${fails} failed`);
    process.exit(1);
  }
  console.log('\nall passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
