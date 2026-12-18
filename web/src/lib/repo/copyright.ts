import { newId, type Db, type Reads, type Tx } from '../db';
import { restorationWindow } from '../business-days';
import { ADMIN_ZONE, when } from '../admin-time';
import type { CopyrightCase, CopyrightClaim, CounterNotice, Theme } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { requireModerator, requireUser } from './accounts';
import { holdsOn } from './holds';
import { log } from './moderation';
import { addTask, dropTask, finishTask, TARGET, taskId } from './tasks';
import { hideForCopyright, restoreAfterReview } from './themes';
import { notify } from '../review/records';

/**
 * Copyright (DMCA) cases, from a notice to its end, with as little for the owner to do as the law allows:
 *   notice (form or email) -> the theme is hidden at once, as a provisional step -> the owner checks the notice is
 *   complete enough (not whether it is right) -> takedown, and the maker is told (an email the owner sends from Zoho)
 *   -> a counter-notice -> found complete -> sent on to the claimant (from Zoho) -> put back between the 10th and 14th
 *   business day after it arrived (business-days.ts), by the worker, unless the claimant says they went to court.
 * A notice is an allegation, never a finding. Every restoration goes through holds.ts: nothing is put back while a
 * child safety hold, another report or another copyright case still holds the theme. The worker restores only inside the
 * window and only when the counter-notice was sent on in time; anything else waits for a person (and counsel).
 * Emails are written here as texts to send from Zoho, and marked sent only when the owner says so (repo/tasks.ts).
 */

/** Distinct themes of one maker taken down after notices, from which the owner reviews their account (a policy to be approved). */
export const REPEAT_REVIEW_AT = 2;

const caseSource = (c: CopyrightCase) => ({ kind: 'copyright' as const, id: c.id });
/** Cases that need nothing more (kept_down is not one: it can be revisited, and it holds the theme). */
const FINISHED: CopyrightCase['status'][] = ['restored', 'settled', 'withdrawn', 'dismissed'];
const checkTask = (c: CopyrightCase) => `check-counter-${(c.countersReturned ?? 0) + 1}`;

/** Closes a case's open steps (things to check or decide; emails still to send stay), so nobody acts on a case that moved on. */
async function closeSteps(t: Tx, c: CopyrightCase, now: number, note: string): Promise<void> {
  for (const k of ['review-notice', 'ask-claimant', checkTask(c), 'forward-counter', 'manual-restore', 'restore-blocked', 'legal-review']) await dropTask(t, caseSource(c), k, now, note);
}

/** A case counted towards the repeat infringer review: taken down, and not undone (withdrawn, or put back after a counter-notice). */
const countsAsTakedown = (x: CopyrightCase) => x.takenDownAt !== null && x.status !== 'restored' && x.status !== 'withdrawn' && x.status !== 'settled';

/**
 * Case c stops counting (withdrawn, or put back): a repeat infringer review that counted more of the maker's themes than
 * still count is no longer owed, and is closed. (It searches the cases: call it before the transaction writes to them.)
 */
async function recountRepeat(t: Tx, c: CopyrightCase, now: number): Promise<void> {
  const all = (await t.find('copyrightCases', ['ownerId', '==', c.ownerId])).filter((x) => x.takenDownAt !== null);
  const left = new Set(all.filter((x) => x.id !== c.id && countsAsTakedown(x)).map((x) => x.themeId)).size;
  const most = new Set([...all.map((x) => x.themeId), c.themeId]).size;
  for (let n = Math.max(left + 1, REPEAT_REVIEW_AT); n <= most; n++) {
    await dropTask(t, { kind: 'system', id: `repeat-${c.ownerId}` }, `review-${n}`, now, `No longer owed: ${left} of their themes still count as taken down.`);
  }
}

/** The notice's report (repo/moderation.ts) is answered when its case is decided, so it is not handled twice. */
async function closeReport(t: Tx, c: CopyrightCase, status: 'actioned' | 'dismissed', by: string, now: number): Promise<void> {
  if (!c.reportId) return;
  const r = await t.get('reports', c.reportId);
  // (its email to the admins still goes, if it has not yet: every copyright notice is told of, however fast it was handled)
  if (r && r.status === 'open') t.set('reports', { ...r, status, resolvedBy: by, resolvedAt: now, resolutionNote: status === 'actioned' ? 'Copyright takedown (see its case).' : 'Copyright notice not acted on (see its case).' });
}

const blank = (c: Omit<CopyrightCase, 'status' | 'takenDownAt' | 'counter' | 'counterValidAt' | 'forwardedAt' | 'restoreEarliest' | 'restoreLatest' | 'restoredAt' | 'courtNoticeAt' | 'closedNote'>): CopyrightCase => ({
  ...c, status: 'notice', takenDownAt: null, counter: null, counterValidAt: null, forwardedAt: null, restoreEarliest: null, restoreLatest: null, restoredAt: null, courtNoticeAt: null, closedNote: '',
});

