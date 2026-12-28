import {
  LIMITS,
  THEME_FORMAT_VERSION,
  pictureHashes,
  siteName,
  themeTarget,
  validateCommunityCss,
  swapWebFonts,
  webFontNote,
  validatePathScope,
  versionHash,
  MAX_SHARED_SCRIPT_CHARS,
  scriptFindings,
  type ThemeScript,
  type Appearance,
  type LicenseId,
  type PathScope,
  type ThemeVersionPayload,
  type ThemeVersionSummary,
} from '../../../../theme-core/src';
import { createHash } from 'node:crypto';
import { inParts, newId, type Db, type Reads, type Tx } from '../db';
import { audit, notify } from '../review/records';
import { missingPictures } from '../pictures';
import type { GoneTheme, Issue, MetaSnapshot, Person, Preview, Submission, Theme, ThemeStatus, Version, VersionState } from '../tables';
import { AppError, cleanChangeNotes, cleanCompatNotes, cleanDescription, forbidden, normalizeTags, notFound, slugify, validateAppearance, validateTitle } from '../validation';
import { hides, isHidden, requireUser } from './accounts';
import { gallery, touchGallery, type Listed } from './gallery';
import { THEME_LICENSE } from '../license';

// ------------------------------------------------------------------------------------------ shapes

export type { ThemeStatus, VersionState };

/** The CSS alone (stored normalized, so spacing and comments do not change it): what takenDown remembers. */
const cssFingerprint = (css: string): string => createHash('sha256').update(css).digest('hex');
const takenDownId = (ownerId: string, cssHash: string): string => `${ownerId}_${cssHash}`;

export interface ThemeCard {
  id: string;
  slug: string;
  title: string;
  hostname: string;
  siteName: string;
  tags: string[];
  appearance: Appearance;
  status: ThemeStatus;
  /** (never their name: that is private, only the username is public) */
  creator: { userId: string; username: string; official: boolean };
  previewMediaId: string | null;
  saveCount: number;
  version: number | null;
  updatedAt: number;
  publishedAt: number | null;
}

export interface VersionInfo {
  id: string;
  version: number;
  state: VersionState;
  pathScope: PathScope;
  css: string;
  /** Its JavaScript, when it has one. */
  script?: ThemeScript | null;
  changeNotes: string;
  hash: string;
  validationStatus: 'valid' | 'invalid';
  validationReport: { errors: Issue[]; warnings: Issue[] };
  minExtensionVersion: string | null;
  createdAt: number;
  publishedAt: number | null;
}

export interface ThemeDetail extends ThemeCard {
  description: string;
  license: LicenseId;
  compatNotes: string;
  unpublishedBy: 'owner' | 'moderation' | null;
  /** Hidden because of a copyright notice. */
  forCopyright: boolean;
  previews: Preview[];
  /** The version the public (and the extension) gets: the published one. */
  current: VersionInfo | null;
  /** The version being edited, if any (owner view only). */
  draft: VersionInfo | null;
  versions: { id: string; version: number; state: VersionState; publishedAt: number | null; changeNotes: string }[];
}

const MAX_THEMES_PER_USER = 30;
const MIN_EXTENSION_VERSION = '0.2.0';

type Searchable = 'previewIds' | 'pictures' | 'appealed';
/** Saves a theme, with the fields it is searched by kept right. */
export function putTheme(t: Tx, theme: Omit<Theme, Searchable> & Partial<Pick<Theme, Searchable>>): void {
  t.set('themes', { ...theme, previewIds: theme.previews.map((p) => p.mediaId), pictures: [...new Set(theme.versions.flatMap((v) => v.pictures))], appealed: theme.check?.state === 'appealed' });
}

function toVersion(v: Version, theme: Theme): VersionInfo {
  const s = theme.versions.find((x) => x.id === v.id)!;
  return { id: v.id, version: v.version, state: s.state, pathScope: v.pathScope, css: v.css, script: v.script ?? null, changeNotes: v.changeNotes, hash: v.hash, validationStatus: v.validationStatus, validationReport: v.validationReport, minExtensionVersion: v.minExtensionVersion, createdAt: v.createdAt, publishedAt: s.publishedAt };
}

// ------------------------------------------------------------------------------------------ cards / queries

const byRole = (roles: Preview['role'][]) => (a: Preview, b: Preview) => roles.indexOf(a.role) - roles.indexOf(b.role) || a.position - b.position;
/** The picture a theme is shown by. */
export const cardPreview = (t: Theme): string | null => [...t.previews].sort(byRole(['after', 'extra', 'before']))[0]?.mediaId ?? null;

export const toCard = (t: Theme, by: Person): ThemeCard => ({
  id: t.id,
  slug: t.slug,
  title: t.title,
  hostname: t.hostname,
  siteName: siteName(t.hostname),
  tags: t.tags,
  appearance: t.appearance,
  status: t.status,
  creator: { userId: by.id, username: by.username, official: by.official },
  previewMediaId: cardPreview(t),
  saveCount: t.saves,
  version: t.versions.find((v) => v.id === t.currentVersionId)?.version ?? null,
  updatedAt: t.updatedAt,
  publishedAt: t.publishedAt,
});

/** Whether other people can see a theme. */
export const isPublic = async (db: Reads, t: Theme | null): Promise<boolean> => t?.status === 'published' && !(await isHidden(db, t.ownerId));

