import { newId, type Db, type Reads, type Tx } from '../db';
import type { CopyrightClaim, Report } from '../tables';
import { AppError, cleanText, notFound, validateReportReason } from '../validation';
import { isAdmin, requireModerator, requireUser } from './accounts';
import { hasPhone, openFromForm } from './copyright';
import { holdsOn } from './holds';
import { cardPreview, hideForCopyright, hideForReview, restoreAfterReview, unpublishByModerator } from './themes';
import { moderationSettings, settingsFrom } from '../review/policy';
import { notify } from '../review/records';


export interface ReportView {
  id: string;
  themeId: string;
  themeTitle: string;
  themeSlug: string;
  themeStatus: string;
  /** Hidden until this is decided. */
  hidden: boolean;
  /** What it does to the page, and how it looks, for a theme nobody can open meanwhile. */
  css: string;
  previewMediaId: string | null;
  ownerUsername: string;
  reporter: string | null;
  reason: string;
  detail: string;
  claim: CopyrightClaim | null;
  /** A report that may hide a theme at once (sexual, or violent and hateful content), and why it did not. */
  hideKind: Report['hideKind'];
  whyNotHidden: Report['whyNotHidden'];
  status: Report['status'];
  createdAt: number;
  resolvedAt: number | null;
  resolutionNote: string | null;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
export type HideKind = 'sexual' | 'violent';
/**
 * Themes one person's reports may hide in a day, for each kind; past that, their reports still go to the queue. Lower
 * for violent or hateful content: more a matter of judgement, and easier to turn against a theme someone dislikes.
 */
export const HIDES_PER_DAY: Record<HideKind, number> = { sexual: 10, violent: 3 };
/** After this many of a person's hiding reports (of either kind) were dismissed in 30 days, their reports no longer hide anything. */
export const DISMISSED_BEFORE_DISTRUST = 3;

/**
 * A signed-in person reports a PUBLISHED theme: the exact version they saw is recorded, and it goes to the moderation
 * queue. Most reports hide nothing by themselves (that could be turned against any theme): an admin decides, and can
 * suspend or remove a theme at once (lib/review/admin.ts). A report of sexual content, or of violent, hateful or
 * disturbing content (`hide`), hides the theme at once, until an admin has looked, except:
 *   - this very version was cleared after an earlier review (restoreAfterReview);
 *   - the reporter's earlier hiding reports (either kind) were dismissed DISMISSED_BEFORE_DISTRUST times in 30 days;
 *   - the reporter's reports of that kind already hid HIDES_PER_DAY[kind] themes today.
 * Then it only goes to the queue (whyNotHidden says why). The admins are emailed about every theme a report hid (worker:
 * tellOfNotices). Child safety and copyright notices have their own paths, and always hide. A person's repeat report of
 * the same theme for the same thing is the same report; each person has a daily limit.
 */
export async function createReport(db: Db, reporterId: string | null, themeId: string, reasonInput: unknown, detailInput: unknown, now = Date.now(), opts: { hide?: HideKind | null } = {}): Promise<{ id: string; duplicate: boolean; hidden?: boolean }> {
  if (!reporterId) throw new AppError(401, 'Please sign in to report a theme.');
  const reason = validateReportReason(reasonInput);
  const detail = cleanText(detailInput, 600);
  const perDay = (await moderationSettings(db)).reportsPerDay;
  return db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (theme?.status !== 'published') throw notFound('That theme');
    // (the same thing again is the same report; something else about it is a report of its own: a theme first reported
    // as broken, then for sexual content, is still hidden)
    const kind = opts.hide ?? null;
    const open = (await t.find('reports', ['themeId', '==', themeId])).filter((r) => r.status === 'open' && r.reporterId === reporterId && r.reason === reason && (r.hideKind ?? null) === kind);
    if (open.length) return { id: open[0].id, duplicate: true };
    const theirs = await t.find('reports', ['reporterId', '==', reporterId]);
    // an admin's report has no limits, and always hides what that kind of report hides (they could hide it anyway)
    const admin = await isAdmin(t, (await t.get('people', reporterId))?.email ?? '');
    if (!admin && theirs.filter((r) => r.createdAt > now - DAY).length >= perDay) throw new AppError(429, 'You have sent a lot of reports today. Please try again tomorrow.');
    let whyNotHidden: Report['whyNotHidden'] = null;
    if (kind && !admin) {
      // (only this path's own hiding reports count: a child safety report or a copyright notice is its own matter)
      const hiding = theirs.filter((r) => r.hid === true && !r.claim && !r.incidentId);
      if (theme.clearedVersionId && theme.clearedVersionId === theme.currentVersionId) whyNotHidden = 'cleared';
      else if (hiding.filter((r) => r.status === 'dismissed' && (r.resolvedAt ?? 0) > now - 30 * DAY).length >= DISMISSED_BEFORE_DISTRUST) whyNotHidden = 'distrusted';
      else if (hiding.filter((r) => (r.hideKind ?? 'sexual') === kind && r.createdAt > now - DAY).length >= HIDES_PER_DAY[kind]) whyNotHidden = 'allowance';
    }
    const hid = !!kind && !whyNotHidden;
    const id = newId();
    t.set('reports', { id, themeId, reporterId, reason, detail, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null, resolutionNote: null, hid, tell: hid, hideKind: kind, whyNotHidden, versionId: theme.currentVersionId });
    if (hid) {
      hideForReview(t, theme, now);
      log(t, reporterId, `hide (reported: ${kind === 'sexual' ? 'sexual content' : 'violent, hateful or disturbing content'})`, themeId, '', now);
    }
    return { id, duplicate: false, hidden: hid };
  });
}

