import { slotOf } from './scope';
import { CLOSED_KEY, KEPT_KEY, keptEditId } from './behaviors';
import { artKey, isArtKey, isArtRecord, tokensIn, type ArtRecord } from './art';
import { KEY_FIELDS, readKeys, writeKeys, type Keys } from './secrets';
import { OWN_KEYS } from './site';
import {
  AUTO_MODEL, DEFAULT_ART_MODEL, DEFAULT_MODEL, DEFAULT_THINKING, artModel, designerModel, editorAi, thinkingPlan, type EditorAi, type ThinkingPlan,
  emptyTotals,
  normalizeTheme,
  type CollectionTag,
  type Conversation,
  type Design,
  type DesignScope,
  type Provider,
  type Prefs,
  type Settings,
  type Usage,
  type UsageStats,
  type UsageTotals,
} from './types';

/**
 * Storage layout (chrome.storage.local):
 *   site:<hostname> -> Design[]   one key per site (site-wide AND page-scoped designs), so the
 *                                 content script only ever reads its own site's designs
 *   convo:<id>      -> Conversation
 *   settings        -> Settings   (never read by content scripts)
 *
 * Reads are safe from any context. WRITES to site keys must go through the
 * background worker's serialized queue (see background/index.ts) to avoid
 * lost updates from concurrent read-modify-write cycles.
 */
export const siteKey = (host: string) => `site:${host}`;
/** A design's chat as it was before Clear chat (`chatUndo:<designId>` -> { at, chats }), kept a day for Undo. */
export const CHAT_UNDO = 'chatUndo:';
export const CHAT_UNDO_MS = 24 * 60 * 60 * 1000;
export const isSiteKey = (k: string) => k.startsWith('site:');

const byNewest = (a: Design, b: Design) => b.updatedAt - a.updatedAt;

export async function getDesignsForHost(host: string): Promise<Design[]> {
  const key = siteKey(host);
  const res = await chrome.storage.local.get(key);
  return ((res[key] as Design[] | undefined) ?? []).slice().sort(byNewest);
}

/** Every saved design, on every site. Called from trusted contexts only (panel, background). */
export async function getAllDesigns(): Promise<Design[]> {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([k]) => isSiteKey(k))
    .flatMap(([, v]) => v as Design[])
    .sort(byNewest);
}

async function writeSite(host: string, designs: Design[]): Promise<void> {
  const key = siteKey(host);
  if (designs.length === 0) await chrome.storage.local.remove(key);
  else await chrome.storage.local.set({ [key]: designs });
}

// ---- Mutations (background queue only) ---------------------------------

/** Turns off every OTHER enabled design that occupies the same slot as `target`. */
function disableSlotMates(list: Design[], target: Design, now: number): Design[] {
  const slot = slotOf(target);
  return list.map((d) => (d.id !== target.id && d.enabled && slotOf(d) === slot ? { ...d, enabled: false, updatedAt: now } : d));
}

export async function upsertDesign(design: Design, opts: { exclusive?: boolean } = {}): Promise<void> {
  const now = Date.now();
  const saved = { ...design, updatedAt: now, ...(design.enabled ? { lastActiveAt: now } : {}) };
  let next = (await getDesignsForHost(design.host)).filter((d) => d.id !== design.id);
  if (opts.exclusive && saved.enabled) next = disableSlotMates(next, saved, now);
  next.push(saved);
  await writeSite(design.host, next);
}

/**
 * Saves a design and its conversation in ONE storage write, so a failure (or a Stop) can never leave
 * the design applied without its conversation. `shouldAbort` is checked after the last read and
 * immediately before the write; returns false if the write was skipped.
 */
export async function commitDesignAndConversation(
  design: Design,
  convo: Conversation,
  opts: { exclusive?: boolean; shouldAbort?: () => boolean; art?: Map<string, ArtRecord> } = {},
): Promise<boolean> {
  const now = Date.now();
  const saved = { ...design, updatedAt: now, ...(design.enabled ? { lastActiveAt: now } : {}) };
  let next = (await getDesignsForHost(design.host)).filter((d) => d.id !== design.id);
  if (opts.exclusive && saved.enabled) next = disableSlotMates(next, saved, now);
  next.push(saved);
  if (opts.shouldAbort?.()) return false;
  // New pictures are written in the same single write as the design that uses them, so a design never points at
  // artwork that was not saved, and artwork is never saved for a design that was not.
  const artWrites: Record<string, ArtRecord> = {};
  for (const [token, rec] of opts.art ?? []) artWrites[artKey(token)] = rec;
  await chrome.storage.local.set({ [siteKey(design.host)]: next, [convoKey(convo.id)]: convo, ...artWrites });
  return true;
}

