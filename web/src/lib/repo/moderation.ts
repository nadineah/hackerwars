import { all, get, newId, run, tx, type Db } from '../db';
import { AppError, cleanText, notFound, validateReportReason } from '../validation';
import { requireModerator } from './accounts';
import { hideForReview, restoreAfterReview, unpublishByModerator } from './themes';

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
  status: 'open' | 'actioned' | 'dismissed';
  createdAt: number;
  resolvedAt: number | null;
  resolutionNote: string | null;
}

/**
 * One report hides a theme at once. So that this cannot be turned against the whole library, it takes a signed-in account
 * that is not brand new, only a few times a day, whose reports have not kept turning out to be wrong; not on a version
 * a moderator already found fine; and when the whole site sees more than a few an hour, it stops until things are calm.
 * A report that does not hide anything is still looked at.
 */
export const HIDING = { accountAgeMs: 24 * 3600_000, perDay: 3, siteWidePerHour: 10, wrongReports: 2 };

function mayHide(db: Db, reporterId: string, themeId: string, now: number): boolean {
  const t = get<{ owner_id: string; fine: number }>(db, 'SELECT owner_id, COALESCE(cleared_version_id = current_version_id, 0) AS fine FROM themes WHERE id = ?', themeId);
  const account = get<{ created_at: number }>(db, 'SELECT created_at FROM users WHERE id = ?', reporterId);
  if (!t || t.fine || t.owner_id === reporterId || !account || now - account.created_at < HIDING.accountAgeMs) return false;
  const n = (sql: string, ...params: (string | number)[]) => get<{ n: number }>(db, sql, ...params)!.n;
  // counted from the log, which remembers what was hidden after it has been restored
  const hidden = "SELECT COUNT(*) AS n FROM moderation_log WHERE action = 'hide' AND created_at > ?";
  if (n(`${hidden} AND actor_id = ?`, now - 24 * 3600_000, reporterId) >= HIDING.perDay) return false;
  if (n(hidden, now - 3600_000) >= HIDING.siteWidePerHour) return false;
  return n("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ? AND status = 'dismissed' AND created_at > ?", reporterId, now - 90 * 24 * 3600_000) < HIDING.wrongReports;
}