/**
 * A copyright notice, as the DMCA wants one (who, what work, and that they swear to it), by someone signed in: anyone
 * else can send one by email. It hides the theme at once, until a moderator has looked. (A version that was given back
 * is not hidden again.)
 */
export async function reportCopyright(db: Db, reporterId: string, themeId: string, input: Record<'work' | 'name' | 'email' | 'contact' | 'signature', unknown> & { goodFaith: boolean; perjury: boolean }, now = Date.now()): Promise<{ hidden: boolean }> {
  const claim: CopyrightClaim = { work: cleanText(input.work, 1000), name: cleanText(input.name, 100), email: cleanText(input.email, 254), contact: cleanText(input.contact, 400) };
  const same = (x: string): string => x.toLowerCase().replace(/\s+/g, ' ');
  if (claim.work.length < 10) throw new AppError(400, 'Describe your work, and where it is used.', 'work');
  if (claim.name.length < 3) throw new AppError(400, 'A copyright notice needs your full name.', 'name');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(claim.email)) throw new AppError(400, 'Enter a valid email address.', 'email');
  // (the DMCA asks for enough to reach them: an email and a phone number, both required here)
  if (!hasPhone(claim.contact)) throw new AppError(400, 'A copyright notice needs a phone number we can reach you on.', 'contact');
  if (!input.goodFaith || !input.perjury) throw new AppError(400, 'A copyright notice needs both statements.');
  if (same(cleanText(input.signature, 100)) !== same(claim.name)) throw new AppError(400, 'Sign by typing your full name, the same as above.', 'signature');
  await requireUser(db, reporterId);
  return db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (!theme || (theme.status !== 'published' && !theme.copyrightAt)) throw notFound('That theme');
    // (every new notice hides it, even a version cleared before: a notice is handled as its own case)
    const hidden = theme.status === 'published';
    const id = newId();
    t.set('reports', { id, themeId, reporterId, reason: 'copyright', detail: '', claim, tell: true, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null, resolutionNote: null });
    // its case (repo/copyright.ts) takes it from here: takedown, counter-notice, restoration
    await openFromForm(t, theme, id, claim, now);
    if (hidden) hideForCopyright(t, theme, now);
    t.set('modLog', { id: newId(), actorId: reporterId, action: hidden ? 'hide (copyright)' : 'copyright notice, not hidden', themeId, note: '', createdAt: now });
    return { hidden: hidden || theme.status !== 'published' };
  });
}

