import { dateIn } from './business-days';
import type { Db, Reads } from './db';
import { requireModerator } from './repo/accounts';
import { addTask } from './repo/tasks';
import { audit } from './review/records';

/**
 * The DMCA designated agent and its registration with the U.S. Copyright Office: the one place these are kept
 * (config/dmca), edited on Moderation → Copyright agent. The public Copyright Policy, the copyright address mail is sorted
 * by, and the admin dashboard all read it from here. Registration does not by itself give safe harbor protection; it is
 * one of its conditions.
 *
 * Public: who provides the service, the agent's contact details, the registration number and the directory. Admin only:
 * when it was last checked, the renewal deadline and notes. Nothing about the owner personally belongs in here.
 */
export interface Postal {
  street: string;
  city: string;
  state: string;
  zip: string;
  country: string;
}
export interface DmcaSettings {
  provider: { legalName: string } & Postal;
  agent: { name: string; organization: string; phone: string; email: string } & Postal;
  registration: {
    number: string;
    /** yyyy-mm-dd */
    effectiveDate: string;
    /** As the directory showed it when it was last checked: never assumed to stay active. */
    status: 'active' | 'expired' | 'inactive' | 'unknown';
    /** yyyy-mm-dd: when someone last looked at the directory entry. */
    verifiedOn: string;
    /** yyyy-mm-dd: a renewal or an amendment can change it. */
    renewBy: string;
    alternateNames: string[];
    directoryUrl: string;
  };
  /** Admin only. */
  notes: string;
  updatedAt?: number;
  updatedBy?: string;
}

