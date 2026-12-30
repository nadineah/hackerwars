import {
  INTEGRATION_PROTOCOL_VERSION as PROTOCOL,
  LIMITS,
  THEME_FORMAT_VERSION,
  describePathScope,
  MAX_PICTURES,
  pictureHashes,
  siteName,
  themeTarget,
  validateCommunityCss,
  validatePathScope,
  versionAtLeast,
  versionHash,
  type ErrorCode,
  type ExportedDraft,
  type ExtError,
  type ExtResponse,
  type InstallState,
  type InstalledTheme,
  type MyDesign,
  type PathScope,
  type ThemeVersionSummary,
  type CollectionThemeResult,
  MAX_COLLECTION_THEMES,
  MAX_SHARED_SCRIPT_CHARS,
} from '../../theme-core/src';
import { changedSinceInstall, type Design } from '../shared/types';
import { placePictures, readPictures, type Pictures } from './pictures';

/**
 * The extension's side of the website integration. It answers ONLY the documented messages, only from the
 * configured website origins, and treats everything the website (or the theme server) says as untrusted input:
 * every field is re-validated here, the CSS is re-checked with the same parser the website used, the integrity hash
 * is recomputed, and nothing is installed until the user confirms in an extension-owned window naming the website. (A preview
 * installs nothing: it opens a new tab, says so there, and is gone when that page is.)
 */

export interface Req {
  requestId: string;
  origin: string;
  /** What the theme is. Its CSS is only downloaded once the person has said yes. */
  payload: ThemeVersionSummary;
  state: InstallState;
  /** An earlier version of the same theme that is already installed (changed: the person has changed theirs, by hand or with the AI). */
  installed?: { version: number; versionId: string; enabled: boolean; changed?: boolean };
  windowId?: number;
  /** The tab whose page shows the confirmation (instead of a window of its own). */
  tabId?: number;
  /** Only the confirmation the extension opened knows it: a website that frames the confirmation page itself cannot use it. */
  key?: string;
  /** Moving from over the page to a window of its own: the page letting go of it meanwhile is not a no. */
  popping?: boolean;
  createdAt: number;
  message?: string;
  code?: ErrorCode;
  designId?: string;
  /** A collection was asked for: all of its themes, in one confirmation (`payload` is its first). */
  many?: Many;
}

/** A collection's themes as one request: what each is, what is installed of it, and what became of it once answered. */
export interface Many {
  collectionId: string;
  /** (its address on the website: the Library links to it) */
  slug: string;
  title: string;
  creator: string;
  /** Themes of it this extension cannot take (malformed, too new, for a website themes cannot be for): left out. */
  dropped: number;
  /** How many more themes a free account may take (null: no such limit, or not known). */
  left: number | null;
  items: {
    payload: ThemeVersionSummary;
    installed?: Req['installed'];
    /** This very version is installed and on: nothing to do. */
    had: boolean;
    result?: CollectionThemeResult;
  }[];
}

export interface Draft {
  origin: string;
  draft: ExportedDraft;
  createdAt: number;
}

export interface Deps {
  allowedOrigins: () => string[];
  extensionVersion: () => string;
  fetch: typeof fetch;
  now: () => number;
  randomId: () => string;
  loadRequests: () => Promise<Record<string, Req>>;
  saveRequests: (r: Record<string, Req>) => Promise<void>;
  loadDrafts: () => Promise<Record<string, Draft>>;
  saveDrafts: (d: Record<string, Draft>) => Promise<void>;
  /** Opens the confirmation: over the page that asked (tabId) when it can, else in a window of its own (resolves with its id). */
  openConfirm: (requestId: string, key: string, tabId?: number) => Promise<number | undefined>;
  /** Takes the confirmation off a page again. */
  closeInPage?: (tabId: number) => Promise<void>;
  closeWindow: (id: number) => Promise<void>;
  communityDesigns: () => Promise<Design[]>;
  /** Every design the person made themselves (not themes taken from the library). */
  ownDesigns: () => Promise<Design[]>;
  /** A design as it goes to the website for sharing (its pictures with it). */
  draftOf: (design: Design) => Promise<ExportedDraft>;
  /** A submitted version and its pictures, for a moderator signed in to the extension (the server decides). */
  downloadReview: (origin: string, submissionId: string) => Promise<{ json: unknown } | { whyNot: string }>;
  install: (design: Design) => Promise<{ displacedIds: string[] }>;
  remove: (host: string, id: string) => Promise<void>;
  /** Open tabs on the exact hostname, with their URLs. */
  tabsOn: (hostname: string) => Promise<{ id: number; url: string }[]>;
  /** The CSS of a theme this person has taken, or why it cannot be had. */
  downloadCss: (origin: string, themeId: string, versionId: string, preview?: boolean) => Promise<{ css: string } | { whyNot: string }>;
  /** Opens a new tab on the theme's website and shows it there. */
  openPreview: (p: { url: string; design: Design; art: Record<string, string>; page: string }) => Promise<void>;
  fetchPictures: (hashes: string[], origin: string) => Promise<Pictures>;
  /** The theme's CSS with its pictures kept in this browser. */
  withPictures: (css: string, pictures: Pictures) => Promise<string>;
  /** Whether this person may take this theme from the library now: '' if so, else why not. */
  mayTake: (themeId: string) => Promise<string>;
  /** How many more themes a free account may take (null: no such limit, or not known). Only said in a collection's confirmation. */
  themesLeft?: () => Promise<number | null>;
  /** Marks themes that were installed already as part of the collection they were now applied with. */
  joinCollection?: (origin: string, themeIds: string[], collection: { id: string; title: string; slug: string }) => Promise<void>;
  /** Signs the extension in, if it is the sign-in it asked for. */
  signIn: (state: string, given: { token: string } | { refreshToken: string }) => Promise<boolean>;
  /** The website signed out: signs out when signed in as `uid` (true: it did). */
  signOut: (uid: string) => Promise<boolean>;
  /** Does that tab's content script report this design as really applied right now? */
  appliedIn: (tabId: number, designId: string) => Promise<boolean>;
}

