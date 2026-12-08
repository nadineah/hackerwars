import { newId, type Db, type Tx } from '../db';
import type { Person, Theme } from '../tables';
import { hides } from './accounts';

/**
 * Every published theme (but those of someone suspended), with its maker, kept in memory for searching. One small document says when anything in it
 * changed, so looking costs one read, and a theme that is hidden is gone from every list at the next look.
 */
export interface Listed {
  theme: Theme;
  by: Person;
}
const FRESH_MS = 10 * 60_000;
const kept = new WeakMap<Db, { rev: string; at: number; list: Promise<Listed[]> }>();

/** Says that the gallery changed (with whatever changes it; suspending someone does too, in server/src/admin.ts). */
export const touchGallery = (t: Tx): void => t.set('gallery', { id: 'rev', to: newId() });

export async function gallery(db: Db): Promise<Listed[]> {
  const rev = (await db.get('gallery', 'rev'))?.to ?? '';
  const now = Date.now();
  const last = kept.get(db);
  if (last && last.rev === rev && now - last.at < FRESH_MS) return last.list;
  const list = load(db);
  kept.set(db, { rev, at: now, list });
  list.catch(() => kept.delete(db)); // a failure is not remembered
  return list;
}

async function load(db: Db): Promise<Listed[]> {
  const themes = await db.find('themes', ['status', '==', 'published']);
  const people = await db.many('people', themes.map((t) => t.ownerId));
  const accounts = await db.many('accounts', themes.map((t) => t.ownerId));
  return themes.flatMap((theme) => {
    const by = people.get(theme.ownerId);
    return by && !hides(accounts.get(theme.ownerId)) ? [{ theme, by }] : [];
  });
}
