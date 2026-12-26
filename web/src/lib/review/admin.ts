import type { Db, Reads } from '../db';
import type { ThemeScript } from '../../../../theme-core/src';
import { newId } from '../db';
import { requireModerator } from '../repo/accounts';
import { holdsOn } from '../repo/holds';
import { hideForReview, publishApprovedIn, putTheme, restoreAfterReview, unpublishByModerator } from '../repo/themes';
import type { AdminNote, CheckRun, CheckType, ModerationSettings, Submission, SubmissionStatus } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { touchGallery } from '../repo/gallery';
import type { Deps } from './checks';
import { isIntact } from './package';
import { ACTIVE, latestRuns, queueRerun, realDeps, settleVersion, summarize } from './pipeline';
import { ALWAYS_REQUIRED, CHECKS, REJECTION_CATEGORIES, checkName, moderationSettings, rejectionLabel, settingsFrom } from './policy';
import { activeRestriction, audit, notify } from './records';

/**
 * What admins see and do in Theme Moderation. Every function checks, on the server, that the caller is an admin (and,
 * for the most sensitive settings, the highest role); nothing here trusts what a browser says about who it is.
 * Every decision writes the audit trail in the same transaction as the change itself.
 */

/** The highest role: listed in config/admins `owners`; when that is unset, the first admin. */
export async function isOwnerRole(db: Reads, email: string): Promise<boolean> {
  const c = await db.get('config', 'admins');
  const owners = c?.owners?.length ? c.owners : (c?.emails ?? []).slice(0, 1);
  return owners.some((e) => String(e).trim().toLowerCase() === email.trim().toLowerCase());
}
async function requireOwnerRole(db: Reads, adminId: string): Promise<void> {
  const u = await requireModerator(db, adminId);
  if (!(await isOwnerRole(db, u.email))) throw new AppError(403, 'Only the account owner can change this.');
}

const reason = (input: unknown, what: string, min = 10): string => {
  const r = cleanText(input, 2000);
  if (r.length < min) throw new AppError(400, `Please write ${what} (a sentence at least).`);
  return r;
};
const confirmed = (input: unknown, what: string): void => {
  if (input !== true && input !== 'on' && input !== 'yes') throw new AppError(400, `Please confirm that you want to ${what}.`);
};

// ------------------------------------------------------------------------------------------ overview and queue

export interface ProviderHealth {
  name: string;
  state: 'ok' | 'not_configured' | 'stub' | 'error';
  detail: string;
}
export async function providerHealth(deps: Pick<Deps, 'moderator' | 'hash'>, settings: ModerationSettings): Promise<ProviderHealth[]> {
  const h = await deps.hash.health();
  return [
    { name: `General moderation: ${deps.moderator.name}`, state: deps.moderator.configured ? (/mock/i.test(deps.moderator.name) ? 'stub' : 'ok') : 'not_configured', detail: deps.moderator.configured ? (/mock/i.test(deps.moderator.name) ? 'A development mock: nothing is really checked.' : `Model ${deps.moderator.version}.`) : 'OPENAI_MODERATION_KEY is not set: text and image moderation answer NOT_CONFIGURED.' },
    { name: `Known-CSAM hash matching: ${deps.hash.name}`, state: deps.hash.stub ? 'stub' : h.ok ? 'ok' : 'error', detail: `${h.detail} Publication always requires a no-match answer for every picture.` },
  ];
}

export interface Overview {
  counts: { label: string; n: number; href: string; urgent?: boolean }[];
  providers: ProviderHealth[];
  settings: ModerationSettings;
  owner: boolean;
}

export async function overview(db: Reads, adminId: string, deps: Pick<Deps, 'moderator' | 'hash'> = realDeps(), now = Date.now()): Promise<Overview> {
  const me = await requireModerator(db, adminId);
  const owner = await isOwnerRole(db, me.email);
  const subs = await db.find('submissions', null, { newest: 'createdAt', limit: 2000 });
  const waiting = subs.filter((s) => ACTIVE.includes(s.status));
  const reports = (await db.find('reports', ['status', '==', 'open'], { limit: 500 })).filter((r) => !r.incidentId);
  const restricted = (await db.find('privileges', null, { limit: 2000 })).filter((p) => activeRestriction(p, now));
  const settings = await moderationSettings(db);
  const counts = [
    { label: 'New themes awaiting review', n: waiting.filter((s) => s.type === 'new').length, href: '/moderation/themes?type=new' },
    { label: 'Updates awaiting review', n: waiting.filter((s) => s.type === 'update').length, href: '/moderation/themes?type=update' },
    { label: 'Flagged', n: waiting.filter((s) => s.flagged).length, href: '/moderation/themes?flagged=1', urgent: true },
    { label: 'Check errors', n: waiting.filter((s) => s.status === 'CHECK_ERROR' || s.checkErrors).length, href: '/moderation/themes?status=CHECK_ERROR', urgent: true },
    { label: 'Approved', n: subs.filter((s) => s.status === 'APPROVED' || s.status === 'PUBLISHED').length, href: '/moderation/themes?status=PUBLISHED' },
    { label: 'Changes requested', n: subs.filter((s) => s.status === 'CHANGES_REQUESTED').length, href: '/moderation/themes?status=CHANGES_REQUESTED' },
    { label: 'Rejected', n: subs.filter((s) => s.status === 'REJECTED').length, href: '/moderation/themes?status=REJECTED' },
    { label: 'Open user reports', n: reports.length, href: '/moderation#reports' },
    { label: 'Users who may not publish', n: restricted.length, href: '/moderation/themes/users' },
  ];
  // restricted incidents: the highest role only, and only a count here
  if (owner) counts.push({ label: 'Restricted incidents open', n: (await db.find('incidents', ['open', '==', true], { limit: 500 })).length, href: '/moderation/incidents', urgent: true });
  return { counts, providers: await providerHealth(deps, settings), settings, owner };
}