/** Anyone (signed in or not) may report a PUBLISHED theme. A reporter's repeat report of the same theme is idempotent. */
export function createReport(db: Db, reporterId: string | null, themeId: string, reasonInput: unknown, detailInput: unknown, now = Date.now()): { id: string; duplicate: boolean; hidden?: boolean } {
  const reason = validateReportReason(reasonInput);
  const detail = cleanText(detailInput, 600);
  const t = get<{ status: string }>(db, 'SELECT status FROM themes WHERE id = ?', themeId);
  if (!t || t.status !== 'published') throw notFound('That theme');
  if (reporterId) {
    const existing = get<{ id: string }>(db, "SELECT id FROM reports WHERE theme_id = ? AND reporter_id = ? AND status = 'open'", themeId, reporterId);
    if (existing) return { id: existing.id, duplicate: true };
  } else {
    // anonymous reports cannot be told apart: past a handful open on one theme, more add nothing for a moderator (and
    // could bury other reports), so they count as the same report
    const open = all<{ id: string }>(db, "SELECT id FROM reports WHERE theme_id = ? AND reporter_id IS NULL AND status = 'open' ORDER BY created_at DESC LIMIT ?", themeId, ANON_OPEN_PER_THEME);
    if (open.length >= ANON_OPEN_PER_THEME) return { id: open[0].id, duplicate: true };
  }
  const id = newId();
  return tx(db, () => {
    run(db, 'INSERT INTO reports (id, theme_id, reporter_id, reason, detail, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, themeId, reporterId, reason, detail, 'open', now);
    const hidden = !!reporterId && mayHide(db, reporterId, themeId, now);
    if (hidden) {
      hideForReview(db, themeId, reporterId, now);
      log(db, reporterId, 'hide', themeId, id, reason, now);
    }
    return { id, duplicate: false, hidden };
  });
}

interface ReportRow {
  id: string; theme_id: string; title: string; slug: string; theme_status: string; hidden_at: number | null; css: string | null; preview_media_id: string | null; owner_username: string; reporter_username: string | null;
  reason: string; detail: string; status: 'open' | 'actioned' | 'dismissed'; created_at: number; resolved_at: number | null; resolution_note: string | null;
}

/** Moderators only. Shows reporter usernames, never email addresses. */
export function listReports(db: Db, moderatorId: string, status: 'open' | 'actioned' | 'dismissed' | 'all' = 'open'): ReportView[] {
  requireModerator(db, moderatorId);
  const rows = all<ReportRow>(
    db,
    `SELECT r.id, r.theme_id, t.title, t.slug, t.status AS theme_status, t.hidden_at, v.css,
            (SELECT media_id FROM theme_previews pv WHERE pv.theme_id = t.id ORDER BY CASE pv.role WHEN 'after' THEN 0 ELSE 1 END, pv.position LIMIT 1) AS preview_media_id, po.username AS owner_username, pr.username AS reporter_username,
            r.reason, r.detail, r.status, r.created_at, r.resolved_at, r.resolution_note
     FROM reports r
     JOIN themes t ON t.id = r.theme_id
     JOIN profiles po ON po.user_id = t.owner_id
     LEFT JOIN profiles pr ON pr.user_id = r.reporter_id
     LEFT JOIN theme_versions v ON v.id = t.current_version_id
     ${status === 'all' ? '' : 'WHERE r.status = ?'}
     ORDER BY r.created_at DESC LIMIT 200`,
    ...(status === 'all' ? [] : [status]),
  );
  return rows.map((r) => ({
    id: r.id, themeId: r.theme_id, themeTitle: r.title, themeSlug: r.slug, themeStatus: r.theme_status, hidden: r.hidden_at !== null, css: r.css ?? '', previewMediaId: r.preview_media_id, ownerUsername: r.owner_username,
    reporter: r.reporter_username, reason: r.reason, detail: r.detail, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at, resolutionNote: r.resolution_note,
  }));
}

function log(db: Db, actorId: string, action: string, themeId: string | null, reportId: string | null, note: string, now = Date.now()): void {
  run(db, 'INSERT INTO moderation_log (id, actor_id, action, theme_id, report_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', newId(), actorId, action, themeId, reportId, note, now);
}

/** Resolve a report: unpublish the theme (it can no longer be newly installed) or dismiss the report. Always audited. */
export function resolveReport(db: Db, moderatorId: string, reportId: string, action: 'unpublish' | 'dismiss', noteInput: unknown): void {
  requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 400);
  const report = get<{ id: string; theme_id: string; status: string }>(db, 'SELECT id, theme_id, status FROM reports WHERE id = ?', reportId);
  if (!report) throw notFound('That report');
  if (report.status !== 'open') throw new AppError(409, 'That report has already been handled.');
  tx(db, () => {
    const now = Date.now();
    if (action === 'unpublish') {
      unpublishByModerator(db, moderatorId, report.theme_id);
      // Close every open report on this theme: it is no longer published.
      run(db, "UPDATE reports SET status = 'actioned', resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE theme_id = ? AND status = 'open'", moderatorId, now, note, report.theme_id);
      log(db, moderatorId, 'unpublish', report.theme_id, reportId, note);
    } else {
      // nothing wrong with the theme: that answers every report on it
      restoreAfterReview(db, report.theme_id);
      run(db, "UPDATE reports SET status = 'dismissed', resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE theme_id = ? AND status = 'open'", moderatorId, now, note, report.theme_id);
      log(db, moderatorId, 'dismiss', report.theme_id, reportId, note);
    }
  });
}

/** Unpublish a theme directly (no report needed). Audited. */
export function moderatorUnpublish(db: Db, moderatorId: string, themeId: string, noteInput: unknown): void {
  requireModerator(db, moderatorId);
  tx(db, () => {
    unpublishByModerator(db, moderatorId, themeId);
    log(db, moderatorId, 'unpublish', themeId, null, cleanText(noteInput, 400));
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

export function listModerationLog(db: Db, moderatorId: string, limit = 100): LogEntry[] {
  requireModerator(db, moderatorId);
  return all<{ id: string; actor: string | null; action: string; theme_id: string | null; title: string | null; note: string; created_at: number }>(
    db,
    `SELECT l.id, p.username AS actor, l.action, l.theme_id, t.title, l.note, l.created_at
     FROM moderation_log l LEFT JOIN profiles p ON p.user_id = l.actor_id LEFT JOIN themes t ON t.id = l.theme_id
     ORDER BY l.created_at DESC, l.rowid DESC LIMIT ?`,
    Math.min(500, limit),
  ).map((r) => ({ id: r.id, actor: r.actor, action: r.action, themeId: r.theme_id, themeTitle: r.title, note: r.note, createdAt: r.created_at }));
}