/** Stored pictures for these tokens (missing or malformed ones are simply absent). */
export async function loadArtRecords(tokens: string[]): Promise<Map<string, ArtRecord>> {
  const out = new Map<string, ArtRecord>();
  if (!tokens.length) return out;
  const got = await chrome.storage.local.get(tokens.map(artKey));
  for (const t of tokens) {
    const rec = got[artKey(t)];
    if (isArtRecord(rec)) out.set(t, rec);
  }
  return out;
}

/**
 * Pictures stored in the last few minutes, by key: a design that will use one may not be saved yet. Kept in
 * chrome.storage.session too, so a worker that was stopped and started again still knows them.
 */
const freshArt = new Map<string, number>();
const FRESH_ART_MS = 10 * 60_000;
const FRESH_ART_KEY = 'freshArt';
const saveFreshArt = () => chrome.storage.session?.set({ [FRESH_ART_KEY]: Object.fromEntries(freshArt) }).catch(() => undefined);
/** What an earlier run of this worker kept, added to what this one knows (a restarted worker starts empty). */
async function loadFreshArt(): Promise<void> {
  const kept = (await chrome.storage.session?.get(FRESH_ART_KEY).catch(() => undefined))?.[FRESH_ART_KEY];
  for (const [k, at] of Object.entries(kept && typeof kept === 'object' ? kept : {})) if (typeof at === 'number' && !freshArt.has(k)) freshArt.set(k, at);
}
/** Protects a picture just stored; done (awaited) before its token is handed out. */
export async function markArtFresh(key: string): Promise<void> {
  await loadFreshArt(); // never write over an earlier run's list with only this one's
  freshArt.set(key, Date.now());
  await saveFreshArt();
}

/**
 * Pictures an open editor may bring back with undo or redo (its steps are not stored, so nothing else refers to them):
 * each editor keeps its own list under its own key here, renewed while it is open (one that went away without taking
 * it back stops counting after FRESH_ART_MS).
 */
const HELD_ART = 'heldArt:';
export function holdArt(holder: string, tokens: string[]): Promise<void> {
  const key = HELD_ART + holder;
  const done = tokens.length ? chrome.storage.session?.set({ [key]: { at: Date.now(), keys: tokens.map(artKey) } }) : chrome.storage.session?.remove(key);
  return (done ?? Promise.resolve()).catch(() => undefined);
}
async function heldArt(now: number): Promise<Set<string>> {
  const all = (await chrome.storage.session?.get(null).catch(() => undefined)) ?? {};
  const out = new Set<string>();
  for (const [k, v] of Object.entries(all)) {
    const h = v as { at?: unknown; keys?: unknown };
    if (k.startsWith(HELD_ART) && typeof h?.at === 'number' && now - h.at <= FRESH_ART_MS && Array.isArray(h.keys)) for (const a of h.keys) if (typeof a === 'string') out.add(a);
  }
  return out;
}

/** Deletes stored pictures that no design and no saved chat version refers to any more. Returns how many. */
export async function gcArt(): Promise<number> {
  await loadFreshArt();
  const all = await chrome.storage.local.get(null);
  await gcKept(all).catch(() => undefined);
  const now = Date.now();
  for (const [k, at] of freshArt) if (now - at > FRESH_ART_MS) freshArt.delete(k);
  // what an open editor's undo or redo may bring back counts as used
  const used = await heldArt(now);
  // a cleared chat kept for Undo (a day) still needs the pictures of its versions; an older one is let go
  const staleUndo = Object.entries(all)
    .filter(([k, v]) => k.startsWith(CHAT_UNDO) && !(now - Number((v as { at?: unknown })?.at ?? 0) < CHAT_UNDO_MS))
    .map(([k]) => k);
  const stale = new Set(staleUndo);
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith('site:') || isConvoKey(k) || (k.startsWith(CHAT_UNDO) && !stale.has(k))) for (const t of tokensIn(JSON.stringify(v))) used.add(artKey(t));
  }
  if (staleUndo.length) await chrome.storage.local.remove(staleUndo);
  // a fresh picture stays so for its whole time, also once a design uses it: an undo may take it out of the design
  // again before a redo brings it back
  await saveFreshArt();
  const dead = Object.keys(all).filter((k) => isArtKey(k) && !used.has(k) && !freshArt.has(k));
  if (dead.length) await chrome.storage.local.remove(dead);
  return dead.length;
}

/**
 * What behaviours keep on this device (notes, ticks, counts, closed banners) for elements nothing refers to any more:
 * no design, chat version, undo or working edits has their edit. Ordinary undo and versions keep it (they refer to it).
 */
