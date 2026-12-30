import { tokensIn } from '../shared/art';
import { getAllDesigns, getCommunityDesigns, installCommunityDesign, joinCollection, loadArtRecords, markArtFresh, deleteDesignAndChat } from '../shared/storage';
import { bringIn, fetchPictures, forSharing } from './pictures';
import type { ContentState, Design } from '../shared/types';
import { confirmGone, createDraft, decide, handleExternal, keyMatches, originsFromMatches, popOut, summary, windowClosed, type Deps, type Draft, type Req } from './external';
import type { ExportedDraft } from '../../theme-core/src';

import { accountState, downloadCss, downloadReview, finishSignIn, signOutAs, mayTakeTheme } from '../background/account';
import { SITE_URL } from '../shared/site';
import { scriptsAvailable, stopOn, tryOn } from '../background/scripts';
import { scriptPageHtml } from '../shared/scriptPage';
export { SITE_URL };

const REQ_KEY = 'wwCommunityReqs';
const DRAFT_KEY = 'wwCommunityDrafts';

export const productionDeps = (enqueue: <T>(job: () => Promise<T>) => Promise<T>, replaced: (designId: string) => void = () => undefined): Deps => ({
  allowedOrigins: () => originsFromMatches(chrome.runtime.getManifest().externally_connectable?.matches),
  extensionVersion: () => chrome.runtime.getManifest().version,
  fetch: (...a) => fetch(...a),
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
  loadRequests: async () => ((await chrome.storage.session.get(REQ_KEY))[REQ_KEY] as Record<string, Req> | undefined) ?? {},
  saveRequests: (r) => chrome.storage.session.set({ [REQ_KEY]: r }),
  loadDrafts: async () => ((await chrome.storage.session.get(DRAFT_KEY))[DRAFT_KEY] as Record<string, Draft> | undefined) ?? {},
  saveDrafts: (d) => chrome.storage.session.set({ [DRAFT_KEY]: d }),
  openConfirm: async (requestId, key, tabId) => {
    const query = `r=${encodeURIComponent(requestId)}&k=${encodeURIComponent(key)}`;
    // Over the page that asked, where the person is looking. (A page that cannot take it: a window of its own.)
    if (tabId !== undefined) {
      try {
        await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: showConfirm, args: [chrome.runtime.getURL(`confirm.html?${query}&in=page`), requestId] });
        return undefined;
      } catch {
        /* on to the window */
      }
    }
    const w = await chrome.windows.create({ url: chrome.runtime.getURL(`confirm.html?${query}`), type: 'popup', width: 480, height: 680, focused: true });
    return w?.id;
  },
  closeInPage,
  closeWindow: (id) => chrome.windows.remove(id),
  communityDesigns: getCommunityDesigns,
  ownDesigns: async () => (await getAllDesigns()).filter((d) => !d.community),
  draftOf,
  // Storage writes go through the same serialized queue as every other design change.
  install: (design) =>
    enqueue(async () => {
      const out = await installCommunityDesign(design);
      if (out.replaced) replaced(out.replaced.id);
      return out;
    }),
  // (its chat goes with it, as when it is deleted in the panel)
  remove: (host, id) => enqueue(() => deleteDesignAndChat(host, id)),
  tabsOn: async (hostname) => {
    const tabs = await chrome.tabs.query({ url: [`https://${hostname}/*`, `http://${hostname}/*`] });
    return tabs.filter((t) => t.id !== undefined && t.url).map((t) => ({ id: t.id!, url: t.url! }));
  },
  signIn: finishSignIn,
  signOut: signOutAs,
  mayTake: mayTakeTheme,
  themesLeft: async () => (await accountState()).themesLeft ?? null,
  joinCollection: (origin, themeIds, collection) => enqueue(() => joinCollection(origin, themeIds, collection)),
  downloadCss,
  downloadReview,
  openPreview,
  fetchPictures: (hashes, origin) => fetchPictures(hashes, origin, (...a) => fetch(...a)),
  withPictures: (css, pictures) =>
    bringIn(css, pictures, async (items) => {
      await chrome.storage.local.set(items);
      for (const key of Object.keys(items)) await markArtFresh(key); // the theme that uses it is saved a moment later
    }),
  appliedIn: async (tabId, designId) => {
    const st = (await chrome.tabs.sendMessage(tabId, { type: 'ww:getState' })) as ContentState | undefined;
    return !!st?.appliedIds.includes(designId);
  },
});