export interface QueueFilter {
  status?: string;
  type?: string;
  user?: string;
  site?: string;
  category?: string;
  failed?: string;
  flagged?: string;
  from?: string;
  to?: string;
  q?: string;
  sort?: string;
}
export interface QueueRow {
  id: string;
  themeId: string;
  title: string;
  hostname: string;
  intensity: string;
  submitter: string;
  submitterId: string;
  type: Submission['type'];
  version: number;
  liveVersion: number | null;
  createdAt: number;
  status: SubmissionStatus;
  summary: Submission['summary'];
  categories: string[];
  flagged: boolean;
  /** The submitted version has JavaScript. */
  hasScript: boolean;
  previousViolations: number;
  waitingMs: number;
  priority: number;
  thumb: string | null;
}

/** The submission queue. Quarantined submissions are never listed here (they are in the restricted incidents). */
export async function listQueue(db: Reads, adminId: string, f: QueueFilter = {}, now = Date.now()): Promise<QueueRow[]> {
  await requireModerator(db, adminId);
  let subs = (await db.find('submissions', null, { newest: 'createdAt', limit: 2000 })).filter((s) => s.status !== 'QUARANTINED');
  const themes = await db.many('themes', subs.map((s) => s.themeId));
  const people = await db.many('people', subs.map((s) => s.submitterId));
  const day = (x: string | undefined, end = false): number | null => (x && /^\d{4}-\d{2}-\d{2}$/.test(x) ? Date.parse(`${x}T00:00:00Z`) + (end ? 86_400_000 : 0) : null);
  const from = day(f.from);
  const to = day(f.to, true);
  const q = (f.q ?? '').trim().toLowerCase();
  if (f.status === 'waiting' || !f.status) subs = subs.filter((s) => ACTIVE.includes(s.status));
  else if (f.status !== 'all') subs = subs.filter((s) => s.status === f.status);
  if (f.type === 'new' || f.type === 'update') subs = subs.filter((s) => s.type === f.type);
  if (f.flagged) subs = subs.filter((s) => s.flagged);
  if (f.failed) subs = subs.filter((s) => s.blocking || s.checkErrors);
  if (f.category) subs = subs.filter((s) => s.categories.includes(f.category!));
  if (f.site) subs = subs.filter((s) => themes.get(s.themeId)?.hostname === f.site);
  if (f.user) subs = subs.filter((s) => people.get(s.submitterId)?.username === f.user!.toLowerCase());
  if (from) subs = subs.filter((s) => s.createdAt >= from);
  if (to) subs = subs.filter((s) => s.createdAt < to);
  if (q) subs = subs.filter((s) => [s.meta.title, people.get(s.submitterId)?.username ?? '', themes.get(s.themeId)?.hostname ?? ''].some((x) => x.toLowerCase().includes(q)));
  const all = await db.find('submissions', null, { newest: 'createdAt', limit: 2000 });
  const violations = new Map<string, number>();
  for (const s of all) if (s.status === 'REJECTED' || s.status === 'QUARANTINED') violations.set(s.submitterId, (violations.get(s.submitterId) ?? 0) + 1);
  const rows = subs.map((s): QueueRow => {
    const theme = themes.get(s.themeId);
    const after = s.meta.previews.find((p) => p.role === 'after') ?? s.meta.previews[0];
    return {
      id: s.id, themeId: s.themeId, title: s.meta.title, hostname: theme?.hostname ?? '', intensity: theme?.tags.find((x) => ['subtle', 'themed', 'bold', 'ultra'].includes(x)) ?? '',
      submitter: people.get(s.submitterId)?.username ?? '(gone)', submitterId: s.submitterId, type: s.type, version: s.versionNumber, liveVersion: s.previousVersionNumber,
      createdAt: s.createdAt, status: s.status, summary: s.summary, categories: s.categories, flagged: s.flagged, hasScript: !!theme?.versions.find((x) => x.id === s.versionId)?.script, previousViolations: violations.get(s.submitterId) ?? 0,
      waitingMs: ACTIVE.includes(s.status) ? now - s.createdAt : 0, priority: s.priority,
      // (no picture at all for anything with a safety flag)
      thumb: s.restricted ? null : (after?.mediaId ?? null),
    };
  });
  const sort = f.sort === 'age' ? (a: QueueRow, b: QueueRow) => b.waitingMs - a.waitingMs : f.sort === 'date' ? (a: QueueRow, b: QueueRow) => b.createdAt - a.createdAt : (a: QueueRow, b: QueueRow) => b.priority - a.priority || a.createdAt - b.createdAt;
  return rows.sort(sort);
}

