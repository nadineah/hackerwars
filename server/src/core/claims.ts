import { createHmac } from 'node:crypto';
import { decorativeHad, introLeft, type Account } from './account';
import { PLAN, type Micro } from './money';

/**
 * What is free is free once for each person, not once for each account. For every address that signs in, a record is
 * kept under a one-way mark of it (never the address itself): which account holds its free allowance, and, once that
 * account is deleted, what was left of it. An account made again with the same address goes on from there; a second
 * account for the same address (a +tag, or dots in a Gmail name) starts with nothing free. A record left by a deleted
 * account is kept for a year.
 */
export interface Claim {
  /** The account that holds this address's free allowance; '': it was deleted, and this is what it left. */
  uid: string;
  /** Left by a deleted account: its introductory AI, and how many decorative themes it had taken. */
  intro: Micro;
  themes: number;
  at: number;
}

/** How long what a deleted account left is remembered. */
export const CLAIM_KEEP_MS = 365 * 86_400_000;

/**
 * One address for one mailbox: lower case, no "+tag" (mail to name+anything@ goes to name@), and for Gmail no dots in
 * the name (Gmail ignores them) and one name for its two domains.
 */
export function normalEmail(email: string): string {
  const at = email.trim().toLowerCase().lastIndexOf('@');
  if (at < 1) return email.trim().toLowerCase();
  const whole = email.trim().toLowerCase();
  let name = whole.slice(0, at).split('+')[0];
  let domain = whole.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') name = name.replace(/\./g, '');
  return `${name}@${domain}`;
}

/** The mark an address's record is kept under: nobody can get the address back from it without our secret. */
export const claimKey = (email: string, secret: string): string => createHmac('sha256', secret).update(`claim|${normalEmail(email)}`).digest('hex').slice(0, 40);

/**
 * An account is used for the first time: what its address's record says goes for it. Changes the account (once: it is
 * then marked), and returns the record to keep, or null to leave the record as it is. `holderGone`: the account the
 * record names no longer exists (it was deleted without the record being told). `key`: the mark of the address it is
 * used under now. An account whose address has changed since it was looked at keeps what it has, and holds the new
 * address's record as well when nobody else does: so the old address cannot be used for a new allowance while this
 * account lives, nor the new one after it is deleted.
 */
export function takeClaim(a: Account, uid: string, claim: Claim | null, holderGone: boolean, now: number, key?: string): Claim | null {
  const mine: Claim = { uid, intro: 0, themes: 0, at: now };
  if (a.claimed) {
    const moved = key !== undefined && a.claimKey !== undefined && a.claimKey !== key;
    if (key !== undefined) a.claimKey = key;
    return moved && (!claim || claim.uid === '' || (claim.uid !== uid && holderGone)) ? mine : null;
  }
  a.claimed = true;
  if (key !== undefined) a.claimKey = key;
  if (!claim || claim.uid === uid) return claim?.uid === uid ? null : mine;
  if (claim.uid === '') {
    // left by a deleted account: remembered for a year, then it is as if there had been none
    if (now - claim.at > CLAIM_KEEP_MS) return mine;
    a.intro = Math.min(introLeft(a), Math.max(0, claim.intro));
    a.themes.before = Math.max(0, Math.floor(claim.themes));
    return mine;
  }
  // (its holder is gone and left no word of what it had used: nothing is known against this one)
  if (holderGone) return mine;
  // another account of the same person has the free allowance: this one starts with none of it
  a.intro = 0;
  a.themes.before = PLAN.themes.free;
  return null;
}

/** An account is deleted: what its address's record remembers of it (only if it was the one holding the allowance). */
export const leftBy = (a: Account, now: number): Pick<Claim, 'uid' | 'intro' | 'themes' | 'at'> => ({ uid: '', intro: introLeft(a), themes: decorativeHad(a), at: now });
