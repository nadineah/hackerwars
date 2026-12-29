import { appliesOn, layerOf, normalizePath } from '../shared/scope';
import { getDesignsForHost, needsTidying, normalizePrefs, PREFS_KEY, siteKey } from '../shared/storage';
import type { ContentMessage, ContentState, Design } from '../shared/types';
import { activate, activeIds, appliedInDom, deactivate, hasActive, refresh, activeVersions, refreshMediaInheritance, clearMediaInheritance, MEDIA_PIN, showLive } from './apply';
import { clearContrast, getContrastReviewTargets, getContrastStats, remeasureContrast, restoreRememberedFixes, runContrast } from './contrast';
import { clearBorders, dedupeBorders, getBordersFixed } from './borders';
import { checkPopups, clearPopups, syncPopups } from './popups';
import { clearScheme, syncScheme } from './scheme';
import { clearLogos, fixLogos, fixLogosSoon } from './logo';
import { hasBackdrop, pictureShows } from './pictureShows';
import { pageChecks } from './checks';
import { structuralRisks } from './structural';
import { clearSeeThrough, keepSeeThrough, seeThroughFix } from './seeThrough';
import { clearUnseenCopies, keepUnseenCopies } from './doubled';
import { clearCloseUps, closeUpTargets } from './closeUps';
import { wordsOnPictures } from './bareText';
import { extractPageContext } from './extract';
import { begin as previewBegin, end as previewEnd } from './preview';
import { cancelSnip, snip } from './snip';
import { lendArt, loadArt } from './art';
import { hasEdits, render as renderEdits, setAppliedEdits } from './editLayer';
import { editClaims } from './claims';
import { editorNavigated, pageLookup, startEditor, stopEditor } from './editor';
import { pictureWork } from './picture';
import { groupFits, targetsFor } from './identity';
import { endTrying, leftTrying, startTrying, tried } from './trying';
import { MEDIA_BOUNDARY, PLAYER_DEFINING_ATTRIBUTES, markMediaPlayers, playersMayHaveChanged, recogniseMediaPlayers, setMediaRepairBoundary } from './media';
import { answerEngine } from './engineCalls';
import { withDraft } from './drafting';
import { initTimeTracker } from './timeTracker';
import { initFocusWidget } from './focusWidget';
import { stopEvent } from '../shared/script';

/**
 * The content script is a sync engine: whatever is enabled in storage for this
 * host is what is applied. Reapplying a saved design never calls the AI.
 * It reads only `site:<host>`, never settings or other sites (and the focus tools their own key: shared/focus.ts).
 */
const host = location.hostname;
const key = siteKey(host);
// the focus tools: a floating pomodoro and time per site, each only when switched on in Settings
initTimeTracker();
initFocusWidget();
let original = false; // before/after toggle: show the untouched site
let chain: Promise<void> = Promise.resolve();
let appliedKey = ''; // which designs (and versions) are currently applied

// ---- readable text: after a design is applied, nudge unreadable text colours (no AI). Needs the preference on.
let contrastOn = true;
let bordersOn = true;
let playerColoursOn = true;
let siteThemesToo = false;
let shownDesigns: Design[] = [];
/**
 * Whether the page tidying that costs time everywhere (doubled borders, players' own colours) is wanted: only for designs
 * the AI made or changed, not for themes installed from the website, which were drawn and checked by hand
 * (needsTidying), unless the setting says to tidy those too.
 */
const tidyOn = (): boolean => shownDesigns.some((d) => needsTidying(d, { siteThemesToo }));
const bordersWanted = (): boolean => bordersOn && tidyOn();
/** What changes on the page is looked at again for either of them. */
const repairsOn = (): boolean => contrastOn || bordersWanted();
/** Players kept in their own colours where a design's inherited colours would reach them, when that is wanted. */
const pinPlayers = (added?: readonly Element[]): void => {
  if (playerColoursOn && tidyOn()) refreshMediaInheritance(added);
  else if (!added) clearMediaInheritance();
};
let readabilityKey = '';
let contrastTimer: number | undefined;
let changedTimer: number | undefined;
let changedRunning = false;
let fullPending = false;
let removedNodes = false;
const changedRoots = new Set<Element>();
const MAX_CHANGED_ROOTS = 32;
const MAX_DEFERRED_ROOTS = 128;
let visibilityEpoch = 0;
let deferredRefresh = false;
let deferredMedia = false;
const canWork = (epoch: number): boolean => !document.hidden && epoch === visibilityEpoch;