export const REQUEST_TTL_MS = 5 * 60_000;
export const DRAFT_TTL_MS = 10 * 60_000;
const RETAIN_MS = 30 * 60_000;
const MAX_PAYLOAD_BYTES = 200_000;
/** (a collection's answer holds every theme's summary, each with its script, if it has one) */
const MAX_COLLECTION_BYTES = 800_000;
const UUID = /^[0-9a-f-]{36}$/;
const err = (code: ErrorCode, message: string): ExtError => ({ ok: false, code, message });

const originOf = (pattern: string): string | null => {
  try {
    const u = new URL(pattern.replace(/\/\*$/, '/'));
    return u.origin;
  } catch {
    return null;
  }
};
/** `externally_connectable.matches` patterns -> exact origins. A pattern that is not a plain origin is ignored. */
export const originsFromMatches = (matches: string[] | undefined): string[] =>
  (matches ?? []).filter((m) => /^https?:\/\/[^*/]+\/\*$/.test(m)).map((m) => originOf(m)).filter((o): o is string => !!o);

// ------------------------------------------------------------------------------------------ main entry

export async function handleExternal(raw: unknown, sender: { origin?: string; id?: string; url?: string; tab?: { id?: number }; frameId?: number }, deps: Deps): Promise<ExtResponse> {
  // Only web pages from the allowed origins. Other extensions have `sender.id`; they are refused.
  const origin = sender.origin ?? (sender.url ? safeOrigin(sender.url) : undefined);
  if (sender.id || !origin || !deps.allowedOrigins().includes(origin)) return err('forbidden-origin', 'This website is not allowed to talk to the extension.');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return err('bad-request', 'Malformed request.');
  const msg = raw as Record<string, unknown>;
  if (typeof msg.type !== 'string') return err('bad-request', 'Missing request type.');
  if (msg.protocol !== PROTOCOL) return err('unsupported-protocol', `This extension speaks protocol ${PROTOCOL}.`);

  switch (msg.type) {
    case 'whimsyweb:ping':
      return { ok: true, protocol: PROTOCOL, extensionVersion: deps.extensionVersion(), capabilities: ['install-theme', 'preview-theme', 'installed-list', 'draft-export', 'my-designs', 'review-preview', 'install-collection'] };
    case 'whimsyweb:install':
      return install(msg, origin, deps, sender.frameId === 0 ? sender.tab?.id : undefined);
    case 'whimsyweb:install-collection':
      return installCollection(msg, origin, deps, sender.frameId === 0 ? sender.tab?.id : undefined);
    case 'whimsyweb:preview':
      return preview(msg, origin, deps);
    case 'whimsyweb:status':
      return status(msg, origin, deps);
    case 'whimsyweb:installed':
      return installed(origin, deps);
    case 'whimsyweb:get-draft':
      return getDraft(msg, origin, deps);
    case 'whimsyweb:uninstall':
      return uninstall(msg, origin, deps);
    case 'whimsyweb:my-designs':
      return myDesigns(deps);
    case 'whimsyweb:share-design':
      return shareDesign(msg, origin, deps);
    case 'whimsyweb:review-preview':
      return reviewPreview(msg, origin, deps);
    case 'whimsyweb:sign-in':
      return (await deps.signIn(String(msg.state), typeof msg.refreshToken === 'string' ? { refreshToken: msg.refreshToken } : { token: String(msg.token) })) ? { ok: true, signedIn: true } : err('declined', 'That sign-in has expired. Click “Sign in” in the extension again.');
    case 'whimsyweb:sign-out':
      return { ok: true, signedOut: await deps.signOut(typeof msg.uid === 'string' ? msg.uid : '') };
    default:
      return err('bad-request', 'Unknown request type.');
  }
}

const safeOrigin = (u: string): string | undefined => {
  try {
    return new URL(u).origin;
  } catch {
    return undefined;
  }
};

// ------------------------------------------------------------------------------------------ requests store

async function load(deps: Deps): Promise<Record<string, Req>> {
  const all = await deps.loadRequests();
  const now = deps.now();
  let changed = false;
  for (const [id, r] of Object.entries(all)) {
    // A confirmation nobody answered becomes "declined" rather than blocking every later install.
    // (one being carried out, a collection's themes one after another, is not timed out under it)
    if (r.state === 'awaiting-confirmation' && now - r.createdAt > REQUEST_TTL_MS && !answering.has(id)) {
      all[id] = { ...r, state: 'declined', message: 'The confirmation window was not answered in time.' };
      if (r.windowId !== undefined) void deps.closeWindow(r.windowId).catch(() => undefined);
      if (r.tabId !== undefined) void deps.closeInPage?.(r.tabId).catch(() => undefined);
      changed = true;
    }
    if (now - r.createdAt > RETAIN_MS) {
      delete all[id];
      changed = true;
    }
  }
  if (changed) await deps.saveRequests(all);
  return all;
}

// ------------------------------------------------------------------------------------------ install

type Validated = { ok: true; payload: ThemeVersionSummary } | ExtError;