/**
 * A preview stays with its tab for a minute, on every page of the website the tab goes to in that time (a theme may
 * not show on the page it opens on: Google Docs' themes are for a document, and Docs opens on its list of them).
 * Kept in memory, and the worker is kept awake for that minute; a tab that is closed, or goes to another website,
 * ends it.
 */
const PREVIEW_MS = 60_000;
type Preview = Omit<Parameters<Deps['openPreview']>[0], 'url'>;
const previews = new Map<number, { preview: Preview; host: string; until: number; /** Its script runs too: the person said so on the preview's bar. */ effects?: boolean }>();
let previewWatch = false;
const endPreview = (tabId: number): void => {
  const p = previews.get(tabId);
  if (p?.effects) void stopOn(tabId, p.preview.design.id).catch(() => undefined);
  previews.delete(tabId);
};
/** Shows it on the tab's page, trying for a few seconds while the page loads. */
async function showPreview(tabId: number): Promise<void> {
  for (let tries = 0; tries < 40; tries++) {
    const p = previews.get(tabId);
    if (!p || Date.now() >= p.until) return endPreview(tabId);
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return endPreview(tabId);
    const on = await chrome.tabs.sendMessage(tabId, { type: 'ww:try', ...p.preview, until: p.until, effects: !!p.effects }).catch(() => false);
    if (tab.status === 'complete' && on === true) {
      // (its script too, on each page of the minute, once the person said so)
      if (p.effects) {
        await stopOn(tabId, p.preview.design.id).catch(() => undefined);
        await tryOn(tabId, p.preview.design, true).catch(() => undefined);
      }
      return;
    }
    await new Promise((next) => setTimeout(next, 250));
  }
}
function watchPreviews(): void {
  if (previewWatch) return;
  previewWatch = true;
  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    const p = previews.get(tabId);
    if (!p) return;
    let host = '';
    try { host = new URL(tab.url ?? '').hostname; } catch { /* (no address yet) */ }
    if (Date.now() >= p.until || (host && host !== p.host)) return endPreview(tabId);
    if (info.status === 'complete') void showPreview(tabId);
  });
  chrome.tabs.onRemoved.addListener(endPreview);
  // The preview's bar on the page (content/trying.ts): run the theme's script for this preview, show it, or end the preview.
  chrome.runtime.onMessage.addListener((msg: { type?: string }, sender, sendResponse) => {
    const tabId = sender.tab?.id;
    if (sender.id !== chrome.runtime.id || tabId === undefined || !['ww:try:script', 'ww:try:end', 'ww:try:scriptRead', 'ww:try:allowed', 'ww:try:switch'].includes(msg?.type ?? '')) return;
    // (does Chrome let scripts run yet? The box says so before Run is pressed, with a way to the switch)
    if (msg.type === 'ww:try:allowed') {
      void scriptsAvailable().then(sendResponse, () => sendResponse(false));
      return true;
    }
    if (msg.type === 'ww:try:switch') {
      void chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
      return void sendResponse(true);
    }
    const p = previews.get(tabId);
    if (!p) return void sendResponse('no');
    const d = p.preview.design;
    if (msg.type === 'ww:try:scriptRead') {
      void chrome.tabs.create({ url: `data:text/html;charset=utf-8,${encodeURIComponent(scriptPageHtml({ code: d.script?.code ?? '', title: d.name, about: d.script?.about, reviewed: true }))}` });
      return void sendResponse(true);
    }
    // (the person closed the preview, or its minute ran out on the page: it is over on this tab, its script too)
    if (msg.type === 'ww:try:end') {
      endPreview(tabId);
      return void sendResponse(true);
    }
    p.effects = true;
    void tryOn(tabId, d, true).then(
      (r) => {
        if (r !== 'on') p.effects = false;
        sendResponse(r);
      },
      () => {
        p.effects = false;
        sendResponse('no');
      },
    );
    return true;
  });
}
async function openPreview({ url, ...preview }: Parameters<Deps['openPreview']>[0]): Promise<void> {
  const { id } = await chrome.tabs.create({ url });
  if (id === undefined) throw new Error('no tab');
  watchPreviews();
  previews.set(id, { preview, host: new URL(url).hostname, until: Date.now() + PREVIEW_MS });
  // (awake for the minute: asleep, the worker would forget the preview before the person opens another page)
  const awake = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  setTimeout(() => { clearInterval(awake); endPreview(id); }, PREVIEW_MS + 2000);
  void showPreview(id).catch(() => undefined);
}