/** Opens a case for a notice that came through the form (repo/moderation.ts reportCopyright, in the same transaction). */
export async function openFromForm(t: Tx, theme: Theme, reportId: string, claim: CopyrightClaim, now: number): Promise<CopyrightCase> {
  const c = blank({ id: newId(), themeId: theme.id, versionId: theme.currentVersionId, ownerId: theme.ownerId, reportId, source: 'form', claim, noticeAt: now, updatedAt: now });
  t.set('copyrightCases', c);
  await addTask(t, { source: caseSource(c), kind: 'review-notice', title: `Check a copyright notice about “${theme.title}”`, text: 'Check only that the notice is complete enough to act on (who, which work, where, the two statements, a signature), not whether the claim is right.', dueAt: now + TARGET.review }, now);
  return c;
}

export interface EmailNotice {
  work: unknown; name: unknown; email: unknown; contact: unknown;
  /** Where in the theme the work is used, as the notice says. */
  location: unknown;
  /** Whether the email has each statement the law asks for, and how it is signed. */
  goodFaith: boolean; perjury: boolean; signature: unknown;
  /** Where the original email is (its subject and date in Zoho, or a reference): it stays there. */
  reference: unknown;
}

/**
 * A notice that came by email (the owner enters it from the inbox, with what it contains). The theme is hidden at once,
 * as with the form; it can be confirmed only once the parts the law asks for are found in it (else: ask the claimant).
 */
export async function openFromEmail(db: Db, moderatorId: string, themeId: string, input: EmailNotice, receivedAt: number, now = Date.now()): Promise<CopyrightCase> {
  await requireModerator(db, moderatorId);
  const claim: CopyrightClaim = { work: cleanText(input.work, 1000), name: cleanText(input.name, 100), email: cleanText(input.email, 254), contact: cleanText(input.contact, 400) };
  const noticeChecks = { location: cleanText(input.location, 600), goodFaith: !!input.goodFaith, perjury: !!input.perjury, signature: cleanText(input.signature, 100), reference: cleanText(input.reference, 300) };
  if (!claim.work || !claim.name) throw new AppError(400, 'Write down the work and who sent the notice.');
  if (!noticeChecks.reference) throw new AppError(400, 'Say where the original email is (its subject and date in Zoho).');
  if (!Number.isFinite(receivedAt) || receivedAt > now + 60_000) throw new AppError(400, 'When was the email received?');
  return db.tx(async (t) => {
    const theme = await t.get('themes', themeId.trim());
    if (!theme) throw notFound('That theme');
    if (theme.status === 'published') hideForCopyright(t, theme, now);
    const c: CopyrightCase = { ...blank({ id: newId(), themeId: theme.id, versionId: theme.currentVersionId, ownerId: theme.ownerId, reportId: null, source: 'email', claim, noticeAt: receivedAt, updatedAt: now }), noticeChecks };
    t.set('copyrightCases', c);
    await addTask(t, { source: caseSource(c), kind: 'review-notice', title: `Check a copyright notice about “${theme.title}” (by email)`, text: 'Check only that the notice is complete enough to act on.', dueAt: now + TARGET.review }, now);
    log(t, moderatorId, 'copyright notice (email)', theme.id, `${claim.name}; original: ${noticeChecks.reference}`, now);
    return c;
  });
}

/** What the law asks a notice to contain (512(c)(3)) that is missing from it, as entered. */
/** At least seven digits: a phone number someone could call (spaces, dashes, brackets and + allowed around them). */
export const hasPhone = (text: string): boolean => (text.match(/\d/g) ?? []).length >= 7;

export function missingFromNotice(c: CopyrightCase): string[] {
  if (c.source === 'form') return []; // (the form asks for each of them)
  const k = c.noticeChecks;
  return [
    !c.claim.work && 'the work',
    !k?.location && 'where in the theme it is used',
    !c.claim.email && !c.claim.contact && 'how to reach the claimant',
    !hasPhone(c.claim.contact) && 'a phone number',
    !k?.goodFaith && 'the good-faith statement',
    !k?.perjury && 'the accuracy and authority statement, under penalty of perjury',
    !k?.signature && 'a signature',
  ].filter((x): x is string => !!x);
}

/**
 * The claimant sent what a notice was missing (or it was entered wrongly): the owner corrects what it contains, audited.
 * The check task stays open; it can then be confirmed.
 */