// ---- one copy per page. After an install or update, the extension attaches a fresh copy of this script to tabs that
// were already open. The old copy can no longer reach the extension, so the new one tells it to stand down, and
// clears what an older copy without this handshake left behind, before applying anything (a theme is never drawn twice).
const TAKEOVER = 'whimsyweb:takeover';
let retired = false;
document.dispatchEvent(new (document.defaultView?.Event ?? Event)(TAKEOVER));
const LEFTOVERS = 'style[data-ww-rank], #ww-media-inheritance, #ww-shared-contrast, #ww-contrast-style, #ww-edits-style, #ww-border-style, #ww-popup-style, #ww-theme-style, #ww-theme-live-style, #ww-theme-learned';
document.querySelectorAll(LEFTOVERS).forEach((el) => el.remove());
// what a design added carries its id (a uuid), the click/type notice "act": a site's own data-ww is left alone
const OURS = /^act$|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
document.querySelectorAll('[data-ww]').forEach((el) => OURS.test(el.getAttribute('data-ww') ?? '') && el.remove());

/** Rules sent from the background (selector and declarations), as far as they are well formed. */
const rulesIn = (x: unknown): { selector: string; body: string }[] =>
  Array.isArray(x) ? x.filter((r): r is { selector: string; body: string } => !!r && typeof r.selector === 'string' && typeof r.body === 'string').slice(0, 60) : [];

/** The page after a design is applied: doubled borders are drawn once, then text and icons are made readable. Backgrounds are never changed (an open pop-up's is the design's: popups.ts). */
let polishing = false;
async function polish(): Promise<void> {
  if (polishing || document.hidden) return;
  polishing = true;
  fullPending = false;
  changedRoots.clear();
  removedNodes = false;
  try {
    const measuredKey = readabilityKey;
    const epoch = visibilityEpoch;
    const canRun = () => canWork(epoch) && measuredKey === readabilityKey && !fullPending;
    const on = !original && hasActive() && shownDesigns.length > 0;
    // (the site's see-through boxes over the page stay see-through, unless the design paints one itself: seeThrough.ts.
    // A new theme keeps those of the page it was made on with a rule of its own, so they never show first; this goes on
    // for every theme, for the other pages and for parts added later: Codex review 2026-12-23)
    try {
      if (on) keepSeeThrough();
      else clearSeeThrough();
    } catch {
      /* a page that cannot be measured keeps its boxes as they are */
    }
    // (a field's own copy of its words that the site hides by its colour stays hidden: doubled.ts)
    try {
      if (on) keepUnseenCopies();
      else clearUnseenCopies();
    } catch {
      /* a page that cannot be measured keeps its fields as they are */
    }
    if (on && bordersWanted()) await dedupeBorders(canRun);
    else clearBorders();
    if (!canRun()) return;
    if (on && contrastOn) await runContrast({ apply: true, canRun });
    else clearContrast();
  } finally {
    polishing = false;
    if (fullPending && contrastTimer === undefined) scheduleContrast();
    else scheduleChangedContrast();
  }
}
function scheduleContrast(): void {
  fullPending = true;
  window.clearTimeout(contrastTimer);
  window.clearTimeout(changedTimer);
  contrastTimer = changedTimer = undefined;
  if (document.hidden) return;
  contrastTimer = window.setTimeout(() => {
    const timer = contrastTimer;
    const run = () => {
      if (contrastTimer !== timer) return;
      contrastTimer = undefined;
      void polish();
    };
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1500 });
    else run();
  }, 300);
}

