import { contact } from '../contact';
import type { Reads } from '../db';
import { isAdmin, isHidden } from '../repo/accounts';
import type { Person } from '../tables';
import { AppError } from '../validation';

/**
 * Whether people may share with the public. Until everything here is in place (and an admin then opens it), only admins
 * and invited testers can, whether or not sign-ups are open.
 */
export interface Check {
  label: string;
  ok: boolean;
  todo: string;
}
const set = (name: string): boolean => (process.env.SAFETY_SECRETS ?? '').split(',').includes(name);

export async function readiness(db: Reads): Promise<{ checks: Check[]; ready: boolean; open: boolean }> {
  const c = await db.get('config', 'safety');
  const checks: Check[] = [
    { label: 'Recognising known material (PhotoDNA)', ok: set('PHOTODNA_KEY'), todo: 'Apply to Microsoft, then add the key.' },
    { label: 'Reporting to NCMEC', ok: process.env.SAFETY_NCMEC === 'live' && set('NCMEC_USER') && set('NCMEC_PASSWORD'), todo: process.env.SAFETY_NCMEC === 'test' ? 'It is on NCMEC’s test system. Switch to the real one after testing.' : 'Register with NCMEC, then add the username and password.' },
    { label: 'Reporting contact', ok: !!c?.firstName && !!c.lastName, todo: 'Fill in who NCMEC should contact, below.' },
    { label: 'Locked storage of its own for evidence', ok: !!process.env.EVIDENCE_BUCKET && process.env.SAFETY_WORKER === 'own', todo: 'Create the bucket and the worker’s own account.' },
    { label: 'Emails to you', ok: set('RESEND_API_KEY'), todo: 'Set up Resend, then add the key.' },
  ];
  const ready = checks.every((x) => x.ok);
  return { checks, ready, open: ready && c?.open === true };
}

/** Throws unless this person may upload and share. */
export async function requireSharing(db: Reads, person: Pick<Person, 'id' | 'email' | 'sharingPaused'> | null): Promise<void> {
  if (!person) throw new AppError(401, 'Please sign in to continue.');
  // (it does not say why)
  if (person.sharingPaused || (await isHidden(db, person.id))) throw new AppError(403, `Sharing is turned off for your account. Write to ${(await contact(db)).support} if you have a question.`);
  if (process.env.NODE_ENV !== 'production' || (await readiness(db)).open) return;
  const testers = (await db.get('config', 'door'))?.emails ?? [];
  if (testers.some((e) => String(e).trim().toLowerCase() === person.email.toLowerCase()) || (await isAdmin(db, person.email))) return;
  throw new AppError(403, 'Sharing isn’t open to everyone yet.');
}