export async function updateNotice(db: Db, moderatorId: string, caseId: string, input: EmailNotice, now = Date.now()): Promise<CopyrightCase> {
  await requireModerator(db, moderatorId);
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'notice', 'needs_info');
    const claim: CopyrightClaim = { work: cleanText(input.work, 1000) || c.claim.work, name: cleanText(input.name, 100) || c.claim.name, email: cleanText(input.email, 254) || c.claim.email, contact: cleanText(input.contact, 400) || c.claim.contact };
    const was = c.noticeChecks;
    const noticeChecks = { location: cleanText(input.location, 600) || was?.location || '', goodFaith: !!input.goodFaith || !!was?.goodFaith, perjury: !!input.perjury || !!was?.perjury, signature: cleanText(input.signature, 100) || was?.signature || '', reference: [was?.reference, cleanText(input.reference, 300)].filter(Boolean).join('; ') };
    const next: CopyrightCase = { ...c, claim, noticeChecks, status: 'notice', updatedAt: now };
    t.set('copyrightCases', next);
    await dropTask(t, caseSource(c), 'ask-claimant', now, 'The claimant replied.');
    log(t, moderatorId, 'copyright notice completed', c.themeId, cleanText(input.reference, 300), now);
    return next;
  });
}

async function owned(t: Reads, caseId: string): Promise<CopyrightCase> {
  const c = await t.get('copyrightCases', caseId);
  if (!c) throw notFound('That case');
  return c;
}
function expect(c: CopyrightCase, ...states: CopyrightCase['status'][]): void {
  if (!states.includes(c.status)) throw new AppError(409, `That case is ${c.status.replace('_', ' ')} now.`);
}

/** Emails, written to be sent from Zoho. `site` is the website's address. */
export const letters = {
  takedown: (c: CopyrightCase, title: string, site: string) => ({
    subject: `Your theme “${title}” was taken down after a copyright notice`,
    text: [
      'Hello,',
      '',
      `We received a copyright notice about your theme “${title}”, and have taken it down from Web Whimsy.`,
      '',
      'The notice (as we received it):',
      `  From: ${c.claim.name}${c.claim.email ? ` <${c.claim.email}>` : ''}`,
      `  Received: ${when(c.noticeAt)}`,
      `  The work it says is being infringed: ${c.claim.work}`,
      ...(c.noticeChecks?.location ? [`  Where in your theme: ${c.noticeChecks.location}`] : []),
      '  It states, under penalty of perjury, that the notice is accurate and that the sender owns the work or may act for its owner, and in good faith that the use is not authorized.',
      '',
      'If you believe it was removed by mistake or misidentification, you can send a counter-notice: sign in and open the theme from your themes, or reply to this email with the details on our copyright page:',
      `${site}/copyright`,
      '',
      'A counter-notice is sent on to the person who complained, with your name and contact details, and the theme may be put back 10 to 14 business days later unless they go to court.',
      '',
      'Web Whimsy',
    ].join('\n'),
  }),
  askClaimant: (c: CopyrightCase, title: string, missing: string[]) => ({
    subject: `Your copyright notice about “${title}”`,
    text: ['Hello,', '', `Thank you for your notice about “${title}”. To act on it we need a little more:`, '', ...(missing.length ? missing.map((m) => `- ${m}`) : ['[what is missing]']), '', 'Reply to this email with it.', '', 'Web Whimsy'].join('\n'),
  }),
  askMaker: (title: string, note: string) => ({
    subject: `Your counter-notice about “${title}”`,
    text: ['Hello,', '', `Thank you for your counter-notice about “${title}”. It is missing something the law asks for, so we cannot send it on yet:`, '', note || '[what is missing]', '', 'You can send a corrected one from the theme’s page, or reply to this email.', '', 'Web Whimsy'].join('\n'),
  }),
  forwardCounter: (c: CopyrightCase, title: string, earliest: number, latest: number) => ({
    subject: `Counter-notice about “${title}”`,
    text: [
      'Hello,',
      '',
      `The maker of “${title}”, which we took down after your copyright notice, has sent the counter-notice below. Under 17 U.S.C. 512(g), we will put the theme back between ${day(earliest)} and ${day(latest)}, unless before then you tell us that you have filed an action seeking a court order to restrain them from the infringing activity.`,
      '',
      '--- Counter-notice ---',
      `Name: ${c.counter?.name ?? ''}`,
      `Address: ${c.counter?.address ?? ''}`,
      `Phone: ${c.counter?.phone ?? ''}`,
      `Email: ${c.counter?.email ?? ''}`,
      `What was removed, and where: ${c.counter?.material ?? ''}`,
      'Statement: under penalty of perjury, I have a good faith belief that the material was removed or disabled as a result of mistake or misidentification.',
      'Consent: I consent to the jurisdiction of the Federal District Court for the judicial district in which my address is located (or, if outside the United States, any judicial district in which Web Whimsy may be found), and will accept service of process from the person who provided the notice, or their agent.',
      `Signature: ${c.counter?.signature ?? ''}`,
      `Received: ${new Date(c.counter?.receivedAt ?? 0).toISOString()}`,
      '',
      'Web Whimsy',
    ].join('\n'),
  }),
  restored: (title: string) => ({
    subject: `“${title}” is back on Web Whimsy`,
    text: ['Hello,', '', `The theme “${title}” has been put back, after a counter-notice and the waiting period the law sets, as we told you.`, '', 'Web Whimsy'].join('\n'),
  }),
};
// (in letters too, dates are where the deadlines are counted: US Eastern, as on the admin pages)
const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', timeZone: ADMIN_ZONE });