type ConfirmMessage =
  | { type: 'ww:community:get'; requestId: string; key: string }
  | { type: 'ww:community:decide'; requestId: string; key: string; approve: boolean; picked?: unknown }
  | { type: 'ww:community:close'; requestId: string; key: string }
  | { type: 'ww:community:popout'; requestId: string; key: string };
const CONFIRM_TYPES = new Set(['ww:community:get', 'ww:community:decide', 'ww:community:close', 'ww:community:popout']);
const PORT = 'ww-confirm:';

/** `replaced`: told when an installed theme was replaced by another version of it (its chat is gone then). */
export function initCommunity(enqueue: <T>(job: () => Promise<T>) => Promise<T>, replaced?: (designId: string) => void): Deps {
  const deps = productionDeps(enqueue, replaced);

  // Messages from WEB PAGES (the allowed website origins listed in externally_connectable).
  chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
    handleExternal(msg, sender, deps)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, code: 'failed', message: 'The extension hit an unexpected problem.' }));
    return true;
  });

  // Messages from the confirmation window (an extension page; never a content script or web page).
  // (It may be shown over a page: it holds the key of its request, which that page never sees.)
  const fromConfirm = (s: { id?: string; url?: string }) => s.id === chrome.runtime.id && !!s.url?.startsWith(chrome.runtime.getURL('confirm.html'));
  chrome.runtime.onMessage.addListener((msg: ConfirmMessage | { type: 'ww:community:page-closed'; requestId: string }, sender, sendResponse) => {
    // From the page the confirmation was shown over (the extension's own script there): it went away. Only ever a no.
    if (msg?.type === 'ww:community:page-closed') {
      if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined || sender.frameId !== 0) return;
      const tabId = sender.tab.id;
      void (async () => {
        const r = (await deps.loadRequests())[String(msg.requestId)];
        if (r?.tabId === tabId) await confirmGone(r.requestId, deps);
      })().catch(() => undefined);
      return;
    }
    if (!msg || !CONFIRM_TYPES.has(msg.type)) return;
    if (!fromConfirm(sender)) return;
    const requestId = String(msg.requestId);
    const run = async () => {
      if (!(await keyMatches(requestId, String(msg.key), deps))) return null;
      const tabId = sender.tab?.id;
      switch (msg.type) {
        case 'ww:community:get':
          return summary(requestId, deps);
        case 'ww:community:decide':
          return decide(requestId, msg.approve === true, deps, Array.isArray(msg.picked) ? msg.picked.filter((x): x is string => typeof x === 'string').slice(0, 100) : []);
        case 'ww:community:close':
          if (tabId !== undefined) await closeInPage(tabId);
          return true;
        case 'ww:community:popout': {
          const moved = await popOut(requestId, deps);
          if (moved && tabId !== undefined) await closeInPage(tabId);
          return moved;
        }
      }
    };
    run().then(sendResponse).catch(() => sendResponse(null));
    return true;
  });

  // The confirmation over a page keeps a line open: when it goes (closed, or the page moved on) unanswered, that is a no.
  chrome.runtime.onConnect.addListener((port) => {
    if (!port.name.startsWith(PORT) || !port.sender || !fromConfirm(port.sender)) return;
    const [requestId, key] = port.name.slice(PORT.length).split(':');
    port.onDisconnect.addListener(() => {
      void (async () => {
        if (await keyMatches(requestId, key, deps)) await confirmGone(requestId, deps);
      })().catch(() => undefined);
    });
  });

  chrome.windows.onRemoved.addListener((id) => void windowClosed(id, deps).catch(() => undefined));
  return deps;
}