/** Everything about a theme is checked here and in cssProblem, regardless of what the website promised. */
export function validateSummary(raw: unknown, want: { themeId: string; versionId?: string }, extensionVersion: string): Validated {
  if (!raw || typeof raw !== 'object') return err('invalid-theme', 'The theme data is malformed.');
  const p = raw as Partial<ThemeVersionSummary>;
  const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (p.formatVersion !== THEME_FORMAT_VERSION) return err('invalid-theme', 'This theme uses a format this extension does not understand.');
  if (!str(p.themeId, 40) || p.themeId !== want.themeId) return err('invalid-theme', 'The theme does not match the request.');
  if (!str(p.versionId, 40) || (want.versionId && p.versionId !== want.versionId)) return err('invalid-theme', 'The version does not match the request.');
  if (!Number.isInteger(p.version) || (p.version as number) < 1) return err('invalid-theme', 'Bad version number.');
  if (!str(p.title, 100) || !str(p.slug, 100) || !p.creator || !str(p.creator.displayName, 100) || !str(p.creator.username, 60)) return err('invalid-theme', 'Missing theme details.');
  if (p.appearance !== 'light' && p.appearance !== 'dark' && p.appearance !== 'mixed') return err('invalid-theme', 'Bad appearance.');
  const target = themeTarget(p.hostname);
  if ('problem' in target) return err('unsupported-target', target.problem);
  if (target.hostname !== p.hostname) return err('invalid-theme', 'Bad target website.');
  if (validatePathScope(p.pathScope).length) return err('invalid-theme', 'The page scope is not valid.');
  if (!Number.isInteger(p.cssBytes) || !str(p.hash, 80)) return err('invalid-theme', 'Missing theme details.');
  if (!Array.isArray(p.pictures) || p.pictures.length > MAX_PICTURES || !p.pictures.every((h) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h))) return err('invalid-theme', 'Bad pictures.');
  if (p.minExtensionVersion && !versionAtLeast(extensionVersion, p.minExtensionVersion)) return err('too-old', `This theme needs extension version ${p.minExtensionVersion} or newer.`);
  // its JavaScript, when it has one: text of a sane size (whether it is the approved one is the hash's to say: cssProblem)
  if (p.script !== undefined && (!p.script || typeof p.script !== 'object' || !str(p.script.code, MAX_SHARED_SCRIPT_CHARS) || typeof p.script.about !== 'string' || p.script.about.length > 1000)) return err('invalid-theme', 'The theme\'s script is malformed.');
  return { ok: true, payload: p as ThemeVersionSummary };
}

/** The CSS that was downloaded for a theme: safe, and the very one it said it has? */
async function cssProblem(css: string, p: ThemeVersionSummary): Promise<ExtError | null> {
  if (css.length > LIMITS.cssBytes * 2) return err('invalid-theme', 'The style sheet is too large.');
  const report = validateCommunityCss(css);
  if (!report.ok) return err('invalid-theme', `The style sheet failed the safety checks: ${report.errors[0]?.message ?? 'invalid'}`);
  // (the hash covers the script too: a theme whose script is not the one that was approved does not install)
  if ((await versionHash({ hostname: p.hostname, pathScope: p.pathScope, css, script: p.script })) !== p.hash) return err('integrity', 'The theme did not match its integrity hash.');
  return pictureHashes(css).every((h) => p.pictures.includes(h)) ? null : err('invalid-theme', 'A picture is missing.');
}

function fetchPayload(origin: string, themeId: string, versionId: string | undefined, deps: Deps): Promise<{ ok: true; json: unknown } | ExtError> {
  return fetchJson(`${origin}/api/v1/themes/${themeId}${versionId ? `?version=${versionId}` : ''}`, MAX_PAYLOAD_BYTES, 'theme', deps);
}

async function fetchJson(url: string, maxBytes: number, what: 'theme' | 'collection', deps: Deps): Promise<{ ok: true; json: unknown } | ExtError> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await deps.fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return err('unavailable', `This ${what} is no longer available.`);
    if (!res.ok) return err('network', `The theme server answered ${res.status}.`);
    const text = await res.text();
    if (text.length > maxBytes) return err('invalid-theme', `The ${what} is unexpectedly large.`);
    try {
      return { ok: true, json: JSON.parse(text) };
    } catch {
      return err('invalid-theme', 'The theme server sent something that is not JSON.');
    }
  } catch {
    return err('network', `Could not download the ${what}.`);
  } finally {
    clearTimeout(timer);
  }
}

