import { watchActivation } from '../shared/tabguard';
import { appliesOn, copyName, isAutoName, layerOf, nextHandName, normalizePath, scopeLabel, scopeOf } from '../shared/scope';
import { newRules, rulesOf, selectorsOf as ruleSelectors, setsColour, structuralProps, type Rule } from '../shared/cssRules';
import { revertBackgrounds } from '../shared/dropRules';
import {
  activateDesign,
  addUsage,
  commitDesignAndConversation,
  deleteConversation,
  getAllConversations,
  getConversation,
  getDesignsForHost,
  getSettings,
  migrateLegacy,
  migrateDesignIntensities,
  patchDesign,
  migrateDropFolders,
  putConversation,
  removeDesign,
  deleteDesignAndChat,
  dropOrphanChats,
  CHAT_UNDO,
  CHAT_UNDO_MS,
  resetUsage,
  saveFavicon,
  clearAllThumbs,
  setDesignScope,
  dropLearnedColours,
  retireAllSitesDesigns,
  upsertDesign,
  setDesignEdits,
  markArtFresh,
  gcArt,
  loadArtRecords,
  websiteOrigin,
  simplified,
} from '../shared/storage';
import type {
  ClaudeMessage,
  ClaudeResponse,
  BackgroundMessage,
  CancelMessage,
  CaptureMessage,
  CaptureResponse,
  ChatMessage,
  ContentMessage,
  Conversation,
  Design,
  DesignScope,
  GenerateResponse,
  MutateMessage,
  PageContext,
  Usage,
  PaintMessage,
  PaintResponse,
  ImageAttachment,
} from '../shared/types';
import { AUTO_MODEL, MAX_ATTACHMENTS, providerOf, supportsImages, clampLevel, levelOf, levelIn, thinkingAt, DEFAULT_LEVEL, FREE_LEVELS, ULTRA_LEVEL } from '../shared/types';
import { saveVersion, setReply, updateReply, waitForVersion, type TurnContext } from './versions';
import { runAgent, type ToolAnswer, type ToolCall } from './agent';
import { adaptLevel, themeLook } from './adapt';
import { admitsFault } from './faults';
import { backdropShare, FAULT, faultKeys, faultsIn, oldFaultsApart, withoutOldBackdrop } from './faultLines';
import { drawRequest } from '../engine/prompt';
import { answersMouse, askIllustrator, BOX_INLINE_FOR_MOUSE, changeRequest, INLINE_FOR_MOUSE, MAX_CHANGE_CHARS, MOTION, PICTURE_SCRIPT, pictureScript, readChange } from './illustrator';
import { scriptsAvailable, syncScripts, tryOn, watchScripts } from './scripts';
import { approve, scriptHash, scriptState, scriptTaken, TOO_LONG, withCode, withSaid, type DesignScript, type ScriptSaid } from '../shared/script';
import { modelFor } from '../shared/router';
import { saysYes } from './consent';
import { AiFailure, failureWords, passing } from '../shared/failure';
import { accountFull, accountGemini as sharedAccountGemini, accountState, initAccount, isSignedIn, VIA_ACCOUNT, wordsFor } from './account';
import { CREDIT } from '../shared/credits';
import { setUsageMonth } from '../shared/storage';
import { usageMonth } from '../shared/types';
import { claudeStep } from './elementAi';
import { paintPictures } from './addPictures';
import { validateEdits, type VisualEdit } from '../shared/edits';
import { applyClaims, takeEditRules, type EditClaim } from '../shared/claudeEdits';
import { behaviorEdits, behaviourCatalogue, readChatBehaviors, selectorsOf, type ChatBehavior, type Found } from '../shared/chatBehaviors';
import { artKey, isArtRecord } from '../shared/art';
import { activeEdits, activeIndex, appliedMessages, designHistoryNote, editChanges, editsSinceVersion, historyLabel, revisionsOf, type RevisionEvent } from '../shared/revisions';
import { sanitizeCss, sanitizeOps } from '../shared/validate';
import { ACCOUNT, OWN_KEYS } from '../shared/site';
import { exportDraftFor, initCommunity } from '../community';
import { cleanDescriptor, type Assets, declaredPictures, designAgentStart, embeddedPictures, generateDesign, picturesAtOnce, picturesInTurn, readSubmitted, type GenerateInput, neutralize } from './anthropic';
import { generateIllustrations, imageCost, IMAGE_MODEL } from './images';
import { bindArtNames, isArtToken, newArtToken, tokensIn, type ArtRecord } from '../shared/art';
import { collectible } from './remakeOrigin';
import { svgFromDataUrl } from '../shared/svgEdit';
import { costOf, dollars } from '../shared/prices';
import { svgDataUrl } from '../shared/svgPicture';
import type { PictureDone, PictureWork } from '../content/picture';
import { capturePreview } from './preview';
import { ACT_KEY, applyActChange, pageMayChange, type ActChange, type ActPrefs } from '../shared/act';
import { effectiveConfig, getEngineConfig, parkEngine } from '../engine/config';
import { parkFocus } from '../shared/focus';
import { capabilitiesFor } from '../engine/scope';
import { runSession, type SessionOutput } from '../engine/orchestrator';
import { settleEdits } from '../engine/draft';
import { costOfUse, emptyCounters, saveLedger, type RequestRecord } from '../engine/ledger';
import type { DesignJob, DesignJobResult } from '../engine/kit';
import type { Designer, Vision } from '../engine/providers/types';
import { anthropicDesigner, anthropicVision } from '../engine/providers/anthropic';
import { directGemini, geminiDesigner, geminiVision, type GeminiSend } from '../engine/providers/gemini';
import { mockDesigner, mockVision, scriptedDesigner } from '../engine/providers/mock';
import type { EngineConfig } from '../engine/types';
import { makeEngineHost, PAGE_GONE, type EngineHost } from './engineHost';

// Serializes every write so concurrent saves/deletes/toggles can't clobber each other.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

enqueue(async () => {
  await migrateLegacy();
  await migrateDesignIntensities();
  await migrateDropFolders();
  await retireAllSitesDesigns();
  await dropLearnedColours();
}).catch(() => undefined);
// (an installed theme replaced by an update has no chat any more: not taken as known to have one; its pictures go)
const community = initCommunity(enqueue, (designId) => {
  chatChecked.delete(designId);
  void gcArt().catch(() => undefined);
});
initAccount();

/**
 * What a failed request tells the person: plain words (shared/failure.ts), and that nothing was changed, when that is
 * so (a failure before anything was saved). What was really thrown goes to the console, for whoever is developing.
 */
function said(e: unknown, nothingChanged = true): string {
  const f = failureWords(e);
  if (f.raw) console.warn('Web Whimsy: a request failed:', f.raw);
  // (our own words, and our server's, already say what there is to say)
  return nothingChanged && f.kind !== 'refused' ? `${f.words} Nothing was changed.` : f.words;
}

const noAi = (provider: string): string => (ACCOUNT.api ? 'Sign in to Web Whimsy first (Settings → Account).' : `Add your ${provider === 'openai' ? 'OpenAI' : provider === 'gemini' ? 'Gemini' : 'Anthropic'} API key in Settings first.`);

/** The settings, with the Web Whimsy account in place of API keys when someone is signed in. */
async function aiSettings(): ReturnType<typeof getSettings> {
  const s = await getSettings();
  if (OWN_KEYS) return s;
  const key = (await isSignedIn()) ? VIA_ACCOUNT : '';
  // (signed in: Claude, OpenAI and Gemini all go through our server, which holds the keys)
  return { ...s, apiKey: key, openaiKey: key, geminiKey: key };
}

// designs' JavaScript follows the stored designs (scripts.ts)
watchScripts();

chrome.runtime.onInstalled.addListener((details) => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
  if (details?.reason === 'update') {
    void parkEngine().catch(() => undefined);
    void parkFocus().catch(() => undefined);
    // chats left behind by designs deleted before their chat went with them
    void dropOrphanChats().catch(() => undefined);
  }
  // Tabs that were open before this install or update have no page script yet: attach it, so they need no reload.
  void attachOpenTabs();
});

// In-flight generations by requestId, so the Stop button can abort them.
const inflight = new Map<string, AbortController>();
/** The tab each request in flight works on (Stop tells that page to stop trying things at once). */
const inflightTab = new Map<string, number>();
/** Requests whose screenshot review the person chose to skip. */

// A non-streaming model reply can take longer than the 30 seconds Chrome allows an extension worker to wait
// for a response before terminating it (which would lose the request, and the tokens spent on it). Calling an
// extension API every 20 seconds resets that timer for as long as a generation is running.
export const KEEPALIVE_MS = 20_000;
let activeGenerations = 0;
let keepalive: ReturnType<typeof setInterval> | null = null;
function generationStarted(): void {
  activeGenerations++;
  if (!keepalive) {
    keepalive = setInterval(() => {
      chrome.runtime.getPlatformInfo().catch(() => undefined);
    }, KEEPALIVE_MS);
  }
}
function generationFinished(): void {
  activeGenerations = Math.max(0, activeGenerations - 1);
  if (activeGenerations === 0 && keepalive) {
    clearInterval(keepalive);
    keepalive = null;
  }
}