const ADDRESS: Postal = { street: '40900 Woodward Ave. Suite 100', city: 'Bloomfield Hills', state: 'Michigan', zip: '48304', country: 'United States' };
/** As registered (DMCA-1090084), until it is set in the dashboard. */
export const DMCA_DEFAULTS: DmcaSettings = {
  provider: { legalName: 'WEB WHIMSY LLC', ...ADDRESS },
  agent: { name: 'Copyright Compliance', organization: 'Web Whimsy LLC', phone: '+1 (313) 451-4982', email: 'copyright@webwhimsy.com', ...ADDRESS },
  registration: {
    number: 'DMCA-1090084',
    effectiveDate: '2026-12-17',
    status: 'active',
    verifiedOn: '2026-12-17',
    renewBy: '2029-12-17',
    alternateNames: ['Web Whimsy', 'webwhimsy.com'],
    directoryUrl: 'https://dmca.copyright.gov/dmca/search.html',
  },
  notes: '',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']{2,}$/;
const text = (v: unknown, usual: string, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : usual);
const realDay = (v: string) => DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const date = (v: unknown, usual: string) => (typeof v === 'string' && realDay(v.trim()) ? v.trim() : usual);
const postal = (r: Record<string, unknown>, usual: Postal): Postal => ({
  street: text(r.street, usual.street), city: text(r.city, usual.city, 100), state: text(r.state, usual.state, 100), zip: text(r.zip, usual.zip, 20), country: text(r.country, usual.country, 100),
});
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** What is stored, with anything missing or malformed as registered. */
export function dmcaFrom(raw: unknown): DmcaSettings {
  const r = obj(raw);
  const p = obj(r.provider);
  const a = obj(r.agent);
  const g = obj(r.registration);
  const d = DMCA_DEFAULTS;
  const directory = text(g.directoryUrl, d.registration.directoryUrl, 300);
  return {
    provider: { legalName: text(p.legalName, d.provider.legalName), ...postal(p, d.provider) },
    agent: {
      name: text(a.name, d.agent.name),
      organization: text(a.organization, d.agent.organization),
      phone: text(a.phone, d.agent.phone, 40),
      email: typeof a.email === 'string' && EMAIL.test(a.email.trim()) ? a.email.trim().toLowerCase() : d.agent.email,
      ...postal(a, d.agent),
    },
    registration: {
      number: text(g.number, d.registration.number, 40),
      effectiveDate: date(g.effectiveDate, d.registration.effectiveDate),
      status: (['active', 'expired', 'inactive', 'unknown'] as const).includes(g.status as never) ? (g.status as DmcaSettings['registration']['status']) : d.registration.status,
      verifiedOn: date(g.verifiedOn, d.registration.verifiedOn),
      renewBy: date(g.renewBy, d.registration.renewBy),
      alternateNames: Array.isArray(g.alternateNames) ? g.alternateNames.map((n) => text(n, '', 100)).filter(Boolean).slice(0, 20) : d.registration.alternateNames,
      // (only the Copyright Office's own directory, never anywhere else)
      directoryUrl: /^https:\/\/dmca\.copyright\.gov\//.test(directory) ? directory : d.registration.directoryUrl,
    },
    notes: typeof r.notes === 'string' ? r.notes.slice(0, 2000) : '',
    ...(typeof r.updatedAt === 'number' ? { updatedAt: r.updatedAt } : {}),
    ...(typeof r.updatedBy === 'string' ? { updatedBy: r.updatedBy } : {}),
  };
}

export const dmca = async (db: Reads): Promise<DmcaSettings> => dmcaFrom((await db.get('config', 'dmca'))?.dmca);

/** What the public pages show: no verification dates, renewal deadline or notes. */
export type PublicDmca = Pick<DmcaSettings, 'provider' | 'agent'> & { registration: Pick<DmcaSettings['registration'], 'number' | 'alternateNames' | 'directoryUrl'> };
export const publicDmca = (s: DmcaSettings): PublicDmca => ({
  provider: s.provider,
  agent: s.agent,
  registration: { number: s.registration.number, alternateNames: s.registration.alternateNames, directoryUrl: s.registration.directoryUrl },
});

export const postalLines = (p: Postal): string[] => [p.street, `${p.city}, ${p.state} ${p.zip}`, p.country];
/** The agent as one block of text (emails, the plain contact record). */
export const agentText = (s: DmcaSettings): string =>
  [`${s.agent.name}, ${s.agent.organization}`, ...postalLines(s.agent), `Phone: ${s.agent.phone}`, `Email: ${s.agent.email}`].join('\n');

const DAY = 86_400_000;
/** Today, where the business is (the DMCA time zone, as the copyright deadlines: lib/business-days.ts). */
export const today = (now = Date.now()): string => dateIn(now, process.env.DMCA_TIME_ZONE || undefined);
/** Calendar days from today (there) to a yyyy-mm-dd date: 0 on the day itself, negative only once the day is over. */
export const daysUntil = (day: string, now = Date.now()): number => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today(now)}T00:00:00Z`)) / DAY);

/** When to start reminding, and how often to look at the directory again. */
export const RENEW_REMINDERS = [180, 90, 30, 7, 0] as const;
export const VERIFY_EVERY_DAYS = 365;

export interface DmcaHealth {
  renewal: { days: number; level: 'ok' | 'soon' | 'urgent' | 'overdue' };
  verification: { days: number; stale: boolean };
  active: boolean;
}
export function dmcaHealth(s: DmcaSettings, now = Date.now()): DmcaHealth {
  const days = daysUntil(s.registration.renewBy, now);
  const since = -daysUntil(s.registration.verifiedOn, now);
  return {
    renewal: { days, level: days < 0 ? 'overdue' : days <= 30 ? 'urgent' : days <= 180 ? 'soon' : 'ok' },
    verification: { days: since, stale: since > VERIFY_EVERY_DAYS },
    active: s.registration.status === 'active' && days >= 0,
  };
}

/**
 * Reminders on the admin to-do list (each once): renewal from 180 days before the deadline, at each step; a yearly look at
 * the directory entry; and at once when the registration is not active. Run by the background worker.
 */
export async function dmcaReminders(db: Db, now = Date.now()): Promise<void> {
  const s = await dmca(db);
  const h = dmcaHealth(s, now);
  const { number, renewBy } = s.registration;
  // (each in its own transaction: a transaction reads everything before it writes)
  const add = (task: Parameters<typeof addTask>[1]) => db.tx(async (t) => void (await addTask(t, task, now)));
  // the nearest step reached: 180, 90, 30, 7 days before, and on the day (or after)
  // (once the day is over: a reminder of its own, so one done before it cannot stand in for it)
  const reached = h.renewal.days < 0 ? 'expired' : RENEW_REMINDERS.filter((d) => h.renewal.days <= d).at(-1);
  {
    if (reached !== undefined) {
      await add({
        source: { kind: 'system', id: `dmca-renew-${renewBy}` },
        kind: reached === 'expired' ? 'expired' : `at-${reached}`,
        title: h.renewal.days < 0 ? `DMCA agent registration ${number} expired on ${renewBy}: renew it now` : `Renew the DMCA agent registration ${number} by ${renewBy} (${h.renewal.days} days)`,
        text: 'Renew (or amend) the designated agent at the Copyright Office DMCA directory, then update the renewal deadline and the date it was checked on Moderation → Copyright agent. A lapsed designation is one of the things safe harbor depends on.',
        priority: h.renewal.days <= 30 ? 'urgent' : 'normal',
        dueAt: Date.parse(`${renewBy}T00:00:00Z`),
      });
    }
    if (h.verification.stale)
      await add({
        source: { kind: 'system', id: `dmca-verify-${s.registration.verifiedOn}` },
        kind: 'verify',
        title: `Check the DMCA directory entry ${number} (last checked ${s.registration.verifiedOn})`,
        text: 'Look the registration up in the Copyright Office DMCA directory, check that the agent details match, then record the status and today’s date on Moderation → Copyright agent.',
        priority: 'normal',
        dueAt: now + 14 * DAY,
      });
    if (s.registration.status !== 'active')
      await add({
        source: { kind: 'system', id: `dmca-status-${s.registration.verifiedOn}` },
        kind: s.registration.status,
        title: `The DMCA agent registration ${number} was recorded as ${s.registration.status}`,
        text: 'Renew or re-register the designated agent with the Copyright Office, then update Moderation → Copyright agent.',
        priority: 'urgent',
        dueAt: now + 3 * DAY,
      });
  }
}

/** Saves the settings an admin entered (anything malformed stays as it was), with a record in the audit trail. */
export async function saveDmca(db: Db, adminId: string, input: unknown, now = Date.now()): Promise<DmcaSettings> {
  const admin = await requireModerator(db, adminId);
  return db.tx(async (t) => {
    const before = dmcaFrom((await t.get('config', 'dmca'))?.dmca);
    const open = (await t.find('tasks', ['status', '==', 'open'])).filter((x) => x.source.kind === 'system' && x.source.id.startsWith('dmca-'));
    const next = dmcaFrom(merge(before, input));
    const saved: DmcaSettings = { ...next, updatedAt: now, updatedBy: admin.id };
    t.set('config', { id: 'dmca', dmca: saved });
    // reminders this answers are settled: a new deadline, a new check of the directory, active again
    const settled = (id: string) =>
      (id.startsWith('dmca-renew-') && id !== `dmca-renew-${next.registration.renewBy}`) ||
      (id.startsWith('dmca-verify-') && id !== `dmca-verify-${next.registration.verifiedOn}`) ||
      (id.startsWith('dmca-status-') && next.registration.status === 'active');
    for (const task of open) if (settled(task.source.id)) t.set('tasks', { ...task, status: 'dismissed', doneAt: now, doneBy: admin.id, doneNote: 'Settled by a change to the DMCA agent settings.' });
    const changed = (Object.keys(flat(before)) as string[]).filter((k) => flat(before)[k] !== flat(next)[k]);
    audit(t, { adminId: admin.id, action: 'DMCA agent settings changed', targetType: 'config', targetId: 'dmca', before: changed.map((k) => `${k}: ${flat(before)[k]}`).join('; '), after: changed.map((k) => `${k}: ${flat(next)[k]}`).join('; '), reason: changed.length ? `Changed: ${changed.join(', ')}` : 'Saved without changes', userText: '' }, now);
    return saved;
  });
}
/** What came in, laid over what there was (fields left out keep their value). */
function merge(base: DmcaSettings, input: unknown): unknown {
  const i = obj(input);
  return {
    provider: { ...base.provider, ...obj(i.provider) },
    agent: { ...base.agent, ...obj(i.agent) },
    registration: { ...base.registration, ...obj(i.registration) },
    notes: typeof i.notes === 'string' ? i.notes : base.notes,
  };
}
const flat = (s: DmcaSettings): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(s.provider).map(([k, v]) => [`provider.${k}`, String(v)])),
  ...Object.fromEntries(Object.entries(s.agent).map(([k, v]) => [`agent.${k}`, String(v)])),
  ...Object.fromEntries(Object.entries(s.registration).map(([k, v]) => [`registration.${k}`, Array.isArray(v) ? v.join(', ') : String(v)])),
  notes: s.notes ? '(notes)' : '',
});