function scheduleChangedContrast(): void {
  if (!repairsOn() || original || !hasActive() || document.hidden || fullPending || polishing || changedRunning || changedTimer !== undefined) return;
  if (!changedRoots.size && !removedNodes) return;
  changedTimer = window.setTimeout(() => {
    changedTimer = undefined;
    if (document.hidden || fullPending) return;
    if (!repairsOn() || original || !hasActive()) {
      changedRoots.clear();
      removedNodes = false;
      return;
    }
    const batch = [...changedRoots].slice(0, MAX_CHANGED_ROOTS);
    for (const root of batch) changedRoots.delete(root);
    const roots = batch.filter((root) => !batch.some((other) => root !== other && other.contains(root)));
    const removed = removedNodes;
    removedNodes = false;
    changedRunning = true;
    const epoch = visibilityEpoch;
    const canRun = () => canWork(epoch) && !fullPending;
    const check = async () => {
      if (bordersWanted()) await dedupeBorders(canRun, roots);
      if (contrastOn) await runContrast({ apply: true, roots, removed, canRun });
    };
    void check().finally(() => {
      changedRunning = false;
      if (epoch !== visibilityEpoch && !fullPending && repairsOn() && !original && hasActive()) {
        for (const root of roots) rememberChangedRoot(root);
        removedNodes ||= removed;
      }
      scheduleChangedContrast();
    });
  }, 350);
}
chrome.storage.local.get(PREFS_KEY).then((r) => {
  const p = normalizePrefs(r[PREFS_KEY]);
  const changed = contrastOn !== p.contrastFix || bordersOn !== p.borderFix || siteThemesToo !== p.siteThemesToo;
  const players = playerColoursOn !== p.playerColours || siteThemesToo !== p.siteThemesToo;
  contrastOn = p.contrastFix;
  bordersOn = p.borderFix;
  playerColoursOn = p.playerColours;
  siteThemesToo = p.siteThemesToo;
  if (players && hasActive()) pinPlayers();
  if (changed && hasActive()) scheduleContrast();
}).catch(() => undefined);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[PREFS_KEY]) {
    const p = normalizePrefs(changes[PREFS_KEY].newValue);
    contrastOn = p.contrastFix;
    bordersOn = p.borderFix;
    playerColoursOn = p.playerColours;
    siteThemesToo = p.siteThemesToo;
    if (original || !hasActive()) return;
    if (!contrastOn) clearContrast();
    else remeasureContrast();
    if (!bordersWanted()) clearBorders();
    pinPlayers();
    scheduleContrast();
  }
});

async function sync(): Promise<void> {
  // This site's designs, stacked bottom to top: whole site, then page. Re-evaluated on every navigation.
  // A theme being tried out is seen by itself.
  const trying = tried();
  // (a design the engine is making shows in place of its saved self until it is saved or dropped: drafting.ts)
  const siteDesigns = trying ? [trying] : withDraft(await getDesignsForHost(host));
  const applicable = original
    ? []
    : siteDesigns
        .filter((d) => d.enabled && appliesOn(d, host, location.pathname))
        .sort((a, b) => layerOf(a) - layerOf(b));
  // Designs can edit the same elements (a site design, then a page design on top), so each one's
  // undo snapshot depends on the layers beneath it. Whenever the set changes, unwind EVERYTHING in
  // reverse order and re-apply the wanted designs in order; otherwise turning off a lower layer
  // can resurrect its text after the layers above it are gone.
  const wantKey = applicable.map((d) => `${d.id}@${d.updatedAt}:${d.level ?? d.intensity ?? ''}`).join('|');
  // Readability is checked again only when a design changes: hand edits (their own save time) are the user's choices,
  // never checked or corrected; Claude's changes to element edits come with a new design version
  const nextReadabilityKey = wantKey;
  const changed = nextReadabilityKey !== readabilityKey;
  // A scan for the previous design must not write after this swap. Keep its marks until the new scan is ready.
  if (changed) remeasureContrast();
  const layersChanged = wantKey !== appliedKey;
  if (layersChanged) {
    for (const id of [...activeIds()].reverse()) deactivate(id);
    appliedKey = wantKey;
  }
  await loadArt(applicable); // generated pictures the designs refer to, read before they are built
  // players marked before any design CSS goes on: its rules keep clear of them by those marks
  if (layersChanged && applicable.length) {
    recogniseMediaPlayers();
    markMediaPlayers();
  }
  for (const d of applicable) activate(d, layerOf(d));
  // (before the players' colours: whether they are pinned depends on which designs are shown)
  shownDesigns = applicable;
  setMediaRepairBoundary(applicable.length ? MEDIA_BOUNDARY : '');
  if (layersChanged) {
    if (document.hidden && applicable.length) deferredMedia = true;
    else {
      deferredMedia = false;
      pinPlayers();
    }
  }
  // the visual editor's edits sit on top of the designs
  setAppliedEdits(applicable);
  if (layersChanged) {
    if (applicable.length) syncPopups();
    else clearPopups();
  }
  if (changed) {
    // (a design that was shown while it was written is saved now and shows itself)
    showLive('');
    readabilityKey = nextReadabilityKey;
    // (the browser's own parts follow the design's light or dark, before text is checked against what is behind it)
    if (applicable.length) syncScheme();
    else clearScheme();
    // (and the site's logo, where the design left it unreadable: its dark letters made light, never a card behind it)
    if (applicable.length) fixLogosSoon();
    else clearLogos();
    if (applicable.length) scheduleContrast();
    else {
      clearBorders();
      clearContrast();
      changedRoots.clear();
      removedNodes = false;
      fullPending = false;
      window.clearTimeout(contrastTimer);
      window.clearTimeout(changedTimer);
      contrastTimer = changedTimer = undefined;
    }
  }
}