async function toCards(db: Reads, themes: Theme[]): Promise<ThemeCard[]> {
  const people = await db.many('people', themes.map((t) => t.ownerId));
  return themes.flatMap((t) => {
    const by = people.get(t.ownerId);
    return by ? [toCard(t, by)] : [];
  });
}

export interface ListOptions {
  q?: string;
  hostname?: string;
  tag?: string;
  /** What the theme is for (a tag from KINDS in lib/tags.ts), applied on top of `tag`. */
  kind?: string;
  appearance?: Appearance;
  sort?: 'recent' | 'saved';
  page?: number;
  pageSize?: number;
}

const newestFirst = (a: Theme, b: Theme) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);
/** Ranked themes first, lowest rank first; unranked ones after them, all alike. */
const byRank = (a: Theme, b: Theme) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);

/** Whether a published theme is among what a list was asked for: its website, look, tag, kind, and the words searched for. */
export function listFilter(opts: ListOptions): (x: Listed) => boolean {
  const tag = opts.tag?.toLowerCase();
  const kind = opts.kind?.toLowerCase();
  const q = (opts.q ?? '').trim().toLowerCase().slice(0, 80);
  return ({ theme: t, by }) =>
    (!opts.hostname || t.hostname === opts.hostname) &&
    (!opts.appearance || t.appearance === opts.appearance) &&
    (!tag || t.tags.includes(tag)) &&
    (!kind || t.tags.includes(kind)) &&
    // Also match the friendly site name ("wiki" -> en.wikipedia.org), not just the hostname.
    (!q || [t.title, t.description, t.tags.join(' '), t.hostname, by.username, siteName(t.hostname)].some((x) => x.toLowerCase().includes(q)));
}

/** Public gallery listing. ONLY published themes ever appear here. */
export async function listPublishedThemes(db: Db, opts: ListOptions = {}): Promise<{ items: ThemeCard[]; total: number; page: number; pages: number; pageSize: number }> {
  const pageSize = Math.min(48, Math.max(1, opts.pageSize ?? 12));
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const found = (await gallery(db)).filter(listFilter(opts));
  // most saved: our curation first (Theme.rank), then real saves
  found.sort((a, b) => (opts.sort === 'saved' ? byRank(a.theme, b.theme) || b.theme.saves - a.theme.saves : 0) || newestFirst(a.theme, b.theme));
  // (a page past the end shows the last one, not an empty page that says nothing was published)
  const pages = Math.max(1, Math.ceil(found.length / pageSize));
  const shown = Math.min(page, pages);
  return { items: found.slice((shown - 1) * pageSize, shown * pageSize).map((x) => toCard(x.theme, x.by)), total: found.length, page: shown, pages, pageSize };
}

export async function listFeatured(db: Db, limit = 6): Promise<ThemeCard[]> {
  // "Featured" is just the most saved (real data), then newest. Nothing is hand-picked or invented.
  return (await listPublishedThemes(db, { sort: 'saved', pageSize: limit })).items;
}

export async function listThemesByCreator(db: Db, username: string): Promise<ThemeCard[]> {
  const theirs = (await gallery(db)).filter((x) => x.by.username === username.toLowerCase());
  return theirs.sort((a, b) => newestFirst(a.theme, b.theme)).map((x) => toCard(x.theme, x.by));
}

