import { MAX_COLLECTION_THEMES } from '../../../../theme-core/src';
import { inParts, newId, type Db, type Reads } from '../db';
import { audit, notify } from '../review/records';
import type { Collection } from '../tables';
import { AppError, cleanText, forbidden, notFound, slugify, validateReportDetail } from '../validation';
import { requireModerator, requireUser } from './accounts';
import { gallery, type Listed } from './gallery';
import { listFilter, listOwnThemes, toCard, type ListOptions, type ThemeCard } from './themes';

/**
 * Collections: themes of one maker, bundled under a name, which people can apply together. A collection holds no theme
 * itself. What others see of it is the themes in it that are public at that moment (published, their maker not
 * suspended), and it is listed only while at least SHOWN_FROM of them are. Its name and description are shown at once
 * (the action checks the words first: lib/share.ts), so moderators can make one private, and anyone can report one.
 */
export const COLLECTION_LIMITS = { perPerson: 20, themes: MAX_COLLECTION_THEMES, titleChars: 60, descriptionChars: 280 } as const;
/** A bundle of one is not a collection: with fewer public themes than this, only its maker sees it. */
export const SHOWN_FROM = 2;

export interface CollectionCard {
  id: string;
  slug: string;
  title: string;
  description: string;
  creator: { username: string; official: boolean };
  /** The themes of it that others can see, in its maker's order. */
  themes: ThemeCard[];
  updatedAt: number;
}
/** A collection as its maker (or a moderator) sees it. */
export interface CollectionView extends CollectionCard {
  ownerId: string;
  status: Collection['status'];
  byModerator: boolean;
  /** Whether other people see it now. */
  listed: boolean;
  /** Every theme in it, public or not, in its order. */
  all: ThemeCard[];
}

/** The websites a collection's themes are for, each once, in its order. */
export const sitesOf = (themes: ThemeCard[]): string[] => [...new Set(themes.map((t) => t.siteName))];

const LINK = /\b(?:https?:\/\/|www\.)\S+|\b(?:javascript|data|vbscript|file):/i;
const MARKUP = /<\s*\/?\s*[a-z][^>]*>|<!--/i;

function words(input: { title: unknown; description?: unknown }): { title: string; description: string } {
  const title = cleanText(input.title, COLLECTION_LIMITS.titleChars).replace(/\s+/g, ' ');
  const description = cleanText(input.description, COLLECTION_LIMITS.descriptionChars);
  if (title.length < 3) throw new AppError(400, `Give the collection a name (3 to ${COLLECTION_LIMITS.titleChars} characters).`, 'title');
  if (LINK.test(title) || MARKUP.test(title)) throw new AppError(400, 'The name is plain words: no links or markup.', 'title');
  if (LINK.test(description) || MARKUP.test(description)) throw new AppError(400, 'The description is plain words: no links or markup.', 'description');
  return { title, description };
}

function ids(input: unknown): string[] {
  const list = Array.isArray(input) ? input : [];
  const clean = [...new Set(list.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)))];
  if (clean.length > COLLECTION_LIMITS.themes) throw new AppError(400, `A collection can hold up to ${COLLECTION_LIMITS.themes} themes.`, 'themes');
  return clean;
}

// ------------------------------------------------------------------------------------------ what everyone sees

/**
 * Every public theme, by its id: read and indexed once for whatever is being listed (Codex review 2026-12-27: it was
 * done again for each collection of a list).
 */
type ById = Map<string, Listed>;
const publicById = async (db: Db): Promise<ById> => new Map((await gallery(db)).map((x) => [x.theme.id, x]));

/** A collection's public themes, in its order: from the gallery, so a hidden theme or a suspended maker is never in it. */
function publicThemes(listed: ById, c: Collection): { themes: ThemeCard[]; creator: CollectionCard['creator'] | null } {
  const mine = c.themeIds.flatMap((id) => {
    const x = listed.get(id);
    return x && x.theme.ownerId === c.ownerId ? [x] : [];
  });
  return { themes: mine.map((x) => toCard(x.theme, x.by)), creator: mine[0] ? { username: mine[0].by.username, official: mine[0].by.official } : null };
}