/** The notice is complete enough: the takedown stands, and the maker is to be told (an email the owner sends). */
export async function confirmTakedown(db: Db, moderatorId: string, caseId: string, site: string, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'notice', 'needs_info');
    const missing = missingFromNotice(c);
    if (missing.length) throw new AppError(409, `The notice is missing ${missing.join(', ')}: ask the claimant first.`);
    const theme = await t.get('themes', c.themeId);
    const maker = await t.get('people', c.ownerId);
    // (searched before anything is written: a transaction searches first)
    const before = (await t.find('copyrightCases', ['ownerId', '==', c.ownerId])).filter((x) => x.id !== c.id && countsAsTakedown(x));
    if (theme?.status === 'published') hideForCopyright(t, theme, now);
    // the maker sees it in their Notification Center too (no email of its own: the letter with the notice is that)
    notify(t, { userId: c.ownerId, kind: 'removed', themeId: c.themeId, title: `“${theme?.title ?? 'Your theme'}” was taken down after a copyright notice`, text: 'We received a copyright notice about it. A copy of the notice, and how to send a counter-notice if you think it is a mistake, comes by email. You can also send a counter-notice from the theme’s edit page.' }, false, now);
    t.set('copyrightCases', { ...c, status: 'taken_down', takenDownAt: now, updatedAt: now });
    await dropTask(t, caseSource(c), 'review-notice', now, 'Takedown confirmed.');
    await dropTask(t, caseSource(c), 'ask-claimant', now, 'Takedown confirmed.');
    const l = letters.takedown(c, theme?.title ?? 'your theme', site);
    await addTask(t, { source: caseSource(c), kind: 'tell-maker', title: `Send from Zoho: tell the maker of “${theme?.title ?? c.themeId}” about the takedown`, text: `Subject: ${l.subject}\n\n${l.text}`, to: maker?.email ?? '', dueAt: now + TARGET.email }, now);
    // several of a maker's themes taken down after notices: the owner reviews their account under the policy (a notice is
    // an allegation: the review looks at the evidence; nothing is closed automatically). Distinct themes are counted.
    const themes = new Set([...before.map((x) => x.themeId), c.themeId]);
    if (themes.size >= REPEAT_REVIEW_AT) {
      const review = { source: { kind: 'system' as const, id: `repeat-${c.ownerId}` }, kind: `review-${themes.size}`, title: `Review ${maker?.username ?? 'a maker'}: ${themes.size} of their themes were taken down after copyright notices`, text: 'Under the repeat infringer policy (docs/owner-actions-dmca.md), look at the evidence in each case and decide whether their account should be closed. Notices are allegations; withdrawn notices and themes put back after a counter-notice are not counted.', priority: 'urgent' as const, dueAt: now + TARGET.review };
      // (a review closed because a notice was withdrawn is owed again now: opened again; one the owner did stays done)
      const had = await t.get('tasks', taskId(review.source, review.kind));
      if (had?.status === 'dismissed') t.set('tasks', { ...had, title: review.title, status: 'open', dueAt: review.dueAt, doneAt: null, doneBy: null, doneNote: '' });
      else await addTask(t, review, now);
    }
    await closeReport(t, c, 'actioned', moderatorId, now);
    log(t, moderatorId, 'copyright takedown', c.themeId, '', now);
  });
}

/** The notice is missing something the law asks for: the claimant is asked (an email the owner sends). The theme stays hidden. */
export async function askClaimant(db: Db, moderatorId: string, caseId: string, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'notice');
    const theme = await t.get('themes', c.themeId);
    t.set('copyrightCases', { ...c, status: 'needs_info', updatedAt: now });
    const l = letters.askClaimant(c, theme?.title ?? 'a theme', missingFromNotice(c));
    await addTask(t, { source: caseSource(c), kind: 'ask-claimant', title: `Send from Zoho: ask ${c.claim.name} for what the notice is missing`, text: `Subject: ${l.subject}\n\n${l.text}`, to: c.claim.email, dueAt: now + TARGET.email }, now);
    log(t, moderatorId, 'copyright notice incomplete', c.themeId, '', now);
  });
}

/** A counter-notice case due back now: in its window, and sent on to the claimant before the window opened. */
const dueBack = (c: CopyrightCase, now: number) => c.status === 'counter_valid' && c.forwardedAt !== null && c.restoreEarliest !== null && c.restoreLatest !== null && c.forwardedAt <= c.restoreEarliest && now >= c.restoreEarliest && now <= c.restoreLatest;

/**
 * Puts a theme back when nothing else holds it (holds.ts); else says what holds it, and it stays down. Each case is settled
 * on its own: one that no longer holds the theme never blocks another, and whoever lifts the last hold puts it back.
 */
