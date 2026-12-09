/** Where people (and NCMEC) can write to us. Set in the admin dashboard (config/contact); this is until it is. */
export interface Contact {
  /** Help with anything, and who our own emails come from. */
  support: string;
  /** Abuse, and what we took down. Child safety alerts go here too, and it is who NCMEC writes to. */
  safety: string;
  /** Copyright notices. */
  copyright: string;
  /** Saying hello, and who the waitlist hears from. */
  waitlist: string;
  /** Our postal address, at the bottom of emails that are not about someone's own account (US law). */
  address: string;
  /** The copyright agent's name, address and phone number, as the law has them shown. */
  agent: string;
}
export const HELP_EMAIL = 'help@webwhimsy.com';
export const ABUSE_EMAIL = 'abuse@webwhimsy.com';
export const HELLO_EMAIL = 'hello@webwhimsy.com';
const EMAIL = /^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']{2,}$/;
export const isEmail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && EMAIL.test(v);

/** Whatever was not set (or is not an address) is the usual one. */
export function contactFrom(raw: unknown): Contact {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const or = (v: unknown, usual: string): string => (isEmail(v) ? v : usual);
  return { support: or(r.support, HELP_EMAIL), safety: or(r.safety, ABUSE_EMAIL), copyright: or(r.copyright, ABUSE_EMAIL), waitlist: or(r.waitlist, HELLO_EMAIL), address: typeof r.address === 'string' ? r.address.slice(0, 300) : '', agent: typeof r.agent === 'string' ? r.agent.slice(0, 500) : '' };
}
