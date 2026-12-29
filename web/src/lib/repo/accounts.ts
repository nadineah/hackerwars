import { createHash } from 'node:crypto';
import { funName, funUsername } from '../fun-names';
import { inParts, newId, type Db, type Reads, type Tx } from '../db';
import { removeFiles } from '../files';
import type { Account, Person } from '../tables';
import { AppError, cleanBio, forbidden, notFound, unauthorized, validateDisplayName, validateUsername } from '../validation';
import { touchGallery } from './gallery';
import { deleteTheme } from './themes';
import { forgetCollectionsOf } from './collections';

export interface User {
  id: string;
  email: string;
  role: 'user' | 'moderator';
  createdAt: number;
}

/** What other people may see. Never contains an email address. */
export interface Profile {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  avatarId: string | null;
  official: boolean;
  createdAt: number;
}

const toProfile = (p: Person): Profile => ({ userId: p.id, username: p.username, displayName: p.displayName, bio: p.bio, avatarId: p.avatarId, official: p.official, createdAt: p.createdAt });

const lists = (emails: unknown, email: string): boolean => Array.isArray(emails) && emails.some((e) => String(e).trim().toLowerCase() === email.trim().toLowerCase());

/** The admins (admin dashboard) are also who looks at reports. Always read from the database, never from a cookie. */
export const isAdmin = async (db: Reads, email: string): Promise<boolean> => lists((await db.get('config', 'admins'))?.emails, email);

/** Whether someone may sign in: everyone once it is open; until then admins, testers, and whoever was invited from the waitlist. */
export async function letIn(db: Reads, email: string): Promise<boolean> {
  const door = await db.get('config', 'door');
  if (door?.open === true || lists(door?.emails, email) || (await isAdmin(db, email))) return true;
  // invited from the waitlist
  return (await db.get('waitlist', createHash('sha256').update(email.trim().toLowerCase()).digest('hex')))?.invitedAt !== undefined;
}

/** Stopped altogether (a payment dispute, child safety): they cannot sign in. */
export const isSuspended = async (db: Reads, userId: string): Promise<boolean> => (await db.get('accounts', userId))?.frozen === true;
/** Stopped, or suspended in the admin dashboard: nothing of theirs is shown, and they may not share. */
export const isHidden = async (db: Reads, userId: string): Promise<boolean> => hides(await db.get('accounts', userId));
export const hides = (a: Account | null | undefined): boolean => a?.frozen === true || a?.noSharing === true;

/** A handle to start with ("velvet-otter-42"). It is NOT derived from the email address. */
async function randomUsername(t: Tx): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const candidate = funUsername([...crypto.getRandomValues(new Uint32Array(3))] as [number, number, number]);
    if (!(await t.get('names', candidate))) return candidate;
  }
  // (twenty taken in a row: a plain one that cannot be)
  for (let i = 0; i < 20; i++) {
    const candidate = `creator-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`;
    if (!(await t.get('names', candidate))) return candidate;
  }
  throw new AppError(500, 'Could not allocate a username.');
}

/** Makes someone's record here (if there is one already: that one). */
export async function createUser(db: Db, input: { id?: string; email: string; name?: string | null }): Promise<User> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new AppError(400, 'Enter a valid email address.', 'email');
  const id = input.id ?? newId();
  await db.tx(async (t) => {
    if (await t.get('people', id)) return;
    const username = await randomUsername(t);
    // Their name (shown to them only): the provider's if any, otherwise the handle's two words (never the email).
    const displayName = (input.name ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40) || funName(username) || 'New creator';
    t.set('people', { id, email, username, displayName, bio: '', avatarId: null, official: false, createdAt: Date.now() });
    t.set('names', { id: username, to: id });
  });
  return (await getUserById(db, id))!;
}

export async function getUserById(db: Reads, id: string): Promise<User | null> {
  const p = await db.get('people', id);
  return p && { id: p.id, email: p.email, role: (await isAdmin(db, p.email)) ? 'moderator' : 'user', createdAt: p.createdAt };
}

export async function getProfile(db: Reads, userId: string): Promise<Profile | null> {
  const p = await db.get('people', userId);
  return p && toProfile(p);
}
export async function getProfileByUsername(db: Reads, username: string): Promise<Profile | null> {
  const name = username.trim().toLowerCase();
  const to = /^[a-z0-9_-]{1,40}$/.test(name) ? await db.get('names', name) : null;
  return to && !(await isHidden(db, to.to)) ? getProfile(db, to.to) : null;
}

async function changePerson(t: Tx, p: Person, change: Partial<Person>): Promise<void> {
  const username = change.username ?? p.username;
  const taken = await t.get('names', username);
  if (taken && taken.to !== p.id) throw new AppError(409, 'That username is already taken.', 'username');
  if (username !== p.username) t.remove('names', p.username);
  t.set('names', { id: username, to: p.id });
  t.set('people', { ...p, ...change });
  touchGallery(t);
}

