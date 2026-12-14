import type { Reads } from '../db';
import type { CopyrightCase, Theme } from '../tables';

/**
 * Everything that keeps a theme out of sight, in one place, so that no path puts it back while another holds it:
 * a child safety hold (`heldBy`), an open report that hid it, a copyright case that still holds it, and an unpublishing
 * that was not only a hiding (by its maker, or a moderator's own decision). Each path that restores a theme names what
 * it is lifting (`ignore`) and restores only when nothing else is left.
 * (Every search here comes before the caller writes: a transaction searches first.)
 */

/** Copyright cases that still hold their theme (kept_down and decision too: a person's decision is awaited or stands). */
export const ACTIVE_COPYRIGHT: CopyrightCase['status'][] = ['notice', 'needs_info', 'taken_down', 'counter_received', 'counter_valid', 'court_hold', 'decision', 'kept_down'];

export interface Ignore {
  /** The child safety incident being lifted. */
  incident?: string;
  /** Open reports being answered now. */
  reportIds?: string[];
  /** Copyright cases being finished now. */
  caseIds?: string[];
}

/** What still holds a theme, besides what is being lifted (empty: it may go back). */
export async function holdsOn(t: Reads, theme: Theme, ignore: Ignore = {}): Promise<string[]> {
  const left: string[] = [];
  if (theme.heldBy && theme.heldBy !== ignore.incident) left.push('a child safety hold');
  else if (theme.status !== 'published' && theme.hiddenAt === null) left.push('it was unpublished, not only hidden (by its maker, or a moderator)');
  // (a child safety report is held through its incident, above; a copyright notice through its case, below)
  const reports = (await t.find('reports', ['themeId', '==', theme.id])).filter((r) => r.status === 'open' && !r.claim && !r.incidentId && r.hid !== false && !ignore.reportIds?.includes(r.id));
  if (reports.length) left.push(`${reports.length} open report${reports.length === 1 ? '' : 's'}`);
  const cases = (await t.find('copyrightCases', ['themeId', '==', theme.id])).filter((c) => ACTIVE_COPYRIGHT.includes(c.status) && !ignore.caseIds?.includes(c.id));
  if (cases.length) left.push(`${cases.length} copyright case${cases.length === 1 ? '' : 's'}`);
  return left;
}
