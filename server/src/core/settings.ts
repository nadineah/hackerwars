/** What the admin dashboard may set, checked. Only what is given changes. */
export interface SettingsChange {
  open?: boolean;
  emails?: string[];
  aiOn?: boolean;
  dailyCapUsd?: number;
  admins?: string[];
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
  for (const k of ['emails', 'admins'] as const) if (k in r) {
    const list = cleanEmails(r[k]);
    if (!list) return 'One of those is not an email address.';
    out[k] = list;
  }
  // nobody locks themselves out, so there is always an admin
  if (out.admins && !out.admins.includes(me.trim().toLowerCase())) return 'You cannot remove yourself. Ask another admin to.';
  return out;
}
