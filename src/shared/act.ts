/**
 * Clicking and typing on the page to test a design: turned off in Settings, the sites always allowed, and whether the
 * first-time warning was seen. Every change goes through the background (`ww:act`), one at a time, so the side panel
 * and pages asking in several tabs never write over each other's changes.
 */
export const ACT_KEY = 'act';
export type ActPrefs = { off?: boolean; sites?: string[]; warned?: boolean };

/** What a page may change (its own site only; the background knows which one), and what the side panel may. */
export type ActChange = { allowSite: true } | { warned: true } | { off: boolean } | { clearSites: true };

/** The prefs after one change. `site` is the site of the page asking (absent from the side panel). */
export function applyActChange(cur: ActPrefs, change: ActChange, site?: string): ActPrefs {
  if ('allowSite' in change) return site ? { ...cur, sites: [...new Set([...(cur.sites ?? []), site])], warned: true } : cur;
  if ('warned' in change) return { ...cur, warned: true };
  if ('off' in change) return { ...cur, off: change.off };
  return { ...cur, sites: [] };
}

/** Which changes come from where: a page only allows its own site or notes the warning was seen. */
export const pageMayChange = (c: ActChange): boolean => 'allowSite' in c || 'warned' in c;