export async function updateProfile(db: Db, userId: string, input: { username: string; displayName: string; bio: string }): Promise<Profile> {
  await db.tx(async (t) => {
    const p = await t.get('people', userId);
    if (!p) throw notFound('That profile');
    // An official account may keep its own reserved handle (and still edit its name/bio); nobody else can take one.
    const username = validateUsername(input.username, { allowReserved: p.official && input.username.trim().toLowerCase() === p.username });
    await changePerson(t, p, { username, displayName: validateDisplayName(input.displayName), bio: cleanBio(input.bio) });
  });
  return (await getProfile(db, userId))!;
}

/** Sets the avatar to a media item the user owns (or clears it with null). */
export async function setAvatar(db: Db, userId: string, mediaId: string | null): Promise<void> {
  await db.tx(async (t) => {
    const p = await t.get('people', userId);
    if (!p) throw unauthorized();
    if (mediaId && (await t.get('media', mediaId))?.ownerId !== userId) throw forbidden('You can only use your own images.');
    t.set('people', { ...p, avatarId: mediaId });
  });
}

/**
 * Deletes the account and everything it owns (profile, themes, versions, saves, uploads...). Reports the person filed
 * stay, without their name; moderation history is kept. In steps, with the person last: interrupted, it can be started
 * again; so each step also deletes the files of its pictures. (Their plan is cancelled first: close-account.ts.) Returns
 * the pictures that are gone.
 */
export async function deleteAccount(db: Db, userId: string): Promise<string[]> {
  const person = await db.get('people', userId);
  if (!person) throw unauthorized();
  const gone: string[] = [];
  const remove = async (ids: string[]) => {
    await removeFiles(ids);
    gone.push(...ids);
  };
  await forgetCollectionsOf(db, userId);
  for (const theme of await db.find('themes', ['ownerId', '==', userId])) await remove(await deleteTheme(db, userId, theme.id));
  await inParts(db, 'saves', ['userId', '==', userId], async (t, saves) => {
    const themes = await t.many('themes', saves.map((x) => x.themeId));
    for (const x of themes.values()) t.set('themes', { ...x, saves: Math.max(0, x.saves - 1) });
    for (const x of saves) t.remove('saves', x.id);
  });
  await inParts(db, 'reports', ['reporterId', '==', userId], async (t, reports) => reports.forEach((r) => t.set('reports', { ...r, reporterId: null })));
  // (the record of where they signed in goes too; their Firebase sign-in is deleted by deleteAccountAction, which ends them all)
  await inParts(db, 'webSessions', ['uid', '==', userId], async (t, sessions) => sessions.forEach((s) => t.remove('webSessions', s.id)));
  await inParts(db, 'media', ['ownerId', '==', userId], async (t, media) => {
    // a picture someone else's theme uses too (the same one, uploaded by both) stays, as theirs
    const ids: string[] = [];
    const heirs = new Map<string, string | null>();
    for (const m of media) {
      if (!m.hash || (await t.get('pictures', m.hash))?.mediaId !== m.id) continue;
      heirs.set(m.id, (await t.find('themes', ['pictures', 'array-contains', m.hash])).find((x) => x.ownerId !== userId)?.ownerId ?? null);
    }
    for (const m of media) {
      const heir = heirs.get(m.id);
      if (heir) t.set('media', { ...m, ownerId: heir });
      else t.remove('media', m.id);
      if (heir === null) t.remove('pictures', m.hash!);
      if (!heir) ids.push(m.id);
    }
    return () => remove(ids);
  });
  await db.tx(async (t) => {
    // (they may have changed their name meanwhile)
    t.remove('names', (await t.get('people', userId))?.username ?? person.username);
    t.remove('people', userId);
    touchGallery(t);
  });
  return gone;
}

export async function requireUser(db: Reads, userId: string | null | undefined): Promise<User> {
  const u = userId ? await getUserById(db, userId) : null;
  if (!u) throw unauthorized();
  return u;
}

export async function requireModerator(db: Reads, userId: string | null | undefined): Promise<User> {
  const u = await requireUser(db, userId);
  if (u.role !== 'moderator') throw forbidden('Moderators only.');
  return u;
}

/** The accurately labelled studio account that owns the starter themes. Created by the seed script only. */
export async function ensureOfficialAccount(db: Db, input: { email: string; username: string; displayName: string; bio: string }): Promise<Profile> {
  const existing = (await db.find('people', ['email', '==', input.email]))[0];
  const { id } = existing ?? (await createUser(db, { email: input.email, name: input.displayName }));
  await db.tx(async (t) => changePerson(t, (await t.get('people', id))!, { username: input.username, displayName: input.displayName, bio: input.bio, official: true }));
  return (await getProfile(db, id))!;
}