async function gcKept(all: Record<string, unknown>): Promise<void> {
  const kept = all[KEPT_KEY];
  const closed = all[CLOSED_KEY];
  if (!kept && !closed) return;
  // every edit id mentioned anywhere else (pictures and these two are left out: they are large or are what is checked)
  let text = '';
  for (const [k, v] of Object.entries(all)) if (k !== KEPT_KEY && k !== CLOSED_KEY && !isArtKey(k)) text += JSON.stringify(v);
  const used = (key: string) => {
    const id = keptEditId(key);
    return !id || text.includes(`"${id}"`);
  };
  const writes: Record<string, unknown> = {};
  if (kept && typeof kept === 'object' && !Array.isArray(kept)) {
    const left = Object.fromEntries(Object.entries(kept as Record<string, unknown>).filter(([k]) => used(k)));
    if (Object.keys(left).length !== Object.keys(kept).length) writes[KEPT_KEY] = left;
  }
  if (Array.isArray(closed)) {
    const left = closed.filter((k): k is string => typeof k === 'string' && used(k));
    if (left.length !== closed.length) writes[CLOSED_KEY] = left;
  }
  if (Object.keys(writes).length) await chrome.storage.local.set(writes);
}

export async function patchDesign(host: string, id: string, patch: Partial<Design>): Promise<void> {
  const list = await getDesignsForHost(host);
  await writeSite(
    host,
    list.map((d) => (d.id === id ? { ...d, ...patch, id: d.id, host: d.host, updatedAt: Date.now() } : d)),
  );
}

/** Library folders were removed (2026-12-01): the folder names saved on designs go, once. */
export async function migrateDropFolders(): Promise<void> {
  const marker = 'migrated:drop-folders';
  const all = await chrome.storage.local.get(null);
  if (all[marker]) return;
  const updates: Record<string, unknown> = { [marker]: true };
  for (const [k, v] of Object.entries(all)) {
    if (!isSiteKey(k) || !Array.isArray(v) || !v.some((d) => d && typeof d === 'object' && 'folder' in d)) continue;
    updates[k] = v.map((d) => {
      if (!d || typeof d !== 'object' || !('folder' in d)) return d;
      const { folder: _gone, ...rest } = d as Record<string, unknown>;
      return rest;
    });
  }
  await chrome.storage.local.set(updates);
}
/** Saves a design's visual-editor edits. updatedAt stays as it is, so pages keep the design applied and only redraw the edits. */
export async function setDesignEdits(host: string, id: string, edits: Design['edits'], expectVersion?: number): Promise<{ found: boolean; version?: number; conflict?: Design['edits'] }> {
  const list = await getDesignsForHost(host);
  const cur = list.find((d) => d.id === id);
  if (!cur) return { found: false };
  // Another tab (or panel) saved edits on this design since this editor loaded them: never overwrite those.
  if (expectVersion !== undefined && (cur.editsUpdatedAt ?? 0) !== expectVersion) return { found: true, conflict: cur.edits ?? [], version: cur.editsUpdatedAt ?? 0 };
  const version = Math.max(Date.now(), (cur.editsUpdatedAt ?? 0) + 1);
  await writeSite(host, list.map((d) => (d.id === id ? { ...d, edits: edits?.length ? edits : undefined, editsUpdatedAt: version } : d)));
  return { found: true, version };
}

/** Deletes a design and its chat (one chat per design): every way of deleting a design goes through here. */
export async function deleteDesignAndChat(host: string, id: string): Promise<void> {
  await removeDesign(host, id);
  for (const c of await getAllConversations()) if (c.designId === id) await deleteConversation(c.id);
}

/**
 * Chats whose design no longer exists (deleted before its chat went with it, or a website theme removed): deleted.
 * Run once when the extension updates. A chat with no design named is left alone. Returns how many went.
 */
export async function dropOrphanChats(): Promise<number> {
  const ids = new Set((await getAllDesigns()).map((d) => d.id));
  let n = 0;
  for (const c of await getAllConversations()) {
    if (c.designId && !ids.has(c.designId)) {
      await deleteConversation(c.id);
      n++;
    }
  }
  return n;
}

export async function removeDesign(host: string, id: string): Promise<void> {
  const list = await getDesignsForHost(host);
  const gone = list.find((d) => d.id === id);
  let next = list.filter((d) => d.id !== id);
  // Removing a community theme puts back what it replaced: the previous designs it switched off.
  if (gone?.community && gone.enabled) next = restoreDisplaced(next, gone.community.displacedIds);
  await writeSite(host, next);
}

