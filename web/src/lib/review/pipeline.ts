import { newId, type Db, type Reads, type Tx } from '../db';
import { scriptReviewerFrom } from './script-review';
import { isAdmin } from '../repo/accounts';
import { getThemeForOwner, metaChanged, publishChecks, putTheme, workingMeta } from '../repo/themes';
import { fresh, hashOf, logIncident, stopAccount, takeDown } from '../safety/incidents';
import { requireSharing } from '../safety/ready';
import type { CheckResult, CheckRun, CheckType, Incident, Submission, SubmissionStatus, Theme } from '../tables';
import { AppError, notFound } from '../validation';
import { RUN, realFiles, type Deps } from './checks';
import { hashProviderFrom } from './hash';
import { moderatorFrom } from './openai';
import { manifest, packageHash } from './package';
import { CHECKS, POLICY_VERSION, TERMS_VERSION, checkName, moderationSettings, rejectionLabel } from './policy';
import { audit, notify, restrictionOf } from './records';

/**
 * Theme review, from "Submit for review" to a decision (V1: every public theme and every change to one waits for an admin):
 *   1. submitTheme: who, whether they may, limits, then the version and listing are FROZEN as a submission (nothing public)
 *   2. processSubmission: the automated checks (checks.ts), in the background (the worker, or right after submitting)
 *   3. an admin decides (admin.ts): approve and publish exactly this package, ask for changes, reject...
 * Checks inform the admin; they never publish anything.
 */

export const ACTIVE: SubmissionStatus[] = ['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR'];
const LEASE_MS = 10 * 60_000;

export const realDeps = (): Deps => ({ moderator: moderatorFrom(process.env), scripts: scriptReviewerFrom(process.env), hash: hashProviderFrom(process.env), files: realFiles, now: Date.now });

/** Throws unless this person may submit to the public library right now (their private themes are never affected). */
export async function requirePublishing(db: Reads, userId: string, now = Date.now()): Promise<void> {
  const person = await db.get('people', userId);
  await requireSharing(db, person);
  const r = await restrictionOf(db, userId, now);
  if (r) throw new AppError(403, `You can’t publish or update public themes right now${r.until ? ` (until ${new Date(r.until).toUTCString().slice(0, 16)})` : ''}. Your own themes still work as before.`);
}

/** Whether they accepted the current submission terms (asked before their first public submission, and after a change). */
export async function hasAcceptedTerms(db: Reads, userId: string): Promise<boolean> {
  return (await db.get('people', userId))?.publishingTerms?.version === TERMS_VERSION;
}
export async function acceptTerms(db: Db, userId: string, now = Date.now()): Promise<void> {
  await db.tx(async (t) => {
    const p = await t.get('people', userId);
    if (!p) throw notFound('Your account');
    t.set('people', { ...p, publishingTerms: { version: TERMS_VERSION, at: now } });
  });
}

export interface SubmitOptions {
  permissionConfirmed: boolean;
  /** Ticked "I agree" on the form this time (recorded with its version and the time). */
  acceptTerms?: boolean;
}