// ------------------------------------------------------------------------------------------ one submission

export interface SubmissionDetail {
  sub: Submission;
  theme: { id: string; slug: string; hostname: string; status: string; heldBy: boolean; publishedVersion: number | null; suspended: boolean; removed: boolean; hasScript: boolean; scriptRevoked: boolean } | null;
  css: string;
  /** The submitted version's JavaScript, when it has one. */
  script: ThemeScript | null;
  changeNotes: string;
  previous: { css: string; script: ThemeScript | null; meta: Submission['meta'] | null; version: number } | null;
  /** What the published version brought (when it was itself reviewed here). */
  previousAssets: Submission['assets'] | null;
  runs: CheckRun[];
  latest: Partial<Record<CheckType, CheckRun>>;
  assets: { id: string; kind: string; ref: string }[];
  submitter: { id: string; username: string; createdAt: number; restriction: ReturnType<typeof activeRestriction>; submissions: number; approved: number; rejected: number; reports: number; history: { action: string; reason: string; at: number }[] } | null;
  notes: (AdminNote & { author: string })[];
  history: { action: string; by: string; reason: string; userText: string; at: number }[];
  required: CheckType[];
  requireHash: boolean;
  owner: boolean;
}

export async function submissionDetail(db: Reads, adminId: string, id: string): Promise<SubmissionDetail> {
  const me = await requireModerator(db, adminId);
  const sub = await db.get('submissions', id);
  // (a quarantined one is handled through its restricted incident, never here)
  if (!sub || sub.status === 'QUARANTINED') throw notFound('That submission');
  const theme = await db.get('themes', sub.themeId);
  const version = await db.get('versions', sub.versionId);
  const prevVersion = sub.previousVersionId ? await db.get('versions', sub.previousVersionId) : null;
  const prevSub = sub.previousVersionId ? (await db.find('submissions', ['versionId', '==', sub.previousVersionId]))[0] : undefined;
  const runs = (await db.find('checkRuns', ['submissionId', '==', id])).sort((a, b) => CHECKS.findIndex((c) => c.type === a.check) - CHECKS.findIndex((c) => c.type === b.check) || b.run - a.run);
  const latest = Object.fromEntries(await latestRuns(db, id)) as SubmissionDetail['latest'];
  const latestAssets = new Set(latest.assets?.assetIds ?? []);
  const assets = sub.restricted ? [] : (await db.find('reviewAssets', ['submissionId', '==', id])).filter((a) => !a.held && latestAssets.has(a.id)).map((a) => ({ id: a.id, kind: a.kind, ref: a.ref }));
  const person = await db.get('people', sub.submitterId);
  const theirs = await db.find('submissions', ['submitterId', '==', sub.submitterId]);
  const theirThemes = await db.find('themes', ['ownerId', '==', sub.submitterId]);
  let reports = 0;
  for (const t of theirThemes) reports += (await db.find('reports', ['themeId', '==', t.id])).filter((r) => !r.incidentId).length;
  const priv = await db.get('privileges', sub.submitterId);
  const notes = [...(await db.find('adminNotes', ['targetId', '==', id])), ...(await db.find('adminNotes', ['targetId', '==', sub.themeId])), ...(await db.find('adminNotes', ['targetId', '==', sub.submitterId]))].sort((a, b) => b.at - a.at);
  const actions = [...(await db.find('adminActions', ['targetId', '==', id])), ...(await db.find('adminActions', ['targetId', '==', sub.themeId])), ...(await db.find('adminActions', ['targetId', '==', sub.submitterId]))].sort((a, b) => b.at - a.at);
  const names = await db.many('people', [...notes.map((n) => n.by), ...actions.map((a) => a.adminId)]);
  const settings = await moderationSettings(db);
  return {
    sub,
    theme: theme && { hasScript: !!theme.versions.find((x) => x.id === theme.currentVersionId)?.script, scriptRevoked: !!theme.versions.find((x) => x.id === theme.currentVersionId)?.scriptRevoked, id: theme.id, slug: theme.slug, hostname: theme.hostname, status: theme.status, heldBy: !!theme.heldBy, publishedVersion: theme.status === 'published' ? (theme.versions.find((v) => v.id === theme.currentVersionId)?.version ?? null) : null, suspended: theme.status === 'unpublished' && theme.hiddenAt !== null && theme.unpublishedBy === 'moderation', removed: theme.status === 'unpublished' && theme.unpublishedBy === 'moderation' && theme.hiddenAt === null },
    css: version?.css ?? '',
    script: version?.script?.code ? version.script : null,
    changeNotes: version?.changeNotes ?? '',
    previous: prevVersion ? { css: prevVersion.css, script: prevVersion.script?.code ? prevVersion.script : null, meta: prevSub?.meta ?? (theme ? { title: theme.title, description: theme.description, tags: theme.tags, appearance: theme.appearance, compatNotes: theme.compatNotes, previews: theme.previews } : null), version: prevVersion.version } : null,
    previousAssets: prevSub?.assets ?? null,
    runs,
    latest,
    assets,
    submitter: person && {
      id: person.id, username: person.username, createdAt: person.createdAt, restriction: activeRestriction(priv),
      submissions: theirs.length, approved: theirs.filter((s) => s.status === 'PUBLISHED' || s.status === 'APPROVED' || s.status === 'SUPERSEDED').length, rejected: theirs.filter((s) => s.status === 'REJECTED').length, reports,
      history: (priv?.history ?? []).map((h) => ({ action: h.action, reason: h.reason, at: h.at })),
    },
    notes: notes.map((n) => ({ ...n, author: names.get(n.by)?.username ?? 'admin' })),
    history: actions.map((a) => ({ action: a.action, by: names.get(a.adminId)?.username ?? a.adminId.slice(0, 8), reason: a.reason, userText: a.userText, at: a.at })),
    required: settings.required,
    requireHash: settings.requireHashMatching,
    owner: await isOwnerRole(db, me.email),
  };
}