chrome.runtime.onMessage.addListener((msg: BackgroundMessage | MutateMessage | CaptureMessage | CancelMessage | ClaudeMessage, sender, sendResponse) => {
  // The snip tool runs in the page script: it may photograph its own tab, and only that one (never a tab it names,
  // never cropped elsewhere), and only while that tab is the one showing (capture checks it)
  if ((msg as { type?: string })?.type === 'ww:capture' && sender.id === chrome.runtime.id && typeof sender.tab?.id === 'number' && !sender.url?.startsWith(chrome.runtime.getURL(''))) {
    void capture({ type: 'ww:capture', tabId: sender.tab.id }).then(sendResponse);
    return true;
  }
  // Clicking and typing prefs: a page may only allow its own site (the one the browser says it is on); the side panel
  // may turn it off or clear the sites. One change at a time, so none is lost.
  if ((msg as { type?: string })?.type === 'ww:act' && sender.id === chrome.runtime.id) {
    const change = (msg as { change?: ActChange }).change;
    const fromPage = !!sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(''));
    let site: string | undefined;
    try {
      site = fromPage ? new URL(sender.tab?.url ?? '').hostname : undefined;
    } catch {
      /* no site */
    }
    if (!change || typeof change !== 'object' || (fromPage && (!pageMayChange(change) || !site))) return;
    void enqueue(async () => {
      const cur = ((await chrome.storage.local.get(ACT_KEY))[ACT_KEY] as ActPrefs | undefined) ?? {};
      await chrome.storage.local.set({ [ACT_KEY]: applyActChange(cur, change, site) });
    }).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  // Only our own extension pages (the side panel) may drive generation or writes.
  // Content scripts run alongside untrusted pages, so they get no write access.
  // (End-to-end test builds only: the panel opened as an ordinary tab of our own extension also counts.)
  const ownPageAsTab = typeof __WW_E2E__ !== 'undefined' && __WW_E2E__ && !!sender.tab && !!sender.url?.startsWith(chrome.runtime.getURL(''));
  if (sender.id !== chrome.runtime.id || (sender.tab && !ownPageAsTab)) return;

  if (msg?.type === 'ww:generate') {
    // done (or stopped): what Claude tried on the page goes back, and its "pointing here" box goes, before the panel
    // hears the reply (so a next message cannot start first and have its own trying taken back)
    const done = () => chrome.tabs.sendMessage(msg.tabId, { type: 'ww:look', name: 'interactDone', input: {} }).catch(() => undefined);
    handleGenerate(msg)
      .then(async (r) => {
        await done();
        sendResponse(r);
      })
      .catch(async (e: unknown) => {
        await done();
        sendResponse({ ok: false, error: said(e), ...(passing(failureWords(e).kind) ? { retry: true } : {}) });
      });
    return true;
  }
  if (msg?.type === 'ww:claude') {
    claudeBox(msg as ClaudeMessage)
      .then(sendResponse)
      .catch((e: unknown) => sendResponse({ ok: false, error: said(e) }));
    return true;
  }
  if (msg?.type === 'ww:cancel') {
    inflight.get(String(msg.requestId))?.abort();
    // the page stops at once too: what was tried goes back, and a permission box still open closes as "Don't allow"
    const stopTab = inflightTab.get(String(msg.requestId));
    if (stopTab !== undefined) void chrome.tabs.sendMessage(stopTab, { type: 'ww:look', name: 'interactDone', input: {} }).catch(() => undefined);
    sendResponse({ ok: true });
    return;
  }
  if ((msg as { type?: string })?.type === 'ww:attach') {
    void attachTab(Number((msg as { tabId?: unknown }).tabId)).then((attached) => sendResponse({ ok: true, attached }));
    return true;
  }
  if ((msg as { type?: string })?.type === 'ww:boxPicture') {
    void boxPicture(msg as unknown as { tabId: unknown; call: unknown; javascript?: unknown }).then(sendResponse, (e: unknown) => sendResponse({ id: '', text: said(e, false), error: true }));
    return true;
  }
  // (an Edit Mode request, which the panel runs step by step: its credits are read as a chat turn's are)
  if ((msg as { type?: string })?.type === 'ww:credits:begin') {
    if (OWN_KEYS) return void sendResponse({ id: '' });
    const begun = beginCredits();
    // (answered once the count before the request is read: the panel asks the AI only after this)
    void begun.ready.then(() => sendResponse({ id: begun.id }));
    return true;
  }
  if ((msg as { type?: string })?.type === 'ww:credits:end') {
    void endCredits(String((msg as { id?: unknown }).id ?? '')).then((credits) => sendResponse({ credits }), () => sendResponse({ credits: null }));
    return true;
  }
  if ((msg as { type?: string })?.type === 'ww:paint') {
    void paintOne(msg as unknown as PaintMessage).then(sendResponse, (e: unknown) => sendResponse({ ok: false, error: said(e) }));
    return true;
  }
  if (msg?.type === 'ww:capture') {
    // the snip tool asks from the page itself: its own tab
    capture({ ...msg, tabId: typeof msg.tabId === 'number' ? msg.tabId : (sender.tab?.id ?? -1) }).then(sendResponse);
    return true;
  }
  if (msg?.type === 'ww:mutate') {
    enqueue(() => handleMutate(msg))
      .then((result) => sendResponse({ ok: true, ...(result ?? {}) }))
      .catch((e: unknown) => sendResponse({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    return true;
  }
});

const newId = () => crypto.randomUUID();

/** The first message of a hand-made theme's chat: the chat and Edit Mode work on the same theme. */
/** The first message of a design chat that did not start with a chat message: it says how the design began. */
const handIntro = (name: string, how: 'new' | 'edited' | 'existing') =>
  how === 'new'
    ? `A new theme, starting from the site itself. Tell me how it should look (I’ll name it), or change things by hand in Edit Mode.`
    : how === 'edited'
      ? `This is “${name}”, started by hand in Edit Mode. Your edits stay as they are: tell me what else to change and I’ll add it to this theme.`
      : `This is “${name}”. Tell me what to change and I’ll add it to this theme; changes made by hand in Edit Mode stay as they are.`;

/**
 * A theme made by hand: named "My edits" (then "My edits 2", ...), with its own chat, so the chat continues the same
 * theme Edit Mode changes. exclusive: it becomes the one switched on here (the + of the theme menu). The chat's start
 * is the page as it was, so the first hand edits become a version of their own ("✋ 1 hand edit · v1").
 */
async function makeHandTheme(host: string, scopeIn: string, pathIn: string, edits: Design['edits'], exclusive: boolean, how: 'new' | 'edited'): Promise<{ design: Design; convo: Conversation }> {
  const now = Date.now();
  const scope = scopeIn === 'page' ? 'page' : 'site';
  const name = nextHandName((await getDesignsForHost(host)).map((d) => d.name));
  const design: Design = { id: newId(), host, scope, path: scope === 'page' ? normalizePath(pathIn) : undefined, name, prompt: 'Edited by hand', css: '', ops: [], enabled: true, edits, editsUpdatedAt: now, createdAt: now, updatedAt: now };
  const convo: Conversation = { id: newId(), host, title: name, createdAt: now, updatedAt: now, designId: design.id, scope, path: design.path, messages: [{ id: newId(), role: 'assistant', text: handIntro(name, how), createdAt: now, snapshot: { ...snapshotOf(design), edits: [] } }] };
  await commitDesignAndConversation(design, convo, { exclusive });
  chatChecked.add(design.id);
  return { design, convo };
}

/** A design with nothing in it yet: its automatic name, no CSS, no page changes, no hand edits. */
const untouched = (d: Design) => isAutoName(d.name) && !d.css.trim() && !(d.ops?.length) && !(d.edits?.length);

/** Designs known to have a chat (so a save does not look for one every time). */
const chatChecked = new Set<string>();
async function ensureChatFor(host: string, designId: string): Promise<void> {
  if (chatChecked.has(designId)) return;
  chatChecked.add(designId);
  if ((await getAllConversations()).some((c) => c.designId === designId)) return;
  const d = (await getDesignsForHost(host)).find((x) => x.id === designId);
  if (!d) return;
  const now = Date.now();
  await putConversation({ id: newId(), host, title: d.name.slice(0, 60), createdAt: now, updatedAt: now, designId: d.id, scope: scopeOf(d), path: d.path, messages: [{ id: newId(), role: 'assistant', text: handIntro(d.name, 'existing'), createdAt: now, snapshot: snapshotOf(d) }] });
}

declare const __WW_E2E__: boolean;
// Test-only hook, compiled in solely by `WHIMSYWEB_E2E=1` builds, so end-to-end tests can drive the worker. Not in dist/.
if (typeof __WW_E2E__ !== 'undefined' && __WW_E2E__) (globalThis as unknown as { __ww: unknown }).__ww = { mutate: (m: MutateMessage) => enqueue(() => handleMutate(m)), generate: (m: BackgroundMessage) => handleGenerate(m) };

// ------------------------------------------------------------------------------------------- versions

/** A version of a design: its stylesheet, page changes and element edits. */
const snapshotOf = (d: Pick<Design, 'css' | 'ops' | 'edits' | 'script'>): NonNullable<ChatMessage['snapshot']> => ({ css: d.css, ops: d.ops, edits: d.edits ?? [], ...(d.script?.code ? { script: { code: d.script.code, about: d.script.about, ...(d.script.siteCode ? { siteCode: true } : {}) } } : {}) });

/**
 * The design's script after an answer: left as it is, changed, or taken away. A changed script keeps the design's
 * approvals, so a text the user approved before runs again and a new one waits for approval (shared/script.ts).
 */
const scriptAfter = (was: DesignScript | undefined, said: ScriptSaid | undefined): { script?: DesignScript } => (said === undefined ? {} : { script: said ? withSaid(was, said) : undefined });

async function findDesign(host: string, id: string): Promise<Design | undefined> {
  return (await getDesignsForHost(host)).find((x) => x.id === id);
}

/** The chat of a design (the latest, if there ever were several). */
async function chatOf(designId: string): Promise<Conversation | undefined> {
  return (await getAllConversations()).filter((c) => c.designId === designId).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** The chat's messages with the revisions after the applied one marked discarded (when the user had gone back). */
function discardForward(c: Conversation): ChatMessage[] {
  const revs = revisionsOf(c);
  const p = activeIndex(c);
  if (p < 0 || p >= revs.length - 1) return c.messages;
  const gone = new Set(revs.slice(p + 1).map((m) => m.id));
  return c.messages.map((m) => (gone.has(m.id) ? { ...m, discarded: true } : m));
}

/**
 * Hand edits not in a version yet (made in Edit Mode since the applied one) become a version of their own, so nothing
 * made by hand is lost when the page leaves this state: Save or leaving Edit Mode, undo or redo, going to a version,
 * a message to Claude. `also`: what else Edit Mode changed (the theme's script), which makes a version by itself.
 * Returns the chat as it is now.
 */
async function captureHandEdits(convo: Conversation, also: string[] = []): Promise<Conversation> {
  const design = convo.designId ? await findDesign(convo.host, convo.designId) : undefined;
  if (!design) return convo;
  const based = await settleBaseline(convo, design);
  if (!also.length && (based !== convo || !editsSinceVersion(convo, design.edits))) return based;
  const now = Date.now();
  const entry: ChatMessage = { id: newId(), role: 'assistant', kind: 'edits', text: '', createdAt: now, snapshot: snapshotOf(design), changes: [...editChanges(activeEdits(based) ?? [], design.edits ?? []), ...also] };
  const next: Conversation = { ...based, messages: [...discardForward(based), entry], revisionIndex: undefined, updatedAt: now };
  await putConversation(next);
  return next;
}

/**
 * The applied version was saved before element edits were kept: when they were made is unknown, so it takes the ones
 * there are now as its own (a baseline), instead of their being taken for new hand edits. Edit Mode sets it when it
 * starts, so the edits made in that session still become a version of their own.
 */
async function settleBaseline(convo: Conversation, known?: Design): Promise<Conversation> {
  const revs = revisionsOf(convo);
  if (!revs.length || activeEdits(convo)) return convo;
  const design = known ?? (convo.designId ? await findDesign(convo.host, convo.designId) : undefined);
  if (!design) return convo;
  const active = revs[activeIndex(convo)];
  const next: Conversation = { ...convo, messages: convo.messages.map((m) => (m.id === active.id ? { ...m, snapshot: { ...m.snapshot!, edits: design.edits ?? [] } } : m)), updatedAt: Date.now() };
  await putConversation(next);
  return next;
}

/** What an open editor needs after its design changed under it: the element edits now saved, and their version. */
type EditsNow = { edits: VisualEdit[]; editsVersion: number };

/**
 * Applies revision `index` of a chat's design: the design becomes exactly that snapshot (its element edits too, when
 * the version has them; pictures are kept because every snapshot still refers to them), the chat remembers it as the
 * applied revision, and an activity event is recorded. Design and chat are saved in ONE write, so the version you land
 * on is the one kept.
 */
async function applyRevision(convo: Conversation, index: number): Promise<EditsNow> {
  const revs = revisionsOf(convo);
  if (!Number.isInteger(index) || index < 0 || index >= revs.length) throw new Error('That version is no longer available.');
  const design = convo.designId ? await findDesign(convo.host, convo.designId) : undefined;
  if (!design) throw new Error('This conversation’s theme was deleted.');
  const from = activeIndex(convo);
  const snap = revs[index].snapshot!;
  const now = Date.now();
  const event: RevisionEvent | null = from === index ? null : { id: newId(), kind: index < from ? 'back' : 'forward', from, to: index, createdAt: now };
  // a version saved before element edits were kept takes the ones it is shown with, so from now on it is a whole
  // version (else the edits on the page would look like hand edits made since, and redo would be ruled out)
  const target = revs[index];
  const messages = snap.edits ? convo.messages : convo.messages.map((m) => (m.id === target.id ? { ...m, snapshot: { ...snap, edits: design.edits ?? [] } } : m));
  const next: Conversation = {
    ...convo,
    messages,
    revisionIndex: index === revs.length - 1 ? undefined : index,
    events: event ? [...(convo.events ?? []), event].slice(-50) : convo.events,
    updatedAt: now,
  };
  const edits = snap.edits ? validateEdits(snap.edits) : design.edits ?? [];
  const editsVersion = snap.edits ? Math.max(now, (design.editsUpdatedAt ?? 0) + 1) : design.editsUpdatedAt ?? 0;
  const withEdits = snap.edits ? { edits: edits.length ? edits : undefined, editsUpdatedAt: editsVersion } : {};
  // (the version's script comes back with it; one from before the design had a script has none)
  await commitDesignAndConversation({ ...design, css: sanitizeCss(snap.css), ops: sanitizeOps(snap.ops), ...withEdits, script: withCode(design.script, snap.script?.code ?? '', snap.script?.about ?? '', snap.script?.siteCode), enabled: true, updatedAt: now }, next, { exclusive: true });
  return { edits, editsVersion };
}

/** Undo (-1) or redo (+1) one version, after saving hand edits that are not in one yet. */
async function stepRevision(convo: Conversation, dir: -1 | 1): Promise<EditsNow> {
  const c = await captureHandEdits(convo);
  return applyRevision(c, activeIndex(c) + dir);
}

/**
 * "Go back to this version" on a chat entry. A replaced version (undone, then replaced by a newer change) comes back
 * as a new version, so nothing is thrown away and redo stays as it was.
 */
async function restoreVersion(convo: Conversation, messageId: string): Promise<EditsNow> {
  const c = await captureHandEdits(convo);
  const index = revisionsOf(c).findIndex((m) => m.id === messageId);
  if (index >= 0) return applyRevision(c, index);
  const old = c.messages.find((m) => m.id === messageId);
  if (!old?.snapshot) throw new Error('That version is no longer available.');
  const back: ChatMessage = { id: newId(), role: 'assistant', kind: 'restore', text: '', createdAt: Date.now(), snapshot: old.snapshot };
  const next: Conversation = { ...c, messages: [...discardForward(c), back], revisionIndex: undefined };
  return applyRevision(next, revisionsOf(next).length - 1);
}

/** The chat a version action is for: by its id (the chat), or by its design (the editor). */
async function versionChat(msg: { conversationId?: string; designId?: string }): Promise<Conversation> {
  const c = msg.conversationId ? await getConversation(String(msg.conversationId)) : msg.designId ? await chatOf(String(msg.designId)) : undefined;
  if (!c?.designId) throw new Error('This chat has no theme to go back to.');
  return c;
}

async function handleMutate(msg: MutateMessage): Promise<({ conversationId?: string; preview?: string; reason?: string; cleared?: number; designId?: string; token?: string; version?: number; conflict?: unknown; name?: string } & Partial<EditsNow>) | void> {
  // token counts and previews belong to no site; everything else is about one
  if (msg.action === 'resetUsage') return resetUsage();
  if (msg.action === 'clearThumbs') return { cleared: await clearAllThumbs() };
  if (typeof msg.host !== 'string' || !msg.host) throw new Error('Missing host');
  switch (msg.action) {
    case 'activate':
      return activateDesign(msg.host, msg.id, msg.enabled ?? true);
    case 'setScope': {
      if (msg.scope !== 'site' && msg.scope !== 'page') throw new Error('Invalid scope.');
      const path = normalizePath(String(msg.path || '/'));
      await setDesignScope(msg.host, msg.id, msg.scope, path);
      // Keep the conversation list's scope badge in sync.
      for (const c of await getAllConversations()) {
        if (c.designId !== msg.id) continue;
        await putConversation({
          ...c,
          scope: msg.scope,
          path: msg.scope === 'page' ? path : undefined,
        });
      }
      return;
    }
    case 'delete': {
      await deleteDesignAndChat(msg.host, msg.id);
      await chrome.storage.local.remove(CHAT_UNDO + msg.id); // a cleared chat's backup
      await gcArt().catch(() => undefined);
      return;
    }
    case 'capturePreview': {
      const design = (await getDesignsForHost(msg.host)).find((d) => d.id === msg.id);
      if (!design) return { preview: 'skipped', reason: 'gone' };
      const r = await capturePreview(design);
      if (!r.ok) return { preview: 'skipped', reason: r.reason };
      await patchDesign(msg.host, msg.id, { thumb: r.dataUrl });
      return { preview: 'saved' };
    }
    case 'saveFavicon':
      return saveFavicon(msg.host, msg.dataUrl);
    case 'exportDraft': {
      const d = (await getDesignsForHost(msg.host)).find((x) => x.id === msg.id);
      if (!d) throw new Error('That theme no longer exists.');
      await chrome.tabs.create({ url: await exportDraftFor(d, community) });
      return;
    }
    case 'rename':
      return patchDesign(msg.host, msg.id, { name: String(msg.name).trim().slice(0, 60) || 'Untitled' });
    case 'scriptApprove': {
      // approval is for the exact text that was shown: a script changed since then is not approved by it
      const d = await findDesign(msg.host, msg.id);
      if (!d?.script?.code) throw new Error('This theme has no script.');
      if ((await scriptHash(d.script.code, d.script.siteCode)) !== msg.hash) throw new Error('The script changed since it was shown. Look at it again before approving.');
      return patchDesign(msg.host, msg.id, { script: approve(d.script, msg.hash) });
    }
    case 'scriptOff': {
      const d = await findDesign(msg.host, msg.id);
      if (!d?.script) return;
      const { off: _was, ...rest } = d.script;
      return patchDesign(msg.host, msg.id, { script: msg.off ? { ...rest, off: true } : rest });
    }
    case 'scriptsSync':
      await syncScripts();
      return;
    case 'setScript': {
      // Edit Mode's AI: the script is saved on the theme the edits are on (one is made for it when none applies here),
      // as a version of its own, so going back a version takes it away again. Approvals stay with the theme: a text
      // approved before runs again, a new one waits for the approval dialog.
      const raw = msg.script && typeof msg.script === 'object' ? (msg.script as { code?: unknown; about?: unknown; siteCode?: unknown; change?: unknown; name?: unknown }) : null;
      // (one of the theme's scripts: with a name and no text, that one is taken away; with neither, all of them)
      const named = raw && typeof raw.name === 'string' && raw.name.trim() ? raw.name : '';
      const said = raw && typeof raw.code === 'string' && (raw.code.trim() || named) ? { code: raw.code, about: typeof raw.about === 'string' ? raw.about : '', siteCode: raw.siteCode === true, change: typeof raw.change === 'string' ? raw.change : '', ...(named ? { name: named } : {}) } : null;
      let d = msg.id ? await findDesign(msg.host, msg.id) : undefined;
      if (msg.id && !d) throw new Error('That theme no longer exists.');
      let made: string | undefined;
      if (!d) {
        if (!msg.create || !said) return {};
        d = (await makeHandTheme(msg.host, msg.create.scope, String(msg.create.path || '/'), [], false, 'edited')).design;
        made = d.name;
      }
      const script = said ? withSaid(d.script, said) : undefined;
      if (said && !scriptTaken(script, said)) throw new Error(`The script was not saved: ${TOO_LONG}. Make it shorter, or take away a script that is no longer needed.`);
      const same = (script?.code ?? '') === (d.script?.code ?? '') && !!script?.siteCode === !!d.script?.siteCode;
      // (an installed theme remembers that its script is no longer the listed one: types.ts changedSinceInstall)
      if (!same || (script && script.about !== d.script?.about)) await patchDesign(msg.host, d.id, { script, ...(!same && d.community ? { community: { ...d.community, scriptChanged: true } } : {}) });
      if (!same) {
        await ensureChatFor(msg.host, d.id);
        const convo = await chatOf(d.id);
        if (convo) await captureHandEdits(convo, [!script ? 'Script: removed' : d.script?.code ? 'Script: changed' : 'Script: added']);
      }
      return { designId: d.id, ...(made ? { name: made, version: d.editsUpdatedAt } : {}) };
    }
    case 'deleteConversation':
      await deleteConversation(msg.id);
      await gcArt().catch(() => undefined);
      return;
    case 'setEdits': {
      const edits = validateEdits(msg.edits);
      if (msg.id) {
        const expect = typeof msg.expectVersion === 'number' ? msg.expectVersion : undefined;
        const r = await setDesignEdits(msg.host, msg.id, edits, expect);
        if (!r.found) throw new Error('That theme no longer exists.');
        if (r.conflict) return { designId: msg.id, conflict: r.conflict, version: r.version };
        await ensureChatFor(msg.host, msg.id);
        return { designId: msg.id, version: r.version };
      }
      if (!msg.create || !edits.length) return {};
      // No design applies on this page yet: the edits get one of their own (it does not switch any other design off)
      const made = await makeHandTheme(msg.host, msg.create.scope, String(msg.create.path || '/'), edits, false, 'edited');
      return { designId: made.design.id, version: made.design.updatedAt, name: made.design.name };
    }
    case 'chatFor': {
      chatChecked.delete(msg.id); // (asked for now: looked for, whatever was known of it)
      await ensureChatFor(msg.host, msg.id);
      const chat = (await getAllConversations()).filter((c) => c.designId === msg.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (!chat) throw new Error('That theme no longer exists.');
      return { conversationId: chat.id };
    }
    case 'clearChat': {
      // the design's chat starts over from its current version (older versions can no longer be gone back to)
      const d = (await getDesignsForHost(msg.host)).find((x) => x.id === msg.id);
      if (!d) throw new Error('That theme no longer exists.');
      const chats = (await getAllConversations()).filter((c) => c.designId === d.id).sort((a, b) => b.updatedAt - a.updatedAt);
      const now = Date.now();
      const intro = `A fresh start for “${d.name}”: it stays exactly as it is. Tell me what to change next.`;
      const keep = chats[0];
      // the chat as it was, for Undo (a day; its pictures are kept while it can be undone)
      // clearing a chat that was just cleared (nothing asked since) keeps the earlier copy, which has the real conversation
      const undoKey = CHAT_UNDO + d.id;
      const kept = (await chrome.storage.local.get(undoKey))[undoKey] as { at?: number } | undefined;
      const alreadyCleared = !chats.some((c) => c.messages.some((m) => m.role === 'user'));
      if (chats.length && !(kept && alreadyCleared && now - (kept.at ?? 0) < CHAT_UNDO_MS)) await chrome.storage.local.set({ [undoKey]: { at: now, chats } });
      const convo: Conversation = {
        ...(keep ?? { id: newId(), host: d.host, createdAt: now, scope: scopeOf(d), path: d.path }),
        title: d.name.slice(0, 60),
        designId: d.id,
        updatedAt: now,
        messages: [{ id: newId(), role: 'assistant', text: intro, createdAt: now, snapshot: snapshotOf(d) }],
        revisionIndex: undefined,
      } as Conversation;
      await putConversation(convo);
      for (const c of chats.slice(1)) await deleteConversation(c.id); // one chat per design
      await gcArt().catch(() => undefined);
      return { conversationId: convo.id };
    }
    case 'undoClearChat': {
      // the chat comes back as it was before Clear chat (only while nothing new was asked in it)
      const key = CHAT_UNDO + String(msg.id);
      const saved = (await chrome.storage.local.get(key))[key] as { at?: number; chats?: Conversation[] } | undefined;
      if (!saved?.chats?.length || Date.now() - (saved.at ?? 0) > CHAT_UNDO_MS) throw new Error('That chat can no longer be brought back.');
      const now = (await getAllConversations()).filter((c) => c.designId === msg.id);
      if (now.some((c) => c.messages.some((m) => m.role === 'user'))) throw new Error('This chat has new messages since it was cleared, so it was not brought back.');
      for (const c of now) await deleteConversation(c.id);
      for (const c of saved.chats) await putConversation(c);
      await chrome.storage.local.remove(key);
      return { conversationId: saved.chats[0].id };
    }
    case 'dropIfEmpty': {
      const d = (await getDesignsForHost(msg.host)).find((x) => x.id === msg.id);
      if (!d || !untouched(d)) return;
      const chats = (await getAllConversations()).filter((c) => c.designId === d.id);
      if (chats.some((c) => c.messages.some((m) => m.role === 'user'))) return;
      await removeDesign(msg.host, d.id);
      for (const c of chats) await deleteConversation(c.id);
      return;
    }
    case 'newTheme': {
      // the + of the theme menu: an empty theme switched on here (the one that was on stays in the Library)
      const made = await makeHandTheme(msg.host, msg.scope, String(msg.path || '/'), [], true, 'new');
      return { designId: made.design.id, conversationId: made.convo.id, name: made.design.name };
    }
    case 'saveArt': {
      const data = String(msg.dataUrl ?? '');
      // a picture of the person's own, or one Claude drew (with its still version for less motion)
      const still = typeof msg.still === 'string' ? msg.still : undefined;
      const prompt = typeof msg.prompt === 'string' && msg.prompt.trim() ? msg.prompt.trim().slice(0, 300) : 'An image you chose';
      const parent = msg.made && typeof msg.from === 'string' && isArtToken(msg.from) ? await artRecord(msg.from) : undefined;
      return { token: await storeArt({ data, still, w: msg.w, h: msg.h, prompt, made: collectible(msg.made, parent).made }) };
    }
    case 'restore':
      return restoreVersion(await versionChat(msg), String(msg.messageId));
    case 'stepRevision':
      return stepRevision(await versionChat(msg), msg.dir === 1 ? 1 : -1);
    case 'saveVersion': {
      // Save in Edit Mode, or leaving it: the hand edits since the last version become one
      const convo = await chatOf(String(msg.id));
      if (convo) await (msg.baseline ? settleBaseline(convo) : captureHandEdits(convo));
      return;
    }
    case 'copyDesign': {
      // Applies a saved design somewhere new WITHOUT calling the model, then opens a conversation
      // so the user can say what to change. msg.host is the target site.
      const src = (await getDesignsForHost(String(msg.sourceHost))).find((d) => d.id === msg.sourceId);
      if (!src) throw new Error('That theme no longer exists.');
      const scope: DesignScope = msg.scope === 'page' ? 'page' : 'site';
      const path = normalizePath(String(msg.path || '/'));
      const now = Date.now();
      const css = sanitizeCss(src.css);
      const ops = sanitizeOps(src.ops);
      // never the same name as a design already on that site: the copy is numbered ("Bamboo 2", "Bamboo 3", …)
      const taken = (await getDesignsForHost(msg.host)).map((d) => d.name);
      const nameTaken = taken.some((n) => n.trim().toLowerCase() === src.name.trim().toLowerCase());
      const design: Design = {
        id: newId(),
        host: msg.host,
        scope,
        level: src.level,
        intensity: src.intensity,
        path: scope === 'page' ? path : undefined,
        name: msg.asCopy || nameTaken ? copyName(src.name, taken) : src.name.slice(0, 60),
        prompt: src.prompt,
        css,
        ops,
        enabled: true,
        copiedFrom: { host: src.host, path: src.path, name: src.name },
        // the manual layer comes along (elements that do not exist on the new page are simply not matched)
        ...(src.edits?.length ? { edits: validateEdits(src.edits), editsUpdatedAt: now } : {}),
        // a plain copy of a website theme the AI has not changed stays one: left as drawn (shared/storage.ts needsTidying)
        ...(websiteOrigin(src) !== undefined ? { fromWebsite: websiteOrigin(src) } : {}),
        // its script comes along, without the approvals: it is to run somewhere new, so it is shown and asked about again
        ...(src.script?.code ? { script: { code: src.script.code, about: src.script.about, ...(src.script.siteCode ? { siteCode: true } : {}) } } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const where = scope === 'page' ? 'this page' : 'this whole site';
      const renamed = design.name !== src.name ? ` as “${design.name}”` : '';
      if (msg.asCopy) {
        // a copy next to the original, with a copy of its chat (the conversation and its versions, Back and Forward
        // included); a design without a chat gets one that starts from the copy as it is
        const srcChat = (await getAllConversations()).filter((c) => c.designId === src.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        const convo: Conversation = srcChat
          ? { ...structuredClone(srcChat), id: newId(), host: msg.host, title: design.name, createdAt: now, updatedAt: now, designId: design.id, scope, path: design.path }
          : { id: newId(), host: msg.host, title: design.name, createdAt: now, updatedAt: now, designId: design.id, scope, path: design.path, messages: [{ id: newId(), role: 'assistant', text: `This is “${design.name}”, a copy of “${src.name}”. Change it here; the original stays as it was.`, createdAt: now, snapshot: snapshotOf(design) }] };
        await commitDesignAndConversation(design, convo, { exclusive: true });
        chatChecked.add(design.id);
        return { conversationId: convo.id, designId: design.id, name: design.name };
      }
      const intro =
        src.host === msg.host
          ? `I copied “${src.name}” to ${where}${renamed} exactly as it was, with no AI changes. Want to change anything?`
          : `I applied “${src.name}” from ${src.host} to ${where}${renamed} exactly as it was, with no AI changes, so some parts may not fit here. Want to change anything? Tell me what to tweak, or ask me to adapt it to this site.`;
      const convo: Conversation = {
        id: newId(),
        host: msg.host,
        title: `Applied “${design.name}”`.slice(0, 60),
        createdAt: now,
        updatedAt: now,
        designId: design.id,
        scope,
        path: design.path,
        messages: [{ id: newId(), role: 'assistant', text: intro, createdAt: now, snapshot: snapshotOf(design) }],
      };
      await commitDesignAndConversation(design, convo, { exclusive: true });
      return { conversationId: convo.id };
    }
  }
}

/** The longest side of a user's picture as it is sent on to whoever makes a picture from it. */
const REFERENCE_PX = 768;
/**
 * The user's own picture of that number ("Reference image 2": its place among what they attached), made small for the
 * model that makes a picture from it: a JPEG no longer than REFERENCE_PX on a side, base64. A picture of the page (a
 * screenshot) is never a reference. Where it cannot be made smaller it goes as it came (the panel shrank it already).
 */
export async function referencePhoto(images: ImageAttachment[] | undefined, n: number): Promise<string | undefined> {
  const img = images?.[n - 1];
  if (!img?.data || img.label === 'screenshot') return undefined;
  try {
    const bitmap = await createImageBitmap(await (await fetch(`data:${img.mediaType};base64,${img.data}`)).blob());
    const k = Math.min(1, REFERENCE_PX / Math.max(bitmap.width, bitmap.height));
    if (k === 1) return img.data;
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 })).arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  } catch {
    return img.data;
  }
}

/** Screenshot of the tab's visible area as base64 JPEG (no data: prefix). */
/** When the last screenshot was taken: Chrome takes at most two a second, and refuses one sooner (seen 2026-12-23: a close-up right after the view was lost). */
let lastCapture = 0;
async function capture(msg: CaptureMessage): Promise<CaptureResponse> {
  const wait = lastCapture + 550 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCapture = Date.now();
  try {
    // captureVisibleTab grabs whichever tab is active in the window, so make sure it is still the
    // requested one before AND after; otherwise we could attach a different (private) page.
    const watch = watchActivation();
    let dataUrl: string;
    let before: chrome.tabs.Tab;
    try {
      before = await chrome.tabs.get(msg.tabId);
      // (never of a private window, whoever asks: the AI's own look, Edit Mode's, or the person's Screenshot and Snip.
      // The privacy page says so; the chat's look said it for itself only, below)
      if (before.incognito) return { ok: false, error: 'Screenshots are never taken in private windows.' };
      if (!before.active) return { ok: false, error: 'Switch back to that tab to take a screenshot of it.' };
      dataUrl = await chrome.tabs.captureVisibleTab(before.windowId, { format: 'jpeg', quality: 70 });
    } finally {
      watch.stop();
    }
    const after = await chrome.tabs.get(msg.tabId);
    if (watch.changed() || !after.active || after.url !== before.url || after.windowId !== before.windowId) {
      return { ok: false, error: 'The tab changed while capturing. Try again.' };
    }
    if (msg.crop) return { ok: true, data: await cropShot(dataUrl, msg.crop) };
    return { ok: true, data: dataUrl.replace(/^data:image\/jpeg;base64,/, '') };
  } catch (e) {
    return { ok: false, error: `Could not capture a screenshot of this tab: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Part of a screenshot, for Claude (base64 JPEG). Claude is charged by an image's size, not its quality: text and small
 * parts stay at full size so they can be read (small ones sharper), big plain areas half size, and nothing over 1200px.
 */
async function cropShot(dataUrl: string, c: NonNullable<CaptureMessage['crop']>): Promise<string> {
  const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const k = Number.isFinite(c.dpr) && c.dpr > 0 ? c.dpr : 1;
  const sx = Math.max(0, Math.round(c.x * k));
  const sy = Math.max(0, Math.round(c.y * k));
  const sw = Math.max(1, Math.min(img.width - sx, Math.round(c.w * k)));
  const sh = Math.max(1, Math.min(img.height - sy, Math.round(c.h * k)));
  let scale = c.fine ? (c.w * c.h < 300 * 300 ? Math.min(k, 2) : 1) : 0.5;
  scale = Math.min(scale, 1200 / Math.max(c.w, c.h));
  const w = Math.max(1, Math.round(c.w * scale));
  const h = Math.max(1, Math.round(c.h * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  img.close();
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * The Claude box's paint_picture: the image model paints one picture, it is stored like any picture, and Claude gets
 * a small copy to look at before it uses it (by its id, which the panel turns into the token).
 */
async function paintOne(msg: PaintMessage, tally?: (u: Usage) => void): Promise<PaintResponse> {
  const settings = await aiSettings();
  if (!settings.openaiKey) return { ok: false, error: noAi('openai') };
  const id = String(msg.id ?? '').slice(0, 30);
  const prompt = String(msg.prompt ?? '').trim().slice(0, 2000);
  if (!/^[a-z0-9-]{1,30}$/.test(id) || !prompt) return { ok: false, error: 'A picture needs an id and a description.' };
  const shape = msg.shape === 'wide' || msg.shape === 'tall' ? msg.shape : 'square';
  const writes: Promise<unknown>[] = [];
  const { pictures, problems } = await paintPictures([{ id, paint: { prompt, shape, transparent: msg.transparent !== false, quality: msg.quality === 'high' ? 'high' : msg.quality === 'low' ? 'low' : 'medium', ...(msg.size === 'small' || msg.size === 'medium' || msg.size === 'large' ? { size: msg.size } : {}), ...(typeof msg.editOf === 'string' && msg.editOf ? { editOf: msg.editOf } : {}), ...(typeof msg.photo === 'string' && msg.photo ? { photo: msg.photo } : {}) } }], settings.openaiKey, (u) => (tally?.(u), writes.push(enqueue(() => addUsage('openai', IMAGE_MODEL, u)).catch(() => undefined))));
  await Promise.all(writes);
  const made = pictures[0];
  if (!made || !('token' in made)) return { ok: false, error: problems[0] ?? 'The picture could not be painted.' };
  const rec = (await chrome.storage.local.get(artKey(made.token)))[artKey(made.token)] as ArtRecord | undefined;
  if (!rec) return { ok: false, error: 'The picture could not be stored.' };
  // a small JPEG for Claude to look at (on grey, so a cut-out shows); without one it still has the token
  const image = await smallJpeg(rec.data).catch(() => '');
  return { ok: true, token: made.token, image, w: rec.w, h: rec.h };
}

/** A picture (data URL) as a small JPEG on grey, for Claude to look at. */
async function smallJpeg(dataUrl: string): Promise<string> {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl);
  if (!m) return '';
  const raw = atob(m[2]);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  const img = await createImageBitmap(new Blob([buf], { type: m[1] }));
  const k = Math.min(1, 512 / Math.max(img.width, img.height));
  const canvas = new OffscreenCanvas(Math.round(img.width * k), Math.round(img.height * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Several selected (all like it, or a few): how many, and whether it is every one like it. */
function multiOf(raw: unknown): { multi?: { count: number; group?: string; left?: number } } {
  if (!raw || typeof raw !== 'object') return {};
  const m = raw as { count?: unknown; group?: unknown; left?: unknown };
  const count = Math.max(0, Math.min(5000, Number(m.count) || 0));
  if (count < 2) return {};
  const left = Math.max(0, Math.min(5000, Number(m.left) || 0));
  return { multi: { count, ...(typeof m.group === 'string' && m.group ? { group: m.group.slice(0, 300) } : {}), ...(left ? { left } : {}) } };
}

/**
 * The Claude box (docs/spec-claude-box.md): one model call that changes the selection, adds elements, or both; its
 * painted pictures are painted and stored here. The panel applies the answer.
 */
/** A Claude box request, stoppable by its requestId (`ww:cancel`), keeping this worker awake while it runs. */
async function claudeBox(msg: ClaudeMessage): Promise<ClaudeResponse> {
  const controller = new AbortController();
  const requestId = typeof msg.requestId === 'string' ? msg.requestId : undefined;
  if (requestId) inflight.set(requestId, controller);
  generationStarted();
  try {
    return await claudeBoxStep(msg, controller.signal);
  } catch (e) {
    if (controller.signal.aborted || (e instanceof Error && e.name === 'AbortError')) return { ok: false, error: 'Stopped.', cancelled: true };
    throw e;
  } finally {
    if (requestId) inflight.delete(requestId);
    generationFinished();
  }
}

async function claudeBoxStep(msg: ClaudeMessage, signal: AbortSignal): Promise<ClaudeResponse> {
  const prompt = String(msg.prompt ?? '').trim().slice(0, 1000);
  if (!prompt) return { ok: false, error: 'Write what to change or add first.' };
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const opt = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined);
  const rec = (v: unknown) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? (v as Record<string, unknown>) : {}).slice(0, 80).map(([k, x]) => [String(k).slice(0, 40), str(x, 300)]));
  const raw = msg.el && typeof msg.el === 'object' ? (msg.el as Record<string, unknown>) : null;
  const el = raw
    ? {
        label: str(raw.label, 80),
        tag: str(raw.tag, 40),
        origin: raw.origin === 'webloom' ? ('webloom' as const) : ('site' as const),
        pseudo: raw.pseudo === '::before' || raw.pseudo === '::after' ? raw.pseudo : undefined,
        html: str(raw.html, 800),
        text: typeof raw.text === 'string' ? raw.text.slice(0, 300) : null,
        box: { w: Number((raw.box as { w?: unknown })?.w) || 0, h: Number((raw.box as { h?: unknown })?.h) || 0 },
        parents: (Array.isArray(raw.parents) ? raw.parents : []).slice(0, 3).map((p) => str(p, 80)),
        computed: rec(raw.computed),
        themeRules: (Array.isArray(raw.themeRules) ? raw.themeRules : []).slice(0, 12).map((r) => str(r, 700)),
        editCss: rec(raw.editCss),
        similarCount: Math.max(0, Math.min(500, Number(raw.similarCount) || 0)),
        ...multiOf(raw.multi),
        added: msg.added === true,
        canRewrite: msg.canRewrite === true,
        canDecorate: msg.canDecorate === true,
        canPlaceNext: msg.canPlaceNext === true,
      }
    : undefined;
  const settings = await aiSettings();
  // Edit Mode's AI has its own designer and its own effort (Settings), never the chat's, and no intensity. Choosing
  // how hard it thinks comes with a plan: otherwise low (the server sees to that too).
  const model = settings.editor.model;
  const effort = (await accountFull()) ? settings.editor.effort : 'low';
  // (a Gemini model works as a Claude model does here, through geminiTurn.ts, with the Gemini key)
  const onGemini = /^gemini-/i.test(model);
  const provider = onGemini || AGENT_GPT.test(model) ? 'anthropic' : providerOf(model);
  const apiKey = keyFor(settings, model);
  if (!apiKey) return { ok: false, error: noAi(onGemini ? 'gemini' : provider) };
  // pictures are drawn by Claude, or painted by the image model when the person turned that on (and it is set up)
  const imageKey = settings.openaiKey;
  const painting = !imageKey ? 'unavailable' : msg.paint === true ? 'on' : 'off';
  // (Interactive Effects, as in the chat: unticked, no script; ticked, one may be written once Chrome lets user scripts run)
  const javascript = msg.javascript === false ? ('off' as const) : (await scriptsAvailable()) ? ('on' as const) : ('setup' as const);
  const siteCode = msg.siteCode === true && msg.javascript !== false;
  const themeScript = javascript === 'on' && typeof msg.host === 'string' && typeof msg.designId === 'string' ? (await findDesign(msg.host, msg.designId))?.script?.code : undefined;
  const targets = (Array.isArray(msg.targets) ? msg.targets : []).slice(0, 200).map((t) => String(t).slice(0, 40)).filter((t) => /^(similar|page|[re]\d{1,4})$/.test(t));
  const names = (Array.isArray(msg.names) ? msg.names : []).filter((n): n is string => typeof n === 'string' && /^a\d{1,4}$/.test(n)).slice(0, 2000);
  // continuing: the messages so far come back as this worker sent them; the panel adds what each call gave
  // too big to send again: said, rather than quietly starting the conversation over
  if (Array.isArray(msg.transcript) && JSON.stringify(msg.transcript).length >= 12_000_000) return { ok: false, error: 'This conversation has grown too long (many screenshots). Start a new one to go on.' };
  const transcript = Array.isArray(msg.transcript) && msg.transcript.length ? msg.transcript : undefined;
  // every call Claude made needs its answer back, however many there were
  const results = (Array.isArray(msg.results) ? msg.results : []).map((r) => {
    const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    return { id: str(x.id, 100), text: str(x.text, 40_000), ...(typeof x.image === 'string' ? { image: x.image } : {}), ...(x.error === true ? { error: true } : {}) };
  });
  const writes: Promise<unknown>[] = [];
  const tokens = { in: 0, out: 0 };
  try {
    const onUsage = (u: Usage) => {
      tokens.in += u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0);
      tokens.out += u.outputTokens;
      writes.push(enqueue(() => addUsage(provider, model, u)).catch(() => undefined));
    };
    const step = await claudeStep({
      provider, apiKey, model, effort, prompt, el, targets, painting, javascript, siteCode, script: themeScript, host: typeof msg.host === 'string' ? msg.host : undefined, names, onUsage, onDoing: (words: string) => void chrome.runtime.sendMessage?.({ type: 'ww:boxDoing', text: words.slice(0, 60) })?.catch(() => undefined),
      outline: opt(msg.outline, 6000), look: opt(msg.look, 1500), lang: opt(msg.lang, 20), today: opt(msg.today, 80),
      // the conversation (no length limit: the panel warns when it grows long)
      conversation: opt(msg.conversation, 200_000), addedFor: opt(msg.addedFor, 1500),
      context: opt(msg.context, 20_000), selOutline: opt(msg.selOutline, 20_000), selRules: opt(msg.selRules, 8000), shot: typeof msg.shot === 'string' ? msg.shot : undefined, attached: Array.isArray(msg.attached) ? msg.attached.filter((x): x is string => typeof x === 'string').slice(0, 4) : undefined,
      transcript, results: transcript ? results : undefined,
      known: (Array.isArray(msg.known) ? msg.known : []).filter((k): k is string => typeof k === 'string' && /^[a-z0-9-]{1,30}$/.test(k)).slice(0, 40),
      spent: Math.max(0, Number(msg.spent) || 0),
      signal,
    });
    const plan = step.plan?.plan;
    if (plan && painting === 'on') {
      const imageUsage = (u: Usage) => writes.push(enqueue(() => addUsage('openai', IMAGE_MODEL, u)).catch(() => undefined));
      const { pictures, problems } = await paintPictures(plan.pictures, imageKey, imageUsage, signal);
      plan.pictures = pictures;
      if (problems.length) plan.limits = [plan.limits, `A picture could not be painted: ${problems[0]}`].filter(Boolean).join(' ');
    }
    return { ok: true, ...step, tokens };
  } finally {
    await Promise.all(writes);
  }
}

async function handleGenerate(msg: BackgroundMessage): Promise<GenerateResponse> {
  const controller = new AbortController();
  const requestId = typeof msg.requestId === 'string' ? msg.requestId : undefined;
  if (requestId) {
    inflight.set(requestId, controller);
    if (typeof msg.tabId === 'number') inflightTab.set(requestId, msg.tabId);
  }
  generationStarted();
  const started = Date.now();
  /** This turn's own id (the request's, when the panel gave one): what the design engine's session goes by. */
  const turnId = requestId ?? newId();
  const meter = OWN_KEYS ? null : creditMeter();
  try {
    // (the account's count is read before anything is asked of the AI: read late, it would leave out what was used first)
    if (meter) await meter.ready;
    const out = await generateTurn(msg, controller.signal, turnId);
    const credits = out.ok && meter ? await meter.used() : null;
    return out.ok && credits !== null ? { ...out, conversation: (await noteCredits(out.conversation.id, credits)) ?? out.conversation } : out;
  } catch (e) {
    if (controller.signal.aborted || (e instanceof Error && e.name === 'AbortError')) {
      return { ok: false, error: 'Stopped.', cancelled: true };
    }
    throw e;
  } finally {
    if (requestId) {
      inflight.delete(requestId);
      inflightTab.delete(requestId);
    }
    // what was shown of a design while it was written goes (saved, it shows itself; stopped or failed, the page is as it was)
    liveViews.get(msg.tabId)?.();
    liveViews.delete(msg.tabId);
    // the design engine's preview goes (the saved design shows), and what the session used is kept, however it ended
    await closeEngine(turnId, controller.signal.aborted).catch(() => undefined);
    if (requestId) await closeClassic(requestId, msg, controller.signal.aborted, started).catch(() => undefined);
    generationFinished();
    // (the account's figures in Settings follow: whatever the turn came to, something was used)
    if (meter) { meter.done(); void chrome.runtime.sendMessage({ type: 'ww:account:changed' })?.catch(() => undefined); }
  }
}

/**
 * What a turn used, in credits: the account's own count of everything used, read before the turn and after it (so it
 * is what the account was charged, pictures and checks included, and adds up to what is left). Null when it cannot
 * be told: the count could not be read, or another turn ran beside this one (its use would be counted in).
 */
let turnsRunning = 0;
let turnsBegun = 0;
function creditMeter(): { ready: Promise<void>; used(): Promise<number | null>; done(): void } {
  const mine = ++turnsBegun;
  const alone = turnsRunning++ === 0;
  const count = (): Promise<number | null> => accountState().then((a) => {
    if (typeof a.usedEver !== 'number' || a.unreachable) return null;
    // (this browser's counts by model follow the account's month: Settings, "Credits by AI model")
    void enqueue(() => setUsageMonth(usageMonth(a))).catch(() => undefined);
    return a.usedEver;
  }, () => null);
  const before = count();
  // (the request waits for that first reading, four seconds at most: one that came later than that is not trusted,
  // and the request then shows no figure)
  let read = false;
  let late = false;
  void before.then(() => (read = true));
  const ready = Promise.race([before.then(() => undefined), new Promise<void>((go) => setTimeout(() => ((late = !read), go()), 4000))]);
  let open = true;
  return {
    ready,
    async used() {
      const [a, b] = [await before, await count()];
      return !late && alone && turnsBegun === mine && a !== null && b !== null && b >= a ? (b - a) / CREDIT : null;
    },
    done() {
      if (open) turnsRunning--;
      open = false;
    },
  };
}

/** Requests the panel runs itself (Edit Mode's AI), by an id it is given: open until it ends them, ten minutes at most. */
const panelMeters = new Map<string, ReturnType<typeof creditMeter>>();
function beginCredits(): { id: string; ready: Promise<void> } {
  const id = newId();
  const meter = creditMeter();
  panelMeters.set(id, meter);
  // (a panel closed mid-request never ends it: it must not keep later requests from being counted)
  setTimeout(() => {
    if (panelMeters.delete(id)) meter.done();
  }, 600_000);
  return { id, ready: meter.ready };
}
async function endCredits(id: string): Promise<number | null> {
  const meter = panelMeters.get(id);
  if (!meter) return null;
  panelMeters.delete(id);
  try {
    return await meter.used();
  } finally {
    meter.done();
    void chrome.runtime.sendMessage({ type: 'ww:account:changed' })?.catch(() => undefined);
  }
}

/** The credits a turn used, kept with its reply (the conversation's last message from the AI). */
function noteCredits(conversationId: string, credits: number): Promise<Conversation | undefined> {
  return enqueue(async () => {
    const convo = await getConversation(conversationId);
    const reply = convo ? [...convo.messages].reverse().find((m) => m.role === 'assistant' && !m.kind) : undefined;
    if (!convo || !reply) return convo;
    const next = { ...convo, messages: convo.messages.map((m) => (m.id === reply.id ? { ...m, credits } : m)) };
    await putConversation(next);
    return next;
  });
}

/** Asks the page's content script for its outline. It can be a moment late right after a load, so try twice. */
async function readPage(tabId: number): Promise<PageContext> {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'ww:extract' });
  } catch {
    await new Promise((r) => setTimeout(r, 400));
    return await chrome.tabs.sendMessage(tabId, { type: 'ww:extract' });
  }
}

const isClaim = (c: unknown): c is EditClaim => !!c && typeof c === 'object' && ['id', 'prop', 'value'].every((k) => typeof (c as Record<string, unknown>)[k] === 'string');

/**
 * Asks the page which element-edit values a new stylesheet for design `designId` changes (the safety net for a reply
 * that styled a hand-edited element its own way). None when the page cannot tell in time.
 */
/** What the chat sent for behaviours and what was refused (the service worker's console), to see why one did not save. */
function logBehaviors(sent: unknown, problems: string[]): void {
  if (sent === undefined && !problems.length) return;
  console.info('[Web Whimsy] behaviours sent:', JSON.stringify(sent)?.slice(0, 2000), problems.length ? `NOT saved: ${problems.join('; ')}` : 'all saved');
}

/** Behaviours that were not saved, said to Claude so it can try another way (empty when all were). */
/** How a behaviour is written, shown with every refusal so the AI can put it right at once. */
const BEHAVIOR_EXAMPLE = 'Use a selector that finds exactly the one element you mean (or add an element for it), written like {"selector": "#start", "add": {"kind": "button", "position": "after", "text": "Wikipedia"}, "behavior": {"type": "link", "url": "https://www.wikipedia.org/"}}; {"list": true} lists every behaviour and its settings.';
const notSaved = (problems: string[]) => (problems.length ? ` Behaviours NOT saved: ${problems.join('; ')}. ${BEHAVIOR_EXAMPLE}` : '');

/** What one behaviour call does, in a few words ("a timer on a new button after #start"). */
const behaviourWords = (items: ChatBehavior[]) =>
  items.map((i) => `${i.behavior === 'none' ? 'no behaviour' : String(i.behavior.type)} ${i.add ? `on a new ${i.add.kind} ${i.add.position} ${i.selector}` : `on ${i.selector}`}`).join('; ');

/**
 * The chat's behavior tool: before the design is saved, a behaviour is checked on the page and kept for that save;
 * once it is saved, each is saved at once (saveNow, set while Claude checks its work).
 */
interface BehaviorDesk {
  queued: ChatBehavior[];
  edits: () => VisualEdit[];
  saveNow: ((items: ChatBehavior[]) => Promise<string>) | null;
}

async function behaviorCall(c: ToolCall, tabId: number, desk: BehaviorDesk): Promise<ToolAnswer> {
  if (c.input.list === true) return { id: c.id, text: behaviourCatalogue(desk.edits()) };
  const items = readChatBehaviors([c.input]);
  if (desk.saveNow) {
    const text = await desk.saveNow(items);
    return { id: c.id, text, ...(text.startsWith('Not saved') ? { error: true } : {}) };
  }
  const r = behaviorEdits(items, await pageTargets(tabId, selectorsOf(items)), desk.edits());
  logBehaviors(c.input, r.problems);
  if (r.problems.length) return { id: c.id, text: `Not saved: ${r.problems.join('; ')}. ${BEHAVIOR_EXAMPLE}`, error: true };
  desk.queued.push(...items);
  return { id: c.id, text: `Checked: ${behaviourWords(items)}. It is saved with the design when you call submit_design.` };
}

/** What the page finds for each selector (the elements behaviours go on), as Edit Mode would keep them. */
async function pageTargets(tabId: number, selectors: string[]): Promise<Map<string, Found | null>> {
  if (!selectors.length) return new Map();
  const got = (await chrome.tabs.sendMessage(tabId, { type: 'ww:targets', selectors } satisfies ContentMessage).catch(() => null)) as Record<string, Found | null> | null;
  return new Map(selectors.map((s) => [s, got?.[s] ?? null]));
}

async function editClaims(tabId: number, designId: string, css: string): Promise<EditClaim[]> {
  const ask = chrome.tabs.sendMessage(tabId, { type: 'ww:editClaims', designId, css } satisfies ContentMessage).catch(() => []);
  const late = new Promise<unknown>((r) => setTimeout(() => r([]), 2000));
  const got = await Promise.race([ask, late]);
  return Array.isArray(got) ? got.filter(isClaim).slice(0, 200) : [];
}

/** Says what is actually wrong, instead of always telling people to reload. */
async function unreadableMessage(tabId: number, err: unknown): Promise<string> {
  let url = '';
  try {
    url = (await chrome.tabs.get(tabId)).url ?? '';
  } catch {
    return 'That tab is gone. Switch to the page you want to change and try again.';
  }
  if (!/^https?:\/\//i.test(url)) {
    const kind = /^file:/i.test(url) ? 'Local files' : /^(chrome|edge|about|chrome-extension):/i.test(url) || !url ? 'Browser pages' : 'Pages like this one';
    return `${kind} can’t be changed by extensions. Open a regular website (http or https) and try again.`;
  }
  // Chrome's own wording ("Could not establish connection. Receiving end does not exist.") only confuses people, so it goes to the console, not the message.
  if (err) console.warn('Web Whimsy could not read the page:', err);
  return 'Could not read this page. Reload the tab, and if it keeps happening, reload the extension at chrome://extensions and then the tab.';
}

async function generateTurn(msg: BackgroundMessage, signal: AbortSignal, turnId: string): Promise<GenerateResponse> {
  if (typeof msg.tabId !== 'number' || typeof msg.prompt !== 'string') {
    return { ok: false, error: 'Invalid request.' };
  }
  const prompt = msg.prompt.trim().slice(0, 2000);
  const images = (Array.isArray(msg.images) ? msg.images : [])
    .filter((i) => i && i.mediaType === 'image/jpeg' && typeof i.data === 'string' && i.data.length < 7_000_000)
    .map((i) => ({ mediaType: i.mediaType, data: i.data, label: i.label === 'screenshot' ? ('screenshot' as const) : ('reference' as const) }))
    .slice(0, MAX_ATTACHMENTS);
  if (!prompt && !images.length) return { ok: false, error: 'Write a message first.' };

  // (Simplified mode: the default models and thinking for this request; the stored choices are left as they are)
  const settings = msg.simple === true ? simplified(await aiSettings()) : await aiSettings();
  // The model decides the provider, and each provider has its own key.
  // (a Gemini model takes the same multi-step workflow as a Claude model, through geminiTurn.ts, with the Gemini key)
  const onGemini = /^gemini-/i.test(settings.model);
  const provider = onGemini || AGENT_GPT.test(settings.model) ? 'anthropic' : providerOf(settings.model);
  const apiKey = keyFor(settings, settings.model);
  // The design engine (docs/engine), only when switched on in the development settings: its own designer, model and key.
  // Off, nothing below changes.
  const engineRaw = await getEngineConfig(DEV_BUILD);
  // (the reviewer is the designer's model: here the model AI models resolves to; for the session itself, the very one the designer gets)
  const engineCfg = effectiveConfig(engineRaw, modelFor(settings.model, false));
  const turnCost: TurnCost | null = DEV_BUILD ? { llm: 0, image: 0, model: '' } : null;
  const engineAi = engineCfg.enabled ? engineProviders(engineCfg, settings) : null;
  if (engineAi && 'error' in engineAi) return { ok: false, error: engineAi.error };
  if (!apiKey && !engineAi) {
    return { ok: false, error: noAi(onGemini ? 'gemini' : provider) };
  }
  // (with the engine on, its designer reads the pictures: the classic model's abilities say nothing about it)
  const readsImages = engineAi ? engineCfg.designer.provider !== 'anthropic' || supportsImages(engineCfg.designer.model || settings.model) : supportsImages(settings.model);
  if (images.length && !readsImages) {
    return { ok: false, error: 'The selected model can’t read images. Choose another Designer model.' };
  }

  let page: PageContext;
  try {
    page = await readPage(msg.tabId);
  } catch (e) {
    return { ok: false, error: await unreadableMessage(msg.tabId, e) };
  }

  // Hand edits made since the last version become one first, so undoing this reply goes back to them.
  if (msg.conversationId) {
    const id = String(msg.conversationId);
    await enqueue(async () => {
      const c = await getConversation(id);
      if (c) await captureHandEdits(c);
    });
  }
  const existing = msg.conversationId ? await getConversation(msg.conversationId) : undefined;
  if (msg.conversationId && !existing) return { ok: false, error: 'That conversation no longer exists.' };
  // A conversation is continued on its own site only.
  if (existing && existing.host !== page.host) {
    return { ok: false, error: `This conversation is for ${existing.host}. Open that site to continue it.` };
  }

  const designs = await getDesignsForHost(page.host);
  const base = existing?.designId ? designs.find((d) => d.id === existing.designId) : undefined;
  if (existing?.designId && !base) {
    return { ok: false, error: 'This conversation’s theme was deleted. Start a new chat to make another.' };
  }

  // The design's own scope is authoritative once it exists; `msg.scope` only picks it for a new design.
  const scope: DesignScope = base ? scopeOf(base) : msg.scope === 'page' ? 'page' : 'site';
  if (base && scopeOf(base) === 'page' && normalizePath(base.path ?? '/') !== page.path) {
    return {
      ok: false,
      error: `This chat’s theme is for the page ${normalizePath(base.path ?? '/')}. Open that page to continue it, or start a new chat.`,
    };
  }

  // Designs already on this page that the model should know about: everything applied here except
  // the one being edited (that one is sent as the current design). For a NEW chat that is all of them.
  const applied = designs
    .filter((d) => d.enabled && d.id !== base?.id && appliesOn(d, page.host, page.path))
    .sort((a, b) => layerOf(a) - layerOf(b))
    .map((d) => ({ label: `${scopeLabel(d)}: “${d.name}”`, css: d.css, ops: d.ops }));

  const baseNote = base?.copiedFrom
    ? `The current design was copied from ${base.copiedFrom.host}${base.copiedFrom.path ?? ''} and applied here exactly as it was, without adapting it to this page. Selectors written for the other ${base.copiedFrom.host === page.host ? 'page' : 'site'} may not match anything here: adapt them to this page's structure while keeping the look.`
    : undefined;

  const shotCount = images.filter((i) => i.label === 'screenshot').length;
  const hasScreenshot = shotCount > 0;
  const refCount = images.length - shotCount;

  const history = (existing ? appliedMessages(existing) : []).map((m) => ({
    role: m.role,
    text: [
      existing ? historyLabel(existing, m) : '',
      m.text,
      m.screenshot ? '[attached a screenshot of the page; not resent]' : '',
      m.imageCount ? `[attached ${m.imageCount} reference image(s); not resent]` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  }));

  // Reuse the first turn's outline for the same page so the cached prefix doesn't change each turn.
  const stored = existing?.pageContext;
  // Same page only: the outline of another page is not this one's.
  const contextText =
    stored && (stored.host ?? existing?.host) === page.host && stored.path === page.path ? stored.text : page.context;

  // Count tokens per provider/model the moment a response reports them (even if the reply is unusable).
  const usageWrites: Promise<unknown>[] = [];
  const onUsage = (u: Usage, model = settings.model) => {
    tallyUse(turnCost, model, u);
    usageWrites.push(enqueue(() => addUsage(provider, model, u)).catch(() => undefined));
    // (development builds: the classic pipeline's requests are kept beside the engine's, to compare what each costs)
    if (DEV_BUILD && engineCfg.trace && !engineAi && typeof msg.requestId === 'string') noteClassic(msg.requestId, provider, model, u);
  };

  // A chat is one design session. The first turn uses the Intensity the user chose; later turns keep it (Claude scopes
  // each refinement itself). Images are allowed per message (Allow Artwork): whether to paint, and how much, is the
  // model's call. Claude paints as it works; OpenAI models list pictures in their answer. Both use the OpenAI key.
  const imageKey = settings.openaiKey;
  // a chat with nothing asked in it yet (a design started from the File menu or in Edit Mode) is still a new session
  const fresh1 = !existing || (!existing.session && !existing.messages.some((m) => m.role === 'user'));
  // "Adapt to this page": a design the person has, made for another page, is the brief for a new one here
  const adaptSrc = fresh1 && !base && msg.adapt && typeof msg.adapt === 'object' ? (await getDesignsForHost(String(msg.adapt.host))).find((d) => d.id === msg.adapt!.id) : undefined;
  if (fresh1 && !base && msg.adapt && !adaptSrc) return { ok: false, error: 'That theme no longer exists.' };
  // (at the intensity the theme itself has: judged from how it looks, its stored level a guide: adapt.ts)
  // Bold and Ultra, and thinking harder than low, come with paying (the server decides; nothing it would refuse is
  // asked for). A new design asked for at one of them is refused in words; adapting a fuller theme, or going on with a
  // design that was made at one, is done at Themed.
  const full = await accountFull();
  // (how many pictures are made together: more for an account that pays, whose server limit is higher)
  picturesAtOnce(full);
  if (!full && fresh1 && !adaptSrc && clampLevel(msg.level) > FREE_LEVELS) return { ok: false, error: wordsFor('plus_only') };
  // (Ultra is Advanced's: asked for from Simplified, by a level kept from Advanced or an Ultra theme being adapted,
  // the design is made at Bold)
  const within = (l: number): number => (full ? levelIn(l, msg.simple === true) : Math.min(l, FREE_LEVELS));
  const session = !fresh1 ? undefined : { level: within(adaptSrc ? adaptLevel(adaptSrc) : clampLevel(msg.level)) };
  /** The level the design itself has (what is saved with it); `level`: the one this turn is made at. */
  const ownLevel = session?.level ?? levelOf(existing?.session) ?? levelOf(base) ?? DEFAULT_LEVEL;
  const level = within(ownLevel);
  const wantArt = msg.illustrations === true && !!imageKey;
  const imageUsage = (u: Usage) => (tallyImage(turnCost, u), usageWrites.push(enqueue(() => addUsage('openai', IMAGE_MODEL, u)).catch(() => undefined)));
  // (an adapted theme's pictures are offered for reuse, like a design's own)
  const artOf = base ?? adaptSrc;
  const existingArt = artOf ? await loadArtRecords(tokensIn(`${artOf.css}\n${JSON.stringify(artOf.ops)}`)) : new Map<string, ArtRecord>();
  const artwork = Array.from(existingArt, ([token, r]) => ({ token, w: r.w, h: r.h, prompt: r.prompt, painted: !/^data:image\/svg/i.test(r.data) }));

  let out: Awaited<ReturnType<typeof generateDesign>>;
  let painted: { made: Map<string, ArtRecord>; problems: string[] } | undefined;
  /** Pictures changed this turn that take another's place in the saved design (GenerateInput.swaps). */
  const swaps: { from: string; to: string }[] = [];
  /** The reply before this turn asked whether a painted picture may be painted again, and this message says yes (consent.ts). */
  const repaintAgreed = [...(existing?.messages ?? [])].reverse().find((m) => m.role === 'assistant')?.asksRepaint === true && saysYes(msg.prompt);
  /** This turn's reply tells the user a painted picture would have to be painted again (and nothing was painted). */
  let asksRepaint = false;
  /** This turn's image tokens (a picture written into the design's CSS is named by its token there). */
  const assetsHolder: { assets?: Assets } = {};
  const designInput = {
    provider,
    apiKey,
    // a first design, or finishing a whole page, is for the best model
    model: modelFor(settings.model, fresh1 || msg.whole === true),
    prompt,
    host: page.host,
    path: page.path,
    scope,
    pageContext: contextText,
    history,
    base,
    applied,
    baseNote,
    designState: existing ? designHistoryNote(existing) : undefined,
    images,
    illustrations: wantArt,
    // (Interactive Effects: unticked, no script; ticked, a script may be written once Chrome lets user scripts run)
    javascript: msg.javascript === false ? ('off' as const) : (await scriptsAvailable()) ? ('on' as const) : ('setup' as const),
    siteCode: msg.siteCode === true && msg.javascript !== false,
    level,
    effort: full ? thinkingAt(settings.thinking, 'designer', level) : 'low',
    // (a theme begun with New theme has a chat and an empty design before its first message: that message is still its
    // first design, and gets a first design's instructions, picture and see-through rule; seen 2026-12-23)
    refinement: !fresh1,
    // (a follow-up to a design the user has: a change to a container's layout is asked about once, before it is saved)
    ...(base && !fresh1 ? { structural: (css: string, change: string) => structuralNote(msg.tabId, base.css, css, change) } : {}),
    // (and what the page's checks found before it changed anything: asked now, before a live preview can show)
    ...(base?.css.trim() && !fresh1 ? { startReport: Promise.all([chrome.tabs.sendMessage(msg.tabId, { type: 'ww:checks' }).catch(() => ''), chrome.tabs.sendMessage(msg.tabId, { type: 'ww:pictureShows' }).catch(() => '')]).then((r: unknown[]) => r.filter((x): x is string => typeof x === 'string' && !!x).join('\n')) } : {}),
    // no count in the instructions; this is only a safety stop against a runaway reply
    maxIllustrations: 24,
    artwork,
    swaps,
    assetsHolder,
    ...(adaptSrc ? { adaptFrom: { name: adaptSrc.name, descriptor: adaptSrc.descriptor, prompt: adaptSrc.prompt, host: adaptSrc.host, css: adaptSrc.css, look: themeLook(adaptSrc.css, adaptSrc.ops), drawn: await drawnPictures(adaptSrc.css) } } : {}),
    signal,
    onUsage,
  };
  // Claude works as an agent (docs/spec-claude-agent.md): it looks, tries and paints as it needs, then submits; after
  // the design is saved it checks and refines it as it sees fit.
  // what it is doing. With a person's own keys (development builds) also the tokens so far and, for a model whose
  // price is known, about what they cost; with an account neither is shown: people see credits, under the reply.
  const progress = (doing: string, tokens: number, usage?: Usage, model?: string) => {
    const cost = usage && model ? costOf(usage, model) : null;
    const text = OWN_KEYS ? `${doing} · ${Math.round(tokens / 100) / 10}k tokens${cost !== null ? ` · about ${dollars(cost)}` : ''}` : doing;
    void chrome.runtime.sendMessage?.({ type: 'ww:progress', requestId: msg.requestId, text })?.catch(() => undefined);
  };
  const live = liveView(msg.tabId, signal, page.host);
  const desk: BehaviorDesk = { queued: [], edits: () => base?.edits ?? [], saveNow: null };
  /**
   * The illustrator: a picture the designer names or describes is drawn in a request of its own, by the
   * illustrator chosen in Settings (types.ts ART_MODELS), whatever model designs.
   */
  const illustrated = new Map<string, Promise<string>>();
  // (asked twice in a turn, once named in the design and once with the tool: drawn once)
  const illustrate = (ask: string, photo = 0): Promise<string> => {
    const key = photo ? `${ask}\nphoto ${photo}` : ask;
    const had = illustrated.get(key);
    if (had) return had;
    const made = illustrateOnce(ask, photo);
    illustrated.set(key, made);
    made.catch(() => illustrated.delete(key));
    return made;
  };
  /** The user's own pictures of this request, made small once, for whoever makes a picture from one (referencePhoto). */
  const photos = new Map<number, Promise<string | undefined>>();
  const photoOf = (n: number): Promise<string | undefined> => {
    if (!photos.has(n)) photos.set(n, referencePhoto(msg.images, n));
    return photos.get(n)!;
  };
  const illustrateOnce = async (ask: string, photo: number): Promise<string> => {
    // the illustrator chosen in Settings (with one's own keys and none for it: the design's own model draws)
    const model = keyFor(settings, settings.artModel) ? settings.artModel : designInput.model;
    // (a picture named as made from the user's photo: the photo goes with the words, when this illustrator reads pictures)
    const from = photo && supportsImages(model) ? await photoOf(photo) : undefined;
    return askIllustrator({
      apiKey: keyFor(settings, model) || designInput.apiKey,
      model,
      ask,
      ...(from ? { photo: from } : {}),
      signal,
      effort: full ? thinkingAt(settings.thinking, 'art', level) : 'low',
      level,
      onUsage: (usage) => {
        tallyUse(turnCost, model, usage);
        usageWrites.push(enqueue(() => addUsage(providerOf(model), model, usage)).catch(() => undefined));
      },
    });
  };
  const look = chatAnswer(msg.tabId, originOf(page.url), (u) => tallyImage(turnCost, u), illustrate, { embedded: (token) => assetsHolder.assets?.dataOf(token), swapped: (w) => void swaps.push(w), repaint: { agreed: repaintAgreed, asked: () => void (asksRepaint = true), isAsked: () => asksRepaint }, scripts: msg.javascript !== false, photo: photoOf });
  const answer = (c: ToolCall) => (c.name === 'behavior' ? behaviorCall(c, msg.tabId, desk) : look(c));
  let agent: Awaited<ReturnType<typeof designAgentStart>> | undefined;
  /** The design engine's session, when it made this turn (its design is all element edits and a stylesheet of its own). */
  let engineOut: SessionOutput | undefined;
  const engineDesignId = base?.id ?? newId();
  try {
    if (engineAi) {
      const session = turnId;
      const now = Date.now();
      const host = makeEngineHost({
        tabId: msg.tabId,
        origin: originOf(page.url),
        session,
        shell: base ?? { id: engineDesignId, host: page.host, scope, path: scope === 'page' ? page.path : undefined, name: 'Draft', prompt: prompt || 'Image inspiration', css: '', ops: [], enabled: true, createdAt: now, updatedAt: now },
        reviewConsent: engineCfg.reviewConsent,
        sandbox: designInSandbox,
        capture,
        storeArt: (p) => storeArt({ data: svgDataUrl(p.svg), ...(p.still ? { still: svgDataUrl(p.still) } : {}), w: p.w, h: p.h, prompt: p.about, made: collectible('ai', undefined).made }),
        artSvg: async (token) => {
          const rec = await artRecord(token);
          return rec ? svgFromDataUrl(rec.data) : null;
        },
        render: renderPicture,
        ...(wantArt
          ? {
              paint: async (words: string, shape: string, transparent: boolean, quality?: 'low' | 'medium', editOf?: string) => {
                const r = await paintOne({ type: 'ww:paint', id: `p${Date.now().toString(36)}`, prompt: words, shape, transparent, ...(quality === 'low' ? { quality } : {}), ...(editOf ? { editOf } : {}) }, (u) => tallyImage(turnCost, u));
                return r.ok ? { ok: true as const, token: r.token, w: r.w, h: r.h, ...(r.image ? { image: r.image } : {}) } : { ok: false as const, error: r.error };
              },
            }
          : {}),
        progress: (text) => void chrome.runtime.sendMessage?.({ type: 'ww:progress', requestId: msg.requestId, text })?.catch(() => undefined),
      });
      engineHosts.set(session, host);
      const model = engineAi.model || modelFor(settings.model, fresh1 || msg.whole === true);
      engineOut = await runSession(
        { session, prompt, history, images, host: page.host, path: page.path, scope, level, refinement: !fresh1, caps: capabilitiesFor({ prompt, level, refinement: !fresh1, structure: engineCfg.structure }), config: effectiveConfig(engineRaw, model), designer: engineAi.designer, model, ...(engineAi.vision ? { vision: engineAi.vision } : {}), paint: wantArt, ...(base ? { base: { css: base.css, edits: base.edits ?? [], ...(base.engine ? { engine: base.engine } : {}) } } : {}), signal },
        host,
      );
      // Claude's use goes into Token usage as always (other providers are in the engine's own ledger)
      for (const r of engineOut.ledger.requests) if (r.provider === 'anthropic' && r.usage) onUsage({ inputTokens: r.usage.input, outputTokens: r.usage.output, cacheReadTokens: r.usage.cachedInput ?? 0, cacheWriteTokens: r.usage.cacheWrite ?? 0 }, r.model);
      out = { ...(base ? { change: 'edit' as const } : {}), name: engineOut.name, descriptor: cleanDescriptor(engineOut.descriptor), plan: '', styleSpec: '', checklist: [], raw: {}, reply: engineOut.reply, css: engineOut.css, ops: base?.ops ?? [], illustrations: [], behaviors: [], usage: engineOut.usage };
    } else if (provider === 'anthropic') {
      agent = await designAgentStart(designInput, answer, progress, live.show);
      out = agent.out;
    } else {
      out = await generateDesign(designInput);
    }
  } finally {
    await Promise.all(usageWrites); // counted even when the reply was unusable or the request errored
  }

  let rawCss = out.css;
  let rawOps = out.ops;
  // The reply says in a few words what could not be done (the model is told to); the checklist is not added to it
  // (it repeated the same point at length)
  let reply = out.reply;
  const newArt = new Map<string, ArtRecord>();
  // OpenAI lists its pictures in its answer: they are painted now (Claude painted its own while it worked)
  if (wantArt && out.illustrations.length) {
    // Each image call is counted in Token usage under the image model, like the design calls.
    try {
      painted = await generateIllustrations(out.illustrations, imageKey, signal, { onUsage: imageUsage });
    } finally {
      await Promise.all(usageWrites); // counted even if the request is stopped part-way
    }
  }
  if (painted) {
    const made = painted;
    const names = new Map<string, string>();
    for (const [name, rec] of made.made) {
      const token = newArtToken();
      names.set(name, token);
      newArt.set(token, rec);
    }
    rawCss = bindArtNames(rawCss, names);
    rawOps = rawOps.map((o) => (o.op === 'insert' ? { ...o, src: o.src ? bindArtNames(o.src, names) : o.src, style: o.style ? bindArtNames(o.style, names) : o.style } : o));
    if (made.problems.length) {
      reply = `${reply} (I couldn’t make some of the illustrations: ${made.problems[0].replace(/[.\s]+$/, '')}. The rest of the theme still applies.)`.slice(0, 800);
    }
  }

  // Claude's rules for element edits are taken out of its stylesheet; they change the edits instead (when saving)
  // (the engine's stylesheet holds no rules for element edits: its changes to them are edits already)
  const forEdits = engineOut ? { css: rawCss, edits: base?.edits ?? [], touched: new Set<string>() } : takeEditRules(rawCss, base?.edits);
  let css = sanitizeCss(forEdits.css);
  let ops = sanitizeOps(rawOps);
  // an answer that only gives elements behaviours (a clock, a closable banner) is not empty
  // the behaviours of its behavior calls, and any it gave in its answer
  const wanted = [...desk.queued, ...out.behaviors];
  /** Only an answer (a question asked, nothing changed): the chat is saved, the design is left exactly as it is. */
  let answerOnly = false;
  // (a picture of an element edit changed by the picture tool, in a design with no CSS of its own, is a change too)
  const swapsAnEdit = swaps.length > 0 && swapInEdits(base?.edits ?? [], swaps) !== (base?.edits ?? []) && (base?.edits ?? []).length > 0;
  if (engineOut ? !engineOut.changed : !css.trim() && !ops.length && !forEdits.touched.size && !wanted.length && !swapsAnEdit && out.script === undefined) {
    // no changes: the user may only have asked a question. Its answer is shown in the chat and the design stays as it
    // was (if it could not do something, its reply says so); only an answer with nothing at all is an error
    if (!reply.trim()) return { ok: false, error: 'The AI gave an empty answer, so nothing was changed. Try again, or say it another way.' };
    css = base?.css ?? '';
    ops = base?.ops ?? [];
    answerOnly = true;
  }
  // the engine's design was made for, shown on and checked on one page: it is saved only while the tab still shows it
  if (engineOut && !answerOnly && !(await engineHosts.get(turnId)?.still())) return { ok: false, error: PAGE_GONE };
  // the safety net: element-edit values the new stylesheet changes, seen on the page itself
  const claims = !engineOut && base?.edits?.length ? await editClaims(msg.tabId, base.id, css) : [];
  // the elements its behaviours go on, as the page finds them
  const found = await pageTargets(msg.tabId, selectorsOf(wanted));
  /** Behaviours of the first answer that could not be saved (Claude is told, to try another way). */
  let behaviorProblems: string[] = [];

  const saved = await enqueue(async () => {
    const now = Date.now();
    // The model call took a while: re-read the latest saved state instead of trusting what we read
    // before it, or a scope change / rename / deletion made meanwhile would be overwritten.
    const latestBase = base ? (await getDesignsForHost(base.host)).find((d) => d.id === base.id) : undefined;
    // a new design ("My design 2") gets its real name from its first message, if nothing else named or filled it
    const naming = !!latestBase && !!out.name && untouched(latestBase) && fresh1;
    const latestExisting = existing ? await getConversation(existing.id) : undefined;

    // Optimistic concurrency: if the design's content or the conversation changed while Claude was
    // working (another panel, a restore, a second request), this result is stale and saving it would
    // overwrite newer work.
    const STALE = 'This chat changed while Web Whimsy was working (another panel or an undo), so the result was not saved. Send your request again.';
    if (base && latestBase && (latestBase.css !== base.css || JSON.stringify(latestBase.ops) !== JSON.stringify(base.ops) || scopeOf(latestBase) !== scopeOf(base) || (latestBase.path ?? '') !== (base.path ?? ''))) {
      return { ok: false as const, error: STALE };
    }
    if (existing && latestExisting && (latestExisting.messages.length !== existing.messages.length || activeIndex(latestExisting) !== activeIndex(existing))) {
      return { ok: false as const, error: STALE };
    }

    // Something the user was editing was deleted while Web Whimsy was working: don't resurrect it.
    if (base && !latestBase) {
      return { ok: false as const, error: 'That theme was deleted while Web Whimsy was working, so nothing was saved.' };
    }
    if (existing && !latestExisting) {
      return { ok: false as const, error: 'That conversation was deleted while Web Whimsy was working, so nothing was saved.' };
    }

    // Hand edits made while Claude was working become a version of their own first, so undoing this reply keeps them
    const chatNow = latestExisting && latestBase && (latestBase.editsUpdatedAt ?? 0) !== (base?.editsUpdatedAt ?? 0) ? await captureHandEdits(latestExisting) : latestExisting;

    // Claude's changes to the element edits, on the edits as saved now (Edit Mode may have changed them meanwhile)
    const editsBefore = latestBase?.edits ?? [];
    const routed = engineOut ? { css: rawCss, edits: editsBefore, touched: new Set<string>() } : takeEditRules(rawCss, editsBefore);
    const behaved = behaviorEdits(wanted, found, applyClaims(routed.edits, claims, routed.touched));
    // the engine's design: its own edits as it made them, next to every edit that is the person's. What they changed
    // by hand while it worked wins, also on a part the engine had made (the draft then lets go of that part)
    const settled = engineOut && !answerOnly ? settleEdits(engineOut.engine.draft, base?.edits ?? [], editsBefore, new Set(engineOut.ownAtStart), now) : null;
    // (a picture changed with the picture tool this turn is the changed one in the element edits too)
    const edits = answerOnly ? (settled ? settled.edits : behaved.edits) : swapInEdits(settled ? settled.edits : behaved.edits, swaps);
    const withEngine = engineOut && settled ? { engine: { ...engineOut.engine, draft: settled.state } } : {};
    behaviorProblems = behaved.problems;
    logBehaviors(out.raw.behaviors, behaved.problems);
    const editsChanged = editChanges(editsBefore, edits);
    const withEdits = latestBase && editsChanged.length ? { edits: edits.length ? edits : undefined, editsUpdatedAt: Math.max(now, (latestBase.editsUpdatedAt ?? 0) + 1) } : {};

    const usedTokens = new Set(tokensIn(`${css}\n${JSON.stringify(ops)}\n${JSON.stringify(edits)}`));
    const art = new Map([...newArt].filter(([t]) => usedTokens.has(t)));

    // only an answer: the design as it is (not switched on, not changed); a new chat's design starts switched off,
    // so a question never turns off the design that is on here
    const design: Design = latestBase && answerOnly
      ? latestBase
      : latestBase
      ? { ...latestBase, level: ownLevel, css, ops, enabled: true, copiedFrom: undefined, updatedAt: now, usage: out.usage, descriptor: out.descriptor || latestBase.descriptor, ...withEdits, ...withEngine, ...scriptAfter(latestBase.script, out.script), ...(naming ? { name: out.name, prompt: prompt || latestBase.prompt } : {}),
          // an installed theme the AI has now changed is tidied like the AI's own designs (shared/storage.ts needsTidying)
          ...(latestBase.community || latestBase.fromWebsite !== undefined ? { aiTouched: true } : {}) }
      : {
          // (the id the engine's preview already went by)
          id: engineOut ? engineDesignId : newId(),
          host: page.host,
          scope,
          level,
          path: scope === 'page' ? page.path : undefined,
          name: out.name,
          descriptor: out.descriptor || undefined,
          prompt: prompt || 'Image inspiration',
          css,
          ops,
          enabled: !answerOnly,
          createdAt: now,
          updatedAt: now,
          usage: out.usage,
          // a new design's first answer may already give elements behaviours (element edits)
          ...(edits.length ? { edits, editsUpdatedAt: now } : {}),
          ...withEngine,
          ...scriptAfter(undefined, out.script),
        };

    const userMsg: ChatMessage = {
      id: newId(),
      role: 'user',
      text: prompt || (hasScreenshot ? 'Screenshot' : 'Image'),
      createdAt: now,
      // (the page it was sent from, and whether it was "Polish this page": the panel offers that only on a kind of page
      // that was not polished yet)
      path: page.path,
      ...(msg.whole === true ? { polish: true } : {}),
      screenshot: hasScreenshot || undefined,
      screenshotCount: shotCount > 1 ? shotCount : undefined,
      imageCount: refCount || undefined,
    };
    // (development builds) what the turn cost: the engine's requests to a provider other than Anthropic are in its
    // ledger only (Anthropic's were counted above as they were reported)
    const spent = turnCost;
    if (spent && engineOut) {
      for (const r of engineOut.ledger.requests) {
        if (r.role === 'image' || r.provider === 'anthropic') continue;
        spent.llm += r.usd ?? 0;
        spent.model = r.model;
      }
    }
    const botMsg: ChatMessage = {
      id: newId(),
      role: 'assistant',
      text: reply,
      // (it asked whether a painted picture may be painted again: the next message is the answer to that)
      ...(asksRepaint || (artwork.some((a) => a.painted) && !(painted?.made.size) && !swaps.length && OFFERS_REPAINT.test(reply)) ? { asksRepaint: true } : {}),
      ...(spent ? { cost: { llm: spent.llm, image: spent.image, model: spent.model || (engineOut ? engineCfg.designer.model : settings.model), arch: engineOut ? ('engine' as const) : ('legacy' as const) } } : {}),
      createdAt: now + 1,
      // (the engine's design IS its edits: a new design's first version holds them too)
      // (an answer that changed nothing is no version: 2026-12-23, four questions in a row made four copies of one version)
      ...(answerOnly && latestBase && !editsChanged.length ? {} : { snapshot: snapshotOf({ css, ops, edits: latestBase || engineOut ? edits : undefined, script: design.script }) }),
      ...(out.needsJavascript ? { needsJavascript: true } : {}),
      ...(editsChanged.length ? { changes: editsChanged } : {}),
      usage: out.usage,
    };
    const convo: Conversation = chatNow
      ? {
          ...chatNow,
          ...(naming ? { title: (prompt || out.name).slice(0, 60) } : {}),
          designId: design.id,
          scope: scopeOf(design),
          path: design.path,
          pageContext: chatNow.pageContext ?? { host: page.host, path: page.path, text: contextText },
          updatedAt: now,
          // (a question leaves the versions as they are: one gone back to stays the one shown)
          ...(answerOnly && !botMsg.snapshot ? { messages: [...chatNow.messages, userMsg, botMsg] } : { messages: [...discardForward(chatNow), userMsg, botMsg], revisionIndex: undefined }),
          ...(session && !chatNow.session ? { session } : {}),
        }
      : {
          id: newId(),
          host: page.host,
          title: (prompt || (hasScreenshot ? 'Screenshot feedback' : 'Image inspiration')).slice(0, 60),
          createdAt: now,
          updatedAt: now,
          designId: design.id,
          scope: scopeOf(design),
          path: design.path,
          pageContext: { host: page.host, path: page.path, text: contextText },
          messages: [userMsg, botMsg],
          session,
        };

    // (the engine's design is for the page it was made on: checked once more here, right before the write, so a page
    // that changed while this waited its turn is never saved to)
    if (engineOut && !answerOnly && !(await engineHosts.get(turnId)?.still())) return { ok: false as const, error: PAGE_GONE };
    // ONE write for design + conversation; the Stop check runs after the last read, right before it.
    const committed = await commitDesignAndConversation(design, convo, {
      exclusive: true,
      shouldAbort: () => signal.aborted,
      art,
    });
    if (!committed) return { ok: false as const, error: 'Stopped.', cancelled: true };
    // A design that was replaced may have left pictures nobody uses any more.
    await gcArt().catch(() => undefined);
    return { ok: true as const, conversation: convo, design: { ...design, updatedAt: now }, botMessageId: botMsg.id };
  });
  if (!saved.ok) return saved;
  const { botMessageId, ...result } = saved;

  // (only an answer, nothing changed: there is no design to check, and a question is not a request to change it)
  if (agent && !signal.aborted && !answerOnly) {
    // the same conversation goes on: Claude checks the saved design and refines it as it sees fit
    const ctx: TurnContext = { tabId: msg.tabId, signal, designId: result.design.id, designHost: result.design.host, conversationId: result.conversation.id, botMessageId, enqueue };
    /** The checking after the design was saved broke off (not stopped by the person): said in the reply. */
    let unchecked = '';
    await agentCheck(
      ctx,
      scope,
      agent,
      designInput,
      reply,
      result.design.css,
      behaviorProblems,
      desk,
      answer,
    ).catch((e: unknown) => {
      if (signal.aborted || (e instanceof Error && /abort/i.test(e.name + e.message))) return;
      unchecked = said(e, false);
    });
    // the design is saved and on the page (every later improvement was saved whole, or not at all): the person is told
    // that it is, and why the checking of it stopped
    if (unchecked) await updateReply(ctx, (m) => ({ text: `${m.text}\n\nThe theme is saved and applied, but I couldn’t finish checking it. ${unchecked}`.slice(0, 1200) })).catch(() => undefined);
    // a new theme, once it is made: its own rule for the site's see-through boxes (no fix on every page load after)
    if (!designInput.refinement && !signal.aborted) await saveSeeThrough(ctx).catch(() => undefined);
    await chrome.tabs.sendMessage(msg.tabId, { type: 'ww:look', name: 'interact', input: { action: 'leave' } }).catch(() => undefined);
    // (development builds) the reply's cost was saved with the first design: the checking and refining after it count too
    if (turnCost) await updateReply(ctx, (m) => (m.cost ? { cost: { ...m.cost, llm: turnCost.llm, image: turnCost.image } } : {}));
    await Promise.all(usageWrites);
    const convo = await getConversation(result.conversation.id);
    const design = (await getDesignsForHost(result.design.host)).find((d) => d.id === result.design.id);
    return { ok: true, conversation: convo ?? result.conversation, design: design ?? result.design };
  }
  return result;
}

// ---- the chat's Claude as an agent (docs/spec-claude-agent.md) ------------------------------------------------------

/** Answers the chat's tool calls: the page (reading, trying, screenshots) and the image model (painting). */
function chatAnswer(tabId: number, origin: string, tally?: (u: Usage) => void, illustrate?: (ask: string, photo?: number) => Promise<string>, pictures?: { embedded: (token: string) => string | undefined; swapped: (swap: { from: string; to: string }) => void; repaint?: { agreed: boolean; asked: () => void; isAsked: () => boolean }; /** Interactive Effects is ticked: the illustrator may make a picture with a script of its own. */ scripts?: boolean; /** The user's own picture of that number, made small, for a painting made from it. */ photo?: (n: number) => Promise<string | undefined> }): (c: ToolCall) => Promise<ToolAnswer> {
  return async (c) => {
    // (every tool looks at, or works on, the page: on another site it would be the wrong one)
    if (!(await stillOn(tabId, origin))) throw new AiFailure('page', LEFT_THE_PAGE);
    if (c.name === 'picture') {
      const a = await pictureAnswer(c, tabId, illustrate, pictures?.embedded, pictures?.repaint?.asked, pictures?.scripts);
      // (a changed picture takes the old one's place in the saved design when the edit is submitted)
      if (a.swap) pictures?.swapped(a.swap);
      return a;
    }
    if (c.name === 'check') {
      const report = (await pageReport(tabId)).trim();
      return report ? { id: c.id, text: report } : { id: c.id, text: 'The page could not be checked.', error: true };
    }
    if (c.name === 'paint_picture') {
      const id = String(c.input.id ?? '');
      // a painting that takes an existing painted picture's place needs the user's yes: the reply before this turn must
      // have asked (then this turn is their answer); otherwise it is asked now, and nothing is painted
      const replaces = typeof c.input.replaces === 'string' ? c.input.replaces.trim().replace(/^url\(\s*["']?|["']?\s*\)$/g, '') : '';
      // (also any painting in a turn that has just been told a painted picture cannot be changed: that is the same wish)
      if (pictures?.repaint && !pictures.repaint.agreed && (replaces || pictures.repaint.isAsked())) {
        pictures.repaint.asked();
        return { id: c.id, text: 'Not painted: the user has not said yes to having it painted again. Change nothing now: tell them in your reply that this picture would have to be painted again by the image model (a new picture, alike but not the same, for a little of their allowance), and ask whether to go ahead.', error: true };
      }
      // (named as made from the user's own picture: the picture goes to the image model with the words)
      const from = Number.isInteger(c.input.photo) && Number(c.input.photo) >= 1 && !replaces ? await pictures?.photo?.(Number(c.input.photo)) : undefined;
      const r = await paintOne({ type: 'ww:paint', id, prompt: String(c.input.prompt ?? ''), shape: String(c.input.shape ?? ''), transparent: c.input.transparent !== false, quality: String(c.input.quality ?? ''), size: String(c.input.size ?? ''), ...(from ? { photo: from } : {}) }, tally);
      if (!r.ok) return { id: c.id, text: `It could not be painted: ${r.error}`, error: true };
      // (painted again with the user's yes: it takes the old one's place in the saved design)
      if (replaces) pictures?.swapped({ from: replaces, to: r.token });
      return { id: c.id, text: `Painted "${id}" (${r.w}x${r.h}; transparent parts show grey here). ${replaces ? `It takes the place of ${replaces} in the saved design when you submit your edit (write no rule for the swap itself).` : `Use it as url("${r.token}") in CSS, or as an inserted img's src "${r.token}".`}`, image: r.image };
    }
    const input = { ...c.input, ...(c.input.ref === 'view' ? { view: true } : {}) };
    if (c.name === 'screenshot') {
      const tab = await chrome.tabs.get(tabId).catch(() => undefined);
      if (!tab) return { id: c.id, text: 'The tab was closed.', error: true };
      if (tab.incognito) return { id: c.id, text: 'Screenshots are never taken in private windows.', error: true };
      if (!tab.active) return { id: c.id, text: 'The tab is not on screen, so no screenshot can be taken now.', error: true };
      const r = (await chrome.tabs.sendMessage(tabId, { type: 'ww:look', name: 'screenshot', input }).catch(() => null)) as { text: string; shot?: CaptureMessage['crop'] } | null;
      try {
        if (!r?.shot) return { id: c.id, text: r?.text ?? 'The page did not answer.' };
        const cap = await capture({ type: 'ww:capture', tabId, crop: r.shot });
        return cap.ok ? { id: c.id, text: r.text, image: cap.data } : { id: c.id, text: `${r.text} (it could not be taken: ${cap.error})` };
      } finally {
        await chrome.tabs.sendMessage(tabId, { type: 'ww:look', name: 'shotDone' }).catch(() => undefined);
      }
    }
    const r = (await chrome.tabs.sendMessage(tabId, { type: 'ww:look', name: c.name, input }).catch(() => null)) as { text?: string } | null;
    return { id: c.id, text: r?.text ?? 'The page did not answer.' };
  };
}

/** A stored picture by its token (undefined: none, or not a picture). */
async function artRecord(token: string): Promise<ArtRecord | undefined> {
  if (!isArtToken(token)) return undefined;
  const rec = (await chrome.storage.local.get(artKey(token)))[artKey(token)];
  return isArtRecord(rec) ? rec : undefined;
}

/** A picture stored for designs to use; its token. Throws when it is too large or not a picture. */
async function storeArt(p: { data: string; still?: string; w: unknown; h: unknown; prompt: string; made?: ArtRecord['made'] }): Promise<string> {
  const size = (n: unknown) => Math.max(1, Math.min(4096, Math.round(Number(n) || 1)));
  const rec = { data: p.data, ...(p.still ? { still: p.still } : {}), ...(p.made ? { made: p.made } : {}), w: size(p.w), h: size(p.h), prompt: p.prompt.slice(0, 300) };
  if (!isArtRecord(rec)) throw new Error('That image is too large or not a picture.');
  const token = newArtToken();
  await chrome.storage.local.set({ [artKey(token)]: rec });
  await markArtFresh(artKey(token)); // the design that uses it is saved a moment later: not cleaned up meanwhile
  return token;
}

/**
 * The picture tool (docs/spec-picture-tool.md): Claude draws a picture once, looks at its parts, and changes it with
 * commands. The SVG work happens in the page's content script (it needs a DOM); every result is stored as a new picture.
 */
async function pictureAnswer(c: ToolCall, tabId: number, illustrate?: (ask: string, photo?: number) => Promise<string>, embedded?: (token: string) => string | undefined, painted?: () => void, scripts = false): Promise<ToolAnswer> {
  const work = async (w: PictureWork): Promise<PictureDone> =>
    ((await chrome.tabs.sendMessage(tabId, { type: 'ww:picture', work: w }).catch(() => null)) as PictureDone | null) ?? { ok: false, error: 'The page did not answer: pictures are drawn with the page open.' };
  /** The user's own picture this one is made from (its number among what they attached), or 0. */
  const photo = Number.isInteger(c.input.photo) && Number(c.input.photo) >= 1 ? Number(c.input.photo) : 0;
  // (a picture made from the user's own is theirs: it is no picture of ours to collect, remakeOrigin.ts)
  const keep = (d: PictureDone, prompt: string, parent?: ArtRecord): Promise<string> =>
    storeArt({ data: svgDataUrl(d.svg!), ...(d.still ? { still: svgDataUrl(d.still) } : {}), w: d.w, h: d.h, prompt, made: photo && !parent ? undefined : collectible('ai', parent).made });
  const fail = (text: string): ToolAnswer => ({ id: c.id, text, error: true });
  try {
    const described = typeof c.input.describe === 'string' && c.input.describe.trim() ? c.input.describe.trim() : '';
    if (described || typeof c.input.draw === 'string' || typeof c.input.generate === 'string') {
      const about = typeof c.input.about === 'string' && c.input.about.trim() ? c.input.about.trim() : described ? described.slice(0, 120) : 'A picture Web Whimsy drew';
      let svg = c.input.draw as string;
      /** The illustrator worked the picture out with a script of its own: the designer is told (it would otherwise say counts and positions are only roughly as asked). */
      let byScript = false;
      if (described && typeof c.input.draw !== 'string' && typeof c.input.generate !== 'string') {
        // the illustrator draws it in a request of its own (where a picture comes out well: scripts/e2e/illustrator-probe.mjs)
        if (!illustrate) return fail('There is no illustrator here: draw it yourself (draw).');
        const size = (v: unknown, d: number, max: number) => Math.round(Math.min(max, Math.max(40, Number(v) || d)));
        const ask = `${drawRequest({ prompt: described.slice(0, 1500), w: size(c.input.w, 480, 1600), h: size(c.input.h, 240, 1200) })}\n${MOTION}${scripts ? `\n${PICTURE_SCRIPT}` : ''}`;
        // its answer is the SVG, or (Interactive Effects ticked) a script of its own that makes it, run sealed off in the sandbox
        const drawing = async (said: string): Promise<{ svg?: string; error?: string; scripted?: true }> => {
          const code = scripts ? pictureScript(said) : null;
          if (!code) return { svg: /<svg[\s\S]*<\/svg>/i.exec(said)?.[0] };
          const g = await generateInSandbox(code);
          return g.ok && g.svg ? { svg: g.svg, scripted: true } : { error: g.error ?? 'The script made no picture.' };
        };
        let made = await drawing(await illustrate(ask, photo));
        // a script that failed: asked once more, told why (a design should not be left without its picture)
        if (made.error) made = await drawing(await illustrate(`${ask}\n\nYour script did not make the picture: ${made.error} Reply again with the SVG itself, or with a corrected script.`, photo));
        if (!made.svg) return fail(made.error ? `The illustrator's script made no picture (${made.error}): describe it again.` : 'The illustrator sent no picture: describe it again, or draw it yourself (draw).');
        svg = made.svg;
        byScript = !!made.scripted;
      }
      if (typeof c.input.generate === 'string') {
        // the script runs sealed off in the sandbox (docs/spec-picture-tool.md); only its SVG comes back
        const g = await generateInSandbox(c.input.generate);
        if (!g.ok) return fail(g.error ?? 'The script made no picture.');
        svg = g.svg!;
      }
      const d = await work({ action: 'draw', svg });
      if (!d.ok) return fail(d.error ?? 'It could not be drawn.');
      const token = await keep(d, about);
      return { id: c.id, text: `Drawn (${d.w}x${d.h}). Use it as url("${token}") in CSS, or as an inserted img's src "${token}".${answersMouse(d.svg ?? '') ? ` ${INLINE_FOR_MOUSE}` : ''}${byScript ? ' The illustrator worked it out with a script of its own, so what was asked in numbers (how many, where, at which angles) is computed, not estimated.' : ''} Its parts:\n${d.text}` };
    }
    const of = String(c.input.of ?? '').trim().replace(/^url\(\s*["']?|["']?\s*\)$/g, '');
    if (!of) return fail('Say which picture: draw (a new one) or of (the token of one you have).');
    // (a picture written into the design's CSS is named by the token it has in the design the model was shown; its
    // data stands in the CSS as written there, bare with escapes or quoted)
    const written = embedded?.(of);
    const rec = (await artRecord(of)) ?? (written ? ({ data: /\\[\s'"()]/.test(written) ? written.replace(/\\([\s\S])/g, '$1') : written, prompt: 'A picture of the design' } as ArtRecord) : undefined);
    if (!rec) return fail('There is no picture with that token.');
    const svg = svgFromDataUrl(rec.data);
    if (!svg) {
      painted?.();
      return fail(PAINTED_NOT_DRAWN);
    }
    const change = typeof c.input.change === 'string' ? c.input.change.trim() : '';
    if (change) {
      // the illustrator changes it (owner, 2026-12-24): it is sent the picture as it is now and what it was drawn as,
      // and answers with edit commands, so what it does not name stays exactly as it was
      if (!illustrate) return fail('There is no illustrator here, so this picture cannot be changed.');
      const named = await work({ action: 'named', svg });
      if (!named.ok || !named.svg) return fail(named.error ?? 'The picture could not be read.');
      if (named.svg.length > MAX_CHANGE_CHARS) return fail('This picture is too large to be changed: name a new picture in its place.');
      const asked = readChange(await illustrate(changeRequest({ svg: named.svg, description: rec.prompt, change: change.slice(0, 1500) })));
      if (!asked) return fail('The illustrator sent no change. Say what to change again, in other words.');
      const d = 'svg' in asked ? await work({ action: 'draw', svg: asked.svg }) : await work({ action: 'edit', svg: named.svg, edits: asked.edits });
      if (!d.ok) return fail(`The illustrator's change could not be used (${d.error ?? 'nothing was changed'}). Say what to change again, in other words.`);
      const token = await keep(d, rec.prompt, rec);
      const problems = `${d.problems?.length ? ` Not done: ${d.problems.join(' ')}` : ''}${answersMouse(d.svg ?? '') ? ` ${INLINE_FOR_MOUSE}` : ''}`;
      // (a second version, kept beside the first: a lit or hover version with the same shape, for the design to fade in)
      if (c.input.keep === true) return { id: c.id, text: `A second version, made by the illustrator.${problems} It is url("${token}"); the first picture is unchanged and still in the design. Its parts:\n${d.text}` };
      return { id: c.id, text: `Changed by the illustrator.${problems} The new picture is url("${token}"). ${SWAP_DEFAULT} Its parts:\n${d.text}`, swap: { from: written ?? of, to: token } };
    }
    if (Array.isArray(c.input.edits)) {
      const d = await work({ action: 'edit', svg, edits: c.input.edits });
      if (!d.ok) return fail(d.error ?? 'It could not be changed.');
      const token = await keep(d, rec.prompt, rec);
      const problems = d.problems?.length ? ` Not done: ${d.problems.join(' ')}` : '';
      // (in the saved design the old one is found as it is written there: a token, or an embedded picture's own data)
      return { id: c.id, text: `Changed (${d.done} edit${d.done === 1 ? '' : 's'}).${problems} The new picture is url("${token}"). ${SWAP_DEFAULT} Its parts:\n${d.text}`, swap: { from: written ?? of, to: token } };
    }
    const look = c.input.look;
    const d = await work({ action: 'look', svg, ...(typeof look === 'string' ? { part: look } : {}) });
    return d.ok ? { id: c.id, text: d.text ?? '' } : fail(d.error ?? 'It could not be read.');
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'It could not be kept.');
  }
}

/**
 * The sandboxed picture generator: the offscreen document holds the sandbox page (src/sandbox), which runs the script in
 * a Worker with no page, no network and no extension APIs, and answers with an SVG string.
 */
async function ensureOffscreen(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT] });
  if (!contexts.length) {
    await chrome.offscreen
      .createDocument({ url: 'offscreen.html', reasons: [chrome.offscreen.Reason.IFRAME_SCRIPTING], justification: 'Runs drawing scripts in the sandbox page, sealed off from pages and the network.' })
      .catch((e: unknown) => {
        // two pictures at once: the other call made it
        if (!/single offscreen/i.test(String(e))) throw e;
      });
  }
}
async function generateInSandbox(code: string): Promise<{ ok: boolean; svg?: string; error?: string }> {
  await ensureOffscreen();
  const r = (await chrome.runtime.sendMessage({ type: 'ww:sandbox:generate', code }).catch(() => null)) as { ok: boolean; svg?: string; error?: string } | null;
  return r ?? { ok: false, error: 'The picture generator did not answer.' };
}

// ---- the design engine (docs/engine) -----------------------------------------------------------------------------------

/** A development build (keys kept on this device, or the end-to-end tests): the only place the mock provider can be chosen. */
const DEV_BUILD = OWN_KEYS || (typeof __WW_E2E__ !== 'undefined' && __WW_E2E__);

/** The engine's sessions in flight, by session id (the request's id): closed when the turn ends, however it ends. */
const engineHosts = new Map<string, EngineHost>();
async function closeEngine(session: string, stopped: boolean): Promise<void> {
  const host = engineHosts.get(session);
  if (!host) return;
  engineHosts.delete(session);
  await host.close();
  const ledger = host.ledger();
  if (ledger) await saveLedger({ ...ledger, endedAt: ledger.endedAt ?? Date.now(), outcome: ledger.outcome ?? (stopped ? 'cancelled' : 'error') });
}

/**
 * What one design turn has cost so far (development builds: saved with its reply and shown under it). Each turn has
 * its own; every model request and every picture of that turn is added the moment its use is reported.
 */
type TurnCost = { llm: number; image: number; model: string };
const tallyUse = (turnCost: TurnCost | null, model: string, u: Usage): void => {
  if (!turnCost) return;
  turnCost.llm += costOfUse(model, { input: u.inputTokens, cachedInput: u.cacheReadTokens ?? 0, cacheWrite: u.cacheWriteTokens ?? 0, output: u.outputTokens, thoughts: null }).usd;
  turnCost.model = model;
};
const tallyImage = (turnCost: TurnCost | null, u: Usage): void => {
  if (turnCost) turnCost.image += imageCost(u);
};

/** The classic pipeline's requests of turns in flight (development builds), by request id: numbers and model names only. */
const classicRequests = new Map<string, RequestRecord[]>();
function noteClassic(requestId: string, provider: 'anthropic' | 'openai', model: string, u: Usage): void {
  const usage = { input: u.inputTokens, cachedInput: u.cacheReadTokens ?? 0, cacheWrite: u.cacheWriteTokens ?? 0, output: u.outputTokens, thoughts: null };
  const cost = costOfUse(model, usage);
  const list = classicRequests.get(requestId) ?? [];
  list.push({ at: Date.now(), role: 'designer', provider, model, phase: 'classic', attempt: 0, ms: 0, status: 'ok', usage, usd: cost.usd, ...(cost.known ? {} : { unpriced: true as const }) });
  classicRequests.set(requestId, list);
}
async function closeClassic(requestId: string, msg: BackgroundMessage, stopped: boolean, started: number): Promise<void> {
  const requests = classicRequests.get(requestId);
  classicRequests.delete(requestId);
  if (!requests?.length) return;
  await saveLedger({ session: requestId, startedAt: started, endedAt: Date.now(), outcome: stopped ? 'cancelled' : 'done', pipeline: 'classic', designer: { provider: 'anthropic', model: requests[requests.length - 1].model }, reviewer: { provider: 'off', model: '' }, level: clampLevel(msg.level), firstPreviewMs: null, requests, counters: emptyCounters() });
}

/**
 * Gemini through our server (it holds the key and takes the cost off the person's allowance), as the Claude requests go.
 */
const accountGemini: GeminiSend = sharedAccountGemini;

/**
 * The engine's designer and reviewer, as configured. Nothing is ever swapped for something dearer: a provider that is
 * not set up is an error for the designer, and simply no reviewer for the reviewer.
 */
function engineProviders(cfg: EngineConfig, settings: Awaited<ReturnType<typeof getSettings>>): { designer: Designer; model: string; vision?: Vision } | { error: string } {
  const gemini = (): GeminiSend | null => (OWN_KEYS ? (settings.geminiKey ? directGemini(settings.geminiKey) : null) : settings.apiKey === VIA_ACCOUNT ? accountGemini : null);
  let designer: Designer;
  if (cfg.designer.provider === 'gemini') {
    const send = gemini();
    if (!send) return { error: OWN_KEYS ? 'Add your Gemini API key in Settings (Design engine) first.' : noAi('anthropic') };
    if (!cfg.designer.model) return { error: 'Choose a Gemini model in Settings (Design engine) first.' };
    designer = geminiDesigner(send, cfg.thinking ? { thinkingLevel: cfg.thinking } : {});
  } else if (cfg.designer.provider === 'mock') {
    if (!DEV_BUILD) return { error: 'The mock designer is only for development builds.' };
    // (the browser tests' build only: a designer that runs the code the test put in storage, so a test can drive every
    // tool through the real sandbox, checks, preview and save)
    designer =
      typeof __WW_E2E__ !== 'undefined' && __WW_E2E__ && cfg.designer.model === 'mock-code'
        ? scriptedDesigner(async (req, step) => {
            if (step === 0) {
              // the code the test wrote (if any), then any other tool calls it listed: [[name, input], …]
              const s = await chrome.storage.local.get(['e2e:code', 'e2e:calls']);
              const code = String(s['e2e:code'] ?? '');
              const more = (Array.isArray(s['e2e:calls']) ? s['e2e:calls'] : []) as [string, Record<string, unknown>][];
              return { calls: [...(code.trim() ? [['execute_design', { doing: 'Running the test code', code }] as [string, Record<string, unknown>]] : []), ...more] };
            }
            // what each call answered, for the test to read (the first as it is; the others under their tool's name)
            const results = (req.turns.at(-1) as { results?: { name: string; text: string; error?: boolean; images?: string[] }[] } | undefined)?.results ?? [];
            await chrome.storage.local.set({ 'e2e:result': results.map((r, i) => `${i ? `### ${r.name}${r.error ? ' (error)' : ''}${r.images?.length ? ` [${r.images.length} image]` : ''}\n` : ''}${r.text}`).join('\n') });
            return { calls: [['finish', { name: 'Layout test', reply: 'Done.' }]] };
          })
        : mockDesigner(cfg.designer.model || 'mock-designer');
  } else {
    if (!settings.apiKey) return { error: noAi('anthropic') };
    // (no model named: the one chosen under AI models, which must then be one of Anthropic's)
    if (!cfg.designer.model && providerOf(settings.model) !== 'anthropic') return { error: 'Choose a designer model in Settings (Design engine): the model under AI models is not one of Anthropic’s.' };
    designer = anthropicDesigner(settings.apiKey);
  }
  // the reviewer: only when chosen, agreed to, and set up; otherwise the page's own checks carry on alone
  let vision: Vision | undefined;
  if (cfg.reviewer.provider !== 'off' && cfg.reviewer.model && cfg.reviewConsent) {
    if (cfg.reviewer.provider === 'gemini') {
      const send = gemini();
      // (a Flash reviewer thinks as little as the designer is set to; Flash-Lite hardly thinks by itself)
      if (send) vision = geminiVision(send, cfg.thinking && !/lite/.test(cfg.reviewer.model) ? { thinkingLevel: cfg.thinking } : {});
    } else if (cfg.reviewer.provider === 'anthropic') {
      if (settings.apiKey) vision = anthropicVision(settings.apiKey);
    } else if (DEV_BUILD) vision = mockVision(cfg.reviewer.model);
  }
  return { designer, model: cfg.designer.provider === 'mock' ? cfg.designer.model || 'mock-designer' : cfg.designer.model, ...(vision ? { vision } : {}) };
}

/** A drawn picture as a small JPEG on a colour (the offscreen document draws it: the background has no canvas for an SVG). */
/**
 * Small drawings of the pictures embedded in a theme's CSS (the SVG ones; at most ten), in the order they appear, on
 * the theme's own ground colour: shown to the designer that adapts the theme, so it knows what each picture is.
 */
async function drawnPictures(css: string): Promise<(string | null)[]> {
  const ground = /(?:^|[;{\s])(?:--[\w-]*background[\w-]*|background(?:-color)?)\s*:\s*(#[0-9a-f]{3,8})\b/i.exec(css)?.[1] ?? '#ffffff';
  const out: (string | null)[] = [];
  for (const data of embeddedPictures(css).slice(0, 10)) {
    const svg = svgFromDataUrl(data);
    out.push(svg ? await renderPicture(svg, ground).catch(() => null) : null);
  }
  return out;
}

async function renderPicture(svg: string, bg: string): Promise<string | null> {
  await ensureOffscreen();
  const r = (await chrome.runtime.sendMessage({ type: 'ww:render', svg, bg }).catch(() => null)) as { data?: string | null } | null;
  return typeof r?.data === 'string' && r.data ? r.data : null;
}

/** A design run in the sandbox page (src/engine/kit.ts), through the offscreen document that holds it. */
async function designInSandbox(job: DesignJob, ms: number, memoryMb?: number): Promise<DesignJobResult> {
  await ensureOffscreen();
  const r = (await chrome.runtime.sendMessage({ type: 'ww:sandbox:design', job, ms, memoryMb }).catch(() => null)) as DesignJobResult | null;
  return r ?? { ok: false, error: 'The design runtime did not answer.' };
}

/**
 * A design shown on the page while it is being written (liveCss.ts): the rules that are whole so far go to the tab a
 * few times a second (the latest only), and nothing more once the turn was stopped. The page takes it away itself
 * when the design is saved; `clear` does when the turn ends any other way.
 */
const liveViews = new Map<number, () => void>();
function liveView(tabId: number, signal: AbortSignal, host: string): { show: (css: string, whole?: boolean) => void; clear: () => void } {
  const GAP_MS = 250;
  let latest = '';
  let sent = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let closed = false;
  const send = (): void => {
    timer = undefined;
    if (closed || signal.aborted || latest === sent) return;
    sent = latest;
    last = Date.now();
    void chrome.tabs.sendMessage(tabId, { type: 'ww:live', css: latest, host }).catch(() => undefined);
  };
  const view = {
    show: (css: string, whole = false) => {
      if (closed) return;
      latest = css;
      if (whole) {
        // (nothing is left waiting to be sent after the reply: a late piece would show again what the saved design replaced)
        clearTimeout(timer);
        send();
      } else if (timer === undefined) timer = setTimeout(send, Math.max(0, GAP_MS - (Date.now() - last)));
    },
    clear: () => {
      closed = true;
      clearTimeout(timer);
      timer = undefined;
      void chrome.tabs.sendMessage(tabId, { type: 'ww:live', css: '' }).catch(() => undefined);
    },
  };
  // (one turn works in a tab at a time: the turn's end closes it, however it ended)
  liveViews.get(tabId)?.();
  liveViews.set(tabId, view.clear);
  return view;
}

/** How long the page may take to answer its checks before it is taken for frozen. */
const PAGE_ANSWER_MS = 15_000;
/** What the AI is told then (faultLines.ts holds a turn for it). */
const PAGE_FROZEN = 'The page did not answer: it is frozen or kept busy. A script that was just started is the likely cause (a loop without end, or work on every change of the page).';

/**
 * The script just saved is tried on the page the turn works in (owner, 2026-12-26: "don't have approval mid turn but
 * just let it do its thing and approve after"). It starts at once on that one tab, as a trial (scripts.ts tryOn:
 * nothing is registered, so it never comes back by itself), and the AI is told so, with the page's checks saying how it
 * stands and what it logged: it sees its own script at work and puts right what it finds, as often as its saves
 * allow. The user is asked once, when the turn has ended, to approve the final text; until they do, nothing is kept
 * running beyond this tab. A script that freezes the page is taken out of the design and the page is loaded again.
 */
async function tryScript(ctx: TurnContext, said?: ScriptSaid): Promise<string> {
  const d = (await getDesignsForHost(ctx.designHost)).find((x) => x.id === ctx.designId);
  if (said && !scriptTaken(d?.script, said)) return `\nThe script was NOT saved: ${TOO_LONG}. The design's scripts are as they were. Send it again shorter, or first remove a script that is no longer needed.`;
  if (!d?.script?.code || d.script.off) return '';
  const state = await scriptState(d);
  // (a text the user approved before is running already, by its registration)
  const tried = state === 'on' ? 'on' : await tryOn(ctx.tabId, d);
  if (tried === 'no') return "\nThe script is not running: scripts cannot run on this page now. Say in your reply what it will do once it runs, not that it works.";
  if (tried === 'unreadable') return "\nThe script did NOT start: its text cannot be read as JavaScript (a syntax error, in the script you just sent or in another of the design's scripts). None of the design's scripts runs until it is corrected. Read it through, correct it and send it again.";
  await new Promise((r) => setTimeout(r, 2500)); // (it starts, and does its first work)
  const alive = await Promise.race([chrome.tabs.sendMessage(ctx.tabId, { type: 'ww:ping' }).then(() => true).catch(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))]);
  if (!alive) {
    // (the script kept the page busy without end: it is taken out, so nobody is asked to approve it, and the page starts anew)
    await ctx.enqueue(() => patchDesign(ctx.designHost, ctx.designId, { script: undefined }));
    await chrome.tabs.reload(ctx.tabId).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 6000));
    return '\nThe script started and the page froze: the script kept it busy without end (a loop, or an observer whose work changes the part it watches). It was taken out of the design and the page loaded again. Find the cause and send the script again, corrected.';
  }
  return state === 'on'
    ? '\nThe script is running on the page (the user approved this text before). The checks below say how it stands and what it logged.'
    : '\nThe script is running on the page now, as a trial for this turn: the checks below say how it stands and what it logged. Look at what it made (inspect, screenshot) and put right what is wrong before you end. The user is asked to approve it when you end.';
}

/**
 * The page's own checks (readability, pop-ups, a background picture, overflow, what the design changed by mistake), for
 * the AI. turn: for a follow-up, the design's CSS when the turn began (what moved since) and the selectors just written.
 */
async function pageReport(tabId: number, turn: { before?: { id: string; css: string } | null; changed?: string[]; prev?: { id: string; css: string }; added?: Rule[] } = {}): Promise<string> {
  await new Promise((r) => setTimeout(r, 700)); // the readability fixes run once the design is applied
  // (a page that does not answer in time is frozen or very busy; the turn does not wait for it for ever)
  const FROZEN = Symbol('frozen');
  const report: unknown = await Promise.race([
    chrome.tabs.sendMessage(tabId, { type: 'ww:checks', ...(turn.before ? { before: turn.before } : {}), ...(turn.changed?.length ? { changed: turn.changed.slice(0, 40) } : {}), ...(turn.prev && turn.added?.length ? { prev: turn.prev, added: turn.added.slice(0, 60) } : {}) }).catch(() => ''),
    new Promise((r) => setTimeout(() => r(FROZEN), PAGE_ANSWER_MS)),
  ]);
  if (report === FROZEN) return `\nThe page's checks: ${PAGE_FROZEN}`;
  return typeof report === 'string' && report ? `\nThe page's checks:\n${neutralize(report.slice(0, 2600))}` : '';
}

/**
 * For a follow-up edit, before it is saved (asked once a turn, agent.ts): the rules it adds that give a container
 * position, z-index, overflow, transform or the like, and whether the page finds such a container (a large region, or
 * one holding positioned parts laid out against the page). Those change where parts the user did not ask about are
 * placed, stacked or clipped; '' when nothing matters.
 */
async function structuralNote(tabId: number, baseCss: string, css: string, change: string): Promise<string> {
  const rules = (change === 'redesign' ? newRules(baseCss, css) : rulesOf(css)).filter((r) => !/::?(before|after)\b/i.test(r.selector) && structuralProps(r.body).length);
  if (!rules.length) return '';
  const found: unknown = await chrome.tabs.sendMessage(tabId, { type: 'ww:structural', selectors: ruleSelectors(rules) }).catch(() => []);
  const risks = Array.isArray(found) ? found.filter((x): x is string => typeof x === 'string') : [];
  if (!risks.length) return '';
  const props = [...new Set(rules.flatMap((r) => structuralProps(r.body)))].join(', ');
  return `Not saved: this gives ${neutralize(risks.join('; '))} ${props}. On a container that changes where the positioned parts inside it are placed, what they stack over and what is clipped, so parts the user did not ask about move. For a visual fix use colour, border, shadow, outline or background-clip instead. If the user asked for this layout change, send it again with layout: true.`;
}

/** A page's site (scheme, host and port), or '' for what is not a web page. */
const originOf = (url: string | undefined): string => {
  try {
    return url && /^https?:/.test(url) ? new URL(url).origin : '';
  } catch {
    return '';
  }
};

/**
 * The tab still shows the site this turn is for. It may have gone to another site, or been closed, while the AI
 * worked: then the AI stops there (what it looked at next would be the wrong page, and its fixes would be for it).
 */
async function stillOn(tabId: number, origin: string): Promise<boolean> {
  if (!origin) return true;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  return !!tab && originOf(tab.url ?? tab.pendingUrl) === origin;
}
const LEFT_THE_PAGE = 'This tab went to another page while the AI was working, so it stopped there.';

/** A PNG's size from its header (width and height are the first numbers after the signature). */
async function pngSize(dataUrl: string): Promise<{ w: number; h: number } | null> {
  try {
    const head = atob(dataUrl.slice('data:image/png;base64,'.length, 'data:image/png;base64,'.length + 44));
    const n = (i: number) => ((head.charCodeAt(i) << 24) | (head.charCodeAt(i + 1) << 16) | (head.charCodeAt(i + 2) << 8) | head.charCodeAt(i + 3)) >>> 0;
    const w = n(16);
    const h = n(20);
    return w > 0 && h > 0 && w <= 8192 && h <= 8192 ? { w, h } : null;
  } catch {
    return null;
  }
}

/** The tools that look at the page: one of them, at least once after the design is saved, is Claude testing its work. */
const LOOKS = new Set(['screenshot', 'check', 'inspect', 'outline', 'design', 'interact']);
/** What the picture tool says of a painted picture: no change, no repaint without the user's yes. */
const PAINTED_NOT_DRAWN = 'That picture is painted, not drawn: it cannot be changed part by part, and a filter over it is no substitute. Change nothing and paint nothing now: tell the user in your reply that it would have to be painted again by the image model (a new picture, alike but not the same, for a little of their allowance), and ask whether to go ahead.';
/** A reply that tells the user a picture would have to be painted (or generated) again. */
const OFFERS_REPAINT = /\b(paint|painted|generate|generated|make|made|create|created)\b[^.?!]{0,40}\b(again|anew|afresh|from scratch)\b|\bre-?(paint|generat)/i;
/** OpenAI models that run the whole workflow (agent.ts, through openaiTurn.ts), not the single request older ones get. */
const AGENT_GPT = /^gpt-6/i;
/** The key a model's requests go out with (signed in, the account stands for every one of them). */
const keyFor = (s: Awaited<ReturnType<typeof getSettings>>, model: string): string => (/^gemini-/i.test(model) ? s.geminiKey ?? '' : providerOf(model) === 'openai' ? s.openaiKey : s.apiKey);
/**
 * A new theme, once, as its first turn ends (2026-12-23: worked out on every page load, the site's see-through box
 * showed solid for a moment first): the rule that keeps those boxes see-through is saved into the theme, and the theme
 * is marked as measured. With it, the theme's own resting background comes off the parts the site keeps see-through
 * that it painted in the very colour behind them (owner's rule: a revert to the site's own, never a forced clear; their
 * looks when pointed at, focused or chosen stay). Later changes never touch it (the page's checks name a box a
 * follow-up made solid to the AI). A page that does not answer, or cannot measure, leaves the theme as it is.
 */
async function saveSeeThrough(ctx: TurnContext): Promise<void> {
  const design = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
  if (!design || design.seeThroughSaved) return;
  const fix = (await chrome.tabs.sendMessage(ctx.tabId, { type: 'ww:seeThroughRule', css: design.css }).catch(() => null)) as { rule?: unknown; revert?: unknown } | null;
  if (!fix || typeof fix.rule !== 'string' || !Array.isArray(fix.revert)) return;
  const reverted = revertBackgrounds(design.css, fix.revert.filter((x): x is { selector: string; place: string } => !!x && typeof x.selector === 'string' && typeof x.place === 'string'));
  const css = fix.rule ? `${reverted.trimEnd()}\n\n${fix.rule}\n` : reverted;
  const stamp = await saveVersion(ctx, { css, ops: design.ops, seeThroughSaved: true }, design.css, new Map(), { inputTokens: 0, outputTokens: 0 });
  if (stamp !== null) await waitForVersion(ctx, stamp).catch(() => false);
}

/** How many saves a follow-up gets at the user's request before the AI stops and asks whether to keep trying. */
const MAX_TRIES = 3;
/**
 * ...and how many a turn gets that is trying a script on the page (owner, 2026-12-26). A script is put right by
 * running it and reading what it logged, one step at a time: the run that got Google Docs' own word count needed
 * three versions, and the next one stopped at the third with one step left. Each further try is a few cents.
 */
const SCRIPT_TRIES = 5;
/**
 * How many times a new design is saved with submit_design, the design itself counted (a behaviour or a changed picture
 * is saved by its own tool, one call each, and is not a fix pass) (owner, 2026-12-24): three at every level. Ultra had
 * five until 2026-12-31 (owner: "cap at 3 save rounds"); it is still told to take the design further after its first
 * save, and uses all three. A design is mostly saved twice (itself, then one fix): this only stops an AI that keeps
 * finding something more to fix.
 */
const NEW_SAVES = 3;
const ULTRA_SAVES = 3;

/**
 * Close-ups of what a fix's new rules style (content/closeUps.ts): each part pointed at or focused first when the rule
 * is for that look, then photographed; and the parts not on screen now, named plainly. Everything goes back after.
 */
async function closeUps(tabId: number, rules: Rule[], prev: { id: string; css: string } | null, answer: (c: ToolCall) => Promise<ToolAnswer>): Promise<{ images: string[]; lines: string[]; unseen: string[] }> {
  const marked = (await chrome.tabs.sendMessage(tabId, { type: 'ww:closeUps', rules: rules.slice(0, 60), ...(prev ? { prev } : {}) }).catch(() => null)) as { targets?: { ref: string; state: 'view' | 'hover' | 'focus'; label: string; hidden?: boolean }[]; unseen?: string[] } | null;
  const images: string[] = [];
  const lines: string[] = [];
  try {
    for (const t of marked?.targets ?? []) {
      if (t.state !== 'view') await answer({ id: 'close-up', name: 'interact', input: { action: t.state, selector: t.ref } }).catch(() => null);
      const shot = await answer({ id: 'close-up', name: 'screenshot', input: { selector: t.ref } }).catch(() => null);
      if (t.state !== 'view') await answer({ id: 'close-up', name: 'interact', input: { action: 'leave' } }).catch(() => null);
      if (!shot?.image) continue;
      images.push(shot.image);
      lines.push(`${images.length + 1}. ${t.hidden ? `where ${t.label.slice(0, 44)} was, which you hid (what is around it should take its place now, with no gap left)` : `${t.label.slice(0, 44)}${t.state === 'hover' ? ' (pointed at)' : t.state === 'focus' ? ' (focused)' : ''}`}`);
    }
  } finally {
    await chrome.tabs.sendMessage(tabId, { type: 'ww:closeUpsDone' }).catch(() => undefined);
  }
  return { images, lines, unseen: (marked?.unseen ?? []).map((u) => u.slice(0, 44)) };
}

const LOOK_FIRST = 'Before you finish: test your work at least once. Look at the page as it is now (screenshot, or the check tool for numbers), fix anything that is wrong, then end with your summary for the user.';

/**
 * The picture tool for Edit Mode's AI: its illustrator (Settings: Edit Mode's own, thinking as hard as its effort
 * says) draws what is described; a drawing that exists is looked at or changed in place. The answer carries the new
 * picture's token, for the panel to name it by.
 */
async function boxPicture(msg: { tabId: unknown; call: unknown; /** false: Interactive Effects is unticked for this website. */ javascript?: unknown }): Promise<ToolAnswer & { token?: string }> {
  const call = (msg.call && typeof msg.call === 'object' ? msg.call : {}) as { id?: unknown; input?: unknown };
  const c: ToolCall = { id: String(call.id ?? ''), name: 'picture', input: (call.input && typeof call.input === 'object' ? call.input : {}) as Record<string, unknown> };
  const tabId = Number(msg.tabId);
  if (!Number.isInteger(tabId)) return { id: c.id, text: 'The page is not there.', error: true };
  const settings = await aiSettings();
  // (with one's own keys and none for the illustrator: Edit Mode's designer draws)
  const model = keyFor(settings, settings.editor.artModel) ? settings.editor.artModel : settings.editor.model;
  const apiKey = keyFor(settings, model);
  const effort = (await accountFull()) ? settings.editor.effort : 'low';
  const illustrate = apiKey
    ? (ask: string): Promise<string> => askIllustrator({ apiKey, model, ask, effort, onUsage: (usage) => void enqueue(() => addUsage(providerOf(model), model, usage)).catch(() => undefined) })
    : undefined;
  const a = await pictureAnswer(c, tabId, illustrate, undefined, undefined, msg.javascript !== false);
  const token = a.error ? undefined : /url\("(ww-asset-art:[0-9a-f]{12})"\)/.exec(a.text)?.[1];
  // (Edit Mode's AI does not rewrite the saved design: it shows a changed picture with a rule of its own)
  // (the panel puts it in the old one's place wherever its edits show it, and says so)
  return { id: a.id, text: a.text.replace(SWAP_DEFAULT, '').replace(INLINE_FOR_MOUSE, BOX_INLINE_FOR_MOUSE).replace(/\s{2,}/g, ' '), ...(a.error ? { error: true } : {}), ...(token ? { token } : {}), ...(a.swap ? { swap: a.swap } : {}) };
}

/**
 * Element edits with a changed picture in the old one's place, as readDesign does for a design's CSS and ops (a
 * picture placed in Edit Mode is named in the design's element edits: Codex review).
 */
function swapInEdits<T>(edits: T[], swaps: { from: string; to: string }[]): T[] {
  if (!swaps.length || !edits.length) return edits;
  const before = JSON.stringify(edits);
  const after = swaps.reduce((t, w) => t.split(JSON.stringify(w.from).slice(1, -1)).join(JSON.stringify(w.to).slice(1, -1)), before);
  return after === before ? edits : (validateEdits(JSON.parse(after)) as unknown as T[]);
}

/** What the picture tool says about a changed picture before there is a saved design to put it in. */
const SWAP_DEFAULT = 'It takes the old one\'s place in the saved design by itself when this turn\'s work is saved: write no rule for the swap (in a redesign, use the new token).';

/** How much of the design's background picture shows, for Claude (after a moment for the page to settle). */
/**
 * Waits until the tab is the one in front of its window (a screenshot can only be taken of that one). True when it had
 * to wait and the tab is in front now; false when it was in front already, was closed, or the turn was stopped. No
 * time limit: the design is saved either way, and asking the browser about the tab keeps this worker awake.
 */
async function waitInFront(tabId: number, signal: AbortSignal): Promise<boolean> {
  let waited = false;
  for (;;) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || signal.aborted) return false;
    if (tab.active) return waited;
    waited = true;
    await new Promise((r) => setTimeout(r, 700));
  }
}

async function pictureNote(tabId: number): Promise<string> {
  await new Promise((r) => setTimeout(r, 500));
  const note: unknown = await chrome.tabs.sendMessage(tabId, { type: 'ww:pictureShows' }).catch(() => '');
  return typeof note === 'string' && note ? ` ${neutralize(note.slice(0, 700))}` : '';
}

/**
 * After the chat's design is saved, Claude's conversation goes on: it may check the page and submit again (each saved
 * as this turn's version, never over something that changed meanwhile), and ends with a short sentence.
 */
async function agentCheck(ctx: TurnContext, scope: DesignScope, agent: Awaited<ReturnType<typeof designAgentStart>>, input: GenerateInput, firstReply: string, savedCss: string, firstProblems: string[], desk: BehaviorDesk, answer: (c: ToolCall) => Promise<ToolAnswer>): Promise<void> {
  // (the tab may have gone to another site while the design was written: its checks would be of the wrong page)
  const there = await chrome.tabs.get(ctx.tabId).catch(() => null);
  const hostNow = (() => {
    try {
      return new URL(there?.url ?? there?.pendingUrl ?? '').hostname;
    } catch {
      return '';
    }
  })();
  if (hostNow !== ctx.designHost) throw new AiFailure('page', LEFT_THE_PAGE);
  // the page shows the first saved design before Claude is told it can look at it
  const first = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
  if (first) await waitForVersion(ctx, first.updatedAt).catch(() => false);
  /** The CSS of the version Claude saved last: a later save only goes over exactly that (never over a change made meanwhile). */
  let lastCss = savedCss;
  desk.edits = () => first?.edits ?? [];
  desk.saveNow = async (items) => {
    const design = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
    if (!design) return 'Not saved: the design was deleted meanwhile.';
    if (design.css !== lastCss) return 'Not saved: the design was changed meanwhile (by the user or elsewhere).';
    desk.edits = () => design.edits ?? [];
    const behaved = behaviorEdits(items, await pageTargets(ctx.tabId, selectorsOf(items)), design.edits ?? []);
    logBehaviors(items, behaved.problems);
    if (behaved.problems.length) return `Not saved: ${behaved.problems.join('; ')}. ${BEHAVIOR_EXAMPLE}`;
    if (!editChanges(design.edits ?? [], behaved.edits).length) return 'Nothing to change: it is like that already.';
    const stamp = await saveVersion(ctx, { css: design.css, ops: design.ops, edits: behaved.edits }, lastCss, new Map(), { inputTokens: 0, outputTokens: 0 });
    if (stamp === null) return 'Not saved: the chat or the design changed meanwhile.';
    await waitForVersion(ctx, stamp).catch(() => false);
    return `Saved: ${behaviourWords(items)}. The page shows it now.`;
  };
  // Claude looks at its work at least once before it finishes: each save is answered with the window as the user sees
  // it now (no request of its own to ask for it), or else a look of its own (a screenshot, the page's checks, an inspection)
  let looked = false;
  // A follow-up's fix is looked at, not taken on trust (2026-12-23: the AI said fixes worked that it never looked at):
  // after each save the parts its new rules style are shown close up, and it has a few tries before it asks the user.
  /** Parts a fix styles that are not on screen (a closed menu): the user is told they were not checked, unless it looked. */
  const unchecked = new Set<string>();
  let tries = 1;
  /** This turn saved a script and tried it on the page: it gets more saves (SCRIPT_TRIES). */
  let scripted = false;
  const triesAllowed = () => (scripted ? SCRIPT_TRIES : MAX_TRIES);
  let opened = false;
  const closeUpNote = async (rules: Rule[], prev: { id: string; css: string } | null): Promise<{ text: string; images: string[] }> => {
    if (!input.refinement || !rules.length) return { text: '', images: [] };
    const got = await closeUps(ctx.tabId, rules, prev, answer);
    for (const u of got.unseen) unchecked.add(u);
    const left = triesAllowed() - tries;
    const parts = [
      got.lines.length ? `\nClose-ups of what this change styles, as the user sees them now (after the window): ${got.lines.join('; ')}.` : '',
      got.unseen.length ? `\nNot on screen now, so not shown: ${got.unseen.join(', ')}. To check one, open what shows it (interact: click or hover), then take a screenshot.` : '',
      `\nThis was try ${tries} of ${triesAllowed()} at the user's request. Compare what you see with what the user asked (and their screenshot). If it is right, end with your summary. If not, ${left > 0 ? 'find out why (inspect) and fix it with another edit' : 'end now: say plainly what you tried, what still looks wrong, and ask whether they want you to keep trying'}. If you do not know what else to try, end and say so the same way. Never say it is fixed unless you saw it fixed.`,
    ];
    return { text: neutralize(parts.join('')), images: got.images };
  };
  const saved = async (id: string, text: string, rules: Rule[] = [], prev: { id: string; css: string } | null = null): Promise<ToolAnswer> => {
    // a look needs the tab in front: with the person on another tab, the design is saved and showing already, and the
    // look waits for them (nothing asks them to stay; it says so when it goes on)
    if (await waitInFront(ctx.tabId, ctx.signal)) agent.setup.progress?.('Resuming visual checks', agent.run.usage.inputTokens + agent.run.usage.outputTokens, agent.run.usage, agent.setup.model);
    const view = await answer({ id, name: 'screenshot', input: { ref: 'view' } }).catch((e: unknown) => {
      // (the tab has left the site: the turn ends there)
      if (e instanceof AiFailure && e.kind === 'page') throw e;
      return null;
    });
    const close = await closeUpNote(rules, prev).catch(() => ({ text: '', images: [] as string[] }));
    if (!view?.image) return { id, text: `${text}${close.text}`, ...(close.images.length ? { image: close.images[0], images: close.images.slice(1) } : {}) };
    looked = true;
    return { id, text: `${text}\nThe picture: the window as the user sees it now.${close.text}`, image: view.image, ...(close.images.length ? { images: close.images } : {}) };
  };
  // (a follow-up to a design with styles: what moved since the turn began, and what the rules just written style)
  const turnStart = input.base?.css.trim() ? { id: ctx.designId, css: input.base.css } : null;
  // (the faults the page had as the turn began: this turn is held open only for those it made)
  const startReport = await (input.startReport ?? Promise.resolve(''));
  const known = faultKeys(startReport);
  // (a follow-up answers for the picture behind the page only when it made it show less: faultLines.ts)
  const shownAtStart = input.refinement ? backdropShare(startReport) : undefined;
  // (a submission marked layout: true says the user asked for the move: its layout changes are not held for)
  let layoutAsked = (agent.out.raw as { layout?: unknown }).layout === true;
  const firstAdded = turnStart ? newRules(turnStart.css, savedCss) : [];
  // (a submission marked no_backdrop: true says the request asks for particular additions or changes and no new
  // look: at Subtle and Themed the design is then not asked for a picture behind the page. Owner, 2026-12-28: "make
  // the heading plum" had been painted a paper wash; 2026-12-30: a pet added as a companion had a wash painted behind
  // the whole site, because the design had "no picture behind the page". Bold and Ultra keep theirs: choosing them
  // asks for it. no_picture is the field's earlier name.)
  const said = agent.out.raw as { no_backdrop?: unknown; no_picture?: unknown };
  const noPictureAsked = (said.no_backdrop === true || said.no_picture === true) && (input.level ?? 2) <= 2;
  // (a first design from Themed up must have a picture behind the whole page: owner, 2026-12-23, small accents alone
  // looked plain and random. Measured on the page, and held for like the page's other faults)
  const wantsBackdrop = !input.refinement && (input.level ?? 2) >= 2 && !noPictureAsked;
  const backdropNote = async (): Promise<string> => {
    if (!wantsBackdrop) return '';
    const has: unknown = await chrome.tabs.sendMessage(ctx.tabId, { type: 'ww:backdrop' }).catch(() => true);
    return has === false ? `\nNo picture behind the page: at this intensity the theme needs the setting itself behind the whole page (a soft scene, ${input.illustrations ? 'painted with paint_picture' : 'described to the illustrator'}), seen around and between the content, with readable backings where text sits on it. Small accents alone leave it plain.` : '';
  };
  // (a script just saved is tried on the page, so the AI sees it run: tryScript)
  const approvalNote = (said?: ScriptSaid) => {
    scripted = true;
    agent.setup.progress?.('Trying the script on the page', agent.run.usage.inputTokens + agent.run.usage.outputTokens, agent.run.usage, agent.setup.model);
    return tryScript(ctx, said);
  };
  const firstApproval = (agent.out as { script?: ScriptSaid }).script !== undefined ? await approvalNote((agent.out as { script?: ScriptSaid }).script) : '';
  const firstReport = firstApproval + (await pageReport(ctx.tabId, { before: turnStart, changed: ruleSelectors(firstAdded.filter((r) => setsColour(r.body))), ...(turnStart ? { prev: turnStart, added: firstAdded } : {}) })) + (await backdropNote());
  // (a follow-up no longer ends unseen when the AI calls its change the last: it is shown the change close up first)
  const ultra = !input.refinement && input.level === ULTRA_LEVEL;
  const newSaves = ultra ? ULTRA_SAVES : NEW_SAVES;
  const savesAllowed = () => (scripted ? Math.max(newSaves, SCRIPT_TRIES) : newSaves);
  // (a new design from Themed up with no picture in it yet: the user expects one, and the illustrator draws it)
  // (a picture written into the CSS counts: an adapted theme brings its own, and is not asked for another)
  const noPicture = !input.refinement && !noPictureAsked && ((input.level ?? 1) >= 2 || !!input.illustrations) && !!first && themeLook(first.css, first.ops).pictures === 0;
  let rounds = 0;
  /** Submissions turned down for being past the turn's saves. */
  let refused = 0;
  /** The turn was ended by force (a second submission past its saves): nothing more is asked, and its words are not the reply. */
  let stopped = false;
  /** What the page measured wrong after the latest save (its checks' fault lines, a picture that hardly shows). */
  let open = '';
  const note = (said: string): string => {
    // (a follow-up: without the measure of the picture behind the page, unless this turn made it show less)
    const text = input.refinement ? withoutOldBackdrop(said, shownAtStart) : said;
    open = faultsIn(text, known, layoutAsked);
    // (a follow-up reads what was so before the turn apart from what its own change did: faultLines.ts)
    return input.refinement ? oldFaultsApart(text, known) : text;
  };
  const firstLook = await saved(agent.submitId, note(`${agent.submitId ? 'Saved and applied: the page shows it now.' : 'The picture you changed is in the saved design now, and the page shows it.'}${ultra ? ' This is Ultra: two saves are left. First fix what this look and the page\'s checks below show wrong, as at every level; then take it further (more of the scene, more motion, the parts still plain), with no more pictures than the number said.' : ''}${noPicture ? (input.illustrations ? ' Now the picture: this design has none yet, and painted pictures are allowed. Paint the background the setting lives in (a scene behind the whole page) with paint_picture, then place it with an edit.' : ' Now the picture: this design has none yet, and at this intensity the user expects one: the background the setting lives in, behind the whole page. Name it in a <picture> line (type="svg", with w and h) and place it with an edit.') : ''}${agent.drawn ? ` ${agent.drawn}` : ''}${notSaved(firstProblems)}${await pictureNote(ctx.tabId)}${firstReport}\nLook closer where it needs it. To fix or improve something, call submit_design with change "edit" and only the rules that change: they are added on top of the saved design (sending the whole design again costs about ten times as much: only for a new direction), and to undo a rule of the saved design, name its selector under remove${input.refinement ? '' : '; with last: true on a fix that needs no further look from you, the turn ends with its reply'}. What you see wrong, you fix now with an edit (a picture of yours hidden, cut off or written over is wrong): never end by offering to fix it. When you are done, end with the one message the user reads: a brief summary of everything you did this turn.`), firstAdded, turnStart);
  // (nothing was submitted: a picture of the design was changed with the picture tool alone, so there is no call to
  // answer, and the look is told as a message)
  if (agent.submitId) agent.run.pending.push(firstLook);
  else agent.run.messages.push({ role: 'user', content: [{ type: 'text', text: firstLook.text }, ...[...(firstLook.image ? [firstLook.image] : []), ...(firstLook.images ?? [])].map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }))] });
  // The user reads ONE message: Claude's closing summary (else the latest reply it submitted). The notes added to the
  // first reply (what could not be done, pictures that failed) stay with it.
  const notes = firstReply.startsWith(agent.out.reply) ? firstReply.slice(agent.out.reply.length).trim() : '';
  const withNotes = (text: string) => (notes ? `${text}\n\n${notes}` : text).slice(0, 1600);
  let reply = firstReply;
  let counted = agent.run.usage;
  const sinceLast = () => {
    const u = agent.run.usage;
    const d = { inputTokens: u.inputTokens - counted.inputTokens, outputTokens: u.outputTokens - counted.outputTokens, cacheReadTokens: (u.cacheReadTokens ?? 0) - (counted.cacheReadTokens ?? 0), cacheWriteTokens: (u.cacheWriteTokens ?? 0) - (counted.cacheWriteTokens ?? 0) };
    counted = u;
    return d;
  };
  // a picture the AI changes is put in place in the saved design (when the old one is in it), and the page shows it
  // (a picture it asks for itself with a tool waits its turn like the ones it named: three are made at once at most)
  const direct = picturesInTurn(answer, ctx.signal, agent.early);
  const answerAndSwap = async (c: ToolCall): Promise<ToolAnswer> => {
    const a = await direct(c);
    // (a look that failed, say on a page that went away, is not a test)
    if (LOOKS.has(c.name) && !a.error) looked = true;
    // (it opened or pointed at something and then looked: the parts not on screen before count as checked)
    if (c.name === 'interact' && ['click', 'hover', 'focus'].includes(String(c.input.action)) && !a.error) opened = true;
    if (c.name === 'screenshot' && opened && a.image) unchecked.clear();
    if (!a.swap) return a;
    const design = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
    const inDesign = design && design.css === lastCss && `${design.css}${JSON.stringify(design.ops)}${JSON.stringify(design.edits ?? [])}`.includes(a.swap.from);
    if (!design || !inDesign) return { ...a, text: a.text.replace(SWAP_DEFAULT, design && design.css !== lastCss ? 'The design was changed meanwhile: use it there yourself.' : 'The old one is not in your saved design: use it there yourself.') };
    const css = design.css.split(a.swap.from).join(a.swap.to);
    const ops = sanitizeOps(JSON.parse(JSON.stringify(design.ops).split(a.swap.from).join(a.swap.to)));
    const editsNow = swapInEdits(design.edits ?? [], [a.swap]);
    const stamp = await saveVersion(ctx, { css, ops, ...(editsNow !== (design.edits ?? []) && (design.edits ?? []).length ? { edits: editsNow } : {}) }, lastCss, new Map(), { inputTokens: 0, outputTokens: 0 });
    if (stamp === null) return { ...a, text: a.text.replace(SWAP_DEFAULT, 'It could not be put in your design (it changed meanwhile): use it there yourself.') };
    lastCss = css;
    await waitForVersion(ctx, stamp).catch(() => false);
    return { ...a, text: a.text.replace(SWAP_DEFAULT, 'It replaced the old one in your saved design, and the page shows it now.') + (await pageReport(ctx.tabId)) };
  };
  const onSubmit = async (call: ToolCall): Promise<ToolAnswer> => {
    // (past its saves: turned down once with what to do, and a submission after that ends the turn, so an AI that
    // keeps submitting is not answered for ever; the user reads the reply of the last version saved)
    const over = input.refinement ? tries >= triesAllowed() : tries >= savesAllowed();
    if (over && refused++) {
      stopped = true;
      return { id: call.id, text: 'Not saved: the turn ends here.', error: true, end: true };
    }
    if (over && input.refinement) return { id: call.id, text: `Not saved: that was your last try (${triesAllowed()}) at this request. End now with your summary: say plainly what you tried, what still looks wrong, and ask whether the user wants you to keep trying.`, error: true };
    if (over) return { id: call.id, text: `Not saved: a new design is saved at most ${savesAllowed()} times, and it has been. End now with your summary. If something is still not right, say so plainly.`, error: true };
    const design = (await getDesignsForHost(ctx.designHost)).find((d) => d.id === ctx.designId);
    if (!design) return { id: call.id, text: 'The design was deleted meanwhile: end here.', error: true };
    if (design.css !== lastCss) return { id: call.id, text: 'The design was changed meanwhile (by the user or elsewhere), so this was not saved: end here, saying so.', error: true };
    const drawnNow = await declaredPictures(call.input, answer, agent.early, !!input.illustrations, ctx.signal);
    const out = readSubmitted(call, { ...input, base: design, refinement: true }, agent.assets, sinceLast());
    // its rules for element edits change those edits (as in the first answer), they are not dropped
    const routed = takeEditRules(out.css, design.edits);
    const behaved = behaviorEdits(out.behaviors, await pageTargets(ctx.tabId, selectorsOf(out.behaviors)), routed.edits);
    logBehaviors(out.raw.behaviors, behaved.problems);
    const css = sanitizeCss(routed.css);
    const ops = sanitizeOps(out.ops);
    const edits = editChanges(design.edits ?? [], behaved.edits).length ? behaved.edits : undefined;
    if (css === design.css && JSON.stringify(ops) === JSON.stringify(design.ops) && !edits && out.script === undefined) return { id: call.id, text: `That is the design as it is now: nothing changed.${notSaved(behaved.problems)}` };
    // (a last small fix keeps the design's own summary as the message the user reads: its reply is about the fix)
    if (out.reply && call.input.last !== true) reply = withNotes(out.reply);
    const stamp = await saveVersion(ctx, { css, ops, ...(edits ? { edits } : {}), ...(out.script !== undefined ? { script: out.script } : {}) }, lastCss, new Map(), out.usage, reply);
    if (stamp === null) return { id: call.id, text: 'Not saved: the chat or the design changed meanwhile. End here.', error: true };
    lastCss = css;
    await waitForVersion(ctx, stamp).catch(() => false);
    const added = newRules(design.css, css);
    const approval = out.script !== undefined ? await approvalNote(out.script) : '';
    const report = approval + (await pageReport(ctx.tabId, { before: turnStart, changed: !turnStart ? [] : ruleSelectors(added.filter((r) => setsColour(r.body))), prev: { id: ctx.designId, css: design.css }, added })) + (await backdropNote());
    // its last change, and the page's checks find nothing: the turn ends here (no request to say so)
    rounds++;
    if (call.input.layout === true) layoutAsked = true;
    // (a new Ultra design is taken further over a few rounds before a change may be its last)
    // (a follow-up's fix is always shown close up before the turn ends: closeUpNote)
    if (!input.refinement && call.input.last === true && looked && !behaved.problems.length && !faultsIn(report, known, layoutAsked) && (!ultra || rounds >= 2)) return { id: call.id, text: 'Saved and applied.', end: true };
    tries++;
    // (a new design is told when one save is left, and when none is)
    const left = input.refinement ? -1 : savesAllowed() - tries;
    const leftNote = left === 1 ? '\nIf nothing needs fixing, end with your summary. If something does, one more save is left for this design: put everything into it.' : left === 0 ? `\nThat was the last save for this design (${newSaves}). End now with your summary. If something is still not right, say so plainly.` : '';
    return saved(call.id, note(`Saved and applied.${drawnNow ? ` ${drawnNow}` : ''}${notSaved(behaved.problems)}${await pictureNote(ctx.tabId)}${report}${leftNote}`), added, { id: ctx.designId, css: design.css });
  };
  // (a run ended by force says nothing the user reads: its words came with a submission that was not saved)
  const go = async (): Promise<{ text: string }> => {
    const r = await runAgent(agent.setup, agent.run, 'submit_design', answerAndSwap, onSubmit);
    return stopped ? { text: '' } : r;
  };
  let end = await go();
  if (!looked && !stopped && !ctx.signal.aborted) {
    // it finished without looking: once, it is asked to test its work first
    agent.run.messages.push({ role: 'user', content: [{ type: 'text', text: LOOK_FIRST }] });
    const checked = await go();
    // its summary from before the check stays, unless it wrote a new one
    if (checked.text && checked.text.length > 3) end = checked;
  }
  // It ended with a fault and no attempt at it: one the page measures, or one its own closing words admit ("the
  // balloon is barely visible", "the title still looks off"). Once, it is asked to fix it, not to tell the user about it.
  const admitted = !open && !rounds ? admitsFault(end.text ?? '') : '';
  if ((open || admitted) && !rounds && !stopped && !ctx.signal.aborted) {
    const what = open ? `the page still measures this.\n${open}` : `you say yourself that something is still not right: "${admitted}"`;
    agent.run.messages.push({ role: 'user', content: [{ type: 'text', text: `Not finished: ${what}\nFix it now with an edit (submit_design, change "edit"), look at the result, then end with the summary. Do not offer the fix to the user; leave only what truly cannot be changed, and say why.` }] });
    const fixed = await go();
    if (fixed.text && fixed.text.length > 3) end = fixed;
  }
  // (ended by force: the reply saved with the last version stands, not a summary written before later saves)
  if (!stopped && end.text && end.text.length > 3) await setReply(ctx, withNotes(end.text));
  // (what a fix styles that only shows when opened, and the AI never opened: the user is told, plainly, by the code)
  if (unchecked.size && !ctx.signal.aborted) {
    const what = [...unchecked].join(', ');
    await updateReply(ctx, (m) => ({ text: `${m.text}

I couldn’t check my change to ${what} myself, because ${unchecked.size > 1 ? 'they only show' : 'it only shows'} when opened. Have a look and tell me if it’s right. If it stays open while you write to me (a dialog usually does), leave it open and say so: I can look at it myself then.`.slice(0, 1800) }));
  }
}

// ---- attaching to tabs opened before an install or update ------------------------------------------------------------

/** Pages no extension may script (Chrome's own pages, the Web Store); a reload would not help there. */
export function cannotAttach(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return true;
    return u.hostname === 'chromewebstore.google.com' || (u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore'));
  } catch {
    return true;
  }
}

/**
 * Puts the page script into a tab that has none (it answers `ww:getState` when it is there). True when it is there now.
 * One attach per tab at a time: two at once (the worker starting while the panel opens) would both find no script and
 * put in two copies, and a copy that still reaches the extension never stands down for another (the page could send
 * that signal too).
 */
const attaching = new Map<number, Promise<boolean>>();
function attachTab(tabId: number): Promise<boolean> {
  const running = attaching.get(tabId);
  if (running) return running;
  const run = attachTabNow(tabId).finally(() => attaching.delete(tabId));
  attaching.set(tabId, run);
  return run;
}
async function attachTabNow(tabId: number): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0) return false;
  const answers = () => chrome.tabs.sendMessage(tabId, { type: 'ww:getState' }).then(() => true, () => false);
  if (await answers()) return true;
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!tab || tab.discarded || tab.status === 'loading' || cannotAttach(tab.url ?? '') || !chrome.scripting) return false;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch {
    return false;
  }
  for (let i = 0; i < 6; i++) {
    if (await answers()) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function attachOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }).catch(() => [] as chrome.tabs.Tab[]);
  for (const t of tabs) if (t.id !== undefined && !t.discarded) await attachTab(t.id);
}