function countEach(values: string[]): [string, number][] {
  const n = new Map<string, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The filter options actually in use, so the UI only offers choices that have results. */
export async function galleryFacets(db: Db): Promise<{ hostnames: { hostname: string; name: string; count: number }[]; tags: { tag: string; count: number }[] }> {
  const themes = (await gallery(db)).map((x) => x.theme);
  return {
    hostnames: countEach(themes.map((t) => t.hostname)).map(([hostname, count]) => ({ hostname, name: siteName(hostname), count })),
    tags: countEach(themes.flatMap((t) => t.tags)).slice(0, 24).map(([tag, count]) => ({ tag, count })),
  };
}

// ------------------------------------------------------------------------------------------ details

/** The listing as its maker is editing it (theme review: their edits wait here until an admin approves them). */
export const workingMeta = (t: Theme): MetaSnapshot => t.draftMeta ?? { title: t.title, description: t.description, tags: t.tags, appearance: t.appearance, compatNotes: t.compatNotes, previews: t.previews };
/** The theme as its maker sees it: their working copy of the listing over the published one. */
const asOwnerSees = (t: Theme): Theme => (t.draftMeta ? { ...t, ...t.draftMeta } : t);
/** Versions anyone else may know of: the published one and earlier published ones. */
export const isReleased = (state: VersionState): boolean => state === 'published' || state === 'retired';

async function loadDetail(db: Reads, raw: Theme, opts: { includeDraft: boolean }): Promise<ThemeDetail> {
  const theme = opts.includeDraft ? asOwnerSees(raw) : raw;
  const by = await db.get('people', theme.ownerId);
  if (!by) throw notFound('That theme');
  const draftId = opts.includeDraft ? theme.versions.find((v) => v.state === 'draft')?.id : undefined;
  const currentId = theme.status === 'published' ? theme.currentVersionId : null;
  const docs = await db.many('versions', [draftId, currentId].flatMap((id) => id ?? []));
  const draft = docs.get(draftId ?? '');
  const current = docs.get(currentId ?? '');
  return {
    ...toCard(theme, by),
    description: theme.description,
    license: theme.license,
    compatNotes: theme.compatNotes,
    unpublishedBy: theme.unpublishedBy,
    forCopyright: !!theme.copyrightAt,
    previews: [...theme.previews].sort(byRole(['before', 'after', 'extra'])),
    // (other people only get the CSS by downloading the theme: what is not here cannot end up on a page)
    current: current ? { ...toVersion(current, theme), ...(opts.includeDraft ? {} : { css: '' }), ...(theme.versions.find((x) => x.id === current.id)?.scriptRevoked ? { script: null } : {}) } : null,
    draft: draft ? toVersion(draft, theme) : null,
    versions: theme.versions.filter((v) => opts.includeDraft || isReleased(v.state)).map((v) => ({ id: v.id, version: v.version, state: v.state, publishedAt: v.publishedAt, changeNotes: v.changeNotes })),
  };
}

async function bySlug(db: Reads, slug: string): Promise<Theme | null> {
  const to = /^[a-z0-9-]{1,80}$/.test(slug) ? await db.get('slugs', slug) : null;
  return to && db.get('themes', to.to);
}

/** A published theme by slug. Drafts and unpublished themes are indistinguishable from "not found". */
export async function getPublishedThemeBySlug(db: Reads, slug: string): Promise<ThemeDetail | null> {
  const theme = await bySlug(db, slug);
  return theme && (await isPublic(db, theme)) ? loadDetail(db, theme, { includeDraft: false }) : null;
}

async function ownedTheme(db: Reads, userId: string, themeId: string): Promise<Theme> {
  const theme = await db.get('themes', themeId);
  if (!theme || theme.ownerId !== userId) throw notFound('That theme'); // not "forbidden": do not reveal it exists
  return theme;
}

/** The owner's own view of a theme in any state. Everyone else gets "not found", never "forbidden". */
export async function getThemeForOwner(db: Reads, userId: string, themeId: string): Promise<ThemeDetail> {
  return loadDetail(db, await ownedTheme(db, userId, themeId), { includeDraft: true });
}

/** The owner's theme by slug, in any state. Anyone else gets "not found". */
export async function getOwnedThemeBySlug(db: Reads, userId: string, slug: string): Promise<ThemeDetail> {
  const theme = await bySlug(db, slug);
  if (!theme || theme.ownerId !== userId) throw notFound('That theme');
  return loadDetail(db, theme, { includeDraft: true });
}

export async function listOwnThemes(db: Reads, userId: string): Promise<ThemeCard[]> {
  return toCards(db, (await db.find('themes', ['ownerId', '==', userId])).map(asOwnerSees).sort((a, b) => b.updatedAt - a.updatedAt));
}

// ------------------------------------------------------------------------------------------ inputs

export interface ThemeMetaInput {
  title: unknown;
  description?: unknown;
  hostname: unknown;
  tags?: unknown;
  appearance: unknown;
  /** Ignored: every theme is CC0 (lib/license.ts). Still accepted so older callers keep working. */
  license?: unknown;
  compatNotes?: unknown;
}
export interface VersionInput {
  css: unknown;
  pathScope: unknown;
  changeNotes?: unknown;
  /** Its JavaScript: `{ code, about, siteCode? }`, as an object or as the JSON text a form sends; absent or empty: none. */
  script?: unknown;
}

/** A version's script as it is stored: its text and what it is said to do, trimmed; null when there is none. */
export function readScript(input: unknown): ThemeScript | null {
  let v = input;
  if (typeof v === 'string') {
    if (!v.trim()) return null;
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const code = typeof o.code === 'string' ? o.code.trim() : '';
  if (!code) return null;
  // (kept a little past the limit so that the check can say it is too long, not cut it silently)
  return { code: code.slice(0, MAX_SHARED_SCRIPT_CHARS + 1), about: typeof o.about === 'string' ? o.about.replace(/\s+/g, ' ').trim().slice(0, 600) : '', ...(o.siteCode === true ? { siteCode: true } : {}) };
}

function validateMeta(input: ThemeMetaInput): { title: string; description: string; hostname: string; tags: string[]; appearance: Appearance; license: LicenseId; compatNotes: string } {
  const target = themeTarget(input.hostname);
  if ('problem' in target) throw new AppError(400, target.problem, 'hostname');
  return {
    title: validateTitle(input.title),
    description: cleanDescription(input.description),
    hostname: target.hostname,
    tags: normalizeTags(input.tags),
    appearance: validateAppearance(input.appearance),
    license: THEME_LICENSE, // every theme, whatever was sent (lib/license.ts)
    compatNotes: cleanCompatNotes(input.compatNotes),
  };
}

type Evaluated = Pick<Version, 'css' | 'pathScope' | 'hash' | 'validationStatus' | 'validationReport' | 'changeNotes' | 'script'>;

/** Validates CSS + scope for a specific host. Returns what to store, even when invalid (so drafts can be saved). */
async function evaluateVersion(hostname: string, input: VersionInput): Promise<Evaluated> {
  // (fonts from Google Fonts are left out of a shared theme, with a close match instead: theme-core webfonts.ts)
  const fonts = swapWebFonts(typeof input.css === 'string' ? input.css : '');
  const raw = fonts.css;
  const report = validateCommunityCss(raw);
  const fontNote = fonts.swapped.length ? [{ code: 'web-fonts', message: webFontNote(fonts.swapped) }] : [];
  const scopeIssues = validatePathScope(input.pathScope);
  const pathScope = scopeIssues.length === 0 ? (input.pathScope as PathScope) : ({ mode: 'all' } as PathScope);
  // its script, if it has one: what the scan blocks makes the version invalid; what it flags is for the reviewer
  const script = readScript(input.script);
  const found = script ? scriptFindings(script, hostname) : [];
  const where = (x: { lines?: number[] }) => (x.lines?.length ? ` (line${x.lines.length === 1 ? '' : 's'} ${x.lines.join(', ')} of the script)` : '');
  const scriptErrors = found.filter((x) => x.severity === 'block').map((x) => ({ code: `script-${x.code}`, message: `The script: ${x.message}${where(x)}` }));
  const scriptNotes = found.filter((x) => x.severity === 'flag').map((x) => ({ code: `script-${x.code}`, message: `The script: ${x.message}${where(x)}` }));
  const errors = [...report.errors, ...scopeIssues.map((i) => ({ code: 'scope', message: i.message })), ...scriptErrors];
  const valid = report.ok && scopeIssues.length === 0 && scriptErrors.length === 0;
  const css = valid ? report.css : raw.slice(0, LIMITS.cssBytes * 2);
  // (as plain data, and not more of it than anyone reads)
  const plain = (issues: Issue[]): Issue[] => issues.slice(0, 50).map((i) => ({ code: i.code, message: i.message.slice(0, 500), ...(i.line === undefined ? {} : { line: i.line }) }));
  return { css, pathScope, script, hash: await versionHash({ hostname, pathScope, css, script }), validationStatus: valid ? 'valid' : 'invalid', validationReport: { errors: plain(errors), warnings: plain([...fontNote, ...report.warnings, ...scriptNotes]) }, changeNotes: cleanChangeNotes(input.changeNotes) };
}

async function uniqueSlug(t: Tx, title: string): Promise<string> {
  const base = slugify(title);
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await t.get('slugs', slug))) return slug;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

// ------------------------------------------------------------------------------------------ drafts

/** Writes a draft version, and gives what the theme says about it. */
function putDraft(t: Tx, id: string, themeId: string, version: number, hostname: string, v: Evaluated): Theme['versions'][number] {
  t.set('versions', { id, themeId, version, hostname, ...v, formatVersion: THEME_FORMAT_VERSION, minExtensionVersion: MIN_EXTENSION_VERSION, createdAt: Date.now() });
  return { id, version, state: 'draft', publishedAt: null, changeNotes: v.changeNotes, cssHash: cssFingerprint(v.css), pictures: pictureHashes(v.css), ...(v.script?.code ? { script: true } : {}) };
}

export async function createDraft(db: Db, userId: string, meta: ThemeMetaInput, version: VersionInput): Promise<ThemeDetail> {
  await requireUser(db, userId);
  const official = !!(await db.get('people', userId))?.official;
  const m = validateMeta(meta);
  const v = await evaluateVersion(m.hostname, version);
  const id = await db.tx(async (t) => {
    // (an official account, such as Web Whimsy Studio's curated library, is not held to the per-person limit)
    if (!official && (await t.find('themes', ['ownerId', '==', userId])).length >= MAX_THEMES_PER_USER) throw new AppError(400, `You can have up to ${MAX_THEMES_PER_USER} themes.`);
    const slug = await uniqueSlug(t, m.title);
    const themeId = newId();
    const now = Date.now();
    t.set('slugs', { id: slug, to: themeId });
    putTheme(t, {
      id: themeId, ownerId: userId, slug, ...m, status: 'draft', unpublishedBy: null, hiddenAt: null, clearedVersionId: null, currentVersionId: null,
      versions: [putDraft(t, newId(), themeId, 1, m.hostname, v)], previews: [], saves: 0, check: null, createdAt: now, updatedAt: now, publishedAt: null,
    });
    return themeId;
  });
  return getThemeForOwner(db, userId, id);
}

/** Changes a theme of someone's own, and gives it as it then is. */
async function changeOwn(db: Db, userId: string, themeId: string, change: (theme: Theme, t: Tx) => Theme | Promise<Theme>): Promise<ThemeDetail> {
  await db.tx(async (t) => {
    const theme = await ownedTheme(t, userId, themeId);
    const next = await change(theme, t);
    putTheme(t, { ...next, updatedAt: Date.now() });
    if (theme.status === 'published' || next.status === 'published') touchGallery(t);
  });
  return getThemeForOwner(db, userId, themeId);
}

/** Owner-only. The target website is fixed once a theme exists; everything else about the listing can change. */
export function updateMeta(db: Db, userId: string, themeId: string, meta: Omit<ThemeMetaInput, 'hostname'>): Promise<ThemeDetail> {
  return changeOwn(db, userId, themeId, (theme) => {
    // (into the working copy: the published listing only changes when an admin approves: lib/review)
    const { title, description, tags, appearance, compatNotes } = validateMeta({ ...meta, hostname: theme.hostname });
    return { ...theme, draftMeta: { ...workingMeta(theme), title, description, tags, appearance, compatNotes } };
  });
}

/**
 * Saves CSS/scope into the working draft version. A theme that has never been published edits version 1;
 * a published one gets (or reuses) a NEW draft version, so the live version is never touched until the
 * creator explicitly publishes.
 */
export async function saveDraftVersion(db: Db, userId: string, themeId: string, input: VersionInput): Promise<ThemeDetail> {
  const v = await evaluateVersion((await ownedTheme(db, userId, themeId)).hostname, input);
  return changeOwn(db, userId, themeId, (theme, t) => {
    const had = theme.versions.find((x) => x.state === 'draft');
    const rest = theme.versions.filter((x) => x !== had);
    const number = had?.version ?? Math.max(0, ...rest.map((x) => x.version)) + 1;
    return { ...theme, versions: [putDraft(t, had?.id ?? newId(), themeId, number, theme.hostname, v), ...rest] };
  });
}

// ------------------------------------------------------------------------------------------ previews

export function addPreview(db: Db, userId: string, themeId: string, mediaId: string, role: Preview['role'], alt: string): Promise<ThemeDetail> {
  return changeOwn(db, userId, themeId, async (theme, t) => {
    const m = await t.get('media', mediaId);
    if (!m) throw notFound('That image');
    if (m.ownerId !== userId) throw forbidden('You can only use images you uploaded.');
    if (!['before', 'after', 'extra'].includes(role)) throw new AppError(400, 'Unknown preview type.');
    const working = workingMeta(theme);
    if (working.previews.length >= 8) throw new AppError(400, 'A theme can have up to 8 preview images.');
    // One "before" and one "after" at most: a new one replaces the old.
    const rest = working.previews.filter((p) => role === 'extra' || p.role !== role);
    const position = Math.max(-1, ...rest.map((p) => p.position)) + 1;
    return { ...theme, draftMeta: { ...working, previews: [...rest, { id: newId(), mediaId, role, position, alt: cleanDescription(alt).slice(0, 140) }] } };
  });
}

export function removePreview(db: Db, userId: string, themeId: string, previewId: string): Promise<ThemeDetail> {
  return changeOwn(db, userId, themeId, (theme) => {
    const working = workingMeta(theme);
    return { ...theme, draftMeta: { ...working, previews: working.previews.filter((p) => p.id !== previewId) } };
  });
}

// ------------------------------------------------------------------------------------------ publishing

export interface PublishChecks {
  ok: boolean;
  problems: string[];
}

/** What must be true before publishing, so the UI can show a checklist and the server can enforce it. */
export async function publishChecks(db: Reads, userId: string, themeId: string, permissionConfirmed: boolean): Promise<PublishChecks> {
  const t = await getThemeForOwner(db, userId, themeId);
  const raw = (await db.get('themes', themeId))!;
  const changed = !!t.draft || metaChanged(raw);
  const problems: string[] = [];
  // (a theme never published may have only a version sent for review before: it can be sent again)
  if (!t.draft && !t.current && !raw.versions.length) problems.push('There is no CSS to publish yet.');
  if (t.draft && t.draft.validationStatus !== 'valid') problems.push('The CSS has problems that must be fixed first.');
  if (t.draft && (await missingPictures(db, t.draft.css)).length) problems.push('A picture in this theme is missing. Share it again from the extension.');
  if (t.previews.length === 0) problems.push('Add at least one screenshot: choose a file above, then press Add screenshot.');
  if (!permissionConfirmed) problems.push('Confirm that you have the right to share this theme and its screenshots.');
  if (t.status === 'unpublished' && t.unpublishedBy === 'moderation') problems.push('This theme was unpublished by a moderator and cannot be republished.');
  else if (t.draft && (await db.get('takenDown', takenDownId(userId, cssFingerprint(t.draft.css))))) problems.push('A moderator took this CSS down, so it cannot be published again.');
  if (t.status === 'published' && !changed) problems.push('There are no unpublished changes to publish.');
  // An owner-unpublished theme with no pending edit has nothing new to publish: it is brought back with "Republish".
  if (t.status === 'unpublished' && t.unpublishedBy !== 'moderation' && !changed) problems.push('Use "Publish" in My library to bring back the published version, or edit it first to publish changes.');
  return { ok: problems.length === 0, problems };
}

/** Whether the maker's working copy of the listing differs from the published listing. */
export const metaChanged = (t: Theme): boolean => !!t.draftMeta && JSON.stringify(t.draftMeta) !== JSON.stringify({ ...workingMeta({ ...t, draftMeta: null }) });

/**
 * Publishes the working draft straight away, WITHOUT review: only for official accounts (Web Whimsy Studio's own
 * library, from the server-side seed script). Everyone else's themes are published only by an admin approving a
 * submission (lib/review), through publishApprovedIn below.
 */
export async function publish(db: Db, userId: string, themeId: string, opts: { permissionConfirmed: boolean }, allow?: (t: ThemeDetail) => void): Promise<ThemeDetail> {
  await db.tx((t) => publishIn(t, userId, themeId, opts, allow));
  return getThemeForOwner(db, userId, themeId);
}

export async function publishIn(t: Tx, userId: string, themeId: string, opts: { permissionConfirmed: boolean }, allow?: (t: ThemeDetail) => void): Promise<void> {
  if (!(await t.get('people', userId))?.official) throw forbidden('Themes are published after review.');
  const checks = await publishChecks(t, userId, themeId, opts.permissionConfirmed);
  if (!checks.ok) throw new AppError(400, checks.problems[0], 'publish');
  allow?.(await getThemeForOwner(t, userId, themeId));
  const theme = await ownedTheme(t, userId, themeId);
  const draft = theme.versions.find((v) => v.state === 'draft');
  if (!draft && !metaChanged(theme)) throw new AppError(400, 'There is no draft version to publish.');
  const now = Date.now();
  const versions = theme.versions.map((v): typeof v => (v === draft ? { ...v, state: 'published', publishedAt: now } : v.state === 'published' && draft ? { ...v, state: 'retired' } : v));
  putTheme(t, { ...theme, ...workingMeta(theme), draftMeta: null, status: 'published', unpublishedBy: null, currentVersionId: draft?.id ?? theme.currentVersionId, publishedAt: theme.publishedAt ?? now, updatedAt: now, versions });
  touchGallery(t);
}

/**
 * Publishes exactly the version and listing an admin approved (lib/review/admin.ts), all at once: the version becomes the
 * published one (the one before it is retired), the listing becomes the submitted one. The maker's later edits, if any,
 * stay in their working copy. Throws, changing nothing, unless the version is still the frozen, submitted one.
 */
export async function publishApprovedIn(t: Tx, sub: Pick<Submission, 'themeId' | 'versionId' | 'meta'>, now: number): Promise<void> {
  const theme = await t.get('themes', sub.themeId);
  if (!theme) throw notFound('That theme');
  const entry = theme.versions.find((v) => v.id === sub.versionId);
  if (entry?.state !== 'pending') throw new AppError(409, 'That version is no longer the one that was submitted.');
  if (theme.heldBy || (theme.status === 'unpublished' && theme.unpublishedBy === 'moderation')) throw new AppError(409, 'The theme is held or was taken down by a moderator.');
  const versions = theme.versions.map((v): typeof v => (v.id === sub.versionId ? { ...v, state: 'published', publishedAt: now } : v.state === 'published' ? { ...v, state: 'retired' } : v));
  const later = theme.draftMeta && JSON.stringify(theme.draftMeta) !== JSON.stringify(sub.meta) ? theme.draftMeta : null;
  putTheme(t, { ...theme, ...sub.meta, draftMeta: later, status: 'published', unpublishedBy: null, currentVersionId: sub.versionId, pendingSubmissionId: null, publishedAt: theme.publishedAt ?? now, updatedAt: now, versions });
  touchGallery(t);
}

/** Owner takes their own theme offline. (Moderators use unpublishByModerator.) */
export function unpublishByOwner(db: Db, userId: string, themeId: string): Promise<ThemeDetail> {
  return changeOwn(db, userId, themeId, (theme) => {
    if (theme.status !== 'published') throw new AppError(400, 'This theme is not published.');
    return { ...theme, status: 'unpublished', unpublishedBy: 'owner' };
  });
}

/** Owner brings back a theme THEY unpublished (never one a moderator removed). */
export function republishByOwner(db: Db, userId: string, themeId: string): Promise<ThemeDetail> {
  return changeOwn(db, userId, themeId, (theme) => {
    if (theme.status !== 'unpublished') throw new AppError(400, 'This theme is not unpublished.');
    if (theme.unpublishedBy === 'moderation') throw forbidden('A moderator unpublished this theme, so it cannot be republished.');
    if (!theme.currentVersionId) throw new AppError(400, 'There is no published version to bring back.');
    return { ...theme, status: 'published', unpublishedBy: null };
  });
}

/** Owner deletes the theme and its previews. Returns the pictures whose files can go. */
/**
 * A theme that was public and is deleted leaves a small record (repo/gone.ts): what it was, the fingerprints of its
 * pictures, when. No picture, no stylesheet, no name.
 */
export function goneRecord(theme: Theme, now: number): GoneTheme | null {
  const wasPublic = theme.publishedAt !== null || theme.versions.some((v) => v.publishedAt !== null || v.state === 'published' || v.state === 'retired');
  if (!wasPublic) return null;
  const pictures = [...new Set([...(theme.pictures ?? []), ...theme.versions.flatMap((v) => v.pictures ?? [])])].slice(0, 400);
  return { id: theme.id, slug: theme.slug, hostname: theme.hostname, pictures, publishedAt: theme.publishedAt, deletedAt: now, uid: theme.ownerId, marks: [], blockedAt: null };
}

export async function deleteTheme(db: Db, userId: string, themeId: string): Promise<string[]> {
  const pictures = await db.tx(async (t) => {
    const theme = await ownedTheme(t, userId, themeId);
    if (theme.heldBy) throw new AppError(409, 'This theme is being looked at, and cannot be deleted right now.');
    // The review records stay (lib/review); a submission still waiting is withdrawn. What was submitted goes with the
    // theme, unless a safety hold needs it kept (its incident decides when it may go).
    // (every search first: a transaction may not search a table it has already written to)
    const theirs = await t.find('submissions', ['submitterId', '==', userId]);
    const subs = theirs.filter((s) => s.themeId === themeId);
    const held = subs.filter((s) => s.restricted || s.incidentId);
    const keptVersions = new Set(held.map((s) => s.versionId));
    // a screenshot can be shared with their other themes: their working copies and their submissions use it too
    const otherThemes = (await t.find('themes', ['ownerId', '==', userId])).filter((x) => x.id !== themeId);
    // (it leaves the collections it was in: repo/collections.ts)
    const collections = await t.find('collections', ['themeIds', 'array-contains', themeId]);
    const keptMedia = new Set([
      ...held.flatMap((s) => s.meta.previews.map((p) => p.mediaId)),
      ...theirs.filter((s) => s.themeId !== themeId).flatMap((s) => s.meta.previews.map((p) => p.mediaId)),
      ...otherThemes.flatMap((x) => x.draftMeta?.previews.map((p) => p.mediaId) ?? []),
    ]);
    const now = Date.now();
    for (const s of subs) if (['SUBMITTED', 'PROCESSING', 'PENDING_REVIEW', 'CHECK_ERROR'].includes(s.status)) t.set('submissions', { ...s, status: 'WITHDRAWN', updatedAt: now, queued: [] });
    // Preview images nothing else uses.
    const gone: string[] = [];
    for (const id of new Set([...theme.previewIds, ...(theme.draftMeta?.previews.map((p) => p.mediaId) ?? [])])) {
      if (keptMedia.has(id)) continue;
      const others = (await t.find('themes', ['previewIds', 'array-contains', id])).some((x) => x.id !== themeId);
      if (!others && !(await t.find('people', ['avatarId', '==', id], { limit: 1 })).length) gone.push(id);
    }
    for (const id of gone) t.remove('media', id);
    for (const c of collections) t.set('collections', { ...c, themeIds: c.themeIds.filter((x) => x !== themeId), updatedAt: now });
    for (const v of theme.versions) if (!keptVersions.has(v.id)) t.remove('versions', v.id);
    // a theme that was public leaves a small record, so that someone who still has it can report it (repo/gone.ts);
    // its link stays its own (no later theme gets it), so that such a report is never about another theme
    const left = goneRecord(theme, now);
    if (left) t.set('goneThemes', left);
    else t.remove('slugs', theme.slug);
    t.remove('themes', themeId);
    // (kept for the moderators' history: what it was, as nothing else of it is left)
    audit(t, { adminId: userId, action: 'deleted', targetType: 'theme', targetId: themeId, before: `${theme.status} · ${theme.title} · ${theme.hostname}`, after: 'deleted', reason: '', userText: '' }, now);
    // and in their own Notification Center (they did it: no count, no email)
    notify(t, { userId, kind: 'deleted', themeId: null, title: `“${theme.title}” was deleted`, text: theme.versions.some((v) => v.state === 'published' || v.state === 'retired') ? 'It is no longer in the public library, and its versions and screenshots are gone. People who already applied it keep their copy.' : 'The draft and its screenshots are gone. The design in your extension is not touched.' }, false, now);
    touchGallery(t);
    return gone;
  });
  for (const table of ['saves', 'reports'] as const) await inParts(db, table, ['themeId', '==', themeId], async (t, docs) => docs.forEach((x) => t.remove(table, x.id)));
  return pictures;
}

// ------------------------------------------------------------------------------------------ saves ("My library")

const saveId = (userId: string, themeId: string): string => `${userId}_${themeId}`;

export async function saveTheme(db: Db, userId: string, themeId: string): Promise<void> {
  await requireUser(db, userId);
  await db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    if (!theme || !(await isPublic(t, theme))) throw notFound('That theme');
    const id = saveId(userId, themeId);
    if (await t.get('saves', id)) return;
    t.set('saves', { id, userId, themeId, createdAt: Date.now() });
    t.set('themes', { ...theme, saves: theme.saves + 1 });
    touchGallery(t);
  });
}