function restoreDisplaced(list: Design[], ids: string[]): Design[] {
  const now = Date.now();
  let out = list;
  for (const id of ids) {
    const d = out.find((x) => x.id === id);
    // Only if it still exists and nothing else has taken its slot in the meantime.
    if (d && !d.enabled && !out.some((x) => x.enabled && slotOf(x) === slotOf(d))) out = out.map((x) => (x.id === id ? { ...x, enabled: true, updatedAt: now } : x));
  }
  return out;
}

/**
 * Installs (or updates in place) a community theme as the enabled site-wide design of its host. Whatever was
 * enabled in that slot is switched off, and its ids are remembered so Remove can restore it. Updating keeps the
 * list of things it originally displaced, and starts the theme fresh: what the person changed in theirs, and its
 * chat, are replaced (the confirmation says so: community/external.ts). One atomic write of the designs.
 */
export async function installCommunityDesign(design: Design): Promise<{ displacedIds: string[]; replaced: Design | null }> {
  const now = Date.now();
  const list = await getDesignsForHost(design.host);
  const prior = list.find((d) => d.community?.themeId === design.community!.themeId) ?? null;
  const mates = list.filter((d) => d.id !== prior?.id && d.enabled && slotOf(d) === slotOf(design));
  const displacedIds = [...new Set([...(prior?.community?.displacedIds ?? []), ...mates.map((d) => d.id)])];
  // (updated by itself later, or applied with another collection, it stays in the collections it was applied with)
  const collections = withCollections(prior?.community?.collections, design.community!.collections);
  const saved: Design = { ...design, id: prior?.id ?? design.id, createdAt: prior?.createdAt ?? design.createdAt, updatedAt: now, community: { ...design.community!, displacedIds, ...(collections.length ? { collections } : {}) } };
  const next = list.filter((d) => d.id !== prior?.id).map((d) => (d.enabled && slotOf(d) === slotOf(saved) ? { ...d, enabled: false, updatedAt: now } : d));
  next.push(saved);
  await writeSite(design.host, next);
  // (the one it takes the place of may have a chat: versions of that one, changes of the person's among them. It goes
  // with it, so that nothing of the one before can be brought back as the theme now installed)
  if (prior) {
    for (const c of (await getAllConversations()).filter((x) => x.designId === prior.id)) await deleteConversation(c.id);
    await chrome.storage.local.remove(CHAT_UNDO + prior.id); // (a cleared chat's backup too: Undo would bring it back)
  }
  return { displacedIds, replaced: prior };
}

/** The collections a theme is in, with more of them: one it is in already takes the newer name; none is ever dropped. */
function withCollections(had: CollectionTag[] | undefined, more: CollectionTag[] | undefined): CollectionTag[] {
  const out = [...(had ?? [])];
  for (const c of more ?? []) {
    const at = out.findIndex((x) => x.id === c.id);
    if (at >= 0) out[at] = c;
    else out.push(c);
  }
  return out;
}

/** Themes of a collection that were installed before it was applied as one: they are marked as part of it too. Nothing else of them changes. */
export async function joinCollection(origin: string, themeIds: string[], collection: CollectionTag): Promise<void> {
  const mine = (await getAllDesigns()).filter((d) => d.community?.origin === origin && themeIds.includes(d.community.themeId) && !d.community.collections?.some((c) => c.id === collection.id));
  for (const host of new Set(mine.map((d) => d.host))) {
    const list = await getDesignsForHost(host);
    await writeSite(host, list.map((d) => (mine.some((m) => m.id === d.id) ? { ...d, community: { ...d.community!, collections: withCollections(d.community!.collections, [collection]) } } : d)));
  }
}

/** All designs installed from the community website, across sites (for the "installed" query). */
export async function getCommunityDesigns(): Promise<Design[]> {
  return (await getAllDesigns()).filter((d) => !!d.community);
}

/**
 * Turns one design on or off. Turning one on only displaces designs in the SAME slot
 * (site-wide vs. that page). `id = null` turns every design for the host off.
 */
export async function activateDesign(host: string, id: string | null, enabled = true): Promise<void> {
  const list = await getDesignsForHost(host);
  const now = Date.now();
  if (id === null) {
    await writeSite(host, list.map((d) => (d.enabled ? { ...d, enabled: false, updatedAt: now } : d)));
    return;
  }
  const target = list.find((d) => d.id === id);
  if (!target) return;
  const updated = { ...target, enabled, updatedAt: now, ...(enabled ? { lastActiveAt: now } : {}) };
  let next = list.map((d) => (d.id === id ? updated : d));
  if (enabled) next = disableSlotMates(next, updated, now);
  await writeSite(host, next);
}

