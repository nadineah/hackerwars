import type { Notice } from './tables';

/** The notices that put a count on the Account tab and the Notification Center: a decision about one of their themes. */
export const ALERTS: readonly Notice['kind'][] = ['published', 'rejected', 'changes', 'removed'];
export const isAlert = (n: Notice): boolean => ALERTS.includes(n.kind) && !n.read && !n.dismissed;

const ASK = ' Make the changes, then submit it again.';
/** Its text and the moderator's own words apart (older change requests had them in one sentence). */
export function partsOf(n: Notice): { text: string; message: string } {
  if (n.message !== undefined) return { text: n.text, message: n.message };
  if (n.kind === 'changes' && n.text.endsWith(ASK)) return { text: ASK.trim(), message: n.text.slice(0, -ASK.length).trim() };
  return { text: n.text, message: '' };
}