const open = (c: Collection): boolean => c.status === 'public' && c.hiddenBy !== 'moderation';

function cardOf(listed: ById, c: Collection): CollectionCard | null {
  if (!open(c)) return null;
  const { themes, creator } = publicThemes(listed, c);
  if (!creator || themes.length < SHOWN_FROM) return null;
  return { id: c.id, slug: c.slug, title: c.title, description: c.description, creator, themes, updatedAt: c.updatedAt };
}

/** Every collection people can see, the most recently changed first. `q` searches its name, words, maker, websites and themes. */
export async function listPublicCollections(db: Db, opts: { q?: string; username?: string; limit?: number } = {}): Promise<CollectionCard[]> {
  const q = (opts.q ?? '').trim().toLowerCase().slice(0, 80);
  const listed = await publicById(db);
  const cards = (await db.find('collections', ['status', '==', 'public'])).flatMap((c) => cardOf(listed, c) ?? []);
  return cards
    .filter((c) => !opts.username || c.creator.username === opts.username.toLowerCase())
    .filter((c) => !q || [c.title, c.description, c.creator.username, ...sitesOf(c.themes), ...c.themes.map((t) => t.title)].some((x) => x.toLowerCase().includes(q)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, opts.limit ?? Infinity);
}

export type ExploreItem = { kind: 'theme'; theme: ThemeCard } | { kind: 'collection'; collection: CollectionCard };

/**
 * The explore page's list: collections and the themes that are in none of them, together. A collection stands for its
 * themes (the owner, 2026-12-28: a theme of one is not "hanging around freely" as well, and searching or picking a
 * tag shows the collection, not its themes one by one): it is listed when any of its themes is asked for, or when its
 * own name or words are searched for. One ranking for both, the themes' own (repo/themes.ts): a collection stands
 * where its best-placed theme would, then by its themes' likes together, then by its newest theme.
 * `themes`: how many themes were asked for in all, those inside collections too.
 */
export async function listExplore(db: Db, opts: ListOptions = {}): Promise<{ items: ExploreItem[]; themes: number; collections: number; page: number; pages: number }> {
  const pageSize = Math.min(480, Math.max(1, opts.pageSize ?? 12));
  const listed = await publicById(db);
  const asked = listFilter(opts);
  const wanted = new Set([...listed.values()].filter(asked).map((x) => x.theme.id));
  const q = (opts.q ?? '').trim().toLowerCase().slice(0, 80);
  // (a search for a collection's own name finds it when no other filter is set: its themes need not say the words)
  const named = (c: CollectionCard) => !!q && !opts.hostname && !opts.tag && !opts.kind && !opts.appearance && [c.title, c.description].some((x) => x.toLowerCase().includes(q));
  const every = (await db.find('collections', ['status', '==', 'public'])).flatMap((c) => cardOf(listed, c) ?? []);
  const cards = every.filter((c) => c.themes.some((t) => wanted.has(t.id)) || named(c));
  const held = new Set(every.flatMap((c) => c.themes.map((t) => t.id)));
  const UNRANKED = Number.MAX_SAFE_INTEGER;
  type Placed = { item: ExploreItem; rank: number; saves: number; at: number };
  const place = (item: ExploreItem, themes: Listed['theme'][]): Placed => ({
    item,
    rank: Math.min(UNRANKED, ...themes.map((t) => t.rank ?? UNRANKED)),
    saves: themes.reduce((n, t) => n + t.saves, 0),
    at: Math.max(0, ...themes.map((t) => t.publishedAt ?? 0)),
  });
  const all: Placed[] = [
    ...cards.map((c) => place({ kind: 'collection', collection: c }, c.themes.flatMap((t) => listed.get(t.id)?.theme ?? []))),
    ...[...listed.values()].filter((x) => wanted.has(x.theme.id) && !held.has(x.theme.id)).map((x) => place({ kind: 'theme', theme: toCard(x.theme, x.by) }, [x.theme])),
  ];
  all.sort((a, b) => (opts.sort === 'recent' ? 0 : a.rank - b.rank || b.saves - a.saves) || b.at - a.at);
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), pages);
  return { items: all.slice((page - 1) * pageSize, page * pageSize).map((x) => x.item), themes: wanted.size, collections: cards.length, page, pages };
}