/** Moves a design of `host` between "whole site" and "this page". */
export async function setDesignScope(host: string, id: string, scope: DesignScope, path: string): Promise<void> {
  const now = Date.now();
  const list = await getDesignsForHost(host);
  const target = list.find((d) => d.id === id);
  if (!target) return;
  const updated: Design = { ...target, scope, path: scope === 'page' ? path : undefined, updatedAt: now };
  let next = list.map((d) => (d.id === id ? updated : d));
  if (updated.enabled) next = disableSlotMates(next, updated, now);
  await writeSite(host, next);
}

/**
 * One-time move of the designs once made for "all sites" (stored under the pseudo-host "*", a feature since removed):
 * each becomes a whole-site design on its own site (where it was copied from, or where its chat began), switched on
 * only if nothing else is on there, and its chat goes with it. (Every design has a chat, so each has a site to go to;
 * one that somehow has none is let go.)
 */
export async function retireAllSitesDesigns(): Promise<void> {
  const OLD = siteKey('*');
  const old = ((await chrome.storage.local.get(OLD))[OLD] as Design[] | undefined) ?? [];
  if (!old.length) return;
  const chats = await getAllConversations();
  for (const { excludedHosts, ...d } of old as (Design & { excludedHosts?: string[] })[]) {
    const chat = chats.find((c) => c.designId === d.id);
    const home = d.copiedFrom?.host && d.copiedFrom.host !== '*' ? d.copiedFrom.host : chat?.host && chat.host !== '*' ? chat.host : null;
    if (!home) continue;
    const list = await getDesignsForHost(home);
    // moved already by a run that was cut short: not again (that copy keeps the state it was given)
    if (!list.some((x) => x.id === d.id)) {
      // stays off where it was skipped, or where another design is on
      const skipped = Array.isArray(excludedHosts) && excludedHosts.includes(home);
      const on = d.enabled && !skipped && !list.some((x) => x.enabled && slotOf(x) === 'site');
      await writeSite(home, [...list, { ...d, host: home, scope: 'site', path: undefined, enabled: on }]);
    }
    if (chat) await putConversation({ ...chat, host: home, scope: 'site', path: undefined });
  }
  await chrome.storage.local.remove(OLD);
}

/** One-time migration from the v0 single-map layout (`designs`). */
export async function migrateLegacy(): Promise<void> {
  const { designs } = await chrome.storage.local.get('designs');
  if (!designs || typeof designs !== 'object') return;
  const byHost = new Map<string, Design[]>();
  for (const d of Object.values(designs as Record<string, Design>)) {
    byHost.set(d.host, [...(byHost.get(d.host) ?? []), d]);
  }
  for (const [host, list] of byHost) {
    const existing = await getDesignsForHost(host);
    const ids = new Set(existing.map((d) => d.id));
    await writeSite(host, [...existing, ...list.filter((d) => !ids.has(d.id))]);
  }
  await chrome.storage.local.remove('designs');
}

/** Copies known generation levels from older chats onto their saved designs. */
export async function migrateDesignIntensities(): Promise<void> {
  const marker = 'migrated:design-intensity';
  if ((await chrome.storage.local.get(marker))[marker]) return;
  const levels = new Map<string, number>();
  const hosts = new Set<string>();
  for (const chat of await getAllConversations()) {
    const intensity = chat.session?.intensity;
    if (!chat.designId || intensity === undefined || !Number.isInteger(intensity) || intensity < 1 || intensity > 5) continue;
    if (!levels.has(chat.designId)) levels.set(chat.designId, intensity);
    hosts.add(chat.host);
  }
  const updates: Record<string, Design[] | true> = { [marker]: true };
  for (const host of hosts) {
    const designs = await getDesignsForHost(host);
    if (designs.some((d) => d.intensity === undefined && levels.has(d.id))) {
      updates[siteKey(host)] = designs.map((d) => d.intensity === undefined && levels.has(d.id) ? { ...d, intensity: levels.get(d.id) } : d);
    }
  }
  await chrome.storage.local.set(updates);
}

// ---- Conversations -------------------------------------------------------

export const convoKey = (id: string) => `convo:${id}`;
export const isConvoKey = (k: string) => k.startsWith('convo:');

/** Reads every conversation. Called from trusted contexts only (panel, background). */
export const FAVICONS_KEY = 'favicons';
const MAX_FAVICONS = 300;

/** Tiny site icons keyed by hostname. Only icons the user's own browser already showed for a site they use. */
export async function getFavicons(): Promise<Record<string, string>> {
  const r = await chrome.storage.local.get(FAVICONS_KEY);
  return (r[FAVICONS_KEY] as Record<string, string> | undefined) ?? {};
}