function queueSync(): void {
  if (retired) return;
  chain = chain.then(sync).catch(() => undefined);
}

queueSync();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[key]) queueSync();
});

// SPAs: re-check on DOM changes. Throttled (not debounced) so a constantly-updating
// feed can't postpone recovery forever.
let scheduled = false;
let lastPath = location.pathname;
const SETTLED_MS = 3000;
let settledTimer: number | undefined;
const checkNavigation = () => {
  if (leftTrying(lastAction)) queueSync();
  if (location.pathname === lastPath) return;
  lastPath = location.pathname;
  editorNavigated(); // Edit Mode lets go of what was selected on the page before
  queueSync(); // a page-scoped design may now apply (or stop applying)
  // the site may paint its bars and cards differently on this page: their text is measured again
  if (!original && hasActive()) {
    remeasureContrast();
    scheduleContrast();
    // and once more when the page has loaded: what lies behind its text may come last
    window.clearTimeout(settledTimer);
    settledTimer = window.setTimeout(() => {
      if (!retired && !original && hasActive()) scheduleContrast();
    }, SETTLED_MS);
  }
};
const ownMutation = (r: MutationRecord): boolean => {
  const t = r.target;
  const el = t.nodeType === Node.ELEMENT_NODE ? (t as Element) : t.parentElement;
  if (el?.closest('style, #ww-editor-cursor, ww-editor')) return true;
  // a design's own <style> taken off the page is not ignored: refresh() has to put it back
  if (r.type === 'childList' && [...r.removedNodes].some((n) => n.nodeType === Node.ELEMENT_NODE && (n as Element).matches('style[data-whimsyweb]'))) return false;
  // (Edit Mode's stand-in measured for a decoration is put in and taken out again at once: data-ww-probe)
  return r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => ['STYLE', 'WW-EDITOR'].includes((n as Element).tagName) || (n as Element).id === 'ww-editor-cursor' || (n.nodeType === Node.ELEMENT_NODE && (n as Element).hasAttribute('data-ww-probe')));
};

/** A class the site switches counts only right after the person did something (not its timers and animations). */
const ACTION_WINDOW_MS = 1500;
let lastAction = 0;
const actedRecently = (): boolean => Date.now() - lastAction < ACTION_WINDOW_MS;
const isRoot = (n: Node): boolean => n === document.body || n === document.documentElement;