/** Removing from your collection never touches the theme itself. */
export async function unsaveTheme(db: Db, userId: string, themeId: string): Promise<void> {
  await db.tx(async (t) => {
    const id = saveId(userId, themeId);
    if (!(await t.get('saves', id))) return;
    const theme = await t.get('themes', themeId);
    t.remove('saves', id);
    if (theme) t.set('themes', { ...theme, saves: Math.max(0, theme.saves - 1) });
    touchGallery(t);
  });
}

export async function isSavedBy(db: Reads, userId: string, themeId: string): Promise<boolean> {
  return (await db.get('saves', saveId(userId, themeId))) !== null;
}

/** Saved themes, including ones that are no longer available (status says so). */
export async function listSaved(db: Reads, userId: string): Promise<ThemeCard[]> {
  const saves = (await db.find('saves', ['userId', '==', userId])).sort((a, b) => b.createdAt - a.createdAt);
  const themes = await db.many('themes', saves.map((x) => x.themeId));
  const accounts = await db.many('accounts', [...themes.values()].map((t) => t.ownerId));
  const seen = (t: Theme): Theme => (t.status === 'published' && hides(accounts.get(t.ownerId)) ? { ...t, status: 'unpublished' } : t);
  return toCards(db, saves.flatMap((x) => themes.get(x.themeId) ?? []).map(seen));
}

