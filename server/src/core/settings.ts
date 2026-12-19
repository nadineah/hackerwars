import { ABUSE_EMAIL, HELLO_EMAIL, HELP_EMAIL, isEmail, type Contact } from './contact';

/** What the admin dashboard may set, checked. Only what is given changes. */
export interface SettingsChange {
  open?: boolean;
  emails?: string[];
  aiOn?: boolean;
  dailyCapUsd?: number;
  /** The most introductory (free) AI all accounts together may use in a day, and in a week. */
  freeDayCapUsd?: number;
  freeWeekCapUsd?: number;
  admins?: string[];
  contact?: Contact;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/** Addresses, tidied; null when one of them is not an address. */
export function cleanEmails(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > 500) return null;
  const out = [...new Set(raw.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  return out.every((e) => e.length <= 254 && EMAIL.test(e)) ? out : null;
}

/** The change to make, or why not (in words for the dashboard). `me`: the admin asking. */
export function cleanSettings(raw: unknown, me: string): SettingsChange | string {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: SettingsChange = {};
  for (const k of ['open', 'aiOn'] as const) if (k in r) {
    if (typeof r[k] !== 'boolean') return 'That switch was not understood.';
    out[k] = r[k];
  }
  if ('dailyCapUsd' in r) {
    const n = r.dailyCapUsd;
    if (typeof n !== 'number' || !(n >= 0 && n <= 1000)) return 'The daily limit has to be between $0 and $1000.';
    out.dailyCapUsd = n;
  }
  for (const [k, most, words] of [['freeDayCapUsd', 1000, 'The daily limit on free AI has to be between $0 and $1000.'], ['freeWeekCapUsd', 7000, 'The weekly limit on free AI has to be between $0 and $7000.']] as const) if (k in r) {
    const n = r[k];
    if (typeof n !== 'number' || !(n >= 0 && n <= most)) return words;
    out[k] = n;
  }
  for (const k of ['emails', 'admins'] as const) if (k in r) {
    const list = cleanEmails(r[k]);
    if (!list) return 'One of those is not an email address.';
    out[k] = list;
  }
  if ('contact' in r) {
    const c = (r.contact && typeof r.contact === 'object' ? r.contact : {}) as Record<string, unknown>;
    const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    const or = (v: unknown, usual: string): string => text(v).toLowerCase() || usual;
    const contact = { support: or(c.support, HELP_EMAIL), safety: or(c.safety, ABUSE_EMAIL), copyright: or(c.copyright, ABUSE_EMAIL), waitlist: or(c.waitlist, HELLO_EMAIL), address: text(c.address).slice(0, 300), agent: text(c.agent).slice(0, 500) };
    if (![contact.support, contact.safety, contact.copyright, contact.waitlist].every(isEmail)) return 'One of those is not an email address.';
    out.contact = contact;
  }
  // nobody locks themselves out, so there is always an admin
  if (out.admins && !out.admins.includes(me.trim().toLowerCase())) return 'You cannot remove yourself. Ask another admin to.';
  return out;
}