function rememberChangedRoot(el: Element): void {
  if (fullPending || !el.isConnected || changedRoots.has(el)) return;
  if (document.hidden && changedRoots.size >= MAX_DEFERRED_ROOTS) {
    // An endlessly changing background tab retains a single catch-up request instead of old nodes.
    changedRoots.clear();
    scheduleContrast();
  } else changedRoots.add(el);
}

function queueChangedText(records: MutationRecord[]): void {
  if (!repairsOn() || original || !hasActive() || fullPending) return;
  for (const r of records) {
    if (fullPending) break;
    if (r.type === 'childList') {
      for (const node of r.addedNodes) {
        if (fullPending) break;
        const el = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.nodeType === Node.TEXT_NODE ? node.parentElement : null;
        if (el && !el.matches('style,script,link,meta,ww-editor')) rememberChangedRoot(el);
      }
      removedNodes ||= r.removedNodes.length > 0;
      if ([...r.removedNodes].some((node) => node.nodeType === Node.TEXT_NODE) && r.target.nodeType === Node.ELEMENT_NODE) rememberChangedRoot(r.target as Element);
      // a part taken out of an icon (it may have been the only other colour): the icon is checked again
      else if (r.removedNodes.length && r.target instanceof SVGElement) rememberChangedRoot(r.target);
    } else if (r.type === 'characterData' && r.target.parentElement) {
      rememberChangedRoot(r.target.parentElement);
    } else if (r.attributeName === 'open' || r.attributeName === 'hidden' || r.attributeName === 'aria-hidden') {
      rememberChangedRoot(r.target as Element);
    } else if ((document.hidden && (r.attributeName === 'class' || r.attributeName === 'style')) || (r.attributeName === 'class' && actedRecently() && !isRoot(r.target))) {
      rememberChangedRoot(r.target as Element);
    } else if (r.attributeName === 'aria-expanded') {
      const control = r.target as Element;
      rememberChangedRoot(control);
      for (const id of (control.getAttribute('aria-controls') ?? '').split(/\s+/)) {
        const panel = id && document.getElementById(id);
        if (panel) rememberChangedRoot(panel);
      }
    }
  }
  scheduleChangedContrast();
}

// Something used may now sit on another background (a search box in use, a tab picked): its text is measured again.
for (const type of ['focusin', 'focusout', 'click', 'keydown']) {
  document.addEventListener(type, (event) => {
    lastAction = Date.now();
    const target = event.target;
    if (retired || type === 'keydown' || !contrastOn || original || !hasActive() || !(target instanceof Element) || isRoot(target)) return;
    rememberChangedRoot(target);
    scheduleChangedContrast();
  }, { capture: true, passive: true });
}

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!contrastOn || original || !hasActive() || !(target instanceof Element) || !target.matches('input, textarea, select')) return;
  rememberChangedRoot(target);
  scheduleChangedContrast();
}, { capture: true, passive: true });

function refreshPage(): void {
  refresh();
  if (hasEdits()) renderEdits();
}

document.addEventListener('visibilitychange', () => {
  visibilityEpoch++;
  if (document.hidden) {
    if (polishing) fullPending = true;
    window.clearTimeout(contrastTimer);
    window.clearTimeout(changedTimer);
    contrastTimer = changedTimer = undefined;
    return;
  }
  checkNavigation();
  if (deferredMedia) {
    deferredMedia = false;
    pinPlayers();
  }
  if (deferredRefresh) {
    deferredRefresh = false;
    refreshPage();
  }
  if (fullPending) scheduleContrast();
  else scheduleChangedContrast();
  if (!repairsOn()) {
    changedRoots.clear();
    removedNodes = false;
  }
});

// A stylesheet can change the colours of existing text anywhere on the page.
document.addEventListener('load', (event) => {
  if (original || !hasActive() || !repairsOn()) return;
  if (!(event.target instanceof Element) || !event.target.matches('link[rel~="stylesheet"]')) return;
  remeasureContrast();
  scheduleContrast();
}, { capture: true, passive: true });

/** Attributes watched only to notice an element becoming or stopping being a video player (media.ts). */
const PLAYERS_ONLY = new Set(['allow', 'title', 'data-ww-player-controls']);