// ------------------------------------------------------------------------------------------ extension payload

/** What anyone may know about a published version. */
export async function getVersionSummary(db: Reads, themeId: string, versionId?: string): Promise<ThemeVersionSummary | null> {
  const p = await getVersionPayload(db, themeId, versionId);
  if (!p) return null;
  const { css, ...rest } = p;
  return { ...rest, cssBytes: css.length, pictures: pictureHashes(css) };
}

/** Whether someone has downloaded a theme (the server counts those: POST /themes/{id}). */
export async function hasDownloaded(db: Reads, userId: string, themeId: string): Promise<boolean> {
  const a = await db.get('accounts', userId);
  return a?.frozen !== true && !!a?.themes?.had?.includes(themeId);
}

/**
 * The exact, versioned payload the browser extension installs, for someone who has downloaded the theme. Only PUBLISHED themes are served; an
 * unpublished or moderated theme can no longer be newly installed. A specific version may be requested
 * (retired versions stay fetchable so an existing install can be re-verified). The stored hash is
 * recomputed from the stored data, so a tampered or corrupted row is never served.
 */
export async function getVersionPayload(db: Reads, themeId: string, versionId?: string): Promise<ThemeVersionPayload | null> {
  const t = await db.get('themes', themeId);
  if (!t || !(await isPublic(db, t))) return null;
  // (only versions that were published: never a draft, nor one waiting for review or turned down)
  const known = t.versions.find((v) => v.id === (versionId ?? t.currentVersionId) && isReleased(v.state));
  const v = known && (await db.get('versions', known.id));
  if (!v || v.themeId !== themeId || v.validationStatus !== 'valid') return null;
  return payloadOf(db, t, v, known.publishedAt ?? v.createdAt);
}