// ------------------------------------------------------------------------------------------ deciding

/** Why the maker may not publish right now (none: they may). Checked when approving, and again when publishing. */
async function makerProblems(db: Reads, userId: string, now: number): Promise<string[]> {
  const out: string[] = [];
  const p = await db.get('people', userId);
  if (!p) out.push('The account no longer exists.');
  else if (p.sharingPaused) out.push('Their sharing is paused by a safety incident.');
  if (activeRestriction(await db.get('privileges', userId), now)) out.push('Their public publishing is restricted: restore it first.');
  const a = await db.get('accounts', userId);
  if (a?.frozen || a?.noSharing) out.push('Their account is suspended.');
  return out;
}

/** Screenshots and pictures of the package that are gone, or held by a safety incident. */
async function missingFiles(db: Reads, sub: Submission): Promise<string[]> {
  const refs = sub.assets.filter((a) => a.kind !== 'drawing').map((a) => a.ref);
  const media = await db.many('media', refs);
  const bad = refs.filter((r) => !media.get(r) || media.get(r)!.heldBy);
  return bad.length ? [`${bad.length} of its screenshots or pictures are missing or held: it can no longer be published as submitted.`] : [];
}

/** What still stands in the way of approving, and which checks need a written exception. Blocking items cannot be overridden. */
export async function approvalProblems(db: Reads, sub: Submission, overrides: Partial<Record<CheckType, string>>, now = Date.now()): Promise<{ blocking: string[]; needReason: CheckType[] }> {
  const blocking: string[] = [];
  const needReason: CheckType[] = [];
  if (!['PENDING_REVIEW', 'CHECK_ERROR'].includes(sub.status)) blocking.push(`It is ${sub.status.toLowerCase().replace('_', ' ')}, not waiting for a decision.`);
  if (sub.restricted || sub.incidentId) blocking.push('It is under a restricted safety hold.');
  if (sub.queued.length) blocking.push('Checks are still running.');
  const settings = await moderationSettings(db);
  const latest = await latestRuns(db, sub.id);
  for (const c of ALWAYS_REQUIRED) if (latest.get(c)?.result !== 'PASSED') blocking.push(`${checkName(c)} has not passed: this cannot be overridden.`);
  for (const r of latest.values()) if (r.blocking && r.result !== 'PASSED' && !ALWAYS_REQUIRED.includes(r.check)) blocking.push(`${r.name}: ${r.result.toLowerCase()} (cannot be overridden).`);
  if (settings.requireHashMatching && latest.get('hash')?.result !== 'PASSED') blocking.push('Known-CSAM hash matching is required, and has not passed (a provider must be set up and working).');
  for (const c of settings.required.filter((x) => !ALWAYS_REQUIRED.includes(x))) {
    const r = latest.get(c)?.result ?? 'PENDING';
    if (r !== 'PASSED' && !(overrides[c] && overrides[c]!.trim().length >= 10)) needReason.push(c);
  }
  // a general moderation flag on a check that is not required still needs a written reason
  for (const c of ['text', 'images'] as CheckType[]) if (latest.get(c)?.result === 'FLAGGED' && !needReason.includes(c) && !(overrides[c] && overrides[c]!.trim().length >= 10)) needReason.push(c);
  blocking.push(...(await makerProblems(db, sub.submitterId, now)));
  // exactly what was reviewed: the version, and every file of the package still there and not held
  const v = await db.get('versions', sub.versionId);
  if (!(await isIntact(sub, v))) blocking.push('The package no longer matches what was submitted.');
  blocking.push(...(await missingFiles(db, sub)));
  const theme = await db.get('themes', sub.themeId);
  if (!theme) blocking.push('The theme was deleted.');
  else if (theme.versions.find((x) => x.id === sub.versionId)?.state !== 'pending') blocking.push('Its version is no longer the frozen, submitted one.');
  else if (theme.heldBy || (theme.status === 'unpublished' && theme.unpublishedBy === 'moderation')) blocking.push('The theme is held, suspended or was removed by a moderator.');
  return { blocking, needReason };
}