/** The theme a message is about, checked. */
async function lookUp(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<Validated> {
  const themeId = String(msg.themeId);
  const versionId = msg.versionId as string | undefined;
  const got = await fetchPayload(origin, themeId, versionId, deps);
  return got.ok ? validateSummary(got.json, { themeId, versionId }, deps.extensionVersion()) : got;
}
function badIds(msg: Record<string, unknown>): ExtError | null {
  if (typeof msg.themeId !== 'string' || !UUID.test(msg.themeId)) return err('bad-request', 'Bad theme id.');
  if (msg.versionId !== undefined && (typeof msg.versionId !== 'string' || !UUID.test(msg.versionId))) return err('bad-request', 'Bad version id.');
  return null;
}

/** What a request remembers of the person's installed one (changed: they have changed it, by hand or with the AI). */
const installedOf = (d: Design): NonNullable<Req['installed']> => ({ version: d.community!.version, versionId: d.community!.versionId, enabled: d.enabled, ...(changedSinceInstall(d) ? { changed: true } : {}) });

const designFor = (p: ThemeVersionSummary, css: string, origin: string, deps: Deps, collection?: { id: string; title: string; slug: string }): Design => {
  const now = deps.now();
  return {
    id: deps.randomId(),
    host: p.hostname,
    scope: 'site',
    name: p.title,
    prompt: '',
    css,
    ops: [],
    enabled: true,
    // its script comes with no approval: the look is on at once, the script waits for this person's own yes
    ...(p.script?.code ? { script: { code: p.script.code, about: p.script.about.slice(0, 600), ...(p.script.siteCode === true ? { siteCode: true } : {}) } } : {}),
    createdAt: now,
    updatedAt: now,
    community: { themeId: p.themeId, versionId: p.versionId, version: p.version, slug: p.slug, hash: p.hash, creator: p.creator.displayName, pathScope: p.pathScope, displacedIds: [], origin, installedAt: now, ...(collection ? { collections: [collection] } : {}) },
  };
};

/** Nothing is kept, and it does not count as a download. */
async function preview(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  const bad = badIds(msg);
  if (bad) return bad;
  const v = await lookUp(msg, origin, deps);
  if (!v.ok) return v;
  const p = v.payload;
  const got = await deps.downloadCss(origin, p.themeId, p.versionId, true);
  if ('whyNot' in got) return err('failed', got.whyNot);
  const problem = await cssProblem(got.css, p);
  if (problem) return problem;
  try {
    const { css, art } = placePictures(got.css, await deps.fetchPictures(p.pictures, origin));
    const path = p.pathScope.mode === 'all' ? '/' : p.pathScope.paths[0];
    await deps.openPreview({ url: `https://${p.hostname}${path}`, design: designFor(p, css, origin, deps), art: Object.fromEntries([...art].map(([token, picture]) => [token, picture.data])), page: `${origin}/themes/${encodeURIComponent(p.slug)}` });
  } catch {
    return err('network', 'The preview could not be opened.');
  }
  return { ok: true, previewing: true };
}

/**
 * A moderator trying a submitted version: the same checks as any theme (format, CSS rules, integrity hash, every picture
 * by its hash), then shown like a preview. Nothing is kept. Only the server can say who is a moderator.
 */
async function reviewPreview(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  if (typeof msg.submissionId !== 'string' || !UUID.test(msg.submissionId)) return err('bad-request', 'Bad submission id.');
  const got = await deps.downloadReview(origin, msg.submissionId);
  if ('whyNot' in got) return err('failed', got.whyNot);
  const body = (got.json ?? {}) as { payload?: Record<string, unknown>; pictures?: unknown };
  const payload = body.payload;
  if (!payload || typeof payload.css !== 'string' || !Array.isArray(body.pictures)) return err('invalid-theme', 'The theme data is malformed.');
  const { css, ...rest } = payload as { css: string } & Record<string, unknown>;
  const v = validateSummary({ ...rest, cssBytes: css.length, pictures: pictureHashes(css) }, { themeId: String(rest.themeId) }, deps.extensionVersion());
  if (!v.ok) return v;
  const problem = await cssProblem(css, v.payload);
  if (problem) return problem;
  try {
    const pictures = await readPictures(body.pictures as { hash?: unknown; data?: unknown }[]);
    const placed = placePictures(css, pictures);
    const p = v.payload;
    const path = p.pathScope.mode === 'all' ? '/' : p.pathScope.paths[0];
    await deps.openPreview({ url: `https://${p.hostname}${path}`, design: designFor(p, placed.css, origin, deps), art: Object.fromEntries([...placed.art].map(([token, picture]) => [token, picture.data])), page: `${origin}/moderation/themes/${encodeURIComponent(msg.submissionId)}` });
  } catch (e) {
    return err('invalid-theme', e instanceof Error ? e.message : 'The preview could not be opened.');
  }
  return { ok: true, previewing: true };
}

/**
 * A request that is still waiting to be answered gives way to a new one (the owner, 2026-12-29): it is answered "no",
 * as its Cancel button does, which closes its dialog or its window.
 */
async function dropWaiting(deps: Deps): Promise<void> {
  for (const [id, r] of Object.entries(await load(deps))) if (r.state === 'awaiting-confirmation') await decide(id, false, deps).catch(() => undefined);
}

async function install(msg: Record<string, unknown>, origin: string, deps: Deps, tabId?: number): Promise<ExtResponse> {
  const bad = badIds(msg);
  if (bad) return bad;
  await dropWaiting(deps);
  const reqs = await load(deps);

  const v = await lookUp(msg, origin, deps);
  if (!v.ok) return v;
  const payload = v.payload;

  const mine = (await deps.communityDesigns()).find((d) => d.community?.themeId === payload.themeId && d.community.origin === origin);
  const requestId = deps.randomId();
  const base: Req = { requestId, origin, payload, state: 'awaiting-confirmation', createdAt: deps.now(), ...(mine ? { installed: installedOf(mine) } : {}) };

  // The exact same version is already installed and switched on: nothing to confirm, and nothing to claim falsely.
  // (The same fingerprint too: a version whose script was withdrawn since is handed out without it, and replaces the copy.)
  if (mine?.enabled && mine.community!.versionId === payload.versionId && mine.community!.hash === payload.hash) {
    await inTurn(async () => {
      const now = await load(deps);
      now[requestId] = { ...base, state: 'applied', designId: mine.id, message: 'This version was already installed and is active.' };
      await deps.saveRequests(now);
    });
    return { ok: true, requestId };
  }

  const key = deps.randomId();
  // (checked again and saved in one turn: two requests at once cannot both get past "another one is waiting", nor save
  // over each other; the tab is known before the confirmation is shown there: taken away at once, it is still a no)
  const taken = await inTurn(async () => {
    const now = await load(deps);
    if (Object.values(now).some((r) => r.state === 'awaiting-confirmation')) return false;
    now[requestId] = { ...base, key, ...(tabId !== undefined ? { tabId } : {}) };
    await deps.saveRequests(now);
    return true;
  });
  if (!taken) return err('busy', 'Another theme is waiting for your confirmation.');
  try {
    const windowId = await deps.openConfirm(requestId, key, tabId);
    if (windowId !== undefined) await inWindow(requestId, windowId, deps);
  } catch {
    await inTurn(async () => {
      const now = await load(deps);
      delete now[requestId];
      await deps.saveRequests(now);
    });
    return err('failed', 'The extension could not open its confirmation window.');
  }
  return { ok: true, requestId };
}

// ------------------------------------------------------------------------------------------ a collection

type Collection = { title: string; slug: string; creator: string; dropped: number; themes: ThemeVersionSummary[] };

/**
 * A collection as the website gives it, with every theme checked as a single theme is (validateSummary). A theme that
 * does not pass is left out and counted; a collection none of whose themes pass cannot be had.
 */
async function lookUpCollection(origin: string, collectionId: string, deps: Deps): Promise<({ ok: true } & Collection) | ExtError> {
  const got = await fetchJson(`${origin}/api/v1/collections/${collectionId}`, MAX_COLLECTION_BYTES, 'collection', deps);
  if (!got.ok) return got;
  const c = (got.json ?? {}) as { collectionId?: unknown; slug?: unknown; title?: unknown; creator?: { username?: unknown }; themes?: unknown };
  const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (c.collectionId !== collectionId || !str(c.title, 100) || !str(c.slug, 100) || !/^[a-z0-9-]+$/.test(c.slug) || !c.creator || !str(c.creator.username, 60) || !Array.isArray(c.themes)) return err('invalid-theme', 'The collection data is malformed.');
  if (c.themes.length === 0 || c.themes.length > MAX_COLLECTION_THEMES) return err('invalid-theme', 'The collection is empty or too large.');
  const themes: ThemeVersionSummary[] = [];
  for (const raw of c.themes as { themeId?: unknown }[]) {
    const themeId = typeof raw?.themeId === 'string' && UUID.test(raw.themeId) ? raw.themeId : '';
    const v = themeId && !themes.some((t) => t.themeId === themeId) ? validateSummary(raw, { themeId }, deps.extensionVersion()) : null;
    if (v?.ok) themes.push(v.payload);
  }
  if (!themes.length) return err('unavailable', 'None of this collection’s themes can be applied in this browser. Try updating the extension.');
  return { ok: true, title: c.title, slug: c.slug, creator: `@${c.creator.username}`, dropped: c.themes.length - themes.length, themes };
}

/** A collection is asked for: one confirmation shows all of its themes. Nothing is downloaded or stored before the answer. */
async function installCollection(msg: Record<string, unknown>, origin: string, deps: Deps, tabId?: number): Promise<ExtResponse> {
  if (typeof msg.collectionId !== 'string' || !UUID.test(msg.collectionId)) return err('bad-request', 'Bad collection id.');
  await dropWaiting(deps);
  const c = await lookUpCollection(origin, msg.collectionId, deps);
  if (!c.ok) return c;

  const mine = (await deps.communityDesigns()).filter((d) => d.community?.origin === origin);
  const items: Many['items'] = c.themes.map((payload) => {
    const d = mine.find((x) => x.community!.themeId === payload.themeId);
    const had = !!d?.enabled && d.community!.versionId === payload.versionId && d.community!.hash === payload.hash;
    return { payload, had, ...(d ? { installed: installedOf(d) } : {}) };
  });
  const requestId = deps.randomId();
  const left = (await deps.themesLeft?.().catch(() => null)) ?? null;
  const many: Many = { collectionId: msg.collectionId, slug: c.slug, title: c.title, creator: c.creator, dropped: c.dropped, left, items };
  const base: Req = { requestId, origin, payload: items[0].payload, state: 'awaiting-confirmation', createdAt: deps.now(), many };

  // Every theme of it is installed and on already: nothing to confirm, and nothing to claim falsely.
  if (items.every((i) => i.had)) {
    await deps.joinCollection?.(origin, items.map((i) => i.payload.themeId), tagOf(many)).catch(() => undefined);
    await inTurn(async () => {
      const now = await load(deps);
      now[requestId] = { ...base, state: 'applied', message: 'Every theme of this collection was already installed and is active.', many: { ...many, items: items.map((i) => ({ ...i, result: resultOf(i.payload, 'had') })) } };
      await deps.saveRequests(now);
    });
    return { ok: true, requestId };
  }

  const key = deps.randomId();
  const taken = await inTurn(async () => {
    const now = await load(deps);
    if (Object.values(now).some((r) => r.state === 'awaiting-confirmation')) return false;
    now[requestId] = { ...base, key, ...(tabId !== undefined ? { tabId } : {}) };
    await deps.saveRequests(now);
    return true;
  });
  if (!taken) return err('busy', 'Another theme is waiting for your confirmation.');
  try {
    const windowId = await deps.openConfirm(requestId, key, tabId);
    if (windowId !== undefined) await inWindow(requestId, windowId, deps);
  } catch {
    await inTurn(async () => {
      const now = await load(deps);
      delete now[requestId];
      await deps.saveRequests(now);
    });
    return err('failed', 'The extension could not open its confirmation window.');
  }
  return { ok: true, requestId };
}

/** What a theme applied with a collection remembers of it (the Library lists such themes together). */
const tagOf = (many: Many): { id: string; title: string; slug: string } => ({ id: many.collectionId, title: many.title, slug: many.slug });
const resultOf = (p: ThemeVersionSummary, state: CollectionThemeResult['state'], more: { message?: string; code?: ErrorCode } = {}): CollectionThemeResult => ({ themeId: p.themeId, title: p.title, hostname: p.hostname, state, ...more });

async function status(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  if (typeof msg.requestId !== 'string') return err('bad-request', 'Bad request id.');
  const r = (await load(deps))[msg.requestId];
  if (!r || r.origin !== origin) return err('not-found', 'Unknown request.');
  if (r.many) return { ok: true, requestId: r.requestId, state: r.state, themeId: r.payload.themeId, collectionId: r.many.collectionId, themes: r.many.items.flatMap((i) => i.result ?? []), message: r.message, code: r.code };
  let activeOnOpenTab: boolean | undefined;
  if (r.state === 'applied' && r.designId) {
    const tabs = await deps.tabsOn(r.payload.hostname);
    const checks = await Promise.all(tabs.map(async (t) => deps.appliedIn(t.id, r.designId!).catch(() => false)));
    activeOnOpenTab = checks.some(Boolean);
  }
  return { ok: true, requestId: r.requestId, state: r.state, themeId: r.payload.themeId, version: r.payload.version, hostname: r.payload.hostname, activeOnOpenTab, message: r.message, code: r.code };
}

async function installed(origin: string, deps: Deps): Promise<ExtResponse> {
  const themes: InstalledTheme[] = (await deps.communityDesigns())
    .filter((d) => d.community?.origin === origin)
    .map((d) => ({ themeId: d.community!.themeId, versionId: d.community!.versionId, version: d.community!.version, hostname: d.host, enabled: d.enabled, title: d.name }));
  return { ok: true, themes };
}

async function uninstall(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  if (typeof msg.themeId !== 'string' || !UUID.test(msg.themeId)) return err('bad-request', 'Bad theme id.');
  const d = (await deps.communityDesigns()).find((x) => x.community?.themeId === msg.themeId && x.community?.origin === origin);
  if (!d) return err('not-found', 'That theme is not installed.');
  await deps.remove(d.host, d.id);
  return { ok: true };
}

async function getDraft(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  if (typeof msg.draftId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(msg.draftId)) return err('bad-request', 'Bad draft id.');
  const drafts = await deps.loadDrafts();
  const d = drafts[msg.draftId];
  const now = deps.now();
  // One-time: it is deleted the moment it is read (or when it has expired), and only the intended website may read it.
  if (d) {
    delete drafts[msg.draftId];
    await deps.saveDrafts(drafts);
  }
  if (!d || d.origin !== origin || now - d.createdAt > DRAFT_TTL_MS) return err('not-found', 'That export has expired or was already used.');
  return { ok: true, draft: d.draft };
}

// ------------------------------------------------------------------------------------------ sharing from the website

const MAX_THUMB = 150_000;
/** The person's own designs, for the sharing page: names, sites and a small picture, never their CSS. */
async function myDesigns(deps: Deps): Promise<ExtResponse> {
  const designs: MyDesign[] = (await deps.ownDesigns())
    .filter((d) => !d.community && d.css.trim() !== '')
    .map((d) => ({
      id: d.id,
      name: d.name,
      hostname: d.host,
      ...(d.scope === 'page' && d.path ? { path: d.path } : {}),
      updatedAt: d.updatedAt,
      ...(typeof d.thumb === 'string' && /^data:image\/(?:png|jpeg|webp);/.test(d.thumb) && d.thumb.length <= MAX_THUMB ? { thumb: d.thumb } : {}),
    }));
  return { ok: true, designs };
}

/** As the panel's Share: the design is made ready for the website that asked, which reads it once with get-draft. */
async function shareDesign(msg: Record<string, unknown>, origin: string, deps: Deps): Promise<ExtResponse> {
  if (typeof msg.designId !== 'string' || msg.designId.length > 100) return err('bad-request', 'Bad design id.');
  const d = (await deps.ownDesigns()).find((x) => x.id === msg.designId && !x.community);
  if (!d) return err('not-found', 'That design is no longer in the extension.');
  return { ok: true, draftId: await createDraft(await deps.draftOf(d), origin, deps) };
}

// ------------------------------------------------------------------------------------------ confirmation window

export interface ConfirmSummary {
  requestId: string;
  title: string;
  creator: string;
  siteName: string;
  hostname: string;
  scope: string;
  version: number;
  origin: string;
  license: string;
  cssBytes: number;
  /** Its JavaScript, when it has one: said and shown in the confirmation, every line of it. */
  script: { code: string; about: string; siteCode: boolean } | null;
  update: { from: number } | null;
  reenable: boolean;
  /** The person changed their installed one: what is applied now takes its place, their changes included. */
  changed: boolean;
  willReplace: string[];
}

/** A collection's confirmation: every theme of it, each to be ticked or not. */
export interface ConfirmCollection {
  kind: 'collection';
  requestId: string;
  title: string;
  creator: string;
  origin: string;
  /** How many more themes a free account may take (null: no such limit, or not known). */
  left: number | null;
  dropped: number;
  items: {
    themeId: string;
    title: string;
    siteName: string;
    hostname: string;
    scope: string;
    version: number;
    /** new: not installed. update: an earlier version is. off: this version is, switched off. had: this version is, and on. */
    state: 'new' | 'update' | 'off' | 'had';
    /** Applying it replaces changes the person made to their installed one. */
    changed: boolean;
    script: ConfirmSummary['script'];
  }[];
}

const scriptOf = (p: ThemeVersionSummary): ConfirmSummary['script'] => (p.script?.code ? { code: p.script.code, about: p.script.about, siteCode: p.script.siteCode === true } : null);

export async function summary(requestId: string, deps: Deps): Promise<ConfirmSummary | ConfirmCollection | null> {
  const r = (await load(deps))[requestId];
  if (!r || r.state !== 'awaiting-confirmation') return null;
  if (r.many)
    return {
      kind: 'collection',
      requestId,
      title: r.many.title,
      creator: r.many.creator,
      origin: r.origin,
      left: r.many.left,
      dropped: r.many.dropped,
      items: r.many.items.map(({ payload: p, installed, had }) => ({
        themeId: p.themeId,
        title: p.title,
        siteName: siteName(p.hostname),
        hostname: p.hostname,
        scope: describePathScope(p.pathScope),
        version: p.version,
        state: had ? 'had' : !installed ? 'new' : installed.versionId === p.versionId ? 'off' : 'update',
        changed: !had && !!installed?.changed,
        script: scriptOf(p),
      })),
    };
  const p = r.payload;
  return {
    requestId,
    title: p.title,
    creator: p.creator.displayName,
    siteName: siteName(p.hostname),
    hostname: p.hostname,
    scope: describePathScope(p.pathScope),
    version: p.version,
    origin: r.origin,
    license: p.license,
    cssBytes: p.cssBytes,
    script: scriptOf(p),
    update: r.installed && r.installed.version !== p.version ? { from: r.installed.version } : null,
    reenable: !!r.installed && r.installed.versionId === p.versionId && !r.installed.enabled,
    changed: !!r.installed?.changed,
    willReplace: [],
  };
}

/** Called by the confirmation window. Only then is anything stored or applied. `picked`: for a collection, the themes left ticked. */
export async function decide(requestId: string, approve: boolean, deps: Deps, picked: string[] = []): Promise<{ ok: boolean; message?: string }> {
  // (while it is answered, the confirmation going away is not a no; taken in turn with that, so one or the other wins)
  const mine = await inTurn(async () => {
    if (answering.has(requestId)) return false;
    if ((await load(deps))[requestId]?.state !== 'awaiting-confirmation') return false;
    answering.add(requestId);
    return true;
  });
  if (!mine) return { ok: false, message: 'This request is no longer waiting.' };
  try {
    return await answer(requestId, approve, deps, picked);
  } catch {
    // (something unexpected: it ends here, rather than waiting on an answer already given)
    await inTurn(async () => {
      const reqs = await load(deps);
      if (reqs[requestId]?.state === 'awaiting-confirmation') {
        reqs[requestId] = { ...reqs[requestId], state: 'failed', code: 'failed', message: 'The extension could not install the theme.' };
        await deps.saveRequests(reqs);
      }
    });
    return { ok: false, message: 'The extension could not install the theme.' };
  } finally {
    answering.delete(requestId);
  }
}

/**
 * One theme, once the person has said yes: that it is still the one they were shown (`fresh`: what the website says it
 * is now), its pictures, whether they may take it, its CSS (checked), and then it is stored and switched on.
 */
async function installOne(p: ThemeVersionSummary, origin: string, deps: Deps, fresh: () => Promise<Validated>, collection?: { id: string; title: string; slug: string }): Promise<{ ok: true; designId: string; message: string } | ExtError> {
  // What is installed is what was shown: if the theme changed while the person was deciding (its script withdrawn, say),
  // or is gone, nothing is installed. Asked first: a theme that cannot be had is not counted as taken (asking whether
  // they may take it counts it). Until 2026-12-27 it was asked after (Codex review: a collection that could not be read
  // again used up a free account's themes with nothing installed).
  const now = await fresh();
  if (!now.ok) return now;
  if (now.payload.hash !== p.hash) return err('unavailable', 'This theme changed while you were deciding. Please open it again.');
  // its pictures next, for the same reason
  let pictures: Pictures;
  try {
    pictures = await deps.fetchPictures(p.pictures, origin);
  } catch {
    return err('network', 'The theme’s pictures could not be downloaded. Please try again.');
  }
  // (one they had before, or a newer version of it, is not another theme)
  const whyNot = await deps.mayTake(p.themeId);
  // (not 'declined': that is the person saying no, and the website would say so instead of why)
  if (whyNot) return err('not-allowed', whyNot);
  const got = await deps.downloadCss(origin, p.themeId, p.versionId);
  if ('whyNot' in got) return err('network', got.whyNot);
  const problem = await cssProblem(got.css, p);
  if (problem) return problem;
  let css: string;
  try {
    css = await deps.withPictures(got.css, pictures);
  } catch {
    return err('failed', 'The extension could not save the theme’s pictures.');
  }
  const design = designFor(p, css, origin, deps, collection);
  try {
    const out = await deps.install(design);
    const stored = (await deps.communityDesigns()).find((d) => d.community?.themeId === p.themeId && d.community.origin === origin);
    return { ok: true, designId: stored?.id ?? design.id, message: out.displacedIds.length ? 'Installed. Your previous design for this site was switched off and will come back if you remove this theme.' : 'Installed.' };
  } catch {
    return err('failed', 'The extension could not save the theme.');
  }
}

/** A theme this answer would replace that the person has changed since it was asked, when the confirmation did not say so. */
async function changedSince(r: Req, picked: string[], deps: Deps): Promise<ThemeVersionSummary | undefined> {
  const asked = r.many ? r.many.items.filter((i) => !i.had && picked.includes(i.payload.themeId)) : [{ payload: r.payload, installed: r.installed }];
  const mine = (await deps.communityDesigns()).filter((d) => d.community?.origin === r.origin && changedSinceInstall(d));
  return asked.find((i) => !i.installed?.changed && mine.some((d) => d.community!.themeId === i.payload.themeId))?.payload;
}

async function answer(requestId: string, approve: boolean, deps: Deps, picked: string[]): Promise<{ ok: boolean; message?: string }> {
  const reqs = await load(deps);
  const r = reqs[requestId];
  if (!r || r.state !== 'awaiting-confirmation') return { ok: false, message: 'This request is no longer waiting.' };
  // (a collection with nothing ticked is a no)
  if (!approve || (r.many && !r.many.items.some((i) => !i.had && picked.includes(i.payload.themeId)))) {
    reqs[requestId] = { ...r, state: 'declined', code: 'declined', message: 'You declined the request.' };
    await deps.saveRequests(reqs);
    return { ok: true };
  }
  // A theme this would replace was changed by the person after it was asked (the confirmation did not say that their
  // changes are replaced): nothing is applied. Asked again, the confirmation says so.
  const late = await changedSince(r, picked, deps);
  if (late) {
    const message = `You changed “${late.title}” while you were deciding, so nothing was applied. Apply it again to replace your changes.`;
    const results = r.many ? { many: { ...r.many, items: r.many.items.map((i) => ({ ...i, result: i.had ? resultOf(i.payload, 'had') : i.payload.themeId === late.themeId ? resultOf(i.payload, 'failed', { message, code: 'unavailable' as const }) : resultOf(i.payload, 'skipped') })) } } : {};
    reqs[requestId] = { ...r, ...results, state: 'failed', code: 'unavailable', message };
    await deps.saveRequests(reqs);
    return { ok: false, message };
  }
  if (r.many) {
    reqs[requestId] = await answerMany(r, r.many, picked, deps);
  } else {
    const p = r.payload;
    const done = await installOne(p, r.origin, deps, () => lookUp({ themeId: p.themeId, versionId: p.versionId }, r.origin, deps));
    reqs[requestId] = done.ok ? { ...r, state: 'applied', designId: done.designId, message: done.message } : { ...r, state: 'failed', code: done.code, message: done.message };
  }
  await deps.saveRequests(reqs);
  return { ok: reqs[requestId].state === 'applied', message: reqs[requestId].message };
}

/**
 * A collection's ticked themes, one after another, in its order: each exactly as a single theme is installed (so each
 * counts as a theme taken, and one that may not be taken is said so and the next is tried). What the website says the
 * collection is now is read once more first: a theme that changed or left it meanwhile is not installed.
 */
async function answerMany(r: Req, many: Many, picked: string[], deps: Deps): Promise<Req> {
  const now = await lookUpCollection(r.origin, many.collectionId, deps);
  const items: Many['items'] = [];
  for (const item of many.items) {
    const p = item.payload;
    if (item.had) items.push({ ...item, result: resultOf(p, 'had') });
    else if (!picked.includes(p.themeId)) items.push({ ...item, result: resultOf(p, 'skipped') });
    else {
      const fresh = now.ok ? now.themes.find((t) => t.themeId === p.themeId && t.versionId === p.versionId) : undefined;
      const done = await installOne(p, r.origin, deps, async () => (fresh ? { ok: true, payload: fresh } : now.ok ? err('unavailable', 'This theme changed while you were deciding. Please open the collection again.') : now), tagOf(many));
      items.push({ ...item, result: done.ok ? resultOf(p, 'applied', { message: done.message }) : resultOf(p, 'failed', { message: done.message, code: done.code }) });
    }
  }
  // (the ones that were installed and on already are part of it too)
  await deps.joinCollection?.(r.origin, items.filter((i) => i.had).map((i) => i.payload.themeId), tagOf(many)).catch(() => undefined);
  const applied = items.filter((i) => i.result?.state === 'applied').length;
  const failed = items.filter((i) => i.result?.state === 'failed');
  const base = { ...r, many: { ...many, items } };
  if (!applied) return { ...base, state: 'failed', code: failed[0]?.result?.code ?? 'failed', message: failed[0]?.result?.message ?? 'No theme was installed.' };
  return { ...base, state: 'applied', message: `${applied} ${applied === 1 ? 'theme' : 'themes'} installed${failed.length ? `, ${failed.length} not: ${failed[0].result!.message}` : '.'}` };
}

// What this worker saw happen meanwhile (lost when it restarts; a request then just expires).
const answering = new Set<string>();
/** The steps that react to a confirmation coming and going take turns, so none saves over what another just saved. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = turn.then(job, job);
  turn = run.catch(() => undefined);
  return run;
}
const closedEarly = new Map<number, number>(); // window id: when it closed
const EARLY_MS = 30_000;
const closedJustNow = (windowId: number, deps: Deps) => deps.now() - (closedEarly.get(windowId) ?? -Infinity) < EARLY_MS;

/** The confirmation went to a window of its own: noted (read again, it may have been answered or closed meanwhile). */
function inWindow(requestId: string, windowId: number, deps: Deps): Promise<boolean> {
  return inTurn(() => noteWindow(requestId, windowId, deps));
}
async function noteWindow(requestId: string, windowId: number, deps: Deps): Promise<boolean> {
  const reqs = await load(deps);
  const r = reqs[requestId];
  if (r?.state !== 'awaiting-confirmation') {
    void deps.closeWindow(windowId).catch(() => undefined);
    return false;
  }
  const { tabId: _page, popping: _p, ...rest } = r;
  const closed = closedJustNow(windowId, deps);
  reqs[requestId] = closed
    ? { ...rest, state: 'declined', code: 'declined', message: 'The confirmation window was closed.' }
    : { ...rest, windowId };
  await deps.saveRequests(reqs);
  return !closed;
}

/** Whether a confirmation page holds the key of the request it shows. */
export async function keyMatches(requestId: string, key: string, deps: Deps): Promise<boolean> {
  const r = (await deps.loadRequests())[requestId];
  return !!r && typeof r.key === 'string' && r.key === key;
}

/** The confirmation shown over a page went away without an answer (closed, or the page moved on). */
export function confirmGone(requestId: string, deps: Deps): Promise<void> {
  return inTurn(() => gone(requestId, deps));
}
async function gone(requestId: string, deps: Deps): Promise<void> {
  const reqs = await load(deps);
  const r = reqs[requestId];
  if (!r || r.state !== 'awaiting-confirmation' || r.windowId !== undefined || r.popping || answering.has(requestId)) return;
  reqs[requestId] = { ...r, state: 'declined', code: 'declined', message: 'The confirmation was closed.' };
  await deps.saveRequests(reqs);
}

/** The confirmation over the page moves to a window of its own (asked for from the confirmation itself). */
export async function popOut(requestId: string, deps: Deps): Promise<boolean> {
  const key = await inTurn(async () => {
    const reqs = await load(deps);
    const r = reqs[requestId];
    if (!r || r.state !== 'awaiting-confirmation' || r.windowId !== undefined || r.popping || !r.key || answering.has(requestId)) return null;
    reqs[requestId] = { ...r, popping: true };
    await deps.saveRequests(reqs);
    return r.key;
  });
  if (!key) return false;
  let windowId: number | undefined;
  try {
    windowId = await deps.openConfirm(requestId, key);
  } finally {
    if (windowId === undefined)
      await inTurn(async () => {
        const again = await load(deps);
        if (again[requestId]) {
          const { popping: _p, ...rest } = again[requestId];
          again[requestId] = rest;
          await deps.saveRequests(again);
        }
      });
  }
  return windowId !== undefined && inWindow(requestId, windowId, deps);
}

/** The confirmation window was closed without an answer. */
export function windowClosed(windowId: number, deps: Deps): Promise<void> {
  return inTurn(() => closedWindow(windowId, deps));
}
async function closedWindow(windowId: number, deps: Deps): Promise<void> {
  const reqs = await load(deps);
  let changed = false;
  let found = false;
  for (const [id, r] of Object.entries(reqs)) {
    if (r.windowId === windowId) found = true;
    if (r.windowId === windowId && r.state === 'awaiting-confirmation' && !answering.has(id)) {
      reqs[id] = { ...r, state: 'declined', code: 'declined', message: 'The confirmation window was closed.' };
      changed = true;
    }
  }
  if (changed) await deps.saveRequests(reqs);
  // (closed before its request knew it: remembered for a moment; any window closing passes here, so only a few)
  if (!found) {
    closedEarly.set(windowId, deps.now());
    if (closedEarly.size > 20) closedEarly.delete(closedEarly.keys().next().value!);
  }
}

// ------------------------------------------------------------------------------------------ draft export

/** Stores a one-time export for the website's publishing flow and returns its id. */
export async function createDraft(draft: ExportedDraft, origin: string, deps: Deps): Promise<string> {
  const drafts = await deps.loadDrafts();
  const now = deps.now();
  for (const [id, d] of Object.entries(drafts)) if (now - d.createdAt > DRAFT_TTL_MS) delete drafts[id];
  const id = `${deps.randomId().replace(/-/g, '')}${deps.randomId().replace(/-/g, '')}`.slice(0, 40);
  drafts[id] = { origin, draft, createdAt: now };
  await deps.saveDrafts(drafts);
  return id;
}