/** "Submit for review". Freezes exactly what would be published and queues its checks. Nothing becomes public here. */
export async function submitTheme(db: Db, userId: string, themeId: string, opts: SubmitOptions, now = Date.now()): Promise<Submission> {
  await requirePublishing(db, userId, now);
  if (opts.acceptTerms) await acceptTerms(db, userId, now);
  if (!(await hasAcceptedTerms(db, userId))) throw new AppError(400, 'Please read and accept the submission policy first.', 'terms');
  const settings = await moderationSettings(db);
  const theirs = await db.find('submissions', ['submitterId', '==', userId]);
  // (admins submit as often as they need: these limits are against floods from ordinary accounts)
  const admin = await isAdmin(db, (await db.get('people', userId))?.email ?? '');
  if (!admin && theirs.filter((s) => s.createdAt > now - 24 * 3600_000).length >= settings.perDay) throw new AppError(429, `You can submit up to ${settings.perDay} times a day. Please try again tomorrow.`);
  if (!admin && theirs.filter((s) => ACTIVE.includes(s.status)).length >= settings.outstanding) throw new AppError(429, `You already have ${settings.outstanding} submissions waiting for review. Please wait for those first.`);
  const checks = await publishChecks(db, userId, themeId, opts.permissionConfirmed);
  if (!checks.ok) throw new AppError(400, checks.problems[0], 'publish');

  const sub = await db.tx(async (t): Promise<Submission> => {
    const theme = await t.get('themes', themeId);
    if (!theme || theme.ownerId !== userId) throw notFound('That theme');
    if (theme.heldBy) throw new AppError(409, 'This theme is being looked at, and cannot be submitted right now.');
    const waiting = theme.pendingSubmissionId ? await t.get('submissions', theme.pendingSubmissionId) : null;
    if (waiting && ACTIVE.includes(waiting.status)) throw new AppError(409, 'This theme already has a submission waiting for review. Withdraw it first to send a new one.');
    // the version: the draft, frozen. Without one, a new frozen copy: of the published CSS (a change to the listing alone),
    // or, for a theme never published, of its latest version (sent again after changes were asked for, or after withdrawing)
    const meta = workingMeta(theme);
    let entry = theme.versions.find((v) => v.state === 'draft');
    let versions = theme.versions;
    if (!entry) {
      const live = theme.versions.find((v) => v.id === theme.currentVersionId);
      const latest = [...theme.versions].sort((a, b) => b.version - a.version)[0];
      const from = live ? (metaChanged(theme) ? live : null) : latest;
      const doc = from && (await t.get('versions', from.id));
      if (!from || !doc) throw new AppError(400, 'There are no changes to submit.');
      const copy = { ...doc, id: newId(), version: Math.max(...theme.versions.map((v) => v.version)) + 1, changeNotes: live ? 'Listing changes only.' : doc.changeNotes, createdAt: now };
      t.set('versions', copy);
      entry = { ...from, id: copy.id, version: copy.version, state: 'draft', publishedAt: null, changeNotes: copy.changeNotes };
      versions = [entry, ...versions];
    }
    const version = await t.get('versions', entry.id);
    if (!version) throw new AppError(409, 'The version could not be found. Please save the theme again.');
    const assets = await manifest(t, version, meta, entry.pictures);
    const current = theme.versions.find((v) => v.id === theme.currentVersionId && v.state === 'published');
    const id = newId();
    const s: Submission = {
      id, themeId, versionId: entry.id, versionNumber: entry.version, submitterId: userId,
      type: current ? 'update' : 'new', status: 'SUBMITTED',
      previousVersionId: current?.id ?? null, previousVersionNumber: current?.version ?? null,
      meta, pictures: entry.pictures, assets,
      packageHash: packageHash({ versionHash: version.hash, meta, pictures: entry.pictures, assets }),
      packageBytes: Buffer.byteLength(version.css) + assets.reduce((n, a) => n + a.bytes, 0),
      policyVersion: POLICY_VERSION, createdAt: now, updatedAt: now, priority: 0, summary: {}, flagged: false, categories: [], blocking: false, checkErrors: false,
      queued: CHECKS.map((c) => c.type), lease: 0, overrides: [], reviewerId: null, decidedAt: null, decision: null, publishedAt: null, publishError: '', restricted: false, incidentId: null,
    };
    t.set('submissions', s);
    // the version is frozen from here on: later edits make a new draft (repo/themes.ts saveDraftVersion)
    putTheme(t, { ...theme, versions: versions.map((v) => (v.id === entry!.id ? { ...v, state: 'pending' } : v)), pendingSubmissionId: id, updatedAt: now });
    notify(t, { userId, kind: 'received', themeId, title: `“${meta.title}” was submitted for review`, text: current ? `Version ${entry.version} is waiting for review. Version ${current.version} stays published meanwhile.` : `Version ${entry.version} is waiting for review. It becomes public only if it is approved.` }, settings.notifyByEmail, now);
    audit(t, { adminId: userId, action: 'submitted', targetType: 'submission', targetId: id, before: '', after: 'SUBMITTED', reason: `${current ? 'Update' : 'New theme'}: v${entry.version}`, userText: '' }, now);
    return s;
  });
  return sub;
}

/** The maker takes back a submission that is still waiting. Its version stays frozen (withdrawn); they can send a new one. */
export async function withdrawSubmission(db: Db, userId: string, submissionId: string, now = Date.now()): Promise<void> {
  await db.tx(async (t) => {
    const s = await t.get('submissions', submissionId);
    if (!s || s.submitterId !== userId) throw notFound('That submission');
    if (!ACTIVE.includes(s.status)) throw new AppError(409, 'That submission is no longer waiting for review.');
    t.set('submissions', { ...s, status: 'WITHDRAWN', queued: [], updatedAt: now });
    await settleVersion(t, s, 'withdrawn', now);
    audit(t, { adminId: userId, action: 'withdrawn', targetType: 'submission', targetId: s.id, before: s.status, after: 'WITHDRAWN', reason: 'Withdrawn by its maker', userText: '' }, now);
  });
}