async function bySlug(db: Reads, slug: string): Promise<Collection | null> {
  const to = /^[a-z0-9-]{1,80}$/.test(slug) ? await db.get('collectionSlugs', slug) : null;
  return to && db.get('collections', to.to);
}

/** A collection people can see, by its address. One that is private, hidden or too small is the same as "not found". */
export async function getPublicCollection(db: Db, slug: string): Promise<CollectionCard | null> {
  const c = await bySlug(db, slug);
  return c && cardOf(await publicById(db), c);
}
export async function getPublicCollectionById(db: Db, id: string): Promise<CollectionCard | null> {
  const c = /^[0-9a-f-]{36}$/.test(id) ? await db.get('collections', id) : null;
  return c && cardOf(await publicById(db), c);
}

/** The collections people can see that a theme is in (for the theme's own page). */
export async function collectionsWith(db: Db, themeId: string): Promise<CollectionCard[]> {
  const found = await db.find('collections', ['themeIds', 'array-contains', themeId]);
  const listed = found.length ? await publicById(db) : new Map();
  return found.flatMap((c) => cardOf(listed, c) ?? []);
}

// ------------------------------------------------------------------------------------------ what its maker sees

/** One maker's collections as they see them: their themes and the public ones are read once for all of them. */
async function viewsOf(db: Db, ownerId: string, theirs: Collection[]): Promise<CollectionView[]> {
  if (!theirs.length) return [];
  const listed = await publicById(db);
  const own = new Map((await listOwnThemes(db, ownerId)).map((t) => [t.id, t]));
  const by = await db.get('people', ownerId);
  if (!by) throw notFound('That collection');
  return theirs.map((c) => {
    const { themes } = publicThemes(listed, c);
    return {
      id: c.id, slug: c.slug, title: c.title, description: c.description, creator: { username: by.username, official: by.official }, themes, updatedAt: c.updatedAt,
      ownerId: c.ownerId, status: c.status, byModerator: c.hiddenBy === 'moderation', listed: open(c) && themes.length >= SHOWN_FROM, all: c.themeIds.flatMap((id) => own.get(id) ?? []),
    };
  });
}
const viewOf = async (db: Db, c: Collection): Promise<CollectionView> => (await viewsOf(db, c.ownerId, [c]))[0];

export async function listOwnCollections(db: Db, userId: string): Promise<CollectionView[]> {
  return viewsOf(db, userId, (await db.find('collections', ['ownerId', '==', userId])).sort((a, b) => b.updatedAt - a.updatedAt));
}

/** A collection for its maker, or for a moderator, in any state. Anyone else gets "not found". */
export async function getCollectionFor(db: Db, viewer: { id: string; role: 'user' | 'moderator' }, slug: string): Promise<CollectionView> {
  const c = await bySlug(db, slug);
  if (!c || (c.ownerId !== viewer.id && viewer.role !== 'moderator')) throw notFound('That collection');
  return viewOf(db, c);
}

/** The themes someone may put in a collection: their own that were published (one taken offline since stays in, unseen). */
export async function themesToChooseFrom(db: Db, userId: string): Promise<ThemeCard[]> {
  return (await listOwnThemes(db, userId)).filter((t) => t.status !== 'draft');
}

export interface CollectionInput {
  title: unknown;
  description?: unknown;
  themeIds: unknown;
}