async function putBack(t: Tx, c: CopyrightCase): Promise<{ how: 'restored' | 'held' | 'gone'; why: string[] }> {
  const theme = await t.get('themes', c.themeId);
  if (!theme) return { how: 'gone', why: [] };
  if (theme.status === 'published') return { how: 'restored', why: [] }; // (it was never hidden, or is already back)
  const why = await holdsOn(t, theme, { caseIds: [c.id] });
  if (why.length) return { how: 'held', why };
  restoreAfterReview(t, theme);
  return { how: 'restored', why: [] };
}

/** The notice was not complete enough (or not about this theme): the provisional hiding ends, unless something else holds it. */
export async function dismissNotice(db: Db, moderatorId: string, caseId: string, noteInput: unknown, now = Date.now()): Promise<'restored' | 'held' | 'gone'> {
  await requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 400);
  if (!note) throw new AppError(400, 'Say why the notice is not acted on (kept in the audit log).');
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'notice', 'needs_info');
    const { how, why } = await putBack(t, c);
    t.set('copyrightCases', { ...c, status: 'dismissed', closedNote: note, updatedAt: now });
    await closeSteps(t, c, now, 'Notice dismissed.');
    if (how === 'held') await addTask(t, { source: caseSource(c), kind: 'still-held', title: 'A dismissed copyright notice: the theme stays hidden for another reason', text: `Still held by ${why.join(', ')}. Nothing to do here unless that is resolved.`, dueAt: now + TARGET.review }, now);
    await closeReport(t, c, 'dismissed', moderatorId, now);
    log(t, moderatorId, 'copyright notice dismissed', c.themeId, note, now);
    return how;
  });
}

/** The claimant withdrew their notice. Not while a court action is recorded: that needs a legal decision (decide). */
export async function withdraw(db: Db, moderatorId: string, caseId: string, now = Date.now()): Promise<'restored' | 'held' | 'gone'> {
  await requireModerator(db, moderatorId);
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'notice', 'needs_info', 'taken_down', 'counter_received', 'counter_valid', 'decision');
    await recountRepeat(t, c, now);
    const { how, why } = await putBack(t, c);
    t.set('copyrightCases', { ...c, status: 'withdrawn', restoredAt: how === 'restored' ? now : null, updatedAt: now });
    await closeSteps(t, c, now, 'Notice withdrawn.');
    if (how === 'held') await addTask(t, { source: caseSource(c), kind: 'still-held', title: 'A withdrawn copyright notice: the theme stays hidden for another reason', text: `Still held by ${why.join(', ')}.`, dueAt: now + TARGET.review }, now);
    await closeReport(t, c, 'dismissed', moderatorId, now);
    log(t, moderatorId, 'copyright notice withdrawn', c.themeId, '', now);
    return how;
  });
}

export interface CounterInput {
  name: unknown; address: unknown; phone: unknown; email: unknown; material: unknown; signature: unknown;
  mistake: boolean; jurisdiction: boolean; service: boolean;
}

/** Checks a counter-notice has what 512(g)(3) asks for (it does not judge whether it is right). */
export function cleanCounter(input: CounterInput, receivedAt: number, source: CounterNotice['source']): CounterNotice {
  const c: CounterNotice = {
    name: cleanText(input.name, 100), address: cleanText(input.address, 400), phone: cleanText(input.phone, 40), email: cleanText(input.email, 254),
    material: cleanText(input.material, 1000), signature: cleanText(input.signature, 100), mistake: !!input.mistake, jurisdiction: !!input.jurisdiction, service: !!input.service, receivedAt, source,
  };
  if (c.name.length < 3) throw new AppError(400, 'A counter-notice needs your full name.', 'name');
  if (c.address.length < 10) throw new AppError(400, 'A counter-notice needs your address.', 'address');
  if (c.phone.replace(/\D/g, '').length < 6) throw new AppError(400, 'A counter-notice needs your phone number.', 'phone');
  if (c.material.length < 5) throw new AppError(400, 'Say what was removed and where it was.', 'material');
  if (!c.mistake || !c.jurisdiction || !c.service) throw new AppError(400, 'A counter-notice needs all three statements.');
  const same = (x: string) => x.toLowerCase().replace(/\s+/g, ' ');
  if (same(c.signature) !== same(c.name)) throw new AppError(400, 'Sign by typing your full name, the same as above.', 'signature');
  return c;
}


/** The maker's counter-notice to one case (by its id: a theme can have more than one), from the form. */
export async function submitCounter(db: Db, userId: string, caseId: string, input: CounterInput, now = Date.now()): Promise<CopyrightCase> {
  await requireUser(db, userId);
  const counter = cleanCounter(input, now, 'form');
  return db.tx(async (t) => {
    const c = await t.get('copyrightCases', caseId);
    if (!c || c.ownerId !== userId) throw notFound('That case');
    expect(c, 'taken_down');
    const theme = await t.get('themes', c.themeId);
    const next: CopyrightCase = { ...c, status: 'counter_received', counter, updatedAt: now };
    t.set('copyrightCases', next);
    await addTask(t, { source: caseSource(c), kind: checkTask(c), title: `Check a counter-notice about “${theme?.title ?? c.themeId}”`, text: 'Check only that it is complete enough (name, address, phone, what was removed, the statements, a signature). The waiting period runs from when it was received, whatever day you check it.', priority: 'urgent', dueAt: now + TARGET.urgent }, now);
    log(t, userId, 'copyright counter-notice', c.themeId, '', now);
    return next;
  });
}