/** A version as the extension takes it, whatever its state (the callers decide who may have it). */
export async function payloadOf(db: Reads, t: Theme, v: Version, publishedAt: number): Promise<ThemeVersionPayload | null> {
  const recomputed = await versionHash({ hostname: v.hostname, pathScope: v.pathScope, css: v.css, formatVersion: v.formatVersion, script: v.script });
  if (recomputed !== v.hash) throw new AppError(500, 'Stored theme failed its integrity check.');
  // (its script was withdrawn by an administrator: the look is handed out without it, under the look's own fingerprint)
  const revoked = !!v.script?.code && !!t.versions.find((x) => x.id === v.id)?.scriptRevoked;
  const creator = await db.get('people', t.ownerId);
  if (!creator) return null;
  return {
    formatVersion: v.formatVersion,
    themeId: t.id,
    versionId: v.id,
    version: v.version,
    slug: t.slug,
    title: t.title,
    // (the format has a display name; it carries the public username, as a name is private)
    creator: { username: creator.username, displayName: `@${creator.username}` },
    appearance: t.appearance,
    license: t.license,
    hostname: v.hostname,
    pathScope: v.pathScope,
    css: v.css,
    ...(v.script?.code && !revoked ? { script: v.script } : {}),
    hash: revoked ? await versionHash({ hostname: v.hostname, pathScope: v.pathScope, css: v.css, formatVersion: v.formatVersion }) : v.hash,
    minExtensionVersion: v.minExtensionVersion ?? undefined,
    publishedAt: new Date(publishedAt).toISOString(),
  };
}