/** Makes a collection, or changes one (`id`): its name, its description, and which of the maker's themes are in it, in order. */
export async function saveCollection(db: Db, userId: string, input: CollectionInput, id?: string): Promise<CollectionView> {
  await requireUser(db, userId);
  const w = words(input);
  const themeIds = ids(input.themeIds);
  const saved = await db.tx(async (t) => {
    const mine = await t.find('collections', ['ownerId', '==', userId]);
    const had = id ? mine.find((c) => c.id === id) : undefined;
    if (id && !had) throw notFound('That collection'); // not "forbidden": do not reveal it exists
    if (!had && mine.length >= COLLECTION_LIMITS.perPerson) throw new AppError(400, `You can have up to ${COLLECTION_LIMITS.perPerson} collections.`);
    // (one of a single theme would be seen by its maker alone: it is not made. Owner, 2026-12-28)
    if (!had && themeIds.length < SHOWN_FROM) throw new AppError(400, 'A collection needs at least two themes.', 'themes');
    const themes = await t.many('themes', themeIds);
    for (const themeId of themeIds) {
      const theme = themes.get(themeId);
      // (one already in it stays, whatever became of it; a new one is a theme of theirs that was published)
      if (had?.themeIds.includes(themeId) && theme?.ownerId === userId) continue;
      if (!theme || theme.ownerId !== userId) throw new AppError(400, 'A collection holds your own themes only.', 'themes');
      if (theme.status === 'draft') throw new AppError(400, `“${theme.title}” is not published yet: publish it first, then add it.`, 'themes');
    }
    const now = Date.now();
    if (had) {
      const next: Collection = { ...had, ...w, themeIds, updatedAt: now };
      t.set('collections', next);
      return next;
    }
    // ("new" is the page where one is made)
    const base = slugify(w.title) === 'new' ? 'new-collection' : slugify(w.title);
    let slug = base;
    for (let i = 2; await t.get('collectionSlugs', slug); i++) slug = i < 50 ? `${base}-${i}` : `${base}-${newId().slice(0, 6)}`;
    const next: Collection = { id: newId(), ownerId: userId, slug, ...w, themeIds, status: 'public', hiddenBy: null, createdAt: now, updatedAt: now };
    t.set('collectionSlugs', { id: slug, to: next.id });
    t.set('collections', next);
    return next;
  });
  return viewOf(db, saved);
}

/** Its maker shows it to everyone, or keeps it to themselves. One a moderator made private stays so. */
export async function setCollectionStatus(db: Db, userId: string, id: string, status: Collection['status']): Promise<void> {
  await db.tx(async (t) => {
    const c = await t.get('collections', id);
    if (!c || c.ownerId !== userId) throw notFound('That collection');
    if (status === 'public' && c.hiddenBy === 'moderation') throw forbidden('A moderator made this collection private, so it cannot be made public again.');
    t.set('collections', { ...c, status, updatedAt: Date.now() });
  });
}

/** Deletes the collection only: its themes are not touched. */
export async function deleteCollection(db: Db, userId: string, id: string): Promise<void> {
  await db.tx(async (t) => {
    const c = await t.get('collections', id);
    if (!c || c.ownerId !== userId) throw notFound('That collection');
    t.remove('collections', id);
    t.remove('collectionSlugs', c.slug);
  });
  await inParts(db, 'collectionReports', ['collectionId', '==', id], async (t, docs) => docs.forEach((r) => t.remove('collectionReports', r.id)));
}

/** An account is deleted: its collections go, and the reports it made no longer name it. */
export async function forgetCollectionsOf(db: Db, userId: string): Promise<void> {
  for (const c of await db.find('collections', ['ownerId', '==', userId])) await deleteCollection(db, userId, c.id);
  await inParts(db, 'collectionReports', ['reporterId', '==', userId], async (t, docs) => docs.forEach((r) => t.set('collectionReports', { ...r, reporterId: null })));
}

// ------------------------------------------------------------------------------------------ reports and moderators