export interface ApproveInput {
  /** The package the admin looked at: approval applies to it alone (a replayed or stale request is refused). */
  packageHash: string;
  overrides?: Partial<Record<CheckType, string>>;
  note?: unknown;
  /** The administrator ticked "I have read this script" (asked for, and required, when the version has JavaScript). */
  scriptRead?: boolean;
}

/** Approves exactly this package, then publishes it. Approval alone is not publication: see `status`. */
export async function approveSubmission(db: Db, adminId: string, id: string, input: ApproveInput, now = Date.now()): Promise<{ status: SubmissionStatus; error: string }> {
  await requireModerator(db, adminId);
  const overrides = Object.fromEntries(Object.entries(input.overrides ?? {}).map(([k, v]) => [k, cleanText(v, 1000)]).filter(([, v]) => v)) as Partial<Record<CheckType, string>>;
  await db.tx(async (t) => {
    const sub = await t.get('submissions', id);
    if (!sub) throw notFound('That submission');
    if (input.packageHash !== sub.packageHash) throw new AppError(409, 'This page was for a different version of the submission. Reload it and look again.');
    const { blocking, needReason } = await approvalProblems(t, sub, overrides, now);
    if (blocking.length) throw new AppError(409, blocking[0]);
    if (needReason.length) throw new AppError(400, `Write why you are approving despite: ${needReason.map(checkName).join(', ')}.`);
    // a theme with JavaScript is published only when the administrator says they read this exact script
    const withScript = await t.get('versions', sub.versionId);
    if (withScript?.script?.code && input.scriptRead !== true) throw new AppError(400, 'This theme has JavaScript. Read the script and tick the box that says you did, then approve.');
    const used = (Object.entries(overrides) as [CheckType, string][]).map(([check, r]) => ({ check, by: adminId, at: now, reason: r }));
    t.set('submissions', { ...sub, status: 'APPROVED', overrides: [...sub.overrides, ...used], reviewerId: adminId, decidedAt: now, decision: { action: 'approve', by: adminId, at: now, category: '', internal: cleanText(input.note, 2000), userText: '' }, updatedAt: now });
    for (const o of used) audit(t, { adminId, action: 'override', targetType: 'submission', targetId: id, before: sub.summary[o.check] ?? '', after: 'overridden', reason: `${checkName(o.check)}: ${o.reason}`, userText: '' }, now);
    audit(t, { adminId, action: 'approved', targetType: 'submission', targetId: id, before: sub.status, after: 'APPROVED', reason: cleanText(input.note, 2000), userText: '' }, now);
  });
  return publishApproved(db, adminId, id, now);
}

