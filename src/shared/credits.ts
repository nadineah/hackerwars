/**
 * Credits: how people see what the AI uses (the owner, 2026-12-28: "we don't display tokens anymore only credits").
 * A credit is a cent of AI: the plan's $5 of AI a month is 500 credits. The account's own figures come from our server
 * in millionths of a dollar, 10,000 to a credit. Nothing here is a price: what a request used is read from the
 * account's own count, before and after it.
 */
import { PLAN } from '../../server/src/core/money';

export const CREDIT = 10_000;

/** The credits everyone gets once without paying, to try it: the server's own figure (money.ts PLAN.intro). */
export const FREE_CREDITS = Math.round(PLAN.intro / CREDIT);

/** What a request used, as people read it: "3 credits", "1 credit", "0.4 credits", "less than 0.1 credits". */
export function creditWords(credits: number): string {
  if (credits < 0.05) return 'less than 0.1 credits';
  const n = credits < 10 ? Math.round(credits * 10) / 10 : Math.round(credits);
  return `${n.toLocaleString()} ${n === 1 ? 'credit' : 'credits'}`;
}