/** Someone signed in says a collection's name or description should not be shown. Their second report of it is the same report. */
export async function reportCollection(db: Db, reporterId: string, collectionId: string, detailInput: unknown, now = Date.now()): Promise<{ duplicate: boolean }> {
  await requireUser(db, reporterId);
  const detail = validateReportDetail(detailInput);
  if (!(await getPublicCollectionById(db, collectionId))) throw notFound('That collection');
  return db.tx(async (t) => {
    const id = `${reporterId}_${collectionId}`;
    if ((await t.get('collectionReports', id))?.status === 'open') return { duplicate: true };
    t.set('collectionReports', { id, collectionId, reporterId, detail, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null });
    return { duplicate: false };
  });
}

export interface CollectionReportView {
  id: string;
  collectionId: string;
  title: string;
  description: string;
  slug: string;
  owner: string;
  detail: string;
  createdAt: number;
}

export async function listCollectionReports(db: Db, moderatorId: string): Promise<CollectionReportView[]> {
  await requireModerator(db, moderatorId);
  const waiting = (await db.find('collectionReports', ['status', '==', 'open'])).sort((a, b) => a.createdAt - b.createdAt);
  const cols = await db.many('collections', waiting.map((r) => r.collectionId));
  const people = await db.many('people', [...cols.values()].map((c) => c.ownerId));
  return waiting.flatMap((r) => {
    const c = cols.get(r.collectionId);
    return c ? [{ id: r.id, collectionId: c.id, title: c.title, description: c.description, slug: c.slug, owner: people.get(c.ownerId)?.username ?? '', detail: r.detail, createdAt: r.createdAt }] : [];
  });
}

/** The collections a moderator made private, the latest change first: where one is allowed again (the Moderation page). */
export async function listHiddenCollections(db: Db, moderatorId: string): Promise<{ id: string; title: string; slug: string; owner: string; updatedAt: number }[]> {
  await requireModerator(db, moderatorId);
  const hidden = (await db.find('collections', ['hiddenBy', '==', 'moderation'])).sort((a, b) => b.updatedAt - a.updatedAt);
  const people = await db.many('people', hidden.map((c) => c.ownerId));
  return hidden.map((c) => ({ id: c.id, title: c.title, slug: c.slug, owner: people.get(c.ownerId)?.username ?? '', updatedAt: c.updatedAt }));
}

/**
 * A moderator makes a collection private (its maker is told, and cannot make it public again), or lets it be shown
 * again. Its themes are not touched: each is its own matter. The reports of it that were waiting are answered with it.
 */
export async function moderateCollection(db: Db, moderatorId: string, collectionId: string, action: 'hide' | 'show' | 'dismiss', reason = '', now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  await db.tx(async (t) => {
    const reports = (await t.find('collectionReports', ['collectionId', '==', collectionId])).filter((r) => r.status === 'open');
    const c = await t.get('collections', collectionId);
    if (!c) throw notFound('That collection');
    for (const r of reports) t.set('collectionReports', { ...r, status: action === 'hide' ? 'actioned' : 'dismissed', resolvedBy: moderatorId, resolvedAt: now });
    if (action === 'dismiss') return;
    const hide = action === 'hide';
    if (hide === (c.hiddenBy === 'moderation')) return;
    t.set('collections', { ...c, status: hide ? 'private' : c.status, hiddenBy: hide ? 'moderation' : null, updatedAt: now });
    audit(t, { adminId: moderatorId, action: hide ? 'collection made private' : 'collection allowed again', targetType: 'collection', targetId: c.id, before: `${c.status} · ${c.title}`, after: hide ? 'private (moderation)' : c.status, reason: cleanText(reason, 2000), userText: '' }, now);
    notify(
      t,
      hide
        ? { userId: c.ownerId, kind: 'removed', themeId: null, title: `Your collection “${c.title}” was made private`, text: 'A moderator found that its name or description does not follow the community guidelines. Only you can see it now. Its themes are not affected.' }
        : { userId: c.ownerId, kind: 'restored', themeId: null, title: `Your collection “${c.title}” can be public again`, text: 'A moderator looked at it again. You can make it public from My themes.' },
      false,
      now,
    );
  });
}