/** A counter-notice that came by email (the owner enters it, with when it was received: not before the takedown). */
export async function counterFromEmail(db: Db, moderatorId: string, caseId: string, input: CounterInput, receivedAt: number, now = Date.now()): Promise<CopyrightCase> {
  await requireModerator(db, moderatorId);
  const counter = cleanCounter(input, receivedAt, 'email');
  if (!Number.isFinite(receivedAt) || receivedAt > now + 60_000) throw new AppError(400, 'When was the email received?');
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'taken_down');
    if (c.takenDownAt !== null && receivedAt < c.takenDownAt) throw new AppError(400, 'A counter-notice cannot have arrived before the takedown.');
    const next: CopyrightCase = { ...c, status: 'counter_received', counter, updatedAt: now };
    t.set('copyrightCases', next);
    await addTask(t, { source: caseSource(c), kind: checkTask(c), title: 'Check a counter-notice (received by email)', text: 'Check only that it is complete enough.', priority: 'urgent', dueAt: now + TARGET.urgent }, now);
    log(t, moderatorId, 'copyright counter-notice (email)', c.themeId, '', now);
    return next;
  });
}

/** The counter-notice is missing something: it goes back to the maker (an email from Zoho), who may send a corrected one. */
export async function returnCounter(db: Db, moderatorId: string, caseId: string, noteInput: unknown, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 400);
  if (!note) throw new AppError(400, 'Say what the counter-notice is missing (it goes to the maker).');
  await db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'counter_received');
    const theme = await t.get('themes', c.themeId);
    const maker = await t.get('people', c.ownerId);
    const returned = (c.countersReturned ?? 0) + 1;
    t.set('copyrightCases', { ...c, status: 'taken_down', counter: null, countersReturned: returned, updatedAt: now });
    await dropTask(t, caseSource(c), checkTask(c), now, 'Returned as incomplete.');
    const l = letters.askMaker(theme?.title ?? 'your theme', note);
    await addTask(t, { source: caseSource(c), kind: `ask-maker-${returned}`, title: 'Send from Zoho: tell the maker what their counter-notice is missing', text: `Subject: ${l.subject}\n\n${l.text}`, to: c.counter?.email || maker?.email || '', dueAt: now + TARGET.email }, now);
    log(t, moderatorId, 'copyright counter-notice returned', c.themeId, note, now);
  });
}

/**
 * The counter-notice is complete enough: the waiting period starts from when it was RECEIVED (not now), and the owner is
 * to send it on to the claimant at once (an email from Zoho). The worker puts the theme back in the window.
 */
export async function acceptCounter(db: Db, moderatorId: string, caseId: string, now = Date.now()): Promise<CopyrightCase> {
  await requireModerator(db, moderatorId);
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'counter_received');
    const w = restorationWindow(c.counter!.receivedAt, process.env.DMCA_TIME_ZONE || undefined);
    const theme = await t.get('themes', c.themeId);
    const next: CopyrightCase = { ...c, status: 'counter_valid', counterValidAt: now, restoreEarliest: w.earliest, restoreLatest: w.latest, updatedAt: now };
    t.set('copyrightCases', next);
    await dropTask(t, caseSource(c), checkTask(c), now, 'Counter-notice accepted.');
    const l = letters.forwardCounter(next, theme?.title ?? 'the theme', w.earliest, w.latest);
    await addTask(t, { source: caseSource(c), kind: 'forward-counter', title: `Send from Zoho now: the counter-notice to ${c.claim.name}`, text: `Subject: ${l.subject}\n\n${l.text}`, to: c.claim.email, priority: 'urgent', dueAt: now + TARGET.urgent }, now);
    log(t, moderatorId, 'copyright counter-notice accepted', c.themeId, `put back between ${new Date(w.earliest).toISOString()} and ${new Date(w.latest).toISOString()}`, now);
    return next;
  });
}

/** Marks a task done (for an email: sent from Zoho), and for the counter-notice, that it was sent on. */
export async function markSent(db: Db, moderatorId: string, taskId: string, noteInput: unknown, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    // (read before anything is written, as a transaction must)
    const before = await t.get('tasks', taskId);
    const c = before?.source.kind === 'copyright' ? await t.get('copyrightCases', before.source.id) : null;
    const task = await finishTask(t, moderatorId, taskId, noteInput, now);
    if (task.source.kind === 'copyright') {
      if (task.kind === 'forward-counter' && c && c.forwardedAt === null) t.set('copyrightCases', { ...c, forwardedAt: now, updatedAt: now });
      // every letter in a case is in the audit trail when it was sent (communications are part of the record)
      if (c) log(t, moderatorId, `copyright letter sent (${task.kind})`, c.themeId, `to ${task.to || 'the address in the task'}${task.doneNote ? `: ${task.doneNote}` : ''}`.slice(0, 400), now);
    }
  });
}