/** Publishes an approved submission (again, after a failure). The version that was live stays live if this fails. */
export async function publishApproved(db: Db, adminId: string, id: string, now = Date.now()): Promise<{ status: SubmissionStatus; error: string }> {
  await requireModerator(db, adminId);
  try {
    await db.tx(async (t) => {
      const sub = await t.get('submissions', id);
      if (!sub) throw notFound('That submission');
      if (sub.status === 'PUBLISHED') return; // (twice: once is enough)
      if (sub.status !== 'APPROVED') throw new AppError(409, 'Only an approved submission can be published.');
      const v = await t.get('versions', sub.versionId);
      if (!(await isIntact(sub, v))) throw new AppError(409, 'The package no longer matches what was approved.');
      // (again here: a retry after a failure must not publish for someone restricted, paused or suspended since)
      const problems = [...(await makerProblems(t, sub.submitterId, now)), ...(await missingFiles(t, sub))];
      if (problems.length) throw new AppError(409, problems[0]);
      const older = (await t.find('submissions', ['themeId', '==', sub.themeId])).filter((s) => s.status === 'PUBLISHED' && s.id !== id);
      await publishApprovedIn(t, sub, now);
      for (const o of older) t.set('submissions', { ...o, status: 'SUPERSEDED', updatedAt: now });
      t.set('submissions', { ...sub, status: 'PUBLISHED', publishedAt: now, publishError: '', updatedAt: now });
      const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
      notify(t, { userId: sub.submitterId, kind: 'published', themeId: sub.themeId, title: `“${sub.meta.title}” is published`, text: `Version ${sub.versionNumber} was approved and is now in the public library.` }, settings.notifyByEmail, now);
      audit(t, { adminId, action: 'published', targetType: 'submission', targetId: id, before: 'APPROVED', after: 'PUBLISHED', reason: `v${sub.versionNumber}`, userText: '' }, now);
    });
    return { status: 'PUBLISHED', error: '' };
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await db.tx(async (t) => {
      const sub = await t.get('submissions', id);
      if (sub?.status !== 'APPROVED') return;
      t.set('submissions', { ...sub, publishError: error, updatedAt: now });
      audit(t, { adminId, action: 'publish-failed', targetType: 'submission', targetId: id, before: 'APPROVED', after: 'APPROVED', reason: error, userText: '' }, now);
    });
    return { status: 'APPROVED', error };
  }
}

export interface RejectInput {
  category: unknown;
  internal: unknown;
  userText: unknown;
}

export async function rejectSubmission(db: Db, adminId: string, id: string, input: RejectInput, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const category = REJECTION_CATEGORIES.some((c) => c.id === input.category) ? String(input.category) : '';
  if (!category) throw new AppError(400, 'Choose a rejection category.');
  const internal = reason(input.internal, 'an internal explanation');
  const userText = reason(input.userText, 'what the maker should be told');
  await decide(db, adminId, id, 'REJECTED', { action: 'reject', by: adminId, at: now, category, internal, userText }, now, (sub) => ({ kind: 'rejected', title: `“${sub.meta.title}” was not approved`, text: `${rejectionLabel(category)}.${sub.type === 'update' ? ' The version that was already published stays published.' : ''}`, message: userText }));
}