/** A submission that will not be published: its version stays frozen under `state`, and the theme is free for a new one. */
export async function settleVersion(t: Tx, s: Submission, state: 'rejected' | 'withdrawn', now: number): Promise<void> {
  const theme = await t.get('themes', s.themeId);
  if (!theme) return;
  putTheme(t, { ...theme, versions: theme.versions.map((v) => (v.id === s.versionId && v.state === 'pending' ? { ...v, state } : v)), pendingSubmissionId: theme.pendingSubmissionId === s.id ? null : theme.pendingSubmissionId ?? null, updatedAt: now });
}

// ------------------------------------------------------------------------------------------ running the checks

/** The latest run of each check. */
export async function latestRuns(db: Reads, submissionId: string): Promise<Map<CheckType, CheckRun>> {
  const runs = await db.find('checkRuns', ['submissionId', '==', submissionId]);
  const latest = new Map<CheckType, CheckRun>();
  for (const r of runs) if ((latest.get(r.check)?.run ?? -1) < r.run) latest.set(r.check, r);
  return latest;
}

const SEVERE = ['sexual/minors', 'violence/graphic', 'hate/threatening', 'harassment/threatening', 'self-harm/intent', 'self-harm/instructions'];

/** What the queue shows and sorts by, worked out from the latest runs. */
export function summarize(latest: Map<CheckType, CheckRun>, requireHash: boolean): Pick<Submission, 'summary' | 'flagged' | 'categories' | 'blocking' | 'checkErrors' | 'priority'> {
  const summary: Partial<Record<CheckType, CheckResult>> = {};
  for (const [k, r] of latest) summary[k] = r.result;
  const runs = [...latest.values()];
  const categories = [...new Set(runs.flatMap((r) => r.categories.filter((c) => c.flagged).map((c) => c.name)))];
  const flagged = runs.some((r) => r.result === 'FLAGGED');
  const hashMissing = requireHash && summary.hash !== 'PASSED';
  const blocking = runs.some((r) => r.blocking && r.result !== 'PASSED') || hashMissing;
  const checkErrors = runs.some((r) => r.result === 'ERROR');
  const priority = (categories.some((c) => SEVERE.includes(c)) ? 100 : 0) + (flagged ? 50 : 0) + (checkErrors ? 20 : 0) + (blocking ? 10 : 0);
  return { summary, flagged, categories, blocking, checkErrors, priority };
}

/**
 * Runs the checks a submission has queued, one after another, each recorded on its own, then decides where it goes.
 * Safe to call twice at once and again after a crash: whoever holds the lease (its token is stored, and checked before
 * every write) does the work, and anyone else's late writes are dropped. Whatever a check found that matters for safety
 * is kept in its own record, so a crash never loses it; a crash after the last check is finished on the next call.
 * Returns false when there was nothing to do (or someone else is doing it).
 */