/** The claimant says they have gone to court: the theme is not put back, and the owner is to look (legal review). */
export async function courtNotice(db: Db, moderatorId: string, caseId: string, noteInput: unknown, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'counter_received', 'counter_valid', 'decision');
    t.set('copyrightCases', { ...c, status: 'court_hold', courtNoticeAt: now, closedNote: cleanText(noteInput, 400), updatedAt: now });
    await closeSteps(t, c, now, 'A court action was reported.');
    await addTask(t, { source: caseSource(c), kind: 'legal-review', title: 'A claimant says they went to court: the theme stays down', text: 'Ask counsel what to do next. The theme is not put back while this is open; record counsel\'s decision on the case.', priority: 'urgent', dueAt: now + TARGET.urgent }, now);
    log(t, moderatorId, 'copyright court notice', c.themeId, cleanText(noteInput, 400), now);
  });
}

/**
 * A decision a person makes (with counsel), recorded with its reason: end a court hold (keep the theme down for good, or
 * put it back), or put a theme back when the worker would not (the window was missed, or the counter-notice was sent on
 * late). Restoring still goes through holds.ts.
 */
export async function decide(db: Db, moderatorId: string, caseId: string, outcome: 'restore' | 'keep_down', noteInput: unknown, now = Date.now()): Promise<'restored' | 'held' | 'gone' | 'kept'> {
  await requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 400);
  if (note.length < 5) throw new AppError(400, 'Record the decision and why (kept in the audit log).');
  return db.tx(async (t) => {
    const c = await owned(t, caseId);
    expect(c, 'court_hold', 'counter_valid', 'decision', 'kept_down');
    // (read before anything is written: the letters when it comes back)
    const theme = await t.get('themes', c.themeId);
    const maker = await t.get('people', c.ownerId);
    if (outcome === 'keep_down') {
      // (it keeps holding the theme: no other path can put it back while this stands)
      t.set('copyrightCases', { ...c, status: 'kept_down', closedNote: note, updatedAt: now });
      await closeSteps(t, c, now, 'Decided: kept down.');
      log(t, moderatorId, 'copyright: kept down', c.themeId, note, now);
      return 'kept';
    }
    await recountRepeat(t, c, now);
    const { how, why } = await putBack(t, c);
    // held by something else: this case is settled, and the theme comes back when that is lifted
    t.set('copyrightCases', { ...c, status: how === 'held' ? 'settled' : 'restored', restoredAt: how === 'restored' ? now : null, closedNote: how === 'held' ? `${note} (still held by ${why.join(', ')})` : note, updatedAt: now });
    await closeSteps(t, c, now, 'Decided: put back.');
    log(t, moderatorId, 'copyright: put back by decision', c.themeId, how === 'held' ? `${note}; still held by ${why.join(', ')}` : note, now);
    // both are told it is back, as when it comes back after the waiting time (restoreDue)
    if (how === 'restored') {
      const l = letters.restored(theme?.title ?? 'the theme');
      await addTask(t, { source: caseSource(c), kind: 'tell-restored-maker', title: 'Send from Zoho: tell the maker their theme is back', text: `Subject: ${l.subject}\n\n${l.text}`, to: maker?.email ?? '', dueAt: now + TARGET.email }, now);
      await addTask(t, { source: caseSource(c), kind: 'tell-restored-claimant', title: `Send from Zoho: tell ${c.claim.name} the theme is back`, text: `Subject: ${l.subject}\n\n${l.text}`, to: c.claim.email, dueAt: now + TARGET.email }, now);
    }
    return how;
  });
}

/**
 * The worker's part: themes in their window, whose counter-notice was sent on before it opened, are put back when nothing
 * else holds them. Anything else (sent on late, the window missed, another hold) is never restored automatically: an
 * urgent task asks a person to decide. Safe to run as often as wanted; the soonest due are looked at first.
 */