export async function requestChanges(db: Db, adminId: string, id: string, input: { internal?: unknown; userText: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const userText = reason(input.userText, 'the changes you are asking for');
  await decide(db, adminId, id, 'CHANGES_REQUESTED', { action: 'changes', by: adminId, at: now, category: '', internal: cleanText(input.internal, 2000), userText }, now, (sub) => ({ kind: 'changes', title: `Changes requested for “${sub.meta.title}”`, text: 'Make the changes, then submit it again.', message: userText }));
}

async function decide(db: Db, adminId: string, id: string, status: 'REJECTED' | 'CHANGES_REQUESTED', decision: NonNullable<Submission['decision']>, now: number, tell: (s: Submission) => { kind: 'rejected' | 'changes'; title: string; text: string; message: string }): Promise<void> {
  await db.tx(async (t) => {
    const sub = await t.get('submissions', id);
    if (!sub) throw notFound('That submission');
    if (!['PENDING_REVIEW', 'CHECK_ERROR', 'PROCESSING', 'SUBMITTED', 'APPROVED'].includes(sub.status) || sub.restricted) throw new AppError(409, 'That submission is no longer waiting for a decision.');
    t.set('submissions', { ...sub, status, queued: [], reviewerId: adminId, decidedAt: now, decision, updatedAt: now });
    // (only this submission: a version that was published stays published)
    await settleVersion(t, sub, 'rejected', now);
    const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
    notify(t, { userId: sub.submitterId, themeId: sub.themeId, ...tell(sub) }, settings.notifyByEmail, now);
    audit(t, { adminId, action: status === 'REJECTED' ? `rejected (${decision.category})` : 'changes requested', targetType: 'submission', targetId: id, before: sub.status, after: status, reason: decision.internal, userText: decision.userText }, now);
  });
}

/** Runs some checks (or all) again. Earlier results are kept; nothing is published by this. */
export async function rerunChecks(db: Db, adminId: string, id: string, checks: CheckType[], now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const known = new Set(CHECKS.map((c) => c.type));
  const want = checks.filter((c) => known.has(c));
  if (!want.length) throw new AppError(400, 'Choose which checks to run again.');
  await db.tx(async (t) => {
    const sub = await t.get('submissions', id);
    if (!sub || sub.restricted) throw notFound('That submission');
    // (the pictures are made again first, when anything that looks at them runs again)
    // (pictures go to general moderation only after a new known-material check: the two run again together)
    const order = want.includes('images') || want.includes('hash') ? [...new Set(['assets', 'hash', ...want, 'images'] as CheckType[])] : want;
    await queueRerun(t, sub, order, now);
    audit(t, { adminId, action: 'rerun checks', targetType: 'submission', targetId: id, before: sub.status, after: 'PROCESSING', reason: order.map(checkName).join(', '), userText: '' }, now);
  });
}

// ------------------------------------------------------------------------------------------ people

export async function restrictPublishing(db: Db, adminId: string, userId: string, input: { kind: unknown; days?: unknown; reason: unknown; confirm: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const kind = input.kind === 'temporary' || input.kind === 'indefinite' || input.kind === 'permanent' ? input.kind : null;
  if (!kind) throw new AppError(400, 'Choose how long.');
  const days = Number(input.days);
  if (kind === 'temporary' && !(days >= 1 && days <= 3650)) throw new AppError(400, 'Choose how many days (1 or more).');
  const why = reason(input.reason, 'an internal reason');
  confirmed(input.confirm, 'restrict their public publishing');
  await db.tx(async (t) => {
    const person = await t.get('people', userId);
    if (!person) throw notFound('That person');
    const had = await t.get('privileges', userId);
    const until = kind === 'temporary' ? now + days * 86_400_000 : null;
    t.set('privileges', { id: userId, restriction: { kind, reason: why, since: now, until, by: adminId }, history: [...(had?.history ?? []), { action: 'restrict', kind, reason: why, at: now, by: adminId, until }] });
    const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
    notify(t, { userId, kind: 'restricted', themeId: null, title: 'You can’t publish public themes for now', text: `${until ? `Until ${new Date(until).toUTCString().slice(0, 16)}, you` : 'You'} can’t submit new public themes or updates. Your own themes, and everything you have paid for, work as before.` }, settings.notifyByEmail, now);
    audit(t, { adminId, action: `publishing restricted (${kind})`, targetType: 'user', targetId: userId, before: activeRestriction(had, now)?.kind ?? 'allowed', after: kind, reason: why, userText: '' }, now);
  });
}

export async function restorePublishing(db: Db, adminId: string, userId: string, input: { reason: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const why = reason(input.reason, 'why it is being restored');
  await db.tx(async (t) => {
    const had = await t.get('privileges', userId);
    if (!activeRestriction(had, now)) throw new AppError(409, 'Their publishing is not restricted.');
    // (nothing they submitted before is published by this: each still needs its own decision)
    t.set('privileges', { id: userId, restriction: null, history: [...(had?.history ?? []), { action: 'restore', kind: had!.restriction!.kind, reason: why, at: now, by: adminId, until: null }] });
    const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
    notify(t, { userId, kind: 'restored', themeId: null, title: 'You can publish public themes again', text: 'You can submit public themes and updates again. Anything you submitted before still needs its own review.' }, settings.notifyByEmail, now);
    audit(t, { adminId, action: 'publishing restored', targetType: 'user', targetId: userId, before: had!.restriction!.kind, after: 'allowed', reason: why, userText: '' }, now);
  });
}

export async function listRestricted(db: Reads, adminId: string, now = Date.now()) {
  await requireModerator(db, adminId);
  const rows = (await db.find('privileges', null, { limit: 2000 })).filter((p) => activeRestriction(p, now));
  const people = await db.many('people', rows.map((r) => r.id));
  return rows.map((r) => ({ userId: r.id, username: people.get(r.id)?.username ?? '(gone)', ...r.restriction! })).sort((a, b) => b.since - a.since);
}

// ------------------------------------------------------------------------------------------ published themes

/** Takes a theme out of the public library for good (no new downloads; copies people already installed are theirs). */
export async function unpublishTheme(db: Db, adminId: string, themeId: string, input: { reason: unknown; userText: unknown; confirm: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const why = reason(input.reason, 'an internal reason');
  const userText = reason(input.userText, 'what its maker should be told');
  confirmed(input.confirm, 'remove this theme from the public library');
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (!theme) throw notFound('That theme');
    const waiting = (await t.find('submissions', ['themeId', '==', themeId])).filter((s) => ACTIVE.includes(s.status));
    unpublishByModerator(t, theme, now);
    for (const s of waiting) {
      t.set('submissions', { ...s, status: 'REJECTED', queued: [], decidedAt: now, decision: { action: 'reject', by: adminId, at: now, category: 'guidelines', internal: 'The theme was removed.', userText }, updatedAt: now });
      audit(t, { adminId, action: 'rejected (theme removed)', targetType: 'submission', targetId: s.id, before: s.status, after: 'REJECTED', reason: why, userText }, now);
    }
    const t2 = waiting.length ? { ...(await t.get('themes', themeId))!, pendingSubmissionId: null } : null;
    if (t2) putTheme(t, { ...t2, versions: t2.versions.map((v) => (waiting.some((s) => s.versionId === v.id) && v.state === 'pending' ? { ...v, state: 'rejected' } : v)) });
    const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
    notify(t, { userId: theme.ownerId, kind: 'removed', themeId, title: `“${theme.title}” was removed from the public library`, text: 'People can no longer get it from Web Whimsy. Copies people already applied stay in their browsers.', message: userText }, settings.notifyByEmail, now);
    audit(t, { adminId, action: 'theme removed', targetType: 'theme', targetId: themeId, before: theme.status, after: 'removed', reason: why, userText }, now);
    t.set('modLog', { id: newId(), actorId: adminId, action: 'unpublish', themeId, note: why, createdAt: now });
  });
}

/** Hides a published theme while something is looked into; reinstated with `reinstateTheme`. */
/**
 * Withdraws the published version's JavaScript: the theme stays published with its look, and the website stops handing
 * that version's script out, for good (a later version's script is reviewed and approved on its own). Copies already installed keep it until they next update (the extension is not pushed to); to stop a
 * theme altogether, suspend it.
 */
export async function revokeScript(db: Db, adminId: string, themeId: string, input: { reason: unknown; confirm: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const why = reason(input.reason, 'an internal reason');
  confirmed(input.confirm, 'withdraw this theme\'s script');
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    const v = theme?.currentVersionId ? await t.get('versions', theme.currentVersionId) : null;
    if (!theme || theme.status !== 'published' || !v) throw new AppError(409, 'Only a published theme\'s script can be revoked.');
    if (!v.script?.code) throw new AppError(409, 'The published version has no script.');
    if (theme.versions.find((x) => x.id === v.id)?.scriptRevoked) throw new AppError(409, 'Its script is revoked already.');
    t.set('themes', { ...theme, versions: theme.versions.map((x) => (x.id === v.id ? { ...x, scriptRevoked: { by: adminId, at: now, reason: why } } : x)), updatedAt: now });
    audit(t, { adminId, action: 'theme script revoked', targetType: 'theme', targetId: themeId, before: 'script published', after: 'script revoked', reason: why, userText: '' }, now);
  });
}

export async function suspendTheme(db: Db, adminId: string, themeId: string, input: { reason: unknown; confirm: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const why = reason(input.reason, 'an internal reason');
  confirmed(input.confirm, 'hide this theme while you look into it');
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (!theme || theme.status !== 'published') throw new AppError(409, 'Only a published theme can be suspended.');
    hideForReview(t, theme, now);
    audit(t, { adminId, action: 'theme suspended', targetType: 'theme', targetId: themeId, before: 'published', after: 'suspended', reason: why, userText: '' }, now);
    t.set('modLog', { id: newId(), actorId: adminId, action: 'hide', themeId, note: why, createdAt: now });
  });
}