export async function saveFavicon(host: string, dataUrl: string): Promise<void> {
  if (!/^[a-z0-9.-]{1,253}$/i.test(host) || !/^data:image\/png;base64,[A-Za-z0-9+/=]{20,24000}$/.test(dataUrl)) throw new Error('That icon cannot be saved.');
  const all = await getFavicons();
  all[host] = dataUrl;
  const keys = Object.keys(all);
  if (keys.length > MAX_FAVICONS) for (const k of keys.slice(0, keys.length - MAX_FAVICONS)) delete all[k];
  await chrome.storage.local.set({ [FAVICONS_KEY]: all });
}

export async function getAllConversations(): Promise<Conversation[]> {
  // Generated pictures live in the same storage: list the keys first and read only the chats, so listing stays fast
  // (a slow read is what lets an older answer arrive after a newer one).
  const local = chrome.storage.local as unknown as { getKeys?: () => Promise<string[]> };
  let found: Conversation[];
  if (typeof local.getKeys === 'function') {
    const keys = (await local.getKeys()).filter(isConvoKey);
    const got = keys.length ? await chrome.storage.local.get(keys) : {};
    found = Object.values(got) as Conversation[];
  } else {
    const all = await chrome.storage.local.get(null);
    found = Object.entries(all).filter(([k]) => isConvoKey(k)).map(([, v]) => v as Conversation);
  }
  return found.filter((c) => c && typeof c.id === 'string').sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getConversation(id: string): Promise<Conversation | undefined> {
  const key = convoKey(id);
  const res = await chrome.storage.local.get(key);
  return res[key] as Conversation | undefined;
}

export async function putConversation(c: Conversation): Promise<void> {
  await chrome.storage.local.set({ [convoKey(c.id)]: c });
}

export async function deleteConversation(id: string): Promise<void> {
  await chrome.storage.local.remove(convoKey(id));
}

// ---- Token usage ---------------------------------------------------------
// Written only from the background worker's serialized queue (read-modify-write).

const USAGE_KEY = 'usage';

export async function getUsage(): Promise<UsageStats> {
  const res = await chrome.storage.local.get(USAGE_KEY);
  const u = (res[USAGE_KEY] as Partial<UsageStats> | undefined) ?? {};
  return {
    since: typeof u.since === 'number' ? u.since : null,
    anthropic: { ...emptyTotals(), ...u.anthropic },
    openai: { ...emptyTotals(), ...u.openai },
    byModel: u.byModel ?? {},
    ...(typeof u.month === 'string' ? { month: u.month, monthByModel: u.monthByModel ?? {} } : {}),
  };
}

const addTo = (t: UsageTotals, u: Usage): UsageTotals => ({
  inputTokens: t.inputTokens + (u.inputTokens || 0),
  outputTokens: t.outputTokens + (u.outputTokens || 0),
  cacheReadTokens: t.cacheReadTokens + (u.cacheReadTokens || 0),
  cacheWriteTokens: t.cacheWriteTokens + (u.cacheWriteTokens || 0),
  requests: t.requests + 1,
});

/** Adds one API response's reported usage to the provider and model totals. */
export async function addUsage(provider: Provider, model: string, usage: Usage): Promise<void> {
  const cur = await getUsage();
  const prevModel = cur.byModel[model];
  const next: UsageStats = {
    ...cur,
    since: cur.since ?? Date.now(),
    [provider]: addTo(cur[provider], usage),
    byModel: { ...cur.byModel, [model]: { provider, ...addTo(prevModel ?? emptyTotals(), usage) } },
    // (the account's month, once it is known: setUsageMonth)
    ...(cur.month ? { monthByModel: { ...cur.monthByModel, [model]: { provider, ...addTo(cur.monthByModel?.[model] ?? emptyTotals(), usage) } } } : {}),
  };
  await chrome.storage.local.set({ [USAGE_KEY]: next });
}

/** The account's month (types.ts usageMonth), whenever the account is read: another month than the counts' own starts the month's counts again. */
export async function setUsageMonth(month: string): Promise<void> {
  const cur = await getUsage();
  if (cur.month === month) return;
  await chrome.storage.local.set({ [USAGE_KEY]: { ...cur, month, monthByModel: {} } });
}

export async function resetUsage(): Promise<void> {
  await chrome.storage.local.remove(USAGE_KEY);
}

export const isUsageKey = (k: string) => k === USAGE_KEY;

// ---- Preferences (no secrets: page scripts read these) ----------------------

export const PREFS_KEY = 'prefs';

/** When a website theme (installed, or a plain copy of one: Design.fromWebsite) came in, or null for any other design. */
const websiteSince = (d: Pick<Design, 'community' | 'fromWebsite'>): number | null =>
  d.community ? d.community.installedAt : d.fromWebsite !== undefined ? d.fromWebsite : null;

/**
 * Whether a design gets the page tidying that costs time on every page (doubled borders drawn once, video players kept
 * in their own colours): designs the AI made or changed do; themes from the website (installed, or copied unchanged),
 * drawn and checked by hand, do not, unless the AI has changed them since (an engine turn: aiTouched; the element AI:
 * an edit by Claude made after the theme came in) or Prefs.siteThemesToo is on.
 */
export const needsTidying = (d: Pick<Design, 'community' | 'fromWebsite' | 'aiTouched' | 'edits'>, prefs?: Pick<Prefs, 'siteThemesToo'>): boolean => {
  const since = websiteSince(d);
  if (since === null || d.aiTouched || prefs?.siteThemesToo) return true;
  return !!d.edits?.some((e) => e.by === 'claude' && (e.updatedAt ?? 0) > since);
};
/** A website theme the AI has not changed: what a plain copy of it stays (when it came in), or undefined. */
export const websiteOrigin = (d: Pick<Design, 'community' | 'fromWebsite' | 'aiTouched' | 'edits'>): number | undefined =>
  needsTidying(d) ? undefined : (websiteSince(d) ?? undefined);

export function normalizePrefs(v: unknown): Prefs {
  const p = (v ?? {}) as Partial<Prefs>;
  return { contrastFix: p.contrastFix !== false, borderFix: p.borderFix !== false, playerColours: p.playerColours !== false, siteThemesToo: p.siteThemesToo === true };
}
export async function getPrefs(): Promise<Prefs> {
  const res = await chrome.storage.local.get(PREFS_KEY);
  return normalizePrefs(res[PREFS_KEY]);
}
export async function savePrefs(patch: Partial<Prefs>): Promise<void> {
  const cur = await getPrefs();
  await chrome.storage.local.set({ [PREFS_KEY]: { ...cur, ...patch } });
}

// ---- Settings ------------------------------------------------------------

/** Settings as kept in chrome.storage.local: everything but the API keys (shared/secrets.ts). */
type StoredSettings = Partial<Omit<Settings, keyof Keys>>;

/**
 * What chrome.storage.local holds. Keys found there (saved before they moved, or put there by hand) are moved to
 * their own store first, so they never stay where content scripts can read them.
 */
async function storedSettings(): Promise<StoredSettings> {
  const { settings } = await chrome.storage.local.get('settings');
  const s = (settings && typeof settings === 'object' ? settings : {}) as Record<string, unknown>;
  if (!KEY_FIELDS.some((k) => k in s)) return s as StoredSettings;
  await writeKeys(Object.fromEntries(KEY_FIELDS.filter((k) => typeof s[k] === 'string').map((k) => [k, s[k]])), { onlyUnset: true });
  const rest = Object.fromEntries(Object.entries(s).filter(([k]) => !(KEY_FIELDS as readonly string[]).includes(k)));
  await chrome.storage.local.set({ settings: rest });
  return rest as StoredSettings;
}

/**
 * The designer when none was chosen: the recommended one. In a build with one's own keys that is only of use with its
 * key, so there it is the first of the recommended one, Claude and OpenAI that a key was put in for (someone who only
 * ever put in a Claude key goes on with Claude, as before there was a choice).
 */
const startingModel = (keys: Keys): string => (!OWN_KEYS || keys.geminiKey?.trim() ? DEFAULT_MODEL : keys.apiKey?.trim() ? 'claude-sonnet-5-5' : keys.openaiKey?.trim() ? 'gpt-6.2-sol' : DEFAULT_MODEL);

/**
 * The chat's AI in Simplified mode: the recommended designer and illustrator and the usual thinking. Only for that
 * request: what Advanced mode chose stays stored and comes back with it.
 */
export const simplified = <S extends Settings>(s: S): S => ({ ...s, model: startingModel({ apiKey: s.apiKey, openaiKey: s.openaiKey, geminiKey: s.geminiKey ?? '' }), artModel: DEFAULT_ART_MODEL, thinking: DEFAULT_THINKING });

export async function getSettings(): Promise<Settings> {
  const s = await storedSettings();
  const keys = await readKeys();
  // (an own-key build keeps whatever model was typed or picked there; "Web Whimsy chooses", from before, or nothing
  // chosen yet, is the recommended one: with one's own keys, the first designer there is a key for)
  // (with an account, a designer no longer offered, chosen before it was taken off the list, becomes the recommended one)
  const kept = s.model && s.model !== AUTO_MODEL ? (OWN_KEYS ? s.model : designerModel(s.model)) : '';
  const model = kept || startingModel(keys);
  // (Edit Mode's AI: its own models. With one's own keys and none for its designer yet chosen, the chat's designer does it)
  const chosen = editorAi(s.editor);
  const editor = OWN_KEYS && !(s.editor as { model?: unknown } | undefined)?.model && !keys.apiKey?.trim() ? { ...chosen, model } : chosen;
  return { ...keys, model, artModel: artModel(s.artModel), thinking: thinkingPlan(s.thinking), editor, theme: normalizeTheme(s.theme), previews: s.previews !== false };
}

// Every settings write reads the stored value and changes only its own fields, one write at a time, so quick changes
// (theme, previews, keys) cannot restore each other's older values.
let settingsChain: Promise<unknown> = Promise.resolve();
function updateSettings(change: Partial<Settings> | ((stored: StoredSettings) => Partial<Settings>)): Promise<void> {
  const run = settingsChain.then(async () => {
    const cur = await storedSettings();
    // (a change worked out from what is stored is worked out here, in its turn: two at once never undo each other)
    const { apiKey, openaiKey, geminiKey, ...rest } = typeof change === 'function' ? change(cur) : change;
    if (apiKey !== undefined || openaiKey !== undefined || geminiKey !== undefined) await writeKeys({ ...(apiKey !== undefined ? { apiKey } : {}), ...(openaiKey !== undefined ? { openaiKey } : {}), ...(geminiKey !== undefined ? { geminiKey } : {}) });
    await chrome.storage.local.set({ settings: { ...cur, ...rest } });
  });
  settingsChain = run.catch(() => undefined);
  return run;
}

/** Saves ONLY the panel theme, leaving keys and model exactly as stored (so unsaved edits elsewhere are never written). */
export function saveTheme(theme: Settings['theme']): Promise<void> {
  return updateSettings({ theme });
}

/** Saves ONLY the API keys and model (no model given: the stored one is kept). */
export function saveModelSettings(m: Pick<Settings, 'apiKey' | 'openaiKey'> & { model?: string }): Promise<void> {
  return updateSettings({ apiKey: m.apiKey, openaiKey: m.openaiKey, ...(m.model !== undefined ? { model: m.model } : {}) });
}

/** Saves ONLY the illustrator's model. */
export function saveArtModel(model: string): Promise<void> {
  return updateSettings({ artModel: artModel(model) });
}

/** Saves ONLY Edit Mode's AI settings (what is given of them). */
export function saveEditorAi(patch: Partial<EditorAi>): Promise<void> {
  // Only what was chosen is stored (the rest stays unset, so its default, or with one's own keys the chat's designer,
  // goes on applying); something that is not one of the choices changes nothing.
  const chosen = Object.fromEntries(Object.entries(patch).filter(([k, v]) => v !== undefined && editorAi({ [k]: v })[k as keyof EditorAi] === v));
  return updateSettings((stored) => ({ editor: { ...(stored.editor && typeof stored.editor === 'object' ? stored.editor : {}), ...chosen } as EditorAi }));
}

/** Saves ONLY how hard the models think at each level. */
export function saveThinking(plan: ThinkingPlan): Promise<void> {
  return updateSettings({ thinking: thinkingPlan(plan) });
}

/** Saves ONLY the model, leaving the keys exactly as stored (the development bar over the chat box). */
export function saveModel(model: string): Promise<void> {
  return updateSettings({ model });
}

/** Saves ONLY the Gemini key (the design engine's development settings). */
export function saveGeminiKey(geminiKey: string): Promise<void> {
  return updateSettings({ geminiKey: geminiKey.trim() });
}

/** Saves ONLY the previews switch (like the theme, it takes effect straight away). */
export function savePreviewsSetting(previews: boolean): Promise<void> {
  return updateSettings({ previews });
}

/** Removes every saved preview image from every design. */
export async function clearAllThumbs(): Promise<number> {
  const all = await chrome.storage.local.get(null);
  const writes: Record<string, Design[]> = {};
  let n = 0;
  for (const [k, v] of Object.entries(all)) {
    if (!isSiteKey(k) || !Array.isArray(v)) continue;
    if ((v as Design[]).some((d) => d.thumb)) {
      writes[k] = (v as Design[]).map((d) => {
        if (d.thumb) n++;
        const { thumb: _gone, ...rest } = d;
        void _gone;
        return rest as Design;
      });
    }
  }
  if (Object.keys(writes).length) await chrome.storage.local.set(writes);
  return n;
}

/** Removes the background colours older versions saved for each site (backgrounds are no longer corrected). */
export async function dropLearnedColours(): Promise<void> {
  const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('learned:'));
  if (keys.length) await chrome.storage.local.remove(keys);
}
