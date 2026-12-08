/** Where people (and NCMEC) can write to us. Set in the admin dashboard (config/contact); this is until it is. */
export interface Contact {
  /** Questions, and who our own emails come from. */
  support: string;
  /** Child safety: alerts go here, and it is who NCMEC writes to. */
  safety: string;
  /** Copyright notices. */
  copyright: string;
  /** Who the waitlist hears from. */
  waitlist: string;
  /** Our postal address, at the bottom of emails that are not about someone's own account (US law). */
  address: string;
  /** The copyright agent's name, address and phone number, as the law has them shown. */
  agent: string;
}
export const DEFAULT_EMAIL = 'admin@webwhimsy.com';
export const WAITLIST_EMAIL = 'hello@webwhimsy.com';
const EMAIL = /^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']{2,}$/;
export const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && EMAIL.test(v);

/** Whatever was not set (or is not an address) is the support address. */
export function contactFrom(raw: unknown): Contact {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const support = isEmail(r.support) ? r.support : DEFAULT_EMAIL;
  const other = (v: unknown): string => (isEmail(v) ? v : support);
  return { support, safety: other(r.safety), copyright: other(r.copyright), waitlist: isEmail(r.waitlist) ? r.waitlist : WAITLIST_EMAIL, address: typeof r.address === 'string' ? r.address.slice(0, 300) : '', agent: typeof r.agent === 'string' ? r.agent.slice(0, 500) : '' };
}
