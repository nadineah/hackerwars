import { newId, type Db, type Reads, type Tx } from '../db';
import type { CopyrightClaim, Report } from '../tables';
import { AppError, cleanText, notFound, validateReportReason } from '../validation';
import { requireModerator, requireUser } from './accounts';
import { openFromForm } from './copyright';
import { holdsOn } from './holds';
import { cardPreview, hideForCopyright, hideForReview, restoreAfterReview, unpublishByModerator } from './themes';

/** Open anonymous reports one theme can have; more are merged into them. */
export const ANON_OPEN_PER_THEME = 5;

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
  status: Report['status'];
  createdAt: number;
  resolvedAt: number | null;
  resolutionNote: string | null;
}

const HOUR = 3600_000;
/**
 * One report hides a theme at once. So that this cannot be turned against the whole library, it takes a signed-in account
 * that is not brand new, only a few times a day, whose reports have not kept turning out to be wrong; not on a version
 * a moderator already found fine; and when the whole site sees more than a few an hour, it stops until things are calm.
 * A report that does not hide anything is still looked at.
 */
export const HIDING = { accountAgeMs: 24 * HOUR, perDay: 3, siteWidePerHour: 10, wrongReports: 2 };

async function mayHide(t: Reads, reporterId: string, themeId: string, now: number): Promise<boolean> {
  const theme = await t.get('themes', themeId);
  const reporter = await t.get('people', reporterId);
  if (!theme || !reporter || theme.ownerId === reporterId || now - reporter.createdAt < HIDING.accountAgeMs) return false;
  if (theme.clearedVersionId !== null && theme.clearedVersionId === theme.currentVersionId) return false;
  // counted from the log, which remembers what was hidden after it has been restored
  const today = (await t.find('modLog', ['createdAt', '>', now - 24 * HOUR])).filter((l) => l.action === 'hide');
  if (today.filter((l) => l.actorId === reporterId).length >= HIDING.perDay) return false;
  if (today.filter((l) => l.createdAt > now - HOUR).length >= HIDING.siteWidePerHour) return false;
  const theirs = await t.find('reports', ['reporterId', '==', reporterId]);
  return theirs.filter((r) => r.status === 'dismissed' && r.createdAt > now - 90 * 24 * HOUR).length < HIDING.wrongReports;
}

/** Anyone (signed in or not) may report a PUBLISHED theme. A reporter's repeat report of the same theme is idempotent. */
export async function createReport(db: Db, reporterId: string | null, themeId: string, reasonInput: unknown, detailInput: unknown, now = Date.now()): Promise<{ id: string; duplicate: boolean; hidden?: boolean }> {
  const reason = validateReportReason(reasonInput);
  const detail = cleanText(detailInput, 600);
  return db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (theme?.status !== 'published') throw notFound('That theme');
    const open = (await t.find('reports', ['themeId', '==', themeId])).filter((r) => r.status === 'open' && r.reporterId === reporterId);
    // anonymous reports cannot be told apart: past a handful open on one theme, more add nothing for a moderator (and
    // could bury other reports), so they count as the same report
    if (open.length >= (reporterId ? 1 : ANON_OPEN_PER_THEME)) return { id: open[0].id, duplicate: true };
    const hidden = !!reporterId && (await mayHide(t, reporterId, themeId, now));
    const id = newId();
    t.set('reports', { id, themeId, reporterId, reason, detail, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null, resolutionNote: null, hid: hidden });
    if (hidden) {
      hideForReview(t, theme, now);
      log(t, reporterId, 'hide', themeId, reason, now);
    }
    return { id, duplicate: false, hidden };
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
  // The DMCA asks for enough to reach them: the email does that. A phone number is theirs to add, never required.
  if (claim.name.length < 3) throw new AppError(400, 'A copyright notice needs your full name.', 'name');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(claim.email)) throw new AppError(400, 'Enter a valid email address.', 'email');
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
      reason: r.reason, detail: r.detail, claim: r.claim ?? null, status: r.status, createdAt: r.createdAt, resolvedAt: r.resolvedAt, resolutionNote: r.resolutionNote,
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
    const now = Date.now();
    if (action === 'unpublish') unpublishByModerator(t, theme, now);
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
