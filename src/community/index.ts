import { tokensIn } from '../shared/art';
import { getAllDesigns, getCommunityDesigns, installCommunityDesign, loadArtRecords, markArtFresh, removeDesign } from '../shared/storage';
import { bringIn, fetchPictures, forSharing } from './pictures';
import type { ContentState, Design } from '../shared/types';
import { createDraft, decide, handleExternal, originsFromMatches, summary, windowClosed, type Deps, type Draft, type Req } from './external';
import type { ExportedDraft } from '../../theme-core/src';

import { downloadCss, downloadReview, finishSignIn, mayTakeTheme } from '../background/account';
import { SITE_URL } from '../shared/site';
export { SITE_URL };

const REQ_KEY = 'wwCommunityReqs';
const DRAFT_KEY = 'wwCommunityDrafts';

export const productionDeps = (enqueue: <T>(job: () => Promise<T>) => Promise<T>): Deps => ({
  allowedOrigins: () => originsFromMatches(chrome.runtime.getManifest().externally_connectable?.matches),
  extensionVersion: () => chrome.runtime.getManifest().version,
  fetch: (...a) => fetch(...a),
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
  loadRequests: async () => ((await chrome.storage.session.get(REQ_KEY))[REQ_KEY] as Record<string, Req> | undefined) ?? {},
  saveRequests: (r) => chrome.storage.session.set({ [REQ_KEY]: r }),
  loadDrafts: async () => ((await chrome.storage.session.get(DRAFT_KEY))[DRAFT_KEY] as Record<string, Draft> | undefined) ?? {},
  saveDrafts: (d) => chrome.storage.session.set({ [DRAFT_KEY]: d }),
  openConfirm: async (requestId) => {
    const w = await chrome.windows.create({ url: chrome.runtime.getURL(`confirm.html?r=${encodeURIComponent(requestId)}`), type: 'popup', width: 480, height: 680, focused: true });
    return w?.id;
  },
  closeWindow: (id) => chrome.windows.remove(id),
  communityDesigns: getCommunityDesigns,
  ownDesigns: async () => (await getAllDesigns()).filter((d) => !d.community),
  draftOf,
  // Storage writes go through the same serialized queue as every other design change.
  install: (design) => enqueue(() => installCommunityDesign(design)),
  remove: (host, id) => enqueue(() => removeDesign(host, id)),
  tabsOn: async (hostname) => {
    const tabs = await chrome.tabs.query({ url: [`https://${hostname}/*`, `http://${hostname}/*`] });
    return tabs.filter((t) => t.id !== undefined && t.url).map((t) => ({ id: t.id!, url: t.url! }));
  },
  signIn: finishSignIn,
  mayTake: mayTakeTheme,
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

/** A page may go on to another one while it loads (from / to /home): it is shown where it ends up. */
const PREVIEW_MS = 30_000;
async function openPreview({ url, ...preview }: Parameters<Deps['openPreview']>[0]): Promise<void> {
  const { id } = await chrome.tabs.create({ url });
  if (id === undefined) throw new Error('no tab');
  void (async () => {
    const until = Date.now() + PREVIEW_MS;
    for (let done = false; !done && Date.now() < until; ) {
      const tab = await chrome.tabs.get(id); // (closed: it ends here)
      const loaded = tab.status === 'complete';
      const on = await chrome.tabs.sendMessage(id, { type: 'ww:try', ...preview }).catch(() => false);
      done = loaded && on === true;
      if (!done) await new Promise((next) => setTimeout(next, 200));
    }
  })().catch(() => undefined);
}

type ConfirmMessage = { type: 'ww:community:get'; requestId: string } | { type: 'ww:community:decide'; requestId: string; approve: boolean };

export function initCommunity(enqueue: <T>(job: () => Promise<T>) => Promise<T>): Deps {
  const deps = productionDeps(enqueue);

  // Messages from WEB PAGES (the allowed website origins listed in externally_connectable).
  chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
    handleExternal(msg, sender, deps)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false, code: 'failed', message: 'The extension hit an unexpected problem.' }));
    return true;
  });

  // Messages from the confirmation window (an extension page; never a content script or web page).
  chrome.runtime.onMessage.addListener((msg: ConfirmMessage, sender, sendResponse) => {
    if (!msg || (msg.type !== 'ww:community:get' && msg.type !== 'ww:community:decide')) return;
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
    const run = msg.type === 'ww:community:get' ? summary(String(msg.requestId), deps) : decide(String(msg.requestId), msg.approve === true, deps);
    run.then(sendResponse).catch(() => sendResponse(null));
    return true;
  });

  chrome.windows.onRemoved.addListener((id) => void windowClosed(id, deps).catch(() => undefined));
  return deps;
}

/** A design as it goes to the website for sharing: its CSS, with its pictures. */
async function draftOf(design: Design): Promise<ExportedDraft> {
  const path = design.scope === 'page' ? design.path ?? '/' : null;
  return {
    title: design.name.slice(0, 60),
    hostname: design.host,
    pathScope: design.community ? design.community.pathScope : path && path !== '/' ? { mode: 'prefix', paths: [path] } : { mode: 'all' },
    ...forSharing(design.css, await loadArtRecords(tokensIn(design.css))),
  };
}

/** For the side panel's "Share on Web Whimsy": prepares the design's CSS and returns the website page to open. */
export async function exportDraftFor(design: Design, deps: Deps): Promise<string> {
  const id = await createDraft(await deps.draftOf(design), new URL(SITE_URL).origin, deps);
  return `${SITE_URL.replace(/\/+$/, '')}/publish?draft=${encodeURIComponent(id)}`;
}