/** Moderators only. Shows reporter usernames, never email addresses. */
export async function listReports(db: Reads, moderatorId: string | null, status: Report['status'] | 'all' = 'open'): Promise<ReportView[]> {
  await requireModerator(db, moderatorId);
  const found = status === 'all' ? await db.find('reports', null, { newest: 'createdAt', limit: 200 }) : await db.find('reports', ['status', '==', status], { limit: 500 });
  // (child safety has its own page, where nothing is shown: safety/)
  const reports = found.filter((r) => !r.incidentId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 200);
  const themes = await db.many('themes', reports.map((r) => r.themeId));
  const people = await db.many('people', [...[...themes.values()].map((t) => t.ownerId), ...reports.flatMap((r) => r.reporterId ?? [])]);
  const versions = await db.many('versions', [...themes.values()].flatMap((t) => t.currentVersionId ?? []));
  return reports.flatMap((r) => {
    const t = themes.get(r.themeId);
    if (!t) return [];
    return [{
      id: r.id, themeId: t.id, themeTitle: t.title, themeSlug: t.slug, themeStatus: t.status, hidden: t.hiddenAt !== null, css: versions.get(t.currentVersionId ?? '')?.css ?? '', previewMediaId: cardPreview(t),
      ownerUsername: people.get(t.ownerId)?.username ?? '', reporter: people.get(r.reporterId ?? '')?.username ?? null,
      reason: r.reason, detail: r.detail, claim: r.claim ?? null, hideKind: r.hideKind ?? null, whyNotHidden: r.whyNotHidden ?? null, status: r.status, createdAt: r.createdAt, resolvedAt: r.resolvedAt, resolutionNote: r.resolutionNote,
    }];
  });
}

export function log(t: Tx, actorId: string, action: string, themeId: string | null, note: string, now = Date.now()): void {
  t.set('modLog', { id: newId(), actorId, action, themeId, note, createdAt: now });
}

/** Resolve a report: unpublish the theme (it can no longer be newly installed) or dismiss the report. Always audited. */
export async function resolveReport(db: Db, moderatorId: string, reportId: string, action: 'unpublish' | 'dismiss', noteInput: unknown): Promise<void> {
  await requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 400);
  await db.tx(async (t) => {
    const report = await t.get('reports', reportId);
    if (!report) throw notFound('That report');
    if (report.status !== 'open') throw new AppError(409, 'That report has already been handled.');
    if (report.claim) throw new AppError(409, 'A copyright notice is handled in its case (Copyright cases).');
    const theme = await t.get('themes', report.themeId);
    if (!theme) throw notFound('That theme');
    // it answers every open report on the theme
    const open = (await t.find('reports', ['themeId', '==', theme.id])).filter((r) => r.status === 'open' && !r.incidentId && !r.claim);
    // (put back only when nothing else holds it: a copyright case, a child safety hold: holds.ts)
    const others = action === 'dismiss' ? await holdsOn(t, theme, { reportIds: open.map((r) => r.id) }) : [];
    // (read before anything is written, as a transaction must)
    const settings = settingsFrom((await t.get('config', 'moderation'))?.moderation);
    const now = Date.now();
    if (action === 'unpublish') {
      unpublishByModerator(t, theme, now);
      // the maker is told, as when it is removed from its review page (the admin's note stays internal)
      notify(t, { userId: theme.ownerId, kind: 'removed', themeId: theme.id, title: `“${theme.title}” was removed from the public library`, text: 'It was removed after a report. People can no longer get it from Web Whimsy. Copies people already applied stay in their browsers.' }, settings.notifyByEmail, now);
    }
    else if (!others.length) restoreAfterReview(t, theme);
    for (const r of open) t.set('reports', { ...r, status: action === 'unpublish' ? 'actioned' : 'dismissed', resolvedBy: moderatorId, resolvedAt: now, resolutionNote: note });
    log(t, moderatorId, action, theme.id, note, now);
  });
}

/** Unpublish a theme directly (no report needed). Audited. */
export async function moderatorUnpublish(db: Db, moderatorId: string, themeId: string, noteInput: unknown): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId.trim());
    if (!theme) throw notFound('That theme');
    unpublishByModerator(t, theme, Date.now());
    log(t, moderatorId, 'unpublish', theme.id, cleanText(noteInput, 400));
  });
}

export interface LogEntry {
  id: string;
  actor: string | null;
  action: string;
  themeId: string | null;
  themeTitle: string | null;
  note: string;
  createdAt: number;
}

export async function listModerationLog(db: Reads, moderatorId: string, limit = 100): Promise<LogEntry[]> {
  await requireModerator(db, moderatorId);
  const entries = await db.find('modLog', null, { newest: 'createdAt', limit: Math.min(500, limit) });
  const people = await db.many('people', entries.flatMap((l) => l.actorId ?? []));
  const themes = await db.many('themes', entries.flatMap((l) => l.themeId ?? []));
  return entries.map((l) => ({ id: l.id, actor: people.get(l.actorId ?? '')?.username ?? null, action: l.action, themeId: l.themeId, themeTitle: themes.get(l.themeId ?? '')?.title ?? null, note: l.note, createdAt: l.createdAt }));
}