export async function processSubmission(db: Db, submissionId: string, deps: Deps = realDeps()): Promise<boolean> {
  const now = deps.now();
  const token = newId();
  const claimed = await db.tx(async (t) => {
    const s = await t.get('submissions', submissionId);
    if (!s || !['SUBMITTED', 'PROCESSING'].includes(s.status) || s.lease > now) return false;
    t.set('submissions', { ...s, status: 'PROCESSING', lease: now + LEASE_MS, leaseToken: token, updatedAt: now });
    return true;
  });
  if (!claimed) return false;
  const mine = (s: Submission | null): s is Submission => !!s && s.status === 'PROCESSING' && s.leaseToken === token;
  const settings = await moderationSettings(db);
  const version = await db.get('versions', (await db.get('submissions', submissionId))!.versionId);
  for (;;) {
    const cur = await db.get('submissions', submissionId);
    if (!mine(cur)) return true; // (withdrawn, decided, or taken over: stop; what ran stays recorded)
    const check = CHECKS.map((c) => c.type).find((c) => cur.queued.includes(c));
    if (!check) break;
    const before = await db.find('checkRuns', ['submissionId', '==', submissionId]);
    const run = Math.max(0, ...before.filter((r) => r.check === check).map((r) => r.run)) + 1;
    const base: CheckRun = { id: `${submissionId}:${check}:${run}`, submissionId, check, run, name: checkName(check), provider: '', providerVersion: '', policyVersion: POLICY_VERSION, result: 'RUNNING', startedAt: deps.now(), finishedAt: null, findings: [], categories: [], error: '', retries: 0, assetIds: [], blocking: false, costUsd: 0 };
    const started = await db.tx(async (t) => {
      const s = await t.get('submissions', submissionId);
      if (!mine(s)) return false;
      t.set('checkRuns', base);
      t.set('submissions', { ...s, lease: deps.now() + LEASE_MS, updatedAt: deps.now() });
      return true;
    });
    if (!started) return true;
    let done: CheckRun;
    try {
      done = { ...base, ...(await withTimeout(RUN[check]({ db, sub: cur, version, settings, deps }), settings.timeoutMs * 4, `${checkName(check)} took too long`)), finishedAt: deps.now() };
    } catch (e) {
      done = { ...base, result: 'ERROR', error: (e instanceof Error ? e.message : String(e)).slice(0, 300), finishedAt: deps.now(), blocking: check === 'validation' || check === 'security' || check === 'hash' };
    }
    const kept = await db.tx(async (t) => {
      const s = await t.get('submissions', submissionId);
      if (!mine(s)) return false;
      t.set('checkRuns', done);
      // known material (or the provider's test media): nothing more is run, and nothing more is sent to any service
      t.set('submissions', { ...s, queued: done.known ? [] : s.queued.filter((q) => q !== check), lease: deps.now() + LEASE_MS, updatedAt: deps.now() });
      return true;
    });
    if (!kept) return true;
  }
  await db.tx(async (t) => {
    const cur = await t.get('submissions', submissionId);
    if (!mine(cur) || cur.queued.length) return;
    // (from the records themselves: what an earlier, interrupted pass found counts too)
    const latest = await latestRuns(t, submissionId);
    const known = latest.get('hash')?.known ?? null;
    const childSafety = [...latest.values()].some((r) => r.childSafety);
    const sum = summarize(latest, settings.requireHashMatching);
    // a required check that could not run keeps it from review until it runs, or an admin records an exception
    const required = new Set([...settings.required, ...(settings.requireHashMatching ? (['hash'] as const) : [])]);
    const missing = [...required].some((c) => ['ERROR', 'PENDING', 'RUNNING'].includes(latest.get(c)?.result ?? 'PENDING'));
    let status: SubmissionStatus = missing ? 'CHECK_ERROR' : 'PENDING_REVIEW';
    let next: Submission = { ...cur, ...sum, status, lease: 0, updatedAt: deps.now() };
    if (known || childSafety) {
      // held: out of the ordinary queue, pictures not shown, and the restricted incident takes it from here
      status = 'QUARANTINED';
      next = { ...next, status, restricted: true, incidentId: await quarantine(t, cur, known, deps.now()) };
    }
    t.set('submissions', next);
  });
  return true;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([p, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(message)), ms)))]).finally(() => clearTimeout(timer));
}

/**
 * Known material was recognised (a trusted provider), or the general check flagged a child-safety category. The submission
 * leaves the ordinary queue and its pictures are held from everyone: the restricted incident (safety/incidents.ts) takes
 * it from there. Its version is never published, and no admin can approve it.
 *   - known CSAM: the account is suspended (as for an upload), the live version of an update is taken down too, its
 *     evidence is locked away and it is reported (worker.ts: only as the reporting settings allow);
 *   - known harmful material: the same, except that the account is not suspended (only its sharing paused), and it is
 *     reported once an admin has reviewed it and sends it (or records why it is not reportable);
 *   - the provider's test media (a drill): held, nothing else;
 *   - an AI child-safety flag: held, sharing paused, nothing locked away or reported unless an admin decides to.
 */