const schedule = (records: MutationRecord[] = []) => {
  if (retired) return;
  checkNavigation();
  if (!hasActive() && !hasEdits()) return;
  if (document.hidden && fullPending && deferredRefresh && deferredMedia) return;
  const all = records.filter((record) => !ownMutation(record));
  // allow, title and the anonymous-player mark are watched only for players: the other checks never see them
  const changes = all.filter((record) => !PLAYERS_ONLY.has(record.attributeName ?? ''));
  if (records.length && !all.length) return;
  if (document.hidden) {
    deferredRefresh = true;
    // (a player made by an attribute change, or removed, counts too: the full pass when the tab shows again marks it)
    deferredMedia ||= all.some((record) => record.addedNodes.length > 0 || record.removedNodes.length > 0 || record.attributeName === 'controls' || PLAYER_DEFINING_ATTRIBUTES.includes(record.attributeName ?? ''));
    queueChangedText(changes);
    return;
  }
  const added = changes.flatMap((r) => r.attributeName === 'controls'
    ? [r.target as Element]
    : [...r.addedNodes].filter((node): node is Element => node.nodeType === Node.ELEMENT_NODE));
  if (hasActive()) {
    // players: recognised in what was added, then the marks the CSS keeps clear of brought up to date, before the next
    // paint (added, removed, moved, or made or unmade by an attribute: media.ts)
    if (added.length) recogniseMediaPlayers(added);
    if (playersMayHaveChanged(all)) markMediaPlayers();
    // an element that became a player by an attribute has its inherited colours pinned like an added one
    const identity = all.filter((r) => r.type === 'attributes' && PLAYER_DEFINING_ATTRIBUTES.includes(r.attributeName ?? '') && r.target instanceof Element);
    const becamePlayers = identity.flatMap((r) => (r.target as Element).matches(MEDIA_BOUNDARY) ? [r.target as Element] : []);
    // a player that stopped being one keeps its pinned colours (and a player inside it has none): pin everything again (rare)
    if (identity.some((r) => (r.target as Element).hasAttribute(MEDIA_PIN) && !(r.target as Element).matches(MEDIA_BOUNDARY))) pinPlayers();
    else if (added.length || becamePlayers.length) pinPlayers([...added, ...becamePlayers]);
  }
  if (records.length && !changes.length) return;
  checkPopups(changes); // before the text check: it reads what is behind the text
  // text fixed before that the site built again (a dropdown opened again): its fix now, before it is drawn
  if (added.length && contrastOn && !original && hasActive()) restoreRememberedFixes(added);
  queueChangedText(changes);
  if (scheduled) return;
  scheduled = true;
  window.setTimeout(() => {
    scheduled = false;
    if (document.hidden) deferredRefresh = true;
    else refreshPage();
  }, 250);
};
const observer = new MutationObserver(schedule);
observer.observe(document.documentElement, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  // (allow, title and the anonymous-player mark can make an element a player: media.ts PLAYER_DEFINING_ATTRIBUTES)
  attributeFilter: ['class', 'style', 'open', 'hidden', 'aria-expanded', 'aria-hidden', 'controls', 'allow', 'title', 'data-ww-player-controls'],
});

// A newer copy of this script arrived (see TAKEOVER above): take everything this copy drew off the page and go quiet.
// Only a copy cut off from the extension (it was updated or reloaded: chrome.runtime.id is gone) stands down; the page
// can send this event too, and a copy that still reaches the extension ignores it.
document.addEventListener(TAKEOVER, () => {
  if (retired || chrome.runtime?.id) return;
  retired = true;
  observer.disconnect();
  window.clearTimeout(contrastTimer);
  window.clearTimeout(changedTimer);
  try {
    // Edit Mode too: its guards, overlay and observer go, and its port closes so the panel sees Edit Mode end
    stopEditor();
  } catch {
    /* already stopped */
  }
  try {
    for (const id of [...activeIds()].reverse()) deactivate(id);
    setAppliedEdits([]);
    clearBorders();
    clearPopups();
    clearScheme();
    clearLogos();
    clearContrast();
  } catch {
    /* the new copy removes what is left */
  }
});