/**
 * Who may fetch an uploaded image. Preview images of PUBLISHED themes and avatars are public; everything
 * else (previews of drafts / unpublished themes, orphan uploads) is visible only to its owner and moderators.
 * Image ids are unguessable UUIDs, but visibility is still enforced rather than relying on secrecy.
 */
export async function mediaVisibleTo(db: Reads, mediaId: string, viewer: { id: string; role: 'user' | 'moderator' } | null): Promise<boolean> {
  const m = /^[0-9a-f-]{36}$/.test(mediaId) ? await db.get('media', mediaId) : null;
  if (!m || m.heldBy) return false;
  if (viewer && (viewer.id === m.ownerId || viewer.role === 'moderator')) return true;
  if (await isHidden(db, m.ownerId)) return false;
  if ((await db.find('themes', ['previewIds', 'array-contains', mediaId])).some((t) => t.status === 'published')) return true;
  return (await db.find('people', ['avatarId', '==', mediaId], { limit: 1 })).length > 0;
}

// ------------------------------------------------------------------------------------------ moderation (saved with its report and log entry)

/** Takes a reported theme out of sight until a moderator has looked (its owner cannot put it back meanwhile). */
export function hideForReview(t: Tx, theme: Theme, now: number): void {
  putTheme(t, { ...theme, status: 'unpublished', unpublishedBy: 'moderation', hiddenAt: now, updatedAt: now });
  touchGallery(t);
}

/** The same, because of a copyright notice: its maker is told so. */
export function hideForCopyright(t: Tx, theme: Theme, now: number): void {
  hideForReview(t, { ...theme, copyrightAt: now }, now);
}

/** A moderator found nothing wrong: it is back, and reports no longer hide this version of it. */
export function restoreAfterReview(t: Tx, theme: Theme): void {
  if (theme.hiddenAt === null || theme.heldBy) return;
  putTheme(t, { ...theme, status: 'published', unpublishedBy: null, hiddenAt: null, copyrightAt: null, clearedVersionId: theme.currentVersionId });
  touchGallery(t);
}

/** Its CSS stays taken down for its owner: deleting the theme and publishing the same CSS again does not bring it back. */
export function unpublishByModerator(t: Tx, theme: Theme, now: number): void {
  putTheme(t, { ...theme, status: 'unpublished', unpublishedBy: 'moderation', hiddenAt: null, updatedAt: now });
  for (const v of theme.versions) t.set('takenDown', { id: takenDownId(theme.ownerId, v.cssHash), createdAt: now });
  touchGallery(t);
}