async function quarantine(t: Tx, s: Submission, known: CheckRun['known'], now: number): Promise<string> {
  const id = hashOf('sha256', Buffer.from(`submission|${s.id}`)).slice(0, 32);
  const classification: Incident['classification'] = !known ? 'suspected' : known.test ? 'provider_test' : known.classification === 'harmful-abusive-material' ? 'known_harmful' : 'known_match';
  const isNew = !(await t.get('incidents', id));
  if (isNew) {
    const i = fresh({ id, source: known ? 'hash' : 'ai', classification, uid: s.submitterId, themeId: s.themeId, versionId: s.versionId, submissionId: s.id, access: 'never_public' }, now);
    i.busy = true;
    i.account.state = classification === 'known_match' ? 'suspending' : classification === 'provider_test' ? 'active' : 'sharing_paused';
    i.scan = { state: 'done', results: known ? [{ provider: known.provider, result: 'match', ref: known.ref.slice(0, 200), at: now, state: 'MATCH', classification: known.classification, matchType: known.matchType ?? null, test: known.test }] : [] };
    t.set('incidents', i);
    const what = { known_match: `Known CSAM recognised in a theme submission (${known?.provider}): quarantined, account suspended`, known_harmful: `Known harmful or abusive material recognised in a theme submission (${known?.provider}, ${known?.matchType ?? 'unknown'} match): quarantined, sharing paused, to be reported once an admin has reviewed it`, provider_test: `The provider’s TEST media was recognised in a theme submission (${known?.provider}): held (a drill: nothing reported)`, suspected: 'The general moderation check flagged a child-safety category in a theme submission: quarantined, sharing paused', allegation: '' }[classification];
    logIncident(t, id, 'system', what);
    if (classification === 'known_match') await stopAccount(t, s.submitterId);
  }
  const p = await t.get('people', s.submitterId);
  if (p && !p.sharingPaused && classification !== 'provider_test') t.set('people', { ...p, sharingPaused: id });
  // an update with recognised material: the live version comes down too (the same person, a safety issue)
  if (isNew && (classification === 'known_match' || classification === 'known_harmful')) {
    const live = await t.get('themes', s.themeId);
    if (live?.status === 'published') {
      await takeDown(t, s.themeId, id, now);
      const i = await t.get('incidents', id);
      if (i) t.set('incidents', { ...i, access: 'removed' });
      logIncident(t, id, 'system', 'The theme’s published version was taken down too');
    }
  }
  for (const a of await t.find('reviewAssets', ['submissionId', '==', s.id])) t.set('reviewAssets', { ...a, held: true });
  for (const a of s.assets.filter((x) => x.kind !== 'drawing')) {
    const m = await t.get('media', a.ref);
    if (m && !m.heldBy) t.set('media', { ...m, heldBy: id });
  }
  const theme = await t.get('themes', s.themeId);
  if (theme) putTheme(t, { ...theme, versions: theme.versions.map((v) => (v.id === s.versionId ? { ...v, state: 'rejected' } : v)), pendingSubmissionId: null, updatedAt: now });
  return id;
}

/** Queues checks to run again (all, or some). Earlier results stay; nothing is published by rerunning. */
export async function queueRerun(t: Tx, s: Submission, checks: CheckType[], now: number): Promise<Submission> {
  if (!['PENDING_REVIEW', 'CHECK_ERROR', 'SUBMITTED', 'PROCESSING'].includes(s.status)) throw new AppError(409, 'Checks can only be run again while a submission is waiting for review.');
  const next = { ...s, status: 'PROCESSING' as const, queued: [...new Set([...s.queued, ...checks])], lease: 0, updatedAt: now };
  t.set('submissions', next);
  return next;
}

/** What the background worker does every few minutes: submissions whose checks have not finished. */
export async function processWaiting(db: Db, deps: Deps = realDeps(), most = 10): Promise<number> {
  const waiting = [...(await db.find('submissions', ['status', '==', 'SUBMITTED'], { limit: most })), ...(await db.find('submissions', ['status', '==', 'PROCESSING'], { limit: most }))];
  let n = 0;
  for (const s of waiting.slice(0, most)) if (await processSubmission(db, s.id, deps).catch((e: unknown) => (console.error('[review]', s.id, e), false))) n++;
  return n;
}

// ------------------------------------------------------------------------------------------ what the maker sees

export interface ReviewState {
  submission: { id: string; status: SubmissionStatus; versionNumber: number; createdAt: number; userText: string; reason: string } | null;
  liveVersion: number | null;
  restricted: { until: number | null } | null;
  termsAccepted: boolean;
}

/** How a theme's review stands, for its maker: never internal notes, provider answers or how anything was detected. */
export async function reviewStateFor(db: Reads, userId: string, themeId: string): Promise<ReviewState> {
  const t = await getThemeForOwner(db, userId, themeId);
  const raw = (await db.get('themes', themeId)) as Theme;
  const subs = (await db.find('submissions', ['themeId', '==', themeId])).sort((a, b) => b.createdAt - a.createdAt);
  const s = subs.find((x) => x.id === raw.pendingSubmissionId) ?? subs[0] ?? null;
  const r = await restrictionOf(db, userId);
  // (the maker sees "under review" for every state before a decision, and nothing of a safety hold)
  const shown: SubmissionStatus | null = !s ? null : s.status === 'QUARANTINED' ? 'PENDING_REVIEW' : s.status;
  return {
    submission: s && shown ? { id: s.id, status: shown, versionNumber: s.versionNumber, createdAt: s.createdAt, userText: s.decision?.userText ?? '', reason: shown === 'REJECTED' && s.decision?.category ? rejectionLabel(s.decision.category) : '' } : null,
    liveVersion: t.status === 'published' ? t.version : null,
    restricted: r ? { until: r.until } : null,
    termsAccepted: await hasAcceptedTerms(db, userId),
  };
}

export async function noticesFor(db: Reads, userId: string, most = 30) {
  return (await db.find('notices', ['userId', '==', userId])).sort((a, b) => b.at - a.at).slice(0, most);
}