/**
 * Runs in the page (the extension's own isolated world, not the page's scripts): lays the extension's confirmation page over
 * it. The page cannot see into it (a closed shadow root, and the confirmation is another origin), cannot click it for the
 * person (its clicks are not trusted), and its own styles cannot reach in; what it can still do (cover it, make it see-through,
 * take it away) the confirmation notices: Apply only works while it is plainly visible, and taken away is a no.
 */
function showConfirm(src: string, requestId: string): void {
  const w = window as unknown as { __wwConfirmClose?: () => void };
  w.__wwConfirmClose?.();
  const host = document.createElement('ww-confirm');
  host.setAttribute(
    'style',
    'all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important; opacity: 1 !important; visibility: visible !important; filter: none !important; transform: none !important; pointer-events: auto !important;',
  );
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent =
    '.back{position:fixed;inset:0;background:rgba(12,14,18,.55);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}' +
    'iframe{display:block;width:min(680px,100%);height:min(720px,100%);border:0;border-radius:16px;background:transparent}';
  const back = document.createElement('div');
  back.className = 'back';
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = 'Web Whimsy: confirm this theme';
  back.append(frame);
  root.append(style, back);
  const was = document.documentElement.style.overflow;
  let gone = false;
  const close = () => {
    if (gone) return;
    gone = true;
    watch.disconnect();
    host.remove();
    document.removeEventListener('keydown', esc, true);
    document.documentElement.style.overflow = was;
    if (w.__wwConfirmClose === close) delete w.__wwConfirmClose;
    // (also when it goes before the confirmation inside it has loaded: unanswered, that is a no)
    void chrome.runtime.sendMessage({ type: 'ww:community:page-closed', requestId }).catch(() => undefined);
  };
  // the page taking it away
  const watch = new MutationObserver(() => {
    if (!host.isConnected) close();
  });
  const esc = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && e.isTrusted) close();
  };
  back.addEventListener('click', (e) => {
    if (e.target === back && e.isTrusted) close();
  });
  document.addEventListener('keydown', esc, true);
  w.__wwConfirmClose = close;
  document.documentElement.style.overflow = 'hidden';
  document.documentElement.append(host);
  watch.observe(document.documentElement, { childList: true });
  frame.addEventListener('load', () => frame.focus(), { once: true });
}

async function closeInPage(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    func: () => (window as unknown as { __wwConfirmClose?: () => void }).__wwConfirmClose?.(),
  });
}

/** A design as it goes to the website for sharing: its CSS, with its pictures. */
async function draftOf(design: Design): Promise<ExportedDraft> {
  const path = design.scope === 'page' ? design.path ?? '/' : null;
  return {
    title: design.name.slice(0, 60),
    hostname: design.host,
    pathScope: design.community ? design.community.pathScope : path && path !== '/' ? { mode: 'prefix', paths: [path] } : { mode: 'all' },
    ...forSharing(design.css, await loadArtRecords(tokensIn(design.css))),
    // its JavaScript goes along for the website's checks and an administrator's approval (it can be left out there)
    ...(design.script?.code && !design.script.off ? { script: { code: design.script.code, about: design.script.about, ...(design.script.siteCode ? { siteCode: true } : {}) } } : {}),
  };
}

/** For the side panel's "Share on Web Whimsy": prepares the design's CSS and returns the website page to open. */
export async function exportDraftFor(design: Design, deps: Deps): Promise<string> {
  const id = await createDraft(await deps.draftOf(design), new URL(SITE_URL).origin, deps);
  return `${SITE_URL.replace(/\/+$/, '')}/publish?draft=${encodeURIComponent(id)}`;
}