export async function restoreDue(db: Db, site: string, now = Date.now()): Promise<{ restored: string[]; held: string[]; waiting: string[] }> {
  const out = { restored: [] as string[], held: [] as string[], waiting: [] as string[] };
  const cases = (await db.find('copyrightCases', ['status', '==', 'counter_valid'], { limit: 1000 }))
    .filter((c) => c.restoreEarliest !== null && now >= c.restoreEarliest)
    .sort((a, b) => a.restoreEarliest! - b.restoreEarliest!);
  for (const c0 of cases) {
    await db.tx(async (t) => {
      const c = await t.get('copyrightCases', c0.id);
      if (!c || c.status !== 'counter_valid' || c.restoreEarliest === null || c.restoreLatest === null || now < c.restoreEarliest) return;
      if (!dueBack(c, now)) {
        // sent on late, never sent on, or the window has passed: a person decides (with counsel), never the worker; the case
        // leaves the worker's queue, and keeps holding the theme meanwhile
        const why = c.forwardedAt === null ? 'The counter-notice was never sent on to the claimant' : c.forwardedAt > c.restoreEarliest ? 'The counter-notice was sent on after the waiting period had begun' : 'The window to put it back has passed';
        t.set('copyrightCases', { ...c, status: 'decision', closedNote: why, updatedAt: now });
        await addTask(t, { source: caseSource(c), kind: 'manual-restore', title: `${why}: decide what happens to the theme`, text: `${why}, so the theme will not be put back automatically. Send the counter-notice on if it was not, then with counsel decide: put it back, or keep it down (Copyright cases, Decide).`, priority: 'urgent', dueAt: now }, now);
        out.waiting.push(c.id);
        return;
      }
      await recountRepeat(t, c, now);
      const { how, why } = await putBack(t, c);
      await closeSteps(t, c, now, how === 'held' ? 'Due back; something else holds the theme.' : 'Put back.');
      if (how === 'held') {
        // this case is done (it no longer holds the theme); whoever lifts the last hold puts it back
        t.set('copyrightCases', { ...c, status: 'settled', closedNote: `Due back, but still held by ${why.join(', ')}`, updatedAt: now });
        await addTask(t, { source: caseSource(c), kind: 'still-held', title: 'A counter-notice ran its course, but something else holds the theme', text: `The copyright case is settled and no longer holds the theme. It is still held by ${why.join(', ')}; it comes back when that is lifted.`, dueAt: now + TARGET.review }, now);
        out.held.push(c.id);
        return;
      }
      t.set('copyrightCases', { ...c, status: 'restored', restoredAt: now, updatedAt: now });
      const theme = await t.get('themes', c.themeId);
      const l = letters.restored(theme?.title ?? 'the theme');
      const maker = await t.get('people', c.ownerId);
      await addTask(t, { source: caseSource(c), kind: 'tell-restored-maker', title: 'Send from Zoho: tell the maker their theme is back', text: `Subject: ${l.subject}\n\n${l.text}`, to: maker?.email ?? '', dueAt: now + TARGET.email }, now);
      await addTask(t, { source: caseSource(c), kind: 'tell-restored-claimant', title: `Send from Zoho: tell ${c.claim.name} the theme is back`, text: `Subject: ${l.subject}\n\n${l.text}`, to: c.claim.email, dueAt: now + TARGET.email }, now);
      log(t, 'system', 'copyright restored after counter-notice', c.themeId, site, now);
      out.restored.push(c.id);
    });
  }
  return out;
}

/** Cases for the moderation page, newest first, with the themes' titles and what a notice still lacks. */
export async function listCases(db: Reads, moderatorId: string | null, open = true): Promise<(CopyrightCase & { title: string; maker: string; missing: string[] })[]> {
  await requireModerator(db, moderatorId);
  const all = await db.find('copyrightCases', null, { newest: 'updatedAt', limit: 300 });
  const cases = open ? all.filter((c) => !FINISHED.includes(c.status)) : all;
  const themes = await db.many('themes', cases.map((c) => c.themeId));
  const people = await db.many('people', cases.map((c) => c.ownerId));
  return cases.map((c) => ({ ...c, title: themes.get(c.themeId)?.title ?? c.themeId, maker: people.get(c.ownerId)?.username ?? '', missing: missingFromNotice(c) }));
}

export interface MakerView {
  id: string;
  status: CopyrightCase['status'];
  work: string;
  takenDownAt: number | null;
  counterAt: number | null;
  /** Whether their counter-notice has been sent on to the claimant (the window then counts down). */
  forwarded: boolean;
  restoreEarliest: number | null;
  restoreLatest: number | null;
  countersReturned: number;
}

/** The copyright cases on a maker's own theme (each answered separately): what each is about, not the claimants' details. */
export async function casesForMaker(db: Reads, userId: string, themeId: string): Promise<MakerView[]> {
  const theme = await db.get('themes', themeId);
  if (!theme || theme.ownerId !== userId) return [];
  return (await db.find('copyrightCases', ['themeId', '==', themeId]))
    .filter((x) => !FINISHED.includes(x.status))
    .sort((a, b) => a.noticeAt - b.noticeAt)
    .map((c) => ({ id: c.id, status: c.status, work: c.claim.work, takenDownAt: c.takenDownAt, counterAt: c.counter?.receivedAt ?? null, forwarded: c.forwardedAt !== null, restoreEarliest: c.restoreEarliest, restoreLatest: c.restoreLatest, countersReturned: c.countersReturned ?? 0 }));
}