export async function reinstateTheme(db: Db, adminId: string, themeId: string, input: { reason: unknown }, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  const why = reason(input.reason, 'why it is being reinstated');
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (!theme || theme.hiddenAt === null) throw new AppError(409, 'That theme is not suspended.');
    const left = await holdsOn(t, theme, { reportIds: (await t.find('reports', ['themeId', '==', themeId])).filter((r) => r.status === 'open' && !r.claim && !r.incidentId).map((r) => r.id) });
    if (left.length) throw new AppError(409, `It is still held by ${left.join(', ')}.`);
    restoreAfterReview(t, theme);
    touchGallery(t);
    audit(t, { adminId, action: 'theme reinstated', targetType: 'theme', targetId: themeId, before: 'suspended', after: 'published', reason: why, userText: '' }, now);
  });
}

// ------------------------------------------------------------------------------------------ notes and settings

export async function addNote(db: Db, adminId: string, targetType: AdminNote['targetType'], targetId: string, textInput: unknown, now = Date.now()): Promise<void> {
  await requireModerator(db, adminId);
  if (!['submission', 'theme', 'user', 'report', 'incident'].includes(targetType)) throw new AppError(400, 'Unknown kind of note.');
  const text = reason(textInput, 'the note', 2);
  await db.tx(async (t) => t.set('adminNotes', { id: newId(), targetType, targetId: cleanText(targetId, 100), by: adminId, text, at: now }));
}

/** Changes review settings. Requiring hash matching is the highest role's alone. Security checks cannot be switched off. */
export async function updateSettings(db: Db, adminId: string, patch: Partial<ModerationSettings>, now = Date.now()): Promise<ModerationSettings> {
  const me = await requireModerator(db, adminId);
  const old = await moderationSettings(db);
  const next = settingsFrom({ ...old, ...patch });
  await db.tx(async (t) => {
    const c = await t.get('config', 'moderation');
    t.set('config', { ...(c ?? { id: 'moderation' }), id: 'moderation', moderation: next });
    const changed = (Object.keys(next) as (keyof ModerationSettings)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(old[k]));
    for (const k of changed) audit(t, { adminId, action: `setting ${k}`, targetType: 'config', targetId: 'moderation', before: JSON.stringify(old[k]), after: JSON.stringify(next[k]), reason: '', userText: '' }, now);
  });
  return next;
}

export { requireOwnerRole };