document.addEventListener('DOMContentLoaded', () => {
  if (retired) return;
  if (document.hidden) deferredRefresh ||= hasActive();
  else refresh();
});
// Single-page apps change the URL without a page load.
window.addEventListener('popstate', () => {
  lastAction = Date.now(); // (the Back button)
  checkNavigation();
});
// (the browser may keep a page that was left, and show it again as it was)
window.addEventListener('pagehide', () => void endTrying());
(window as unknown as { navigation?: EventTarget }).navigation?.addEventListener('navigatesuccess', checkNavigation);
// Restored from the back/forward cache: nothing re-runs, so re-sync explicitly.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) queueSync();
});

chrome.runtime.onMessage.addListener((msg: ContentMessage, sender, sendResponse) => {
  if (retired || sender.id !== chrome.runtime.id) return;
  switch (msg.type) {
    case 'ww:extract':
      sendResponse(extractPageContext());
      return;
    case 'ww:script:trial': {
      // a script is being tried on this page while the AI works (not yet approved): said on the page for a few seconds
      document.querySelector('[data-ww-trial]')?.remove();
      const note = document.createElement('div');
      note.setAttribute('data-ww', '');
      note.setAttribute('data-ww-trial', '');
      note.setAttribute('role', 'status');
      note.textContent = '✦ Web Whimsy is trying a script on this page';
      note.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483646;padding:7px 14px;border-radius:999px;background:rgba(30,24,40,.92);color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.3);pointer-events:none';
      document.documentElement.append(note);
      setTimeout(() => note.remove(), 5000);
      sendResponse(true);
      return;
    }
    case 'ww:script:stop':
      // the design's script hears this in its own world and takes its listeners, timers and elements away
      document.dispatchEvent(new Event(stopEvent(msg.designId)));
      sendResponse(true);
      return;
    case 'ww:try':
      if (msg.design.host !== host || !appliesOn(msg.design, host, location.pathname)) return void sendResponse(false);
      lendArt(msg.art);
      startTrying({ design: msg.design, page: msg.page, ...(typeof msg.until === 'number' ? { until: msg.until } : {}), ...(msg.effects ? { effects: true } : {}) }, queueSync);
      sendResponse(true);
      return;
    case 'ww:setOriginal':
      original = msg.original;
      queueSync();
      sendResponse(true);
      return;
    case 'ww:previewBegin': {
      const metrics = previewBegin();
      // Let the browser paint the skeleton before the worker captures the screen.
      requestAnimationFrame(() => requestAnimationFrame(() => sendResponse(metrics)));
      return true; // async response
    }
    case 'ww:snip':
      // Edit Mode's marks are taken off the page while it is photographed
      void snip({ hide: () => pageLookup('screenshot', { view: true }), show: () => void pageLookup('shotDone', {}) }).then(sendResponse);
      return true; // async response
    case 'ww:snipCancel':
      cancelSnip();
      sendResponse(true);
      return;
    case 'ww:previewEnd':
      previewEnd();
      sendResponse(true);
      return;
    case 'ww:contrastReview':
      sendResponse(!original && !document.hidden && normalizePath(location.pathname) === msg.path && activeVersions()[msg.designId] === msg.version ? getContrastReviewTargets() : []);
      return;
    case 'ww:targets':
      sendResponse(targetsFor(Array.isArray(msg.selectors) ? msg.selectors.filter((s): s is string => typeof s === 'string') : []));
      return;
    case 'ww:checks':
      // the page's own checks, for the AI (after a save, and when it asks with its check tool)
      if (original) {
        sendResponse('The page shows the site as it is (no design applied).');
        return;
      }
      // (the logo is put right first, so what is said of it is how it shows now)
      try {
        fixLogos();
      } catch {
        /* a logo that cannot be looked at stays as it is */
      }
      // (words straight on a busy picture: the picture is looked at, which takes a moment, so this one answers later)
      void wordsOnPictures().catch(() => '').then((bare) => sendResponse([pageChecks(contrastOn, { before: msg.before && typeof msg.before.css === 'string' && typeof msg.before.id === 'string' ? msg.before : null, changed: Array.isArray(msg.changed) ? msg.changed.filter((x): x is string => typeof x === 'string').slice(0, 40) : [], prev: msg.prev && typeof msg.prev.css === 'string' && typeof msg.prev.id === 'string' ? msg.prev : null, added: rulesIn(msg.added) }, shownDesigns.filter((d) => d.script?.code && !d.script.off).map((d) => d.id)), bare].filter(Boolean).join('\n')));
      return true;
    case 'ww:seeThroughRule':
      // (a new theme, once, as it is first saved: its own rule for the site's see-through boxes)
      // (null when it could not be measured: the theme is then not marked as measured)
      try {
        sendResponse(original ? null : seeThroughFix(typeof msg.css === 'string' ? msg.css : ''));
      } catch {
        sendResponse(null);
      }
      return;
    case 'ww:closeUps':
      sendResponse(closeUpTargets(rulesIn(msg.rules), 3, msg.prev && typeof msg.prev.css === 'string' && typeof msg.prev.id === 'string' ? msg.prev : null));
      return;
    case 'ww:closeUpsDone':
      clearCloseUps();
      sendResponse(true);
      return;
    case 'ww:structural':
      // (a follow-up edit about to change a container's position, stacking or clipping: which of these matter to others)
      sendResponse(structuralRisks(Array.isArray(msg.selectors) ? msg.selectors.filter((x): x is string => typeof x === 'string').slice(0, 20) : []));
      return;
    case 'ww:live':
      // a design shown while it is being written (not while the person looks at the site as it is)
      // (and only on the site it is being written for: the tab may have gone elsewhere meanwhile)
      showLive(original || (typeof msg.host === 'string' && msg.host !== location.hostname) ? '' : String(msg.css ?? '').slice(0, 200_000));
      sendResponse(true);
      return;
    case 'ww:backdrop':
      // (a first design from Themed up: is there a picture behind the whole page)
      try {
        sendResponse(original ? true : hasBackdrop());
      } catch {
        sendResponse(true);
      }
      return;
    case 'ww:pictureShows':
      sendResponse(original ? '' : pictureShows());
      return;
    case 'ww:editClaims':
      sendResponse(original ? [] : editClaims(msg.designId, msg.css));
      return;
    case 'ww:look':
      // the chat's Claude looks at and tries the page (docs/spec-claude-agent.md)
      void pageLookup(msg.name, msg.input ?? {}).then(sendResponse, (e: unknown) => sendResponse({ text: `It could not be looked at: ${e instanceof Error ? e.message : String(e)}` }));
      return true;
    case 'ww:engine':
      // the design engine (docs/engine): the page's groups, a draft shown before it is saved, and the page's own checks
      void answerEngine(msg.call, { original, contrastOn, synced: () => (queueSync(), chain) }).then(sendResponse, () => sendResponse({ ok: false, why: 'The page could not answer.' }));
      return true;
    case 'ww:picture':
      // the picture tool (docs/spec-picture-tool.md): reading and changing a drawn picture needs a DOM
      sendResponse(pictureWork(msg.work));
      return;
    case 'ww:getState': {
      const state: ContentState = { host, original, appliedIds: activeIds(), versions: activeVersions(), applied: appliedInDom(), contrast: getContrastStats(), borders: getBordersFixed(), ...(() => {
        const f = groupFits();
        return f.refound.length || f.lost.length || f.grown.length ? { fit: { refound: f.refound.length, lost: f.lost.length, grown: f.grown.length } } : {};
      })() };
      sendResponse(state);
      return;
    }
  }
});

// Edit Mode: the side panel opens a port to this tab; closing it ends Edit Mode.
chrome.runtime.onConnect.addListener((port) => {
  // a retired copy never takes Edit Mode: only the newest copy of this script answers
  if (retired || port.name !== 'ww-editor' || port.sender?.id !== chrome.runtime.id) return;
  startEditor(port);
});
