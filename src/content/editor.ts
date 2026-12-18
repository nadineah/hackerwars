import { ADD_ATTR, EDIT_ATTR, WORD_PROPS, MOVE_ATTR, SLOTS, STATE_ATTR, addElement, scopedSelector, topLevelParts, individualEdit, previewDelta, removeAdded, settleGroupChange, upsertEdit, validateEdits, type EditBase, type GroupScope, type EditTarget, type InsertKind, type InsertPosition, type MovePosition, type Slot, type VisualEdit } from '../shared/edits';
import type { AddItem, EditState, ElementView, FromPage, MoveMode, MoveStep, PartInfo, SelectionInfo, ToPage, TreeNode } from '../shared/editorProtocol';
import type { AiContextKind } from '../shared/types';
import { currentEdits, moveGaveUp, movedHome, previewChanged, setWorkingEdits } from './editLayer';
import { buildTarget, decorationsOf, isDesignDecoration, groupMembers, isEditable, labelOf, leafText, openingTag, originOf, resolveTarget, similarOf, themeRulesFor } from './identity';
import { canHold, findIcon, findOverlay, inRow, isControl, isPointable, layoutOf, svgAsMask, sameBox, stateEffectsOf, stateLookOf, svgPaint, wrapsControl, type IconType } from './parts';
import { childRange } from '../shared/treeRange';
import { alphaOf, elementsAt, hasOwnText, isShown, paintsBox, forcedElement, hasVisualChild, inVisualTree, invalidateVisual, isVisual, setForced, setView, visualChildren, visualParent, visualStateChanged } from './visual';
import { repeatCount } from './units';
import { pageLookFor } from './lookalike';
import { BOX_TYPES, cleanBehavior } from '../shared/behaviors';
import { MAX_ADD_ELEMENTS } from '../shared/claudePlan';
import { artTokenOf } from './art';
import { LOOK_PROPS, type Looks } from '../shared/hoverLook';
import { endActing, mayAct, showActing } from './acting';
import { lastingClasses, lastingId } from './sturdy';

/**
 * Edit Mode on the page. Runs only while the side panel holds a `ww-editor` port to this tab; closing the port (Done,
 * the panel closing, another tab) ends it and puts the page back exactly as it was, keeping saved edits.
 *
 * While it runs, clicks on the page select instead of acting (links do not navigate, buttons do not press). Only the
 * selected element is outlined (never on hover): plum for the website's own elements, gold for ones a Web Whimsy
 * design created. The outline, handles and toolbar live in a shadow root, so neither the website's CSS nor a
 * theme can restyle or break them, and they never change the selected element's box.
 */

type Pseudo = '::before' | '::after';
interface Sel {
  el: Element;
  pseudo?: Pseudo;
}

const SITE_COLOR = '#7a5ea8';
const WW_COLOR = '#c9962e';

let port: chrome.runtime.Port | null = null;
let designId = '';
let edits: VisualEdit[] = [];
let sel: Sel | null = null;
/** More selected elements (Ctrl/Shift-click or Select similar); `sel` stays the main one the panel shows. */
let extra: Sel[] = [];
/** "Select similar" is on: the selector every element like the main one matches. */
let group: string | null = null;
/** With `group`: elements left out of it (Shift-click). A change to the group keeps them as they are. */
let leftOut: Sel[] = [];
const MAX_SELECTED = 300;
let selTarget: ReturnType<typeof buildTarget> | null = null;
/**
 * A selection a change took off the page (Delete, or an undo that removed an added element): when a later change
 * (undo) brings it back, it is selected again, so undo returns to where the person was. Picking anything forgets it.
 */
let lostSel: { main: EditTarget; pseudo?: Sel['pseudo']; others: EditTarget[]; group: string | null } | null = null;
let expanded = new Set<string>();
/**
 * Picking: on, the page's clicks select (and the pointer is a crosshair); off, the page works as usual (its
 * clicks, keys and cursor are its own), and the selection stays, editable from the Edit Bar and the panel.
 */
let picking = true;
let ui: Overlay | null = null;
let observer: MutationObserver | null = null;
/** Where the selected element last was on screen (page coordinates), for when it hides on its own (hover-only things). */
let lastSeen: { x: number; y: number; w: number; h: number } | null = null;
/** The selected element is hidden or gone right now; the panel has been told. */
let hoverOnly = false;
/** Visual elements (src/content/visual.ts) for the tree and page clicks; false: All elements, the page as it is built. */
let visualMode = true;
/** Which elements are listed and picked (visualMode: a filtered one, Smart or Drawn only). */
let view: ElementView = 'smart';
function useView(v: ElementView): void {
  view = v;
  visualMode = v !== 'all';
  if (v !== 'all') setView(v);
}
/**
 * Layers: everything under the spot last clicked on the page, front to back (only Visual elements in that mode). Tied
 * to that click, so it stays put while the person moves into the toolbar and browses it; null when the selection came
 * from anywhere else.
 */
/** The Layers list of the last click: elements and the decorations drawn there, front to back. */
let layers: Sel[] | null = null;
/** How dragging the move handle moves things: within the layout (the element itself is placed elsewhere) or freely. */
let moveMode: MoveMode = 'layout';
/** The element showing its hover/focus look for the panel's Hover/Focus tab (the state attribute is on it). */
/** The elements showing a hover or focus look now: the selection, and the others selected with it. */
let stateEls: Element[] = [];

/** Shows the selection's hover or focus look (normal: none). */
/** One look on the page (Normal clears both); the panel's boxes send both at once (setLooks). */
function showState(state: EditState): void {
  setLooks(state === 'hover', state === 'focus');
}

const nodeIds = new WeakMap<Element, number>();
const byId = new Map<number, WeakRef<Element>>();
let nextNode = 1;
const idOf = (el: Element): string => {
  let n = nodeIds.get(el);
  if (!n) {
    n = nextNode++;
    nodeIds.set(el, n);
    byId.set(n, new WeakRef(el));
  }
  return String(n);
};
/** The element that replaced another (a site made it again) takes its id: its row and selection stay the same. */
const giveId = (el: Element, id: string): void => {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) return;
  nodeIds.set(el, n);
  byId.set(n, new WeakRef(el));
};
const fromId = (id: string): Sel | null => {
  const m = /^(\d+)(::before|::after)?$/.exec(id);
  if (!m) return null;
  const el = byId.get(Number(m[1]))?.deref();
  return el && el.isConnected ? { el, pseudo: m[2] as Pseudo | undefined } : null;
};

const post = (m: FromPage) => {
  try {
    port?.postMessage(m);
  } catch {
    /* the panel went away */
  }
};

export const editorActive = (): boolean => !!port;

// ------------------------------------------------------------------------------------------- start / stop

export function startEditor(p: chrome.runtime.Port): void {
  if (port) stopEditor();
  port = p;
  p.onMessage.addListener(onPanel);
  p.onDisconnect.addListener(() => {
    if (port === p) stopEditor();
  });
}

/** What was selected (or selected before the normal mouse was switched on) when Edit Mode last closed, for its design. */
let lastSession: { designId: string; sel: ReturnType<typeof lostNow> } | null = null;
/** Bumped by every begin and stop: work a session left waiting does nothing in a later one (or after it ended). */
let session = 0;

function begin(id: string, list: VisualEdit[]): void {
  const gen = ++session;
  designId = id;
  edits = list;
  picking = true;
  pickedBefore = null;
  document.documentElement.classList.add('ww-editing'); // the crosshair (a session that switched it off ended)
  dragIds.clear();
  // back in Edit Mode on the same design: what was selected is selected again (once the edits are on the page)
  const back = lastSession?.designId === id ? lastSession.sel : null;
  lastSession = null;
  void setWorkingEdits(designId, edits).then(() => {
    if (!back || sel || gen !== session) return;
    lostSel = back;
    selectLostAgain();
    lostSel = null;
  });
  if (!ui) {
    ui = new Overlay();
    for (const t of BLOCKED) window.addEventListener(t, guard, { capture: true, passive: false });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    for (const t of LEAVES) window.addEventListener(t, holdHover, true);
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    // after the editor's own pointer listener: it sees the pointer first, the page then does not
    for (const t of MOVES) window.addEventListener(t, freezeHover, true);
    window.addEventListener('scroll', hideHint, { capture: true, passive: true });
    document.documentElement.classList.add('ww-editing');
    observer = new MutationObserver(onMutations);
    // class / style / hidden changes too: a menu or hover card opened by a class shows (or loses) visual elements
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  }
  post({ t: 'ready' });
}

export function stopEditor(): void {
  // kept for coming back (the normal mouse may have been on: then what was selected before it)
  const keep = sel ? lostNow() : pickedBefore;
  lastSession = designId && keep ? { designId, sel: keep } : null;
  session++;
  // Web Whimsy acting on the page ends with it: typing stops, what it typed or opened goes back, and what was allowed
  // for the request (or a permission box still open) is forgotten
  interactLeave(true);
  pickedBefore = null;
  held = false;
  shotDone();
  showTrying(null, '');
  cancelAnimationFrame(previewRaf);
  previewRaf = 0;
  pendingPreview = null;
  clearFakeHover(true);
  for (const t of BLOCKED) window.removeEventListener(t, guard, { capture: true } as EventListenerOptions);
  window.removeEventListener('keydown', onKey, true);
  window.removeEventListener('keyup', onKeyUp, true);
  for (const t of LEAVES) window.removeEventListener(t, holdHover, true);
  for (const t of MOVES) window.removeEventListener(t, freezeHover, true);
  window.removeEventListener('pointermove', onPointerMove, true);
  window.removeEventListener('scroll', hideHint, true);
  cancelAnimationFrame(hintRaf);
  hintRaf = 0;
  document.documentElement.classList.remove('ww-editing');
  observer?.disconnect();
  observer = null;
  ui?.destroy();
  ui = null;
  showState('normal');
  sel = null;
  selTarget = null;
  lostSel = null;
  // nothing of the page is kept alive by what Edit Mode remembered
  extra = [];
  group = null;
  leftOut = [];
  hoverTrail = [];
  recentHover = [];
  roundingWas = null;
  decoMeasure = null;
  dragMemo = null;
  keepCache.clear();
  reachStyle?.remove();
  reachStyle = null;
  probeStyle?.remove();
  probeStyle = null;
  lastSeen = null;
  hoverOnly = false;
  holdRoot = null; // nothing selected: no hover-only element is being worked in
  holdTrigger = null;
  dropPlace();
  layers = null;
  setForced(null);
  expanded = new Set();
  window.clearTimeout(changeTimer);
  changeTimer = undefined;
  changed = new Set();
  restyled = new Set();
  const p = port;
  port = null;
  designId = '';
  edits = [];
  void setWorkingEdits(null);
  try {
    p?.disconnect();
  } catch {
    /* already closed */
  }
}

/**
 * The panel's live preview steps (a slider or colour being dragged) are drawn at most once per frame: a step that
 * arrives while the last one is still waiting replaces it, so a slow page never falls behind the pointer.
 */
let pendingPreview: Extract<ToPage, { t: 'preview' | 'previewChanged' }> | null = null;
let previewRaf = 0;

function onPanel(m: ToPage): void {
  if (m.t === 'preview' || m.t === 'previewChanged') {
    pendingPreview = m;
    if (!previewRaf) previewRaf = requestAnimationFrame(flushPreview);
    return;
  }
  // anything else (the change being kept, undo, a new selection) comes after the step sent before it
  flushPreview();
  handlePanel(m);
}

function flushPreview(): void {
  cancelAnimationFrame(previewRaf);
  previewRaf = 0;
  const m = pendingPreview;
  pendingPreview = null;
  if (m) handlePanel(m);
}

/** A panel message is being handled: what it causes is said in the panel (else on the page, where it was done). */
let panelAsked = false;

function handlePanel(m: ToPage): void {
  panelAsked = true;
  try {
    handlePanelMessage(m);
  } finally {
    panelAsked = false;
  }
}

/**
 * Something the person should know about what they just did, where they did it: in the panel for the panel's
 * actions, on the page (under the Edit Bar) for the page's. el: an element the note names (its name selects it).
 */
function notify(text: string, el?: Element): void {
  if (panelAsked || !ui) return post({ t: 'notice', text, ...(el ? { select: { id: idOf(el), label: kindName(el) } } : {}) });
  ui.say(text, el ? { label: kindName(el), pick: () => el.isConnected && select({ el }, false) } : undefined);
}

function handlePanelMessage(m: ToPage): void {
  switch (m.t) {
    case 'start':
      useView(m.view ?? 'smart');
      begin(m.designId, m.edits);
      return;
    case 'mode':
      useView(m.view);
      layers = null;
      
      invalidateVisual();
      syncForced(false);
      if (sel && sel.el.isConnected) {
        // the panel rebuilt its tree: open it to the selection again (its path differs between the two views)
        if (!hoverOnly) ui?.show(sel);
        post({ t: 'selected', info: infoFor(sel), path: pathOf(sel) });
      }
      return;
    case 'retarget':
      designId = m.designId;
      void setWorkingEdits(designId, edits);
      return;
    case 'stop':
      stopEditor();
      return;
    case 'select': {
      const s = fromId(m.id);
      if (s) select(s, true, !!m.add);
      return;
    }
    case 'selectSimilar':
      selectSimilar();
      return;
    case 'selectOnly':
      selectOnly();
      return;
    case 'clear':
      clearSelection();
      return;
    case 'selectUnder':
      selectUnder();
      return;
    case 'selectBeneath':
      selectBeneath();
      return;
    case 'fakeHover':
      fakeHoverOn = m.on;
      if (m.on) {
        fakeAt = 0;
        tryFakeHover();
      } else clearFakeHover();
      return;
    case 'aiContext':
      post({ t: 'aiContext', ...aiContext(m.want, m.ids) });
      return;
    case 'lookup': {
      const req = m.req;
      void lookup(m.name, m.input ?? {}).then(
        (r) => post({ t: 'lookup', req, ...r }),
        (e: unknown) => post({ t: 'lookup', req, text: `That could not be looked at: ${e instanceof Error ? e.message : String(e)}` }),
      );
      return;
    }
    case 'shotDone':
      shotDone();
      return;
    case 'hold':
      held = m.on;
      if (!m.on) interactLeave();
      return;
    case 'looks':
      setLooks(m.hover, m.focus);
      // measured again in that look (a hover overlay's colour as the site shows it on hover)
      if (sel) sendInfo();
      if (m.hover) {
        fakeAt = 0;
        tryFakeHover(); // one that only shows on hover and is away comes back
      }
      return;
    case 'delete':
      deleteSelection();
      return;
    case 'add':
      addItems(m.items, m.label, m.changes, m.remove, m.base);
      return;
    case 'outline':
      post({ t: 'outline', ...pageOutline(), look: pageLook(), lang: (document.documentElement.lang || navigator.language || '').slice(0, 20) });
      return;
    case 'moveArm':
      ui?.setMoveMode(m.on);
      return;
    case 'children':
      post({ t: 'children', id: m.id, ...childrenOf(m.id, m), view });
      return;
    case 'expanded':
      expanded = new Set(m.ids);
      return;
    case 'toggleHidden':
      toggleHidden(m.id);
      return;
    case 'setEdits':
      remeasureDecoration();
      cornersBefore();
      edits = m.edits;
      dragIds.clear();
      ui?.release();
      ui?.quiet(); // a change just made (a colour picked, a slider let go): seen without the outline for a moment
      void setWorkingEdits(designId, edits).then(() => {
        cornersAfter();
        if (!sel && lostSel) selectLostAgain();
        sendInfo();
        refreshRows(); // the tree's markers (a background just set) show what is on the page now
      });
      return;
    case 'stack':
      stackSelection(m.dir, m.id ? fromId(m.id)?.el : undefined);
      return;
    case 'corners':
      // while the Corners option is in use: the selection's outline with its corners, following it as it changes
      ui?.liveCorners(m.on ? () => cornersNow() : null);
      return;
    case 'preview':
      ui?.hold(); // the outline is off while a change is being made, so the change itself can be seen
      cornersBefore();
      void setWorkingEdits(designId, m.edits).then(() => {
        remeasureDecoration();
        cornersAfter();
      });
      return;
    case 'previewChanged':
      ui?.hold();
      cornersBefore();
      previewChanged(designId, m.edits);
      remeasureDecoration();
      cornersAfter();
      return;
    case 'state':
      showState(m.state);
      return;
    case 'moveMode':
      moveMode = m.mode === 'free' ? 'free' : 'layout';
      sendInfo();
      return;
    case 'moveStep':
      moveStep(m.dir);
      return;
    case 'unmove':
      unmove();
      return;
    case 'picking':
      setPicking(m.on, true);
      return;
  }
}

// ------------------------------------------------------------------------------------------- clicks and keys

/** Everything that could make the page act on a click; while editing, the page never sees them. */
const BLOCKED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'touchstart', 'touchend', 'dragstart'];

const isOurs = (e: Event) => !!ui && e.composedPath().some((n) => n === ui!.host || (n instanceof Element && (n.hasAttribute('data-ww-snip') || n.getAttribute('data-ww') === 'act')));

// ------------------------------------------------------------------------------------------- faking the hover

/**
 * A selection that only shows while pointed at (a hover card, a menu, a button's hover look) is shown as if pointed
 * at: the page's :hover rules also apply to elements marked with HOVER_ATTR (the way a browser's "force :hover"
 * works), and the page is sent the pointer events of entering it, so a script that builds it on hover builds it
 * again. On by default; the panel can turn it off.
 */
const HOVER_ATTR = 'data-ww-hover';
let fakeHoverOn = true;
let fakeAt = 0;
/** The element the hover is faked for (a new selection inside or around it keeps it). */
let fakeFor: Element | null = null;
let hoverSheet: HTMLStyleElement | null = null;

/** The page's :hover rules, written again for [data-ww-hover] (cross-origin sheets cannot be read and are skipped). */
function hoverRulesCss(): string {
  return pageRulesFor(':hover', (sel) => sel.replace(/:hover\b/g, `[${HOVER_ATTR}]`));
}
/** The page's :focus / :focus-visible / :focus-within rules, written again for the marked elements. */
function focusRulesCss(): string {
  return pageRulesFor(':focus', (sel) => sel.replace(/:focus-within\b/g, `[${FOCUS_WITHIN_ATTR}]`).replace(/:focus(?:-visible)?\b/g, `[${FOCUS_ATTR}]`));
}

/** The page's rules whose selector has `has`, with the selector rewritten (cross-origin sheets cannot be read). */
function pageRulesFor(has: string, rewrite: (selector: string) => string): string {
  const out: string[] = [];
  const walk = (rules: CSSRuleList, wrap: string) => {
    for (const r of rules) {
      if (out.length > 4000) return;
      if (r instanceof CSSStyleRule) {
        if (!r.selectorText.includes(has)) continue;
        const rule = `${rewrite(r.selectorText)}{${r.style.cssText}}`;
        out.push(wrap ? `${wrap}{${rule}}` : rule);
      } else if (r instanceof CSSMediaRule) walk(r.cssRules, `@media ${r.conditionText}`);
      else if (r instanceof CSSSupportsRule) walk(r.cssRules, `@supports ${r.conditionText}`);
      else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules, wrap);
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules, '');
    } catch {
      /* another origin's stylesheet */
    }
  }
  return out.join('\n');
}

/** drop: Edit Mode is closing, the copy of the page's hover rules goes too (otherwise it stays: it takes a while to make). */
function clearFakeHover(drop = false): void {
  // the page was told the pointer came in (pointAt): it is told the pointer left, so a hover look its own script
  // keeps (YouTube's buttons) goes too, unless the pointer really is on it
  if (fakeFor?.isConnected && !fakeFor.matches(':hover')) {
    const r = fakeFor.getBoundingClientRect();
    const at = { clientX: r.left + r.width / 2, clientY: r.top + Math.min(r.height / 2, 20), view: window, relatedTarget: null };
    fakeFor.dispatchEvent(new PointerEvent('pointerout', { ...at, bubbles: true }));
    fakeFor.dispatchEvent(new MouseEvent('mouseout', { ...at, bubbles: true }));
    for (let n: Element | null = fakeFor; n && n !== document.documentElement; n = n.parentElement) {
      n.dispatchEvent(new PointerEvent('pointerleave', at));
      n.dispatchEvent(new MouseEvent('mouseleave', at));
    }
  }
  for (const el of document.querySelectorAll(`[${HOVER_ATTR}]`)) el.removeAttribute(HOVER_ATTR);
  if (drop) {
    hoverSheet?.remove();
    hoverSheet = null;
  }
  fakeFor = null;
}

// the Focus look, faked the same way: the page's focus rules also apply to marked elements, and it hears focus arrive
const FOCUS_ATTR = 'data-ww-focus';
const FOCUS_WITHIN_ATTR = 'data-ww-focus-within';
let fakeFocusOn = false;
let focusSheet: HTMLStyleElement | null = null;
function focusAt(el: Element): void {
  if (!focusSheet) {
    focusSheet = document.createElement('style');
    focusSheet.id = 'ww-fake-focus';
    focusSheet.textContent = focusRulesCss();
    document.documentElement.append(focusSheet);
  }
  el.setAttribute(FOCUS_ATTR, '');
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) n.setAttribute(FOCUS_WITHIN_ATTR, '');
  el.dispatchEvent(new FocusEvent('focus'));
  el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
}
function clearFakeFocus(): void {
  for (const el of document.querySelectorAll(`[${FOCUS_ATTR}],[${FOCUS_WITHIN_ATTR}]`)) {
    el.removeAttribute(FOCUS_ATTR);
    el.removeAttribute(FOCUS_WITHIN_ATTR);
  }
  focusSheet?.remove();
  focusSheet = null;
}

/**
 * A hover-only element (a menu, a tooltip, a preview) being worked in: while the selection is it or anything inside it,
 * the hover that shows it stays held (a new selection inside it does not let it go), and what is inside counts as
 * appearing on hover too.
 */
let holdRoot: Element | null = null;
/**
 * What shows the hover-only element being worked in, when that is another element (a button whose tooltip it is): its
 * hover is what is held (pointing at the tooltip itself would close it).
 */
let holdTrigger: Element | null = null;
/** When the faked hover began on what it is on now (fakeFor). */
let hoverBegan = 0;

/**
 * Is el shown because the trigger is pointed at (a tooltip of a button in Hover mode)? Its outermost such element, or
 * null. Shown by the site's CSS: with the trigger's hover marks off it is not shown, with them on it is. Shown by its
 * script: it (or what it sits in) was added or made visible after the hover on the trigger began.
 */
function shownByHoverOf(el: Element, trigger: Element): Element | null {
  // by script: added or shown since the hover began
  let byScript: Element | null = null;
  for (let n: Element | null = el, i = 0; n && n !== document.body && i < 10; n = n.parentElement, i++) {
    if (n.contains(trigger)) break;
    const t = addedAt.get(n);
    if (t !== undefined && t >= hoverBegan - 50) byScript = n;
  }
  if (byScript) return byScript;
  // by CSS: the trigger's marks off and on
  if (typeof (el as HTMLElement).checkVisibility !== 'function') return null;
  const tChain: Element[] = [];
  for (let n: Element | null = trigger; n && n !== document.documentElement; n = n.parentElement) tChain.push(n);
  const eChain: Element[] = [];
  for (let n: Element | null = el; n && n !== document.body && !n.contains(trigger); n = n.parentElement) eChain.push(n);
  const had = tChain.map((n) => n.hasAttribute(HOVER_ATTR));
  const seen = (n: Element) => (n as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true });
  for (const n of eChain) n.setAttribute(MEASURE_ATTR, '');
  try {
    for (const n of tChain) n.removeAttribute(HOVER_ATTR);
    const off = eChain.map(seen);
    for (const n of tChain) n.setAttribute(HOVER_ATTR, '');
    const on = eChain.map(seen);
    let root: Element | null = null;
    eChain.forEach((n, i) => {
      if (!off[i] && on[i]) root = n;
    });
    return root;
  } catch {
    return null;
  } finally {
    tChain.forEach((n, i) => (had[i] ? n.setAttribute(HOVER_ATTR, '') : n.removeAttribute(HOVER_ATTR)));
    void getComputedStyle(el).opacity;
    for (const n of eChain) n.removeAttribute(MEASURE_ATTR);
  }
}
const inHold = (el: Element) => !!holdRoot && holdRoot.isConnected && holdRoot.contains(el);

/**
 * The outermost element around (or of) el that is not shown normally but is while pointed at, as the page's own hover
 * rules have it: measured with the hover marks off and on (no transitions), the page put back as it was before it is
 * drawn. Null: shown normally (or the pointer is really over it, so it cannot be told).
 */
function hoverOnlyRoot(el: Element): Element | null {
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) chain.push(n);
  if (!chain.length || chain.some((n) => n.matches(':hover')) || typeof (el as HTMLElement).checkVisibility !== 'function') return null;
  ensureHoverSheet();
  const marked = chain.map((n) => n.hasAttribute(HOVER_ATTR));
  const seen = (n: Element) => (n as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true });
  for (const n of chain) n.setAttribute(MEASURE_ATTR, '');
  try {
    for (const n of chain) n.removeAttribute(HOVER_ATTR);
    const normally = chain.map(seen);
    for (const n of chain) n.setAttribute(HOVER_ATTR, '');
    const hovered = chain.map(seen);
    let root: Element | null = null;
    chain.forEach((n, i) => {
      if (!normally[i] && hovered[i]) root = n; // the outermost one that the hover shows
    });
    return root;
  } catch {
    return null;
  } finally {
    chain.forEach((n, i) => (marked[i] ? n.setAttribute(HOVER_ATTR, '') : n.removeAttribute(HOVER_ATTR)));
    void getComputedStyle(el).opacity; // settled as it was, still without transitions
    for (const n of chain) n.removeAttribute(MEASURE_ATTR);
  }
}

/**
 * Where the hover-only element being worked in sits in the tree: its element (holdRoot, or the selection), the element
 * it is listed under, its place there, its row, and how far down in it the selection is. When the site takes it off
 * the page (to make it again later), its row stays in that place, greyed, until it is back (see childrenOf, reattach).
 */
let holdPlace: { root: Element; parent: Element; index: number; node: TreeNode; depth: number } | null = null;
/** The kept row is showing (its element is off the page). */
let ghostShown = false;
function notePlace(selEl: Element): void {
  const root = holdRoot && holdRoot.contains(selEl) ? holdRoot : selEl;
  if (holdPlace && holdPlace.root !== root) dropPlace(); // another one now: the kept row of the one before goes
  const parent = visualMode ? visualParent(root) : root.parentElement;
  if (!parent || !root.isConnected) return;
  const kids = visualMode ? visualChildren(parent, isEditable) : [...parent.children].filter(isEditable);
  let depth = 0;
  for (let n: Element | null = selEl; n && n !== root; n = n.parentElement) depth++;
  holdPlace = { root, parent, index: Math.max(0, kids.indexOf(root)), node: nodeFor(root), depth };
}

/** Something else drawn over the element's middle on the page (not part of it, nor what it sits in): its name. */
function coverOf(el: Element): { coveredBy?: string } {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (r.width < 4 || r.height < 4 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return {};
  const top = document.elementsFromPoint(x, y).find((n) => !(ui && (n === ui.host || ui.host.contains(n))) && !n.hasAttribute(PROBE_ATTR));
  if (!top || top === el || el.contains(top) || top.contains(el) || !isEditable(top)) return {};
  return { coveredBy: labelOf(top).label.slice(0, 50) };
}

/**
 * An invisible layer: placed over the page (absolute or fixed) or fully see-through, and nothing of it shows: no
 * colour, border, shadow, words, pictures or decorations, in it or anything inside it (a clear link over a thumbnail).
 */
function invisibleLayer(el: Element): boolean {
  if (el === document.body || el === document.documentElement || el instanceof SVGElement) return false;
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const seeThrough = (parseFloat(cs.opacity) || 0) <= 0.05 || cs.visibility !== 'visible';
  if (!seeThrough && cs.position !== 'absolute' && cs.position !== 'fixed') return false;
  if (seeThrough) return true;
  if ((el.textContent ?? '').trim() || el.matches('img,video,canvas,picture,input,textarea,select,iframe,object,embed') || el.querySelector('img,svg,video,canvas,picture,input,textarea,select,iframe,object,embed')) return false;
  const all = [el, ...el.querySelectorAll('*')].slice(0, 60);
  if (all.length >= 60) return false; // a lot inside it: not just a layer
  for (const n of all) {
    const ns = n === el ? cs : getComputedStyle(n);
    if (n !== el && !isShown(ns, n.getBoundingClientRect())) continue;
    if (paintsBox(ns) || decorationsOf(n).length) return false;
  }
  return true;
}

const REACH_ATTR = 'data-ww-colour-probe';
let reachStyle: HTMLStyleElement | null = null;
/**
 * Would a text colour on it reach any of its words? A test colour is put on it for a moment (by a marker and a rule
 * stronger than any design's; no paint happens in between) and its words are read: where each part with words sets a
 * colour of its own (a video's title and channel lines), none changes, so a text colour on it would do nothing.
 */
function colourReaches(el: Element): boolean {
  if (!reachStyle?.isConnected) {
    reachStyle = document.createElement('style');
    reachStyle.id = 'ww-colour-probe-style';
    reachStyle.textContent = `[${REACH_ATTR}][${REACH_ATTR}]:is(#ww-lift#ww-lift#ww-lift#ww-lift#ww-lift,*){color:rgb(1, 2, 3) !important;-webkit-text-fill-color:rgb(1, 2, 3) !important}`;
    document.documentElement.append(reachStyle);
  }
  const TEST = 'rgb(1, 2, 3)';
  el.setAttribute(REACH_ATTR, '');
  try {
    let checked = 0;
    for (const n of [el, ...el.querySelectorAll('*')]) {
      if (++checked > 400) return true; // a lot inside it: assume it reaches (not worth reading all)
      if (!hasOwnText(n) && !/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)) continue;
      const cs = getComputedStyle(n);
      if (cs.color === TEST) return true;
    }
    return false;
  } finally {
    el.removeAttribute(REACH_ATTR);
  }
}

/** Done with the hover-only element: its kept row (if showing) leaves the tree. */
function dropPlace(): void {
  const g = holdPlace;
  holdPlace = null;
  if (g && ghostShown && g.parent.isConnected) post({ t: 'treeChanged', ids: [idOf(g.parent)] });
  ghostShown = false;
}

/** The panel: select what the hover-only selection covers; the hover that showed it is let go. */
function selectBeneath(): void {
  if (!sel) return;
  if (hoverOnly) return selectUnder(); // it went away: what is where it was
  const root = holdRoot && holdRoot.contains(sel.el) ? holdRoot : sel.el;
  const r = root.getBoundingClientRect();
  // what it covers most, over a few points across it (a menu hanging below a bar covers what is below the bar); not
  // what it sits in (that is around it, not under it), nor the page itself
  const hits = new Map<Element, number>();
  for (const fx of [0.2, 0.5, 0.8])
    for (const fy of [0.2, 0.5, 0.8]) {
      const x = r.left + r.width * fx;
      const y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const under = stackAt(x, y).find((el) => el !== root && !root.contains(el) && !el.contains(root) && el !== document.body && el !== document.documentElement);
      if (under) hits.set(under, (hits.get(under) ?? 0) + 1);
    }
  let under = [...hits].sort((p, q) => q[1] - p[1])[0]?.[0] ?? null;
  // nothing under it: the element it opens from (the nearest around it that shows normally)
  let from = false;
  if (!under) {
    for (let p = root.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!hoverOnlyRoot(p)) {
        under = p;
        from = true;
        break;
      }
    }
  }
  if (!under) return notify('Nothing else is under it. Point at the page and click what you want instead.');
  holdRoot = null;
  clearFakeHover();
  // the page is told the pointer left what showed it (the thumbnail under a preview), so it closes and does not hide
  // the element selected now; told to the page itself, so it gets past the editor's own hold on the hover
  for (const el of new Set([...hoverTrail, under])) {
    if (!el.isConnected) continue;
    const at = { view: window, relatedTarget: document.documentElement };
    el.dispatchEvent(new PointerEvent('pointerout', { ...at, bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseout', { ...at, bubbles: true }));
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
      n.dispatchEvent(new PointerEvent('pointerleave', at));
      n.dispatchEvent(new MouseEvent('mouseleave', at));
    }
  }
  select({ el: under }, true);
  if (from) notify(`Nothing is under it there, so ${kindName(under)} it opens from is selected.`);
}

/**
 * What the page shows for the selection (the panel's Hover and Focus boxes): its hover and/or focus look, the site's
 * own (faked) and the ones made here (the state attribute), for as long as it is selected.
 */
function setLooks(hover: boolean, focus: boolean): void {
  fakeHoverOn = hover;
  fakeFocusOn = focus;
  for (const e of stateEls) e.removeAttribute(STATE_ATTR);
  stateEls = [];
  const el = sel && !sel.pseudo && sel.el.isConnected ? sel.el : null;
  const states = [hover ? 'hover' : '', focus ? 'focus' : ''].filter(Boolean).join(' ');
  // all like this, or several picked: each shows the look (the site's own effects by marking, as for the first; only
  // the first is sent pointer events, so the page's scripts see one element pointed at, as a person would)
  const others = extra.map((x) => x.el).filter((e) => e.isConnected && e !== sel?.el).slice(0, 200);
  if (sel && sel.el.isConnected && states) {
    // a button's wrapper (YouTube's yt-icon-button) holds its hover layer beside it: marked too, so the layer shows
    // and the same-size elements around it (YouTube's renderer that turns grey on hover): marked too
    const wrappers: Element[] = [];
    for (const e of [sel.el, ...others]) {
      const box = e.getBoundingClientRect();
      for (let p = e.parentElement, i = 0; p && p !== document.body && i < 3 && sameBox(p.getBoundingClientRect(), box); p = p.parentElement, i++) wrappers.push(p);
    }
    for (const e of [sel.el, ...others, ...wrappers]) e.setAttribute(STATE_ATTR, states);
    stateEls = [sel.el, ...others, ...wrappers];
  }
  if (!hover) clearFakeHover();
  if (!focus) clearFakeFocus();
  if (hover && el) {
    // marks left from what was selected before go (the sheet itself stays: it takes a while to make); inside a held
    // hover-only element they stay (they are what shows it)
    if (!inHold(el)) for (const n of document.querySelectorAll(`[${HOVER_ATTR}]`)) n.removeAttribute(HOVER_ATTR);
    // a tooltip shown by its button: the button stays pointed at (pointing at the tooltip would close it); the
    // tooltip itself is marked too, for its own hover look
    if (inHold(el) && holdTrigger?.isConnected) {
      pointAt(holdTrigger);
      for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) n.setAttribute(HOVER_ATTR, '');
    } else pointAt(el);
    for (const o of others) for (let n: Element | null = o; n && n !== document.documentElement && !n.hasAttribute(HOVER_ATTR); n = n.parentElement) n.setAttribute(HOVER_ATTR, '');
  }
  if (focus && el) {
    for (const n of document.querySelectorAll(`[${FOCUS_ATTR}]`)) n.removeAttribute(FOCUS_ATTR);
    focusAt(el);
    for (const o of others) o.setAttribute(FOCUS_ATTR, '');
  }
  // Hover or Focus being edited: the page's resize, corner and move handles step aside
  ui?.setLooking(hover || focus);
  ui?.place();
}

/** Marks the element being measured (measureLooks): no transition, so a look reads as it ends. */
const MEASURE_ATTR = 'data-ww-measure';
const MEASURE_CSS = `[${MEASURE_ATTR}][${MEASURE_ATTR}]:is(#ww-lift#ww-lift#ww-lift,*){transition:none !important}`;
/** How many style sheets the page has (ours left out): the hover copy is made again when it changes. */
function pageSheetCount(): number {
  let n = 0;
  for (const sh of document.styleSheets) {
    const node = sh.ownerNode as Element | null;
    if (node && (node === hoverSheet || node === focusSheet || node.id === 'ww-edits-style')) continue;
    n++;
  }
  return n;
}
let hoverSheetCount = -1;

/** The page's :hover rules, ready to apply to marked elements (made again when the page's sheets change). */
function ensureHoverSheet(): void {
  const count = pageSheetCount();
  if (hoverSheet && count === hoverSheetCount) return;
  hoverSheetCount = count;
  if (!hoverSheet) {
    hoverSheet = document.createElement('style');
    hoverSheet.id = 'ww-fake-hover';
    document.documentElement.append(hoverSheet);
  }
  hoverSheet.textContent = `${MEASURE_CSS}\n${hoverRulesCss()}`;
}

/** A design changed (the chat restyled the page): the copies of its hover and focus rules are made again. */
function refreshStateSheets(): void {
  if (hoverSheet) {
    hoverSheetCount = -1;
    ensureHoverSheet();
  }
  if (focusSheet) focusSheet.textContent = focusRulesCss();
}

/**
 * The element's look while nothing points at it and while it is pointed at (the site's hover rules, the design's,
 * and the changes made here), read without transitions; the page is put back as it was before anything is drawn.
 */
function measureLooks(el: Element): Looks | undefined {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return undefined;
  ensureHoverSheet();
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) chain.push(n);
  const hovered = chain.map((n) => n.hasAttribute(HOVER_ATTR));
  const stated = chain.map((n) => n.getAttribute(STATE_ATTR));
  const without = (v: string | null) => (v ?? '').split(' ').filter((x) => x && x !== 'hover');
  const setState = (n: Element, list: string[]) => (list.length ? n.setAttribute(STATE_ATTR, list.join(' ')) : n.removeAttribute(STATE_ATTR));
  const read = () => {
    const cs = getComputedStyle(el);
    return Object.fromEntries(LOOK_PROPS.map((p) => [p, cs.getPropertyValue(p)]));
  };
  el.setAttribute(MEASURE_ATTR, '');
  try {
    for (const n of chain) n.removeAttribute(HOVER_ATTR);
    chain.forEach((n, i) => stated[i] !== null && setState(n, without(stated[i])));
    const normal = read();
    for (const n of chain) n.setAttribute(HOVER_ATTR, '');
    setState(el, [...without(stated[0]), 'hover']);
    const hover = read();
    return { normal, hover };
  } catch {
    return undefined;
  } finally {
    chain.forEach((n, i) => (hovered[i] ? n.setAttribute(HOVER_ATTR, '') : n.removeAttribute(HOVER_ATTR)));
    chain.forEach((n, i) => (stated[i] === null ? n.removeAttribute(STATE_ATTR) : n.setAttribute(STATE_ATTR, stated[i]!)));
    // settled as it was, still without transitions: taking the mark off then animates nothing
    void getComputedStyle(el).opacity;
    el.removeAttribute(MEASURE_ATTR);
  }
}

/**
 * The page as if the pointer were on `el` (the Hover look): its own :hover styles apply to it and everything around
 * it, and it hears the pointer entering, so a hover effect made by a script shows too.
 */
function pointAt(el: Element): void {
  ensureHoverSheet();
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) chain.unshift(n);
  for (const n of chain) n.setAttribute(HOVER_ATTR, '');
  if (fakeFor !== el) hoverBegan = Date.now();
  fakeFor = el;
  const r = el.getBoundingClientRect();
  const at = { clientX: r.left + r.width / 2, clientY: r.top + Math.min(r.height / 2, 20), view: window };
  for (const n of chain) {
    n.dispatchEvent(new PointerEvent('pointerenter', at));
    n.dispatchEvent(new MouseEvent('mouseenter', at));
  }
  el.dispatchEvent(new PointerEvent('pointerover', { ...at, bubbles: true }));
  el.dispatchEvent(new MouseEvent('mouseover', { ...at, bubbles: true }));
  el.dispatchEvent(new PointerEvent('pointermove', { ...at, bubbles: true }));
  el.dispatchEvent(new MouseEvent('mousemove', { ...at, bubbles: true }));
}

/** Shows the selection as if pointed at, if it is away (at most once a second while it stays away). */
function tryFakeHover(): void {
  if (!fakeHoverOn || !sel || sel.pseudo || !lastSeen) return;
  const now = Date.now();
  if (now - fakeAt < 1000) return;
  fakeAt = now;
  const x = lastSeen.x + lastSeen.w / 2 - scrollX;
  const y = lastSeen.y + Math.min(lastSeen.h / 2, 40) - scrollY;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return;
  ensureHoverSheet();
  // what shows it (its button), else the element itself when it is still on the page (hidden by CSS), else what is
  // now where it was
  const start = holdTrigger?.isConnected ? holdTrigger : sel.el.isConnected ? sel.el : document.elementFromPoint(x, y);
  const chain: Element[] = [];
  for (let n: Element | null = start; n && n !== document.documentElement; n = n.parentElement) chain.unshift(n);
  fakeFor = sel.el;
  for (const n of chain) n.setAttribute(HOVER_ATTR, '');
  // the pointer, as a person moves it: off what showed it and back on, then a few small moves over it (a site that
  // opens a preview once the pointer has rested there, or that only opens it again after the pointer came back)
  // (only while it is gone: an open menu is not disturbed). Off to the page itself, so holding the hover lets it through
  const gone = hoverOnly || !sel.el.isConnected;
  const point = (target: Element, chainOf: Element[], cx: number, cy: number) => {
    const at = { clientX: cx, clientY: cy, view: window, relatedTarget: document.documentElement };
    if (gone) {
      target.dispatchEvent(new PointerEvent('pointerout', { ...at, bubbles: true }));
      target.dispatchEvent(new MouseEvent('mouseout', { ...at, bubbles: true }));
      for (const n of [...chainOf].reverse()) {
        n.dispatchEvent(new PointerEvent('pointerleave', at));
        n.dispatchEvent(new MouseEvent('mouseleave', at));
      }
    }
    for (const n of chainOf) {
      n.dispatchEvent(new PointerEvent('pointerenter', at));
      n.dispatchEvent(new MouseEvent('mouseenter', at));
    }
    target.dispatchEvent(new PointerEvent('pointerover', { ...at, bubbles: true }));
    target.dispatchEvent(new MouseEvent('mouseover', { ...at, bubbles: true }));
    for (const [dx, dy] of [[0, 0], [2, 1], [-1, 2], [1, -1]]) {
      const m = { clientX: cx + dx, clientY: cy + dy, view: window, bubbles: true };
      target.dispatchEvent(new PointerEvent('pointermove', m));
      target.dispatchEvent(new MouseEvent('mousemove', m));
    }
  };
  // (nothing but the page where it was: only the pointer's path below can bring it back)
  const target = chain[chain.length - 1];
  if (target && gone) point(target, chain, x, y);
  else
    for (const n of chain) {
      n.dispatchEvent(new PointerEvent('pointerenter', { clientX: x, clientY: y, view: window }));
      n.dispatchEvent(new MouseEvent('mouseenter', { clientX: x, clientY: y, view: window }));
    }
  // what opened it may be beside it (a menu under its button): the pointer passed over that just before it was picked
  for (const el of hoverTrail) {
    if (!el.isConnected || chain.includes(el)) continue;
    const r = el.getBoundingClientRect();
    el.setAttribute(HOVER_ATTR, '');
    const trail: Element[] = [];
    for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) trail.unshift(n);
    point(el, trail.filter((n) => !chain.includes(n) || n === el), r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
  }
}

/** What the pointer was over lately (newest last), and what it had passed over when the selection was picked. */
let recentHover: { el: Element; at: number }[] = [];
/** How far back the pointer's path counts (someone may read a hover card a while before picking it). */
const HOVER_TRAIL_MS = 10_000;
let hoverTrail: Element[] = [];
/** When elements were put on the page while Edit Mode is on (the outermost of what was added). */
const addedAt = new WeakMap<Element, number>();
/**
 * Clicked on the page: was it (or what it sits in) put there just after the pointer came over something underneath it
 * (a video preview over its thumbnail, a menu a script opens)? That is something that appears on hover: returns the
 * outermost such element. Things loaded by scrolling are not: nothing was pointed at where they came.
 */
function appearedOnHover(el: Element): Element | null {
  const now = Date.now();
  for (let n: Element | null = el, i = 0; n && n !== document.body && i < 10; n = n.parentElement, i++) {
    const t = addedAt.get(n);
    if (t === undefined || now - t > HOVER_TRAIL_MS) continue;
    const box = n.getBoundingClientRect();
    const under = recentHover.some((h) => {
      if (h.at > t + 50 || h.el === n || n.contains(h.el) || h.el.contains(n) || !h.el.isConnected) return false;
      const r = h.el.getBoundingClientRect();
      return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
    });
    if (under) return n;
  }
  return null;
}

function noteHovered(path: EventTarget[]): void {
  const el = path.find((n): n is Element => n instanceof Element && n.getRootNode() === document && isEditable(n));
  if (!el || recentHover[recentHover.length - 1]?.el === el) return;
  const now = Date.now();
  recentHover = [...recentHover.filter((h) => now - h.at < HOVER_TRAIL_MS && h.el !== el), { el, at: now }].slice(-12);
}

/** The events that tell a page the mouse left something (hover previews, menus and tooltips close on them). */
const LEAVES = ['mouseout', 'mouseleave', 'pointerout', 'pointerleave'];
/** The pointer's movement over the page (what a site watches to open and close what shows on hover). */
const MOVES = ['mousemove', 'pointermove', 'mouseover', 'pointerover', 'mouseout', 'pointerout', 'mouseenter', 'pointerenter', 'mouseleave', 'pointerleave'];

/**
 * A hover-only element is selected (a video preview, a menu): the page's hover state is frozen as it was. The real
 * pointer moving over the page (back from the panel, to drag it in Move mode) is not told to the site, so it cannot
 * close what was pointed at. Only real movement is kept from it: Web Whimsy's own pointing (bringing it back) still
 * reaches it, and the editor's own outline and dragging have the pointer as usual.
 */
function freezeHover(e: Event): void {
  if (!e.isTrusted || !picking || !sel || !holdRoot || !fakeHoverOn || isOurs(e)) return;
  e.stopImmediatePropagation();
}

/**
 * While something is selected, the page is not told when the mouse leaves the window (to the side panel) or moves
 * onto our own toolbar, so a thing shown on hover (a video preview, a dropdown) stays up while it is being edited.
 * Moving to another part of the page still works as usual.
 */
function holdHover(e: Event): void {
  // only while its hover look is meant to stay (Show Hover, or a thing that only shows on hover): otherwise the page
  // hears the pointer leave, and its hover look goes as usual
  if (!sel || !ui || !picking || (!fakeHoverOn && !hoverOnly)) return;
  const to = (e as MouseEvent).relatedTarget as Node | null;
  if (to === null || to === ui.host || ui.host.contains(to)) e.stopImmediatePropagation();
}

function guard(e: Event): void {
  // events the page's own scripts make up are theirs: only the person picks, moves or deletes
  if (!e.isTrusted || isOurs(e) || !picking) return;
  if (ui?.pagePointer(e)) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (e.type !== 'contextmenu') e.preventDefault(); // the browser's own menu stays available
  e.stopImmediatePropagation();
  if (e.type === 'click' && (e as MouseEvent).button === 0) {
    const me = e as MouseEvent;
    const add = me.ctrlKey || me.metaKey || me.shiftKey;
    // exactly what the dashed outline shows there (the same choice, made the same way)
    const pick = hoverPick(e.composedPath(), me.clientX, me.clientY);
    if (!pick) return; // a blank spot (only the page itself): the selection stays as it is
    if (add) return select(pick, false, true);
    const { list } = underPoint(me.clientX, me.clientY);
    layers = list.some((x) => same(x, pick)) ? list : null;
    select(pick, false, false, true);
  }
}

/**
 * The editable elements under a point, front to back, for page clicks and Layers: also ones that ignore the mouse
 * (pointer-events: none), never our own toolbar; in Visual elements only visual ones (never the page itself).
 */
function stackAt(x: number, y: number, hits = elementsAt(x, y)): Element[] {
  invalidateVisual(); // a click is a good moment for fresh answers (hover styles may have changed)
  const out: Element[] = [];
  for (const el of hits) {
    if (out.includes(el) || el === document.documentElement || !isEditable(el)) continue;
    if (ui && (el === ui.host || ui.host.contains(el))) continue;
    if (visualMode && !isVisual(el)) continue;
    out.push(el);
  }
  return out;
}

/** Elements under a point that can carry a design's decoration: editable ones, and the page itself (<html>). */
const canDecorate = (el: Element) => el === document.documentElement || isEditable(el);

/**
 * What is under a point: the stack (see stackAt), and the Layers list, which also has the decorations drawn there
 * (a ::before / ::after is no element, so the browser's hit test never names it), each just in front of the element it
 * belongs to. Large ones too: a picture a design drew across a whole header, which a click leaves to the header, is
 * picked here. Decorations of elements the stack leaves out (wrappers in Visual elements, the page) are listed too.
 */
function underPoint(x: number, y: number): { stack: Element[]; list: Sel[]; front: Element | null } {
  const hits = elementsAt(x, y);
  const stack = stackAt(x, y, hits);
  const list: Sel[] = [];
  for (const el of hits) {
    // its decorations first: they are drawn over its own background (front to back)
    if (canDecorate(el) && !(ui && (el === ui.host || ui.host.contains(el)))) {
      for (const pseudo of decorationsOf(el)) {
        const r = decorationRect(el, pseudo);
        if (r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) list.push({ el, pseudo });
      }
    }
    if (stack.includes(el)) list.push({ el });
  }
  return { stack, list, front: hits.find((el) => !(ui && (el === ui.host || ui.host.contains(el)))) ?? null };
}

/**
 * Where a design's decoration (its ::before / ::after) is drawn, when it is placed by position (absolute or fixed, as
 * decorations are); null when that cannot be told.
 */
/**
 * Where a decoration that the layout places sits (no left/top of its own): a block one above the element's contents
 * (::before) or below them (::after); an inline one (a symbol, a word) just before the first or after the last line of
 * text, as wide as its content measures. Approximate, enough to pick it with a click.
 */
function flowRect(el: Element, pseudo: Pseudo, cs: CSSStyleDeclaration, w: number, h: number): DOMRect | null {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const hs = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const inner = { left: r.left + px(hs.borderLeftWidth) + px(hs.paddingLeft), top: r.top + px(hs.borderTopWidth) + px(hs.paddingTop), right: r.right - px(hs.borderRightWidth) - px(hs.paddingRight), bottom: r.bottom - px(hs.borderBottomWidth) - px(hs.paddingBottom) };
  const before = pseudo === '::before';
  if (!/^inline/.test(cs.display) || /flex|grid/.test(hs.display)) {
    if (/flex|grid/.test(hs.display)) return lineRect(el, before, hs, inner, w, h);
    // a block: its own size, at the start or end of the contents
    if (!(h > 0)) return null;
    const width = w > 0 ? w : inner.right - inner.left;
    const left = inner.left + px(cs.marginLeft);
    const top = before ? inner.top + px(cs.marginTop) : inner.bottom - px(cs.marginBottom) - h;
    return new DOMRect(left, top, width, h);
  }
  // inline: next to the contents' first (or last) line
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines = [...range.getClientRects()].filter((x) => x.width > 0 || x.height > 0);
  const text = /^["'](.*)["']$/s.exec(cs.content)?.[1] ?? '';
  let width = w > 0 ? w : 0;
  if (!width && text) {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`;
      width = ctx.measureText(text).width + px(cs.paddingLeft) + px(cs.paddingRight);
    }
  }
  if (!(width > 0)) return null;
  const height = h > 0 ? h : px(cs.lineHeight) || px(cs.fontSize) * 1.2;
  if (!lines.length) return new DOMRect(before ? inner.left : inner.right - width, inner.top, width, height);
  const line = before ? lines[0] : lines[lines.length - 1];
  return new DOMRect(before ? line.left - width - px(cs.marginRight) : line.right + px(cs.marginLeft), line.top, width, Math.max(height, line.height));
}

/**
 * A ::before / ::after in a flex row or column (a fade beside a scroll arrow): the first or last item of the line, just
 * before or after the element's own items, centred across the line unless it fills it. Grids and reordered items are
 * not guessed (the tree lists them).
 */
function lineRect(el: Element, before: boolean, hs: CSSStyleDeclaration, inner: { left: number; top: number; right: number; bottom: number }, w: number, h: number): DOMRect | null {
  if (!/flex/.test(hs.display) || /wrap/.test(hs.flexWrap) || !(w > 0 && h > 0)) return null;
  const items = [...el.children].filter((c) => getComputedStyle(c).position !== 'absolute' && getComputedStyle(c).position !== 'fixed' && c.getClientRects().length).map((c) => c.getBoundingClientRect());
  const row = !hs.flexDirection.startsWith('column');
  const reverse = hs.flexDirection.endsWith('reverse');
  const start = before !== reverse; // drawn at the start of the line (left or top)
  if (row) {
    const x = items.length ? (start ? Math.min(...items.map((r) => r.left)) - w : Math.max(...items.map((r) => r.right))) : start ? inner.left : inner.right - w;
    const y = h >= inner.bottom - inner.top ? inner.top : inner.top + (inner.bottom - inner.top - h) / 2;
    return new DOMRect(x, y, w, h);
  }
  const y = items.length ? (start ? Math.min(...items.map((r) => r.top)) - h : Math.max(...items.map((r) => r.bottom))) : start ? inner.top : inner.bottom - h;
  const x = w >= inner.right - inner.left ? inner.left : inner.left + (inner.right - inner.left - w) / 2;
  return new DOMRect(x, y, w, h);
}

/** Marks the stand-in measured for a decoration, and the element whose own decoration is hidden meanwhile. */
const PROBE_ATTR = 'data-ww-probe';
const PROBING_ATTR = 'data-ww-probing';
let probeStyle: HTMLStyleElement | null = null;

/**
 * Where a decoration really is: an invisible stand-in with all of its styles takes its place for a moment (the
 * decoration itself is hidden meanwhile, so nothing else moves), is measured, and is taken away before anything is
 * drawn. Null when it cannot be measured that way (an element whose children are not drawn, a picture as content).
 */
function probeDecoration(el: Element, pseudo: Pseudo): DOMRect | null {
  const cs = getComputedStyle(el, pseudo);
  if (cs.display === 'none' || !cs.content || cs.content === 'none' || (el as HTMLElement).shadowRoot || /^(IMG|INPUT|TEXTAREA|SELECT|VIDEO|IFRAME|CANVAS|BR|HR)$/.test(el.tagName)) return null;
  if (!probeStyle?.isConnected) {
    probeStyle = document.createElement('style');
    probeStyle.id = 'ww-probe-style';
    // stronger than any design's or site's rule for it (they name it by ids and mark it important too)
    const lift = ':is(#ww-lift#ww-lift#ww-lift#ww-lift#ww-lift,*)';
    probeStyle.textContent = `[${PROBING_ATTR}="before"][${PROBING_ATTR}][${PROBING_ATTR}]${lift}::before,[${PROBING_ATTR}="after"][${PROBING_ATTR}][${PROBING_ATTR}]${lift}::after{display:none !important}`;
    document.documentElement.append(probeStyle);
  }
  const probe = document.createElement('span');
  probe.setAttribute(PROBE_ATTR, '');
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i];
    if (p !== 'content') probe.style.setProperty(p, cs.getPropertyValue(p));
  }
  // as it is now (an animation would start again from its beginning), and never seen
  probe.style.setProperty('animation', 'none');
  probe.style.setProperty('transition', 'none');
  probe.style.setProperty('visibility', 'hidden');
  probe.style.setProperty('pointer-events', 'none');
  const text = /^["'](.*)["']$/s.exec(cs.content)?.[1];
  if (text) probe.textContent = text;
  el.setAttribute(PROBING_ATTR, pseudo === '::before' ? 'before' : 'after');
  if (pseudo === '::before') el.prepend(probe);
  else el.append(probe);
  try {
    // the decoration itself must be out of the way, or the stand-in sits beside it (a whole width off): else the estimate
    if (getComputedStyle(el, pseudo).display !== 'none') return null;
    const r = probe.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1 ? r : null;
  } finally {
    probe.remove();
    el.removeAttribute(PROBING_ATTR);
  }
}

/** The selected decoration's measured box, kept as a place inside its element (so scrolling needs no new measure). */
let decoMeasure: { el: Element; pseudo: Pseudo; box: { dx: number; dy: number; w: number; h: number } | null; at: number } | null = null;
/** Something changed that may move or resize it (a change, a preview, the page): measured again when next asked. */
function remeasureDecoration(): void {
  decoMeasure = null;
}
/** Where the selected decoration is: measured (again at most every two seconds, or after a change), else estimated. */
function selectedDecorationRect(el: Element, pseudo: Pseudo): DOMRect | null {
  const host = el.getBoundingClientRect();
  const m = decoMeasure;
  if (m && m.el === el && m.pseudo === pseudo && Date.now() - m.at < 2000) return m.box ? new DOMRect(host.left + m.box.dx, host.top + m.box.dy, m.box.w, m.box.h) : null;
  const r = probeDecoration(el, pseudo) ?? decorationRect(el, pseudo);
  // one that cannot be measured is remembered too (else the stand-in would go in and out of the page every frame)
  decoMeasure = { el, pseudo, box: r ? { dx: r.left - host.left, dy: r.top - host.top, w: r.width, h: r.height } : null, at: Date.now() };
  return r;
}

function decorationRect(el: Element, pseudo: Pseudo): DOMRect | null {
  const cs = getComputedStyle(el, pseudo);
  if (cs.display === 'none' || cs.visibility === 'hidden' || !cs.content || cs.content === 'none') return null;
  const w = parseFloat(cs.width);
  const h = parseFloat(cs.height);
  if (cs.position !== 'fixed' && cs.position !== 'absolute') return flowRect(el, pseudo, cs, w, h);
  if (!(w > 0 && h > 0)) return null;
  // its containing block: the nearest element around it (itself included) that is positioned (absolute), or that
  // has a transform, filter or containment (both); else the window (fixed) or the page's first box (absolute)
  let cb: Element | null = null;
  for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
    const ns = getComputedStyle(n);
    const traps = (ns.transform && ns.transform !== 'none') || (ns.filter && ns.filter !== 'none') || (ns.perspective && ns.perspective !== 'none') || /paint|layout|strict|content/.test(ns.contain || '');
    if (traps || (cs.position === 'absolute' && ns.position !== 'static')) {
      cb = n;
      break;
    }
  }
  let box: { left: number; top: number; right: number; bottom: number };
  if (cb) {
    const r = cb.getBoundingClientRect();
    const hs = getComputedStyle(cb);
    // measured from inside the border
    box = { left: r.left + (parseFloat(hs.borderLeftWidth) || 0), top: r.top + (parseFloat(hs.borderTopWidth) || 0), right: r.right - (parseFloat(hs.borderRightWidth) || 0), bottom: r.bottom - (parseFloat(hs.borderBottomWidth) || 0) };
  } else if (cs.position === 'fixed') box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  else box = { left: -scrollX, top: -scrollY, right: innerWidth - scrollX, bottom: innerHeight - scrollY };
  const n = (v: string) => (v === 'auto' || v === '' ? null : parseFloat(v));
  const l = n(cs.left);
  const t = n(cs.top);
  const rt = n(cs.right);
  const b = n(cs.bottom);
  const x = l !== null ? box.left + l : rt !== null ? box.right - rt - w : box.left;
  const y = t !== null ? box.top + t : b !== null ? box.bottom - b - h : box.top;
  return new DOMRect(x, y, w, h);
}

/**
 * The design decoration drawn at a point, on the element there or one it is inside (the innermost first), or null.
 * Decorations are not elements, so a click lands on what is under them; this finds them again.
 */
function decorationAt(x: number, y: number, from: Element | null): Sel | null {
  let n = from ?? document.elementFromPoint(x, y);
  // up to the page itself (html): a design may draw on it too
  for (let i = 0; n && i < 30; n = n.parentElement, i++) {
    if (!isEditable(n)) continue;
    for (const p of decorationsOf(n)) {
      const r = decorationRect(n, p);
      if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      // a tint or texture over the whole element (or the whole window) would take every click there: the tree has it
      const host = n.getBoundingClientRect();
      const area = Math.max(1, Math.min(host.width * host.height, innerWidth * innerHeight));
      // (a picture is meant when pointed at, however big: an image Claude put in a decoration)
      if ((r.width * r.height) / area >= 0.85 && !decorationPicture(n, p)) continue;
      return { el: n, pseudo: p };
    }
  }
  return null;
}
/** Does the decoration show a picture (an image file or painted art), not only a colour, tint or gradient? */
function decorationPicture(el: Element, pseudo: Pseudo): boolean {
  const cs = getComputedStyle(el, pseudo);
  return /url\(/.test(cs.backgroundImage) || /url\(/.test(cs.content) || /url\(/.test(cs.maskImage || '');
}
/** Is the decoration what a click there means? Yes over nothing else, or over the element drawing it (or one around it). */
const decorationWins = (d: Sel | null, hit: Element | undefined): d is Sel => !!d && (!hit || hit === d.el || hit.contains(d.el) || (d.el.contains(hit) && !hasOwnText(hit) && decorationOnTop(d, hit)));
/**
 * Is a decoration painted over this element inside the one drawing it? A placed ::before/::after with no negative
 * z-index paints over the element's ordinary contents; contents placed themselves with a higher z-index paint over it.
 */
function decorationOnTop(d: Sel, hit: Element): boolean {
  const z = getComputedStyle(d.el, d.pseudo).zIndex;
  const dz = z === 'auto' ? 0 : parseInt(z, 10) || 0;
  if (dz < 0) return false;
  for (let n: Element | null = hit; n && n !== d.el; n = n.parentElement) {
    const ns = getComputedStyle(n);
    if (ns.position === 'static') continue;
    const nz = ns.zIndex === 'auto' ? 0 : parseInt(ns.zIndex, 10) || 0;
    // placed too: a higher layer wins; on the same layer, the later one (::after comes after the contents) wins
    if (nz > dz || (nz === dz && d.pseudo === '::before')) return false;
  }
  return true;
}

/** The control an element is the hover overlay of (null: it is not one). */

function overlayOwner(el: Element): Element | null {
  // the control itself (a button), else the outermost box it covers (a hand cursor is inherited by its insides)
  let outermost: Element | null = null;
  let n = el.parentElement;
  for (let i = 0; n && n !== document.body && i < 5; n = n.parentElement, i++) {
    // a wrapper holding the button and, beside it, the layer (YouTube's icon buttons): the button is meant
    if (wrapsControl(n)) for (const c of n.children) if (isControl(c) && findOverlay(c)?.el === el) return c;
    if (!isPointable(n)) continue;
    const o = findOverlay(n);
    if (!o || o.pseudo || o.el !== el) continue;
    if (isControl(n)) return n;
    outermost = n;
  }
  return outermost;
}

/** Could it be a hover layer (drawn over a control, holding nothing of its own)? A quick look before the slow one. */
const layerLike = (el: Element): boolean => {
  if (el instanceof SVGElement || el.children.length > 2 || (el.textContent ?? '').trim() || el.querySelector('img,svg,video,canvas,picture,input')) return false;
  const p = getComputedStyle(el).position;
  return p === 'absolute' || p === 'fixed';
};
/**
 * A control's hover layers (the overlay it shows when pointed at, and the layers beside it in the same holder, like
 * YouTube's outline layer next to its fill): the control they belong to. They are edited through the control's Hover
 * overlay, so the tree does not list them and selecting one selects the control.
 */
function layerOwner(el: Element): Element | null {
  if (!layerLike(el)) return null;
  const own = overlayOwner(el);
  if (own) return own;
  const p = el.parentElement;
  if (!p) return null;
  for (const sib of p.children) {
    if (sib === el || !layerLike(sib)) continue;
    const o = overlayOwner(sib);
    if (o) return o;
  }
  return null;
}

// ------------------------------------------------------------------------------------------- hover hint

/**
 * While the pointer moves over the page, what a click there would select gets a dashed outline and its name, always:
 * the frontmost thing under the pointer, or (back on the spot just clicked) what the selection sits in, its card or row.
 */
let hintRaf = 0;
/** Show what a click would select while the pointer moves: a dashed outline (its name label is off: it covered the page). */
const HOVER_HINTS = true;
/** What the pointer was over (its event path is only readable while the event runs) and whether a button was down. */
let hintAt: { path: EventTarget[]; x: number; y: number; pressed: boolean; ours: boolean } | null = null;
function hideHint(): void {
  ui?.hint(null);
}
function onPointerMove(e: PointerEvent): void {
  if (picking && !isOurs(e)) ui?.pagePointer(e); // the move cursor over the selection while Move is open
  hintAt = { path: e.composedPath(), x: e.clientX, y: e.clientY, pressed: e.buttons !== 0, ours: isOurs(e) };
  if (!hintAt.ours) noteHovered(hintAt.path);
  if (HOVER_HINTS && !hintRaf) hintRaf = requestAnimationFrame(showHint);
}
function showHint(): void {
  hintRaf = 0;
  const at = hintAt;
  if (!ui || !at) return;
  if (at.pressed || at.ours || !picking) return ui.hint(null);
  const pick = hoverPick(at.path, at.x, at.y);
  if (!pick || (sel && same(sel, pick))) return ui.hint(null);
  if (pick.pseudo) {
    const r = decorationRect(pick.el, pick.pseudo);
    return ui.hint(pick.el, '', r ? { rect: r, label: `Decoration · ${pick.pseudo === '::before' ? 'before' : 'after'} ${labelOf(pick.el).label}` } : undefined);
  }
  ui.hint(pick.el);
}

/**
 * What a click at a point selects, and what the dashed outline shows while the pointer is there (the same choice):
 * the frontmost element the pointer is on (in Visual elements, the nearest visual one), a decoration drawn over it,
 * or the control whose hover layer it is. Null: nothing but the page.
 */
function hoverPick(path: EventTarget[], x: number, y: number): Sel | null {
  const hit = path.find((n): n is Element => n instanceof Element && n.getRootNode() === document && n !== document.documentElement && isEditable(n) && (!visualMode || isVisual(n)));
  const deco = decorationAt(x, y, hit ?? (path.find((n): n is Element => n instanceof Element && n.getRootNode() === document) ?? null));
  if (decorationWins(deco, hit)) return deco;
  if (!hit) return null;
  const target = overlayOwner(hit) ?? hit;
  return target === document.body ? null : { el: target };
}

/** What an element sits in, as the current view lists it (null: only the page). */
/**
 * The Claude box: what is around the selection, for the model (each element with a ref it can change, its size,
 * words and look), and the edit base behind each ref. "similar" (every element like it) and "page" are always there
 * to change; the rest only when asked for. `ids`: elements changed earlier in the conversation (tree ids), shown as
 * they look now, also with nothing selected.
 */
/** For Claude: an element added with Web Whimsy (not the site's own) says so; it can be removed. */
const addedNote = (el: Element): string => (el.hasAttribute(ADD_ATTR) ? ' (added with Web Whimsy)' : '');

function aiContext(want: AiContextKind[], ids: string[] = []): { text: string; refs: Record<string, EditBase> } {
  const refs: Record<string, EditBase> = { page: baseFor({ el: document.body }) };
  const lines: string[] = [];
  const LOOK = ['background-color', 'background-image', 'color', 'font-family', 'font-size', 'font-weight', 'border', 'border-radius', 'padding', 'margin', 'box-shadow', 'display', 'gap', 'opacity'];
  const quiet = /^(none|normal|auto|0px|rgba\(0, 0, 0, 0\)|0px none.*|medium none.*)$/;
  const describeEl = (n: Element, ref: string): string => {
    const cs = getComputedStyle(n);
    const r = n.getBoundingClientRect();
    const look = LOOK.map((p) => [p, cs.getPropertyValue(p)] as const).filter(([, v]) => v && !quiet.test(v)).map(([p, v]) => `${p}: ${v.slice(0, 80)}`).join('; ');
    const words = (n.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `[${ref}] ${labelOf(n).label} <${n.tagName.toLowerCase()}>${addedNote(n)} ${Math.round(r.width)}x${Math.round(r.height)}${words ? ` "${words}"` : ''}: ${look.slice(0, 500)}`;
  };
  const kidsOf = (p: Element) => (visualMode ? visualChildren(p, isEditable) : [...p.children].filter(isEditable)).filter((k) => k.getClientRects().length > 0);
  /**
   * Elements with a ref each; neighbours at the same depth that look the same (tag, height, look) share one line, so
   * a row of 20 matching buttons stays short and the one that differs stands out.
   */
  function addAll(list: { n: Element; depth: number }[]): void {
    let run: { key: string; depth: number; items: string[]; tail: string } | null = null;
    const flush = () => {
      if (run) lines.push(`${'  '.repeat(run.depth)}${run.items.join(', ')}${run.tail}`);
      run = null;
    };
    for (const { n, depth } of list) {
      const b = baseFor({ el: n });
      if (!b.target?.selectors?.length) continue; // cannot be found again after a reload: not offered
      const ref = 'e' + idOf(n);
      refs[ref] = b;
      const cs = getComputedStyle(n);
      const r = n.getBoundingClientRect();
      const look = LOOK.map((p) => [p, cs.getPropertyValue(p)] as const).filter(([, v]) => v && !quiet.test(v)).map(([p, v]) => `${p}: ${v.slice(0, 80)}`).join('; ').slice(0, 500);
      const words = (n.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const item = `[${ref}] ${labelOf(n).label} ${Math.round(r.width)}x${Math.round(r.height)}${words ? ` "${words}"` : ''}`;
      const tail = ` <${n.tagName.toLowerCase()}>${addedNote(n)}: ${look}`;
      const key = `${depth}|${Math.round(r.height)}|${tail}`;
      if (run && run.key === key) run.items.push(item);
      else {
        flush();
        run = { key, depth, items: [item], tail };
      }
    }
    flush();
  }
  const earlier = ids.map((id) => fromId(id)).filter((x): x is Sel => !!x && !x.pseudo);
  if (earlier.length) {
    lines.push('What you changed earlier in this conversation, as it looks now:');
    addAll(earlier.map((x) => ({ n: x.el, depth: 0 })));
  }
  if (!sel) return { text: clip(lines), refs };
  const el = sel.el;
  const sim = sel.pseudo ? null : similarOf(el);
  if (sim && sim.count > 1) {
    const existing = edits.find((e) => e.target.all === sim.selector && !e.target.pseudo);
    refs.similar = { editId: existing?.id, target: existing?.target ?? { selectors: [], tag: el.tagName.toLowerCase(), all: sim.selector }, label: `${labelOf(el).label} (all like this)`.slice(0, 80), origin: originOf(el) };
  }
  if (want.includes('parents')) {
    // the page's real surroundings (Smart view skips plain wrappers; for a description they are what "around it" means)
    const around: Element[] = [];
    for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement && around.length < 4; n = n.parentElement) if (isEditable(n)) around.push(n);
    lines.push(around.length ? 'What it sits in, nearest first:' : 'It sits right on the page.');
    addAll(around.map((n) => ({ n, depth: 0 })));
  }
  if (want.includes('children')) {
    // what is inside, a few levels down (rows, and the buttons in them), up to 80
    const inside: { n: Element; depth: number }[] = [];
    let more = false;
    const walk = (p: Element, depth: number) => {
      for (const k of kidsOf(p)) {
        if (inside.length >= INSIDE_MAX) return void (more = true);
        inside.push({ n: k, depth });
        if (depth < 3) walk(k, depth + 1);
      }
    };
    walk(el, 0);
    lines.push(inside.length ? 'What is inside it (nested by depth; alike neighbours on one line):' : 'Nothing is inside it.');
    addAll(inside);
    if (more) lines.push(`  … more inside than the ${INSIDE_MAX} shown (to change all like one, select that one with "All like this").`);
  }
  if (want.includes('siblings')) {
    const p = el.parentElement;
    const sibs = p ? [...p.children].filter((n) => isEditable(n) && n !== el && n.getClientRects().length > 0).slice(0, 40) : [];
    lines.push(sibs.length ? 'Next to it (in the same place):' : 'Nothing is next to it.');
    addAll(sibs.map((n) => ({ n, depth: 0 })));
  }
  if (want.includes('similar')) {
    if (refs.similar && sim) {
      lines.push(`There are ${sim.count} elements like it (${sim.selector}). Target "similar" changes all of them at once, also ones that load later. Two of them:`);
      try {
        for (const n of [...document.querySelectorAll(sim.selector)].filter((n) => n !== el).slice(0, 2)) lines.push('  ' + describeEl(n, 'similar'));
      } catch {
        /* not a selector this page takes */
      }
    } else lines.push('Nothing else on the page is like it.');
  }
  if (want.includes('page')) {
    const html = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const paints = (c: CSSStyleDeclaration) => c.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor);
    const bg = paints(body) ? body : html;
    const colour = paints(bg) ? bg.backgroundColor : 'white (the browser default; nothing sets one)';
    lines.push(`[page] The page itself: background ${colour}${bg.backgroundImage !== 'none' ? ' with a picture' : ''}; text ${body.color}; font ${body.fontFamily.slice(0, 80)}. Target "page" changes it (its background fills the whole window).`);
  }
  return { text: clip(lines), refs };
}

// ------------------------------------------------------------------------------------------- the Claude box's lookups

/**
 * What Claude asks to see while it works (docs/spec-claude-box.md): the selection's outline, a closer look at parts of
 * it (their attributes, styles in every state, the site's own rules for them), what is around it, and screenshots.
 * Selectors are the ones Claude writes rules with: `&` is the selection, the rest is inside it.
 */
async function lookup(name: string, input: Record<string, unknown>): Promise<{ text: string; refs?: Record<string, EditBase>; shot?: ShotArea }> {
  const selector = typeof input.selector === 'string' ? input.selector.trim() : '';
  if (name === 'around') {
    const kinds = (Array.isArray(input.kinds) ? input.kinds : []).filter((k): k is AiContextKind => ['parents', 'siblings', 'similar', 'page'].includes(String(k)));
    return aiContext(kinds.length ? kinds : ['parents', 'siblings']);
  }
  if (name === 'design') return { text: designText(input) };
  if (name === 'interact' && input.action === 'leave') return { text: interactLeave() };
  if (name === 'interactDone') return { text: interactLeave(true) };
  // nothing named and nothing selected (the chat): the view
  if (name === 'screenshot' && (input.view === true || (!sel && !selector && !input.ref && typeof input.id !== 'string'))) return shotPrep(document.documentElement, 'view');
  // what it is about: a part named by ref (the panel turned it into its id), a selector, or the selection
  let found: Element[] | string;
  const what = typeof input.ref === 'string' && input.ref ? input.ref : selector || '&';
  if (typeof input.id === 'string') {
    const el = fromId(input.id)?.el;
    found = el?.isConnected ? [el] : `${what} is not on the page now.`;
  } else if (!sel && (!selector || selector.includes('&'))) found = 'Nothing is selected: name a part with a selector or a ref.';
  else found = matchIn(selector);
  if (typeof found === 'string') return { text: found };
  if (!found.length) return { text: `Nothing matches "${what}" right now.` };
  if (name === 'outline') return { text: found.slice(0, 3).map((el) => outlineOf(el, what === '&' ? 14_000 : 9000)).join('\n\n') };
  if (name === 'inspect') return { text: inspectAll(found) };
  if (name === 'screenshot') return shotPrep(found[0], what);
  if (name === 'interact') return { text: await interact(String(input.action), found[0], what, typeof input.text === 'string' ? input.text : '') };
  return { text: `There is no lookup called ${name}.` };
}

/** What Claude is trying on the page right now (shown to the person: a dashed outline and a label). */
let tryingMark: HTMLElement | null = null;
let tryingFor: Element | null = null;
function showTrying(el: Element | null, label: string): void {
  tryingMark?.remove();
  tryingMark = null;
  tryingFor = el;
  if (!el) return;
  const r = el.getBoundingClientRect();
  const m = document.createElement('div');
  m.setAttribute('data-ww-part', 'trying');
  m.style.cssText = `position:fixed;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:2px dashed ${WW_COLOR};border-radius:8px;pointer-events:none;z-index:2147483646;box-sizing:border-box;`;
  const tag = document.createElement('div');
  tag.textContent = label;
  tag.style.cssText = `position:absolute;left:-2px;bottom:100%;margin-bottom:4px;padding:2px 8px;border-radius:999px;background:${WW_COLOR};color:#fff;font:600 12px/1.6 system-ui,sans-serif;white-space:nowrap;`;
  m.append(tag);
  document.documentElement.append(m);
  tryingMark = m;
}

/**
 * Claude tries the page like a person (docs/spec-claude-agent.md): points at something, focuses it, or scrolls it into
 * view. The page shows the look it has then (its own hover and focus styles, and Web Whimsy's), and the person sees
 * what Claude is trying. It all goes back when Claude leaves, or when the request ends.
 */
async function interact(action: string, el: Element, what: string, text = ''): Promise<string> {
  if (action === 'click') return tryClick(el, what);
  if (action === 'type') return tryType(el, what, text);
  if (action === 'scroll') {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    await new Promise((res) => setTimeout(res, 300));
    return `Scrolled ${what} into view.`;
  }
  clearFakeHover();
  clearFakeFocus();
  for (const n of document.querySelectorAll(`[${STATE_ATTR}][data-ww-tried]`)) {
    n.removeAttribute(STATE_ATTR);
    n.removeAttribute('data-ww-tried');
  }
  if (action !== 'hover' && action !== 'focus') return `There is no action "${action}".`;
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (action === 'hover') pointAt(el);
  else focusAt(el);
  // Web Whimsy's own hover / focus looks for it (the editor's state mark)
  if (!el.hasAttribute(STATE_ATTR)) {
    el.setAttribute(STATE_ATTR, action);
    el.setAttribute('data-ww-tried', '');
  }
  showTrying(el, action === 'hover' ? '✦ Web Whimsy is pointing here' : '✦ Web Whimsy focused this');
  await afterPaint(120);
  return `${action === 'hover' ? 'Pointing at' : 'Focused'} ${what} (${compoundOf(el, false)}). Take a screenshot to see its look now; "leave" ends it.`;
}

/** Fields Claude typed into, and what they held before (put back when it is done). */
const typedInto = new Map<HTMLInputElement | HTMLTextAreaElement, string>();
/**
 * What Claude clicked, and how it was before: put back when it is done (an expandable part closed again, the tab that
 * was selected selected again, a menu it opened closed).
 */
const clickedOn: { control: Element; expanded: string | null; details: HTMLDetailsElement | null; wasOpen: boolean; tab: Element | null }[] = [];
/** A click as a person makes it (pointer and mouse, down and up, then the click). */
function fakeClick(el: Element): void {
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerId: 1, isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mousedown', at));
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerId: 1, isPrimary: true }));
  el.dispatchEvent(new MouseEvent('mouseup', at));
  el.dispatchEvent(new MouseEvent('click', at));
}
/** Words on a control that does something that cannot be taken back (never clicked while testing a design). */
const RISKY = /\b(buy|pay|purchase|order|checkout|check out|delete|remove|send|post|publish|submit|subscribe|unsubscribe|sign ?out|log ?out|sign ?in|log ?in|confirm|donate|transfer|upload|share|report|block)\b/i;
/** A field holding something private: never typed into. */
const privateField = (el: Element): boolean => {
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  const auto = (el.getAttribute('autocomplete') ?? '').toLowerCase();
  return ['password', 'email', 'tel', 'file', 'hidden'].includes(type) || /cc-|email|tel|address|postal|name|bday|one-time|password/.test(auto);
};
/** Sets a field's value as the browser would (frameworks like React watch the native setter), then tells the page. */
function setFieldValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: value, inputType: 'insertText' }));
}

/**
 * What may be clicked while testing: only things that open or show something (a menu, a dropdown, a tab, an expandable
 * part), never anything else, whatever its label says (an icon-only delete button has no words to warn by).
 */
const REVEALS = 'summary,select,[aria-haspopup]:not([aria-haspopup="false"]),[aria-expanded],[role="tab"],[role="combobox"]';
/** The fields that may be typed into: plain one-line text and text areas (a rich editor's markup could not be put back). */
const TYPEABLE = 'input:not([type]),input[type="text"],input[type="search"],input[type="url"],textarea';
/** Bumped by every cleanup: a typing still going on stops (Stop, or Claude left). */
let tryGen = 0;

/**
 * Claude clicks something to see what it shows (a menu, a tab, a dropdown). Only such controls: never a link, a
 * form's submit, or anything that does something else (buying, sending, deleting, signing in or out).
 */
async function tryClick(el: Element, what: string): Promise<string> {
  const control = el.closest(REVEALS);
  if (!control) return `Not clicked: ${what} does not open or show anything (only menus, dropdowns, tabs and expandable parts are clicked while testing).`;
  const label = `${control.getAttribute('aria-label') ?? ''} ${control.getAttribute('title') ?? ''} ${(control.textContent ?? '').slice(0, 80)} ${(control as HTMLInputElement).value ?? ''}`;
  const link = control.closest('a[href]') ?? control.querySelector('a[href]');
  if (link && !(link.getAttribute('href') ?? '').startsWith('#')) return `Not clicked: ${what} is a link, and Web Whimsy does not follow links while testing.`;
  const submits = control.matches('input[type="submit"],input[type="image"],button[type="submit"]') || (control.matches('button:not([type])') && !!control.closest('form'));
  if (submits) return `Not clicked: ${what} submits a form, which Web Whimsy never does while testing.`;
  const risky = RISKY.exec(label);
  if (risky) return `Not clicked: ${what} looks like it does something that cannot be taken back (${risky[0]}).`;
  const may = await mayAct();
  if (may !== true) return may;
  showActing(() => void interactLeave());
  control.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  showTrying(control, '✦ Web Whimsy clicked this');
  // how it is now, to put back after: open or closed, and which tab of its row is selected
  const details = control.matches('summary') ? (control.parentElement instanceof HTMLDetailsElement ? control.parentElement : null) : null;
  const tab = control.matches('[role="tab"]') ? (control.closest('[role="tablist"]')?.querySelector('[role="tab"][aria-selected="true"]') ?? null) : null;
  clickedOn.push({ control, expanded: control.getAttribute('aria-expanded'), details, wasOpen: !!details?.open, tab: tab === control ? null : tab });
  // a form it sits in is never sent, whatever the page does with the click
  const stopSubmit = (e: Event) => e.preventDefault();
  window.addEventListener('submit', stopSubmit, true);
  try {
    fakeClick(control);
    await new Promise((res) => setTimeout(res, 350));
  } finally {
    window.removeEventListener('submit', stopSubmit, true);
  }
  return `Clicked ${what}. Take a screenshot to see what it shows; "leave" closes it and puts the page back.`;
}

/** Claude types into a plain text field (a search box, so its suggestions show). Never Enter, never a private field; put back after. */
async function tryType(el: Element, what: string, text: string): Promise<string> {
  const field = (el.matches(TYPEABLE) ? el : el.querySelector(TYPEABLE)) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!field) return `Not typed: ${what} is not a plain text field (only text and search boxes are typed into while testing).`;
  if (privateField(field)) return `Not typed: ${what} is for private details, which Web Whimsy never fills in.`;
  const words = text.replace(/[\r\n]+/g, ' ').slice(0, 80);
  if (!words) return 'Not typed: give the text to type.';
  const may = await mayAct();
  if (may !== true) return may;
  showActing(() => void interactLeave());
  field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  showTrying(field, '✦ Web Whimsy is typing here');
  field.focus({ preventScroll: true });
  if (!typedInto.has(field)) typedInto.set(field, field.value);
  const gen = tryGen;
  let now = field.value;
  // one key at a time, as a person types (suggestions follow each key); a cleanup meanwhile (Stop) ends it at once
  for (const ch of words) {
    if (gen !== tryGen || !field.isConnected) return 'Stopped: the typing was taken back.';
    const key = { key: ch, bubbles: true, cancelable: true, composed: true };
    field.dispatchEvent(new KeyboardEvent('keydown', key));
    now += ch;
    setFieldValue(field, now);
    field.dispatchEvent(new KeyboardEvent('keyup', key));
    await new Promise((res) => setTimeout(res, 25));
  }
  await new Promise((res) => setTimeout(res, 500)); // suggestions load
  if (gen !== tryGen) return 'Stopped: the typing was taken back.';
  return `Typed "${words}" into ${what} (not sent). Take a screenshot to see what shows; "leave" clears it and puts the page back.`;
}

/** What Claude typed is taken out again, and a menu it opened is closed (Escape, then away from it). */
function undoTried(): void {
  tryGen++; // a typing still going on stops before it writes again
  for (const [field, was] of typedInto) {
    if (!field.isConnected) continue;
    setFieldValue(field, was);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    field.blur();
  }
  typedInto.clear();
  // the clicks taken back, the last first
  const stopSubmit = (e: Event) => e.preventDefault();
  window.addEventListener('submit', stopSubmit, true);
  try {
    for (const c of clickedOn.splice(0).reverse()) {
      if (!c.control.isConnected) continue;
      if (c.details) {
        if (c.details.open !== c.wasOpen) c.details.open = c.wasOpen;
      } else if (c.tab) {
        if (c.tab.isConnected && c.tab.getAttribute('aria-selected') !== 'true') fakeClick(c.tab);
      } else if (c.expanded !== null || c.control.hasAttribute('aria-expanded')) {
        // (also one that only says it is expanded since the click: what it opened is closed the same way)
        const now = c.control.getAttribute('aria-expanded');
        if (now === c.expanded) {
          // as it was: nothing to put back
        } else if (now === 'true') {
          // it opened something: Escape closes most menus; one still open is clicked shut
          c.control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
          if (c.control.getAttribute('aria-expanded') === 'true') fakeClick(c.control);
        } else if (c.expanded === 'true') fakeClick(c.control); // it closed something that was open: opened again
      } else if (c.control.matches('[aria-haspopup]')) c.control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      if (c.control instanceof HTMLElement) c.control.blur();
    }
  } finally {
    window.removeEventListener('submit', stopSubmit, true);
  }
}

/**
 * Claude stops trying: the page's own state comes back. requestDone: the request itself ended (not just Claude
 * leaving its test), so what was allowed or stopped for it is forgotten too.
 */
function interactLeave(requestDone = false): string {
  undoTried();
  endActing(requestDone);
  if (tryingFor) {
    clearFakeHover(!port); // outside Edit Mode (the chat) nothing else uses the copy of the hover rules
    clearFakeFocus();
  }
  for (const n of document.querySelectorAll('[data-ww-tried]')) {
    n.removeAttribute(STATE_ATTR);
    n.removeAttribute('data-ww-tried');
  }
  showTrying(null, '');
  // the selection's own Hover / Focus looks, as the panel had them
  if (sel && (fakeHoverOn || fakeFocusOn)) setLooks(fakeHoverOn, fakeFocusOn);
  return 'Left it: the page is as it was.';
}

/**
 * The Web Whimsy design on this page, for Claude: its layers (each applied design, and the editor's element edits)
 * and their CSS, searched or read in parts.
 */
function designText(input: Record<string, unknown>): string {
  const layers = [...document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb]')].map((st) => ({ id: st.getAttribute('data-whimsyweb') ?? '', rank: Number(st.getAttribute('data-ww-rank') ?? 0), css: st.textContent ?? '' }));
  const mine = edits.filter((e) => Object.keys(e.css).length || e.rules?.length || e.hover || e.focus || e.insert || e.move || e.behavior);
  const part = input.part === 'css' || input.part === 'edits' ? input.part : 'layers';
  const search = typeof input.search === 'string' ? input.search.trim().toLowerCase() : '';
  const from = Math.max(0, Number(input.from) || 0);
  const SIZE = 12_000;
  const head = [
    layers.length ? `Designs applied: ${layers.map((l) => `${l.id} (${l.rank ? 'this page' : 'whole site'}, ${Math.round(l.css.length / 100) / 10}k characters of CSS)`).join('; ')}.` : 'No design is applied here.',
    `Element edits (the editor's, and yours from this box): ${mine.length}.`,
  ].join('\n');
  const editsCss = mine
    .map((e) => {
      const m = `[${EDIT_ATTR}~="${e.id}"]${e.target.pseudo ?? ''}`;
      return [
        `/* ${e.label}${e.by === 'claude' ? ', by Claude' : ''}${e.insert ? ', added' : ''} */`,
        Object.keys(e.css).length ? `${m} { ${Object.entries(e.css).map(([k, v]) => `${k}: ${v}`).join('; ')} }` : '',
        e.hover ? `${m}:hover { ${Object.entries(e.hover).map(([k, v]) => `${k}: ${v}`).join('; ')} }` : '',
        e.focus ? `${m}:focus-visible { ${Object.entries(e.focus).map(([k, v]) => `${k}: ${v}`).join('; ')} }` : '',
        ...(e.rules ?? []).map((r) => `${r.selector.split('&').join(m)} { ${Object.entries(r.css).map(([k, v]) => `${k}: ${v}`).join('; ')} }`),
        ...(e.keyframes ?? []).map((k) => `@keyframes ${k.name} { … }`),
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
  if (part === 'layers' && !search) return `${head}\nRead their CSS with part "css" (the designs) or "edits" (element edits), or search.`;
  const text = part === 'edits' ? editsCss : layers.map((l) => `/* design ${l.id} */\n${l.css}`).join('\n\n') + (part === 'layers' ? `\n${editsCss}` : '');
  if (search) {
    const hits = text.split(/(?<=\})\s*/).filter((r) => r.toLowerCase().includes(search));
    const shown = hits.join('\n').slice(0, SIZE);
    return `${head}\n${hits.length} rules contain "${search}":\n${shown}${shown.length < hits.join('\n').length ? '\n… more: search more narrowly' : ''}`;
  }
  const chunk = text.slice(from, from + SIZE);
  return `${head}\n${part === 'edits' ? 'Element edits' : 'Design CSS'} ${from}-${from + chunk.length} of ${text.length} characters:\n${chunk}${from + chunk.length < text.length ? `\n… more: from ${from + chunk.length}` : ''}`;
}

/** Where a screenshot is on screen (CSS pixels), the screen's pixel ratio, and whether it has text or small parts. */
export interface ShotArea {
  x: number;
  y: number;
  w: number;
  h: number;
  dpr: number;
  fine: boolean;
}

/** The selected elements: the main one, the others picked with it, or every one of "All like this". */
function selectedEls(): Element[] {
  if (!sel) return [];
  if (group) return groupNow().filter((el) => !leftOut.some((x) => x.el === el)).slice(0, MAX_SELECTED);
  return [sel.el, ...extra.filter((x) => !x.pseudo).map((x) => x.el)];
}

/** States and pseudo-elements taken off a selector, so it finds the elements they are about. */
const unstate = (s: string): string =>
  s
    .replace(/::?(before|after|placeholder|marker|first-line|first-letter|selection)\b/g, '')
    .replace(/:(hover|focus-visible|focus-within|focus|active|visited)\b/g, '');

/**
 * The elements a selector Claude wrote finds, inside the selection (`&`): every selected element is a root. A message
 * instead when it cannot be read or would reach outside the selection.
 */
function matchIn(raw: string): Element[] | string {
  const roots = selectedEls();
  if (!raw.trim() || raw.trim() === '&') return roots;
  // a selector without & is anywhere on the page
  if (!raw.includes('&')) {
    try {
      return [...document.querySelectorAll(unstate(raw).trim() || '*')].filter(isEditable).slice(0, 300);
    } catch {
      return `"${raw.slice(0, 80)}" is not a selector this page takes.`;
    }
  }
  const scoped = scopedSelector(raw);
  if (!scoped) return `"${raw.slice(0, 80)}" cannot be used: write it with & for the selection, reaching only it and what is inside it.`;
  const out = new Set<Element>();
  try {
    for (const part of topLevelParts(scoped)) {
      const [before, after0] = part.split('&');
      const after = unstate(after0).trimEnd();
      const head = /^[\s>]/.test(after) || !after ? '' : after.split(/(?=[\s>])/)[0];
      const rest = after.slice(head.length);
      for (const root of roots) {
        if (before.trim()) {
          // what comes before & only narrows when (.dark &): the root must sit there
          const ctx = unstate(before).trim();
          if (ctx && !root.matches(/[\s>+~]$/.test(before) ? `${ctx} *` : ctx)) continue;
        }
        if (head && !root.matches(`:scope${head}`)) continue;
        if (!rest.trim()) out.add(root);
        else for (const el of root.querySelectorAll(`:scope${head}${rest}`)) if (isEditable(el)) out.add(el);
        if (out.size >= 300) break;
      }
    }
  } catch {
    return `"${raw.slice(0, 80)}" is not a selector this page takes.`;
  }
  return [...out];
}

/** An element as a short selector: tag, id, a few classes and the attributes that mark a state or a role. */
const STATE_ATTRS = ['role', 'aria-selected', 'aria-pressed', 'aria-current', 'aria-checked', 'aria-expanded', 'aria-disabled', 'selected', 'checked', 'disabled', 'active', 'type'];
const STATE_CLASS = /(^|[-_])(selected|active|current|checked|open|on|pressed|focus|hover|disabled)$/i;
function compoundOf(el: Element, withState = true): string {
  const tag = el.tagName.toLowerCase();
  // (names as a design should write them: a build's hashes are left out, sturdy.ts)
  const id = lastingId(el);
  const classes = lastingClasses(el, 4);
  const states = withState
    ? STATE_ATTRS.filter((a) => el.hasAttribute(a))
        .map((a) => {
          const v = el.getAttribute(a) ?? '';
          return v ? `[${a}="${v.slice(0, 30).replace(/"/g, "'")}"]` : `[${a}]`;
        })
        .join('')
    : '';
  return `${tag}${id}${classes}${states}`;
}

/** An element's own words (its text nodes), or all its words when it is a leaf. */
function wordsOf(el: Element, max = 40): string {
  const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join(' ').replace(/\s+/g, ' ').trim();
  const text = own || (el.children.length ? '' : (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

const QUIET = /^(none|normal|auto|0px|rgba\(0, 0, 0, 0\)|transparent|0px none.*|medium none.*|static|visible|baseline|0|1|start|stretch|ease 0s.*|all 0s ease 0s|0s)$/;
/** A little of an element's look, for the outline. */
function lookOf(el: Element): string {
  const cs = getComputedStyle(el);
  return (['background-color', 'background-image', 'color', 'border-radius', 'border'] as const)
    .map((p) => [p, cs.getPropertyValue(p)] as const)
    .filter(([, v]) => v && !QUIET.test(v))
    .map(([p, v]) => `${p.replace('background-', 'bg-')}: ${v.length > 60 ? `${v.slice(0, 60)}…` : v}`)
    .join('; ');
}

/** The children an outline shows: the page's own elements that take room (hidden ones are counted). */
function shownKids(el: Element): { kids: Element[]; hidden: number } {
  const all = [...el.children].filter(isEditable);
  const kids = all.filter((k) => k.getClientRects().length > 0);
  return { kids, hidden: all.length - kids.length };
}

/** What makes siblings alike: the tag and the classes that are not a state (one selected chip stays one of the chips). */
const kinOf = (el: Element) => `${el.tagName}|${[...el.classList].filter((c) => !STATE_CLASS.test(c)).sort().join('.')}`;

/**
 * The outline of an element and what is inside it, as a tree. Breadth first, so every child is in before any
 * grandchild: a row of 21 chips all show, however deep each chip is. Alike siblings share one line (their words, and
 * which one differs: the selected one), and only the first one's insides are shown.
 */
function outlineOf(root: Element, budget: number): string {
  type Node = { el: Element; depth: number; line: string; kids: Node[] };
  const top: Node = { el: root, depth: 0, line: '', kids: [] };
  const r0 = root.getBoundingClientRect();
  const others = group && root === sel?.el ? selectedEls().length - 1 : 0;
  top.line = `& = ${compoundOf(root)} ${Math.round(r0.width)}x${Math.round(r0.height)}${wordsOf(root) ? ` "${wordsOf(root)}"` : ''}${lookOf(root) ? ` · ${lookOf(root)}` : ''}${others ? ` (the selection: this and ${others} more like it; & is each of them)` : ' (the selection)'}`;
  let used = top.line.length;
  let cut = false;
  const queue: Node[] = [top];
  for (let i = 0; i < queue.length && !cut; i++) {
    const node = queue[i];
    const { kids, hidden } = shownKids(node.el);
    // runs of alike siblings
    const runs: Element[][] = [];
    for (const k of kids) {
      const last = runs[runs.length - 1];
      if (last && kinOf(last[0]) === kinOf(k)) last.push(k);
      else runs.push([k]);
    }
    for (const run of runs) {
      const el = run[0];
      const r = el.getBoundingClientRect();
      let line: string;
      if (run.length >= 3) {
        const words = run.map((x) => wordsOf(x, 24)).filter(Boolean);
        const differs = run
          .map((x) => [x, compoundOf(x)] as const)
          .filter(([, c]) => c !== compoundOf(el, false) && /\[(aria-selected|aria-pressed|aria-current|aria-checked|selected|checked|active)/.test(c));
        const sizes = run.map((x) => Math.round(x.getBoundingClientRect().width));
        line = `${compoundOf(el, false)} ×${run.length} alike, ${Math.min(...sizes)}-${Math.max(...sizes)}x${Math.round(r.height)}${words.length ? `, words: ${words.slice(0, 30).map((w) => `"${w}"`).join(', ')}${words.length > 30 ? ', …' : ''}` : ''}${lookOf(el) ? ` · ${lookOf(el)}` : ''}`;
        if (differs.length) line += ` · marked: ${differs.slice(0, 4).map(([x, c]) => `"${wordsOf(x, 24) || '(no words)'}" is ${c.replace(compoundOf(x, false), '')}`).join('; ')}`;
        line += ' · inside each (the first shown):';
      } else {
        line = `${compoundOf(el)} ${Math.round(r.width)}x${Math.round(r.height)}${wordsOf(el) ? ` "${wordsOf(el)}"` : ''}${lookOf(el) ? ` · ${lookOf(el)}` : ''}`;
      }
      const child: Node = { el, depth: node.depth + 1, line, kids: [] };
      node.kids.push(child);
      queue.push(child);
      used += line.length + node.depth * 2 + 3;
      // the second of a pair is its own line (no group for two)
      if (run.length === 2) {
        const b = run[1];
        const rb = b.getBoundingClientRect();
        const second: Node = { el: b, depth: node.depth + 1, line: `${compoundOf(b)} ${Math.round(rb.width)}x${Math.round(rb.height)}${wordsOf(b) ? ` "${wordsOf(b)}"` : ''}${lookOf(b) ? ` · ${lookOf(b)}` : ''}`, kids: [] };
        node.kids.push(second);
        queue.push(second);
        used += second.line.length + 3;
      }
      if (used > budget) {
        cut = true;
        break;
      }
    }
    if (hidden) node.kids.push({ el: node.el, depth: node.depth + 1, line: `(+${hidden} hidden now)`, kids: [] });
  }
  const lines: string[] = [];
  const print = (n: Node) => {
    lines.push(`${'  '.repeat(n.depth)}${n.line}`);
    for (const k of n.kids) print(k);
  };
  print(top);
  if (cut) lines.push('… more inside than fits here: ask for the outline of a part (its selector) to see deeper.');
  return lines.join('\n');
}

/** Styles a closer look reports (only the ones not at their default). */
const INSPECT = ['display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'width', 'height', 'min-width', 'min-height', 'padding', 'margin', 'gap', 'flex-direction', 'align-items', 'justify-content', 'overflow', 'background-color', 'background-image', 'background-size', 'background-position', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'border', 'border-radius', 'outline', 'box-shadow', 'opacity', 'transform', 'transition', 'animation', 'filter', 'cursor', 'content', 'mask-image'];
/** The site's own style rules, read once per look (another origin's sheets cannot be read). */
function siteRules(): { selector: string; text: string }[] {
  let from = '';
  const out: { selector: string; text: string }[] = [];
  const walk = (rules: CSSRuleList, wrap: string) => {
    for (const r of rules) {
      if (out.length > 20_000) return;
      if (r instanceof CSSStyleRule) {
        if (r.selectorText.includes(EDIT_ATTR)) continue; // our own edits are shown as rules of the edit
        out.push({ selector: r.selectorText, text: `${from}${wrap}${r.selectorText} { ${r.style.cssText.slice(0, 400)} }` });
      } else if (r instanceof CSSMediaRule) walk(r.cssRules, `@media ${r.conditionText} `);
      else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules, wrap);
    }
  };
  for (const sheet of document.styleSheets) {
    const owner = sheet.ownerNode instanceof Element ? sheet.ownerNode : null;
    from = owner?.hasAttribute('data-whimsyweb') ? '[Web Whimsy design] ' : owner?.id?.startsWith('ww-') ? '[Web Whimsy] ' : '';
    try {
      walk(sheet.cssRules, '');
    } catch {
      /* another origin's stylesheet */
    }
  }
  return out;
}

/** A closer look at elements (at most 6): attributes, styles, its ::before / ::after, and the site's rules for it. */
function inspectAll(els: Element[]): string {
  // (a rule for everything on the page, like a reset of "*", says nothing about this element)
  const rules = siteRules().filter((x) => !topLevelParts(x.selector).every((part) => /^\s*(\*|::[\w-]+)\s*$/.test(part)));
  /** Rules already written out for an element above: alike elements share most of theirs, and each costs to read. */
  const listed = new Set<string>();
  const one = (el: Element): string => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const attrs = [...el.attributes].filter((a) => !a.name.startsWith('data-ww') && a.name !== 'style').map((a) => `${a.name}="${a.value.slice(0, 80)}"`).join(' ');
    const look = INSPECT.map((p) => [p, cs.getPropertyValue(p)] as const).filter(([, v]) => v && !QUIET.test(v)).map(([p, v]) => `${p}: ${v.slice(0, 160)}`).join('; ');
    const pseudo = (['::before', '::after'] as const)
      .map((p) => {
        const ps = getComputedStyle(el, p);
        return ps.content && ps.content !== 'none' && ps.content !== 'normal' ? `${p}: content ${ps.content.slice(0, 60)}; ${ps.width}x${ps.height}; bg ${ps.backgroundColor}${ps.backgroundImage !== 'none' ? ' + image' : ''}; position ${ps.position}` : '';
      })
      .filter(Boolean);
    // the site's rules for it: the ones for a state or a decoration first (hover, focus, selected, ::before), then the rest
    const mine = rules.filter((x) => {
      try {
        return topLevelParts(x.selector).some((p) => {
          const s = unstate(p).trim();
          return !!s && el.matches(s);
        });
      } catch {
        return false;
      }
    });
    const special = /:(hover|focus|active)|::?(before|after)|\[(aria-|selected|checked|active)|\.(?:[\w-]*[-_])?(selected|active|current|checked|on)\b/;
    const ordered = [...mine.filter((x) => special.test(x.selector)), ...mine.filter((x) => !special.test(x.selector))];
    let size = 0;
    const fits = ordered.filter((x) => (size += Math.min(x.text.length, 400)) < 5000);
    const kept = fits.filter((x) => !listed.has(x.text));
    const above = fits.length - kept.length;
    for (const x of kept) listed.add(x.text);
    const edit = edits.find((e) => !e.target.pseudo && el.getAttribute(EDIT_ATTR)?.split(' ').includes(e.id));
    return [
      `${compoundOf(el)} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}${wordsOf(el, 80) ? ` "${wordsOf(el, 80)}"` : ''}`,
      attrs ? `  attributes: ${attrs.slice(0, 600)}` : '',
      `  styles now: ${look}`,
      ...pseudo.map((p) => `  ${p}`),
      edit?.rules?.length ? `  your rules on it now: ${edit.rules.map((x) => `${x.selector} { ${Object.entries(x.css).map(([k, v]) => `${k}: ${v}`).join('; ')} }`).join(' ')}` : '',
      edit?.keyframes?.length ? `  your animations on it: ${edit.keyframes.map((k) => k.name).join(', ')}` : '',
      kept.length
        ? `  CSS rules for it, the site's and Web Whimsy's (states and decorations first${above ? `; ${above} more are listed above` : ''}):\n${kept.map((x) => `    ${x.text.length > 400 ? `${x.text.slice(0, 400)} …}` : x.text}`).join('\n')}${ordered.length > fits.length ? `\n    … ${ordered.length - fits.length} more` : ''}`
        : above
          ? `  CSS rules for it: the same ${above} as listed above.`
          : "  the site's rules for it cannot be read (another origin) or there are none.",
    ]
      .filter(Boolean)
      .join('\n');
  };
  const shown = els.slice(0, 6).map(one);
  return [els.length > 6 ? `${els.length} match; the first 6:` : '', ...shown].filter(Boolean).join('\n\n');
}

/** The overlay is hidden while a screenshot is taken (until shotDone), so the picture shows only the page. */
let shotHidden = false;
let shotTimer = 0;
function hideForShot(): void {
  if (ui) ui.host.style.visibility = 'hidden';
  if (tryingMark) tryingMark.style.visibility = 'hidden';
  shotHidden = true;
  // the screenshot may never come (a hidden tab draws nothing, the panel gives up): the marks come back on their own
  window.clearTimeout(shotTimer);
  shotTimer = window.setTimeout(shotDone, 10_000);
}
/** After the page has drawn (two frames); a hidden tab draws no frames, so it goes on after a while anyway. */
function afterPaint(ms: number): Promise<void> {
  return new Promise((res) => {
    const go = () => {
      window.clearTimeout(cap);
      res();
    };
    const cap = window.setTimeout(go, 500);
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(go, ms)));
  });
}
/** Gets an element ready for a screenshot: on screen, the editor's marks hidden, the page drawn. */
async function shotPrep(el: Element, selector: string): Promise<{ text: string; shot?: ShotArea }> {
  const vw = document.documentElement.clientWidth;
  const vh = innerHeight;
  if (el === document.documentElement) {
    // the whole window, as the user sees it (without the editor's marks)
    hideForShot();
    await afterPaint(60);
    return { text: `Screenshot of the window the user sees (${vw}x${vh}, half size):`, shot: { x: 0, y: 0, w: vw, h: vh, dpr: devicePixelRatio || 1, fine: false } };
  }
  let r = el.getBoundingClientRect();
  const visible = (b: DOMRect) => Math.max(0, Math.min(b.bottom, vh) - Math.max(b.top, 0)) * Math.max(0, Math.min(b.right, vw) - Math.max(b.left, 0));
  if (visible(r) < r.width * r.height * 0.6) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    r = el.getBoundingClientRect();
  }
  hideForShot();
  await afterPaint(60);
  r = el.getBoundingClientRect();
  const pad = 8;
  const x = Math.max(0, r.left - pad);
  const y = Math.max(0, r.top - pad);
  const w = Math.min(vw, r.right + pad) - x;
  const h = Math.min(vh, r.bottom + pad) - y;
  if (w < 4 || h < 4) return { text: 'It is not on screen, so it cannot be photographed.' };
  // text or small parts are shown at full size, so they can be read; big plain areas smaller
  const fine = !!(el.textContent ?? '').trim() || [...el.querySelectorAll('*')].slice(0, 400).some((n) => {
    const b = n.getBoundingClientRect();
    return b.width > 0 && b.width < 48 && b.height < 48;
  });
  const cut = w < r.width + 2 * pad - 1 || h < r.height + 2 * pad - 1;
  return { text: `Screenshot of ${selector.trim() || '&'} (${compoundOf(el, false)}, ${Math.round(r.width)}x${Math.round(r.height)})${cut ? ', only the part on screen' : ''}:`, shot: { x, y, w, h, dpr: devicePixelRatio || 1, fine } };
}

/** The chat's lookups (outside Edit Mode too): the same as the box's, answered for the background. */
export async function pageLookup(name: string, input: Record<string, unknown>): Promise<{ text: string; shot?: ShotArea }> {
  if (name === 'shotDone') {
    shotDone();
    return { text: '' };
  }
  const r = await lookup(name, input);
  return { text: r.text, ...(r.shot ? { shot: r.shot } : {}) };
}

/** After a screenshot: the editor's marks show again. */
function shotDone(): void {
  window.clearTimeout(shotTimer);
  if (ui && shotHidden) ui.host.style.visibility = '';
  if (tryingMark && shotHidden) tryingMark.style.visibility = '';
  shotHidden = false;
}

/**
 * While Claude works, the selection stays what it was (its follow-up look and screenshot are of the same thing):
 * picking something else, or clearing it, waits until Claude is done.
 */
let held = false;
let heldSaid = 0;
function heldBack(): boolean {
  if (!held) return false;
  if (Date.now() - heldSaid > 4000) {
    heldSaid = Date.now();
    notify('Web Whimsy is still working on this selection. It can be changed once it is done.');
  }
  return true;
}

/** Most elements described inside the selection. */
const INSIDE_MAX = 80;
/** The context's size for Claude: whole lines, and a note when some did not fit. */
function clip(lines: string[], max = 20_000): string {
  let n = 0;
  const kept: string[] = [];
  for (const l of lines) {
    if (n + l.length + 1 > max) {
      kept.push(`… ${lines.length - kept.length} more lines not shown.`);
      break;
    }
    kept.push(l);
    n += l.length + 1;
  }
  return kept.join('\n');
}

/**
 * Where an element is, for its outline: its own box, or for one without a box of its own (display: contents, a
 * wrapper of zero size, common on YouTube) the area its contents cover. Without this its outline was a speck in the
 * page's corner, as if nothing were selected.
 */
function boxOf(el: Element): DOMRect {
  const r = el.getBoundingClientRect();
  if (r.width >= 1 && r.height >= 1) return r;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let seen = 0;
  const walk = (n: Element, depth: number) => {
    for (const c of n.children) {
      if (seen > 300) return;
      seen++;
      const cr = c.getBoundingClientRect();
      if (cr.width >= 1 && cr.height >= 1) {
        left = Math.min(left, cr.left);
        top = Math.min(top, cr.top);
        right = Math.max(right, cr.right);
        bottom = Math.max(bottom, cr.bottom);
      } else if (depth < 6) walk(c, depth + 1);
    }
  };
  walk(el, 0);
  return left === Infinity ? r : new DOMRect(left, top, right - left, bottom - top);
}

function sitsIn(el: Element): Element | null {
  const up = (n: Element) => (visualMode ? visualParent(n) : n.parentElement);
  let n = up(el);
  while (n && n !== document.body && !isEditable(n)) n = up(n);
  return n && n !== document.body && n !== document.documentElement ? n : null;
}

function onKeyUp(_e: KeyboardEvent): void {
  /* nothing of ours listens for a key going up any more */
}

function onKey(e: KeyboardEvent): void {
  if (!e.isTrusted) return; // keys the page makes up never delete, move or undo
  if (e.key === 'Escape' && ui?.cancelLayoutDrag()) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (isOurs(e)) return;
  if (!picking) return; // the page's own keys while it is used as usual
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    if (sel) {
      // Esc clears the whole selection
      e.preventDefault();
      e.stopImmediatePropagation();
      clearSelection();
    }
    return;
  }
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    e.stopImmediatePropagation();
    post({ t: e.shiftKey ? 'redo' : 'undo' });
    return;
  }
  if (mod && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    e.stopImmediatePropagation();
    post({ t: 'redo' });
    return;
  }
  if (sel && !sel.el.isConnected) return;
  if (sel && (e.key === 'Delete' || e.key === 'Backspace') && !mod) {
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    deleteSelection();
    return;
  }
  if (sel && /^Arrow(Up|Down|Left|Right)$/.test(e.key) && e.altKey && !mod) {
    // Alt+arrows: one step in the layout (Alt+Shift+Left/Right: out of its box / into the box before it)
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) moveStep(e.key === 'ArrowLeft' ? 'out' : 'in');
    else moveStep(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? 'earlier' : 'later');
    return;
  }
  if (sel && /^Arrow(Up|Down|Left|Right)$/.test(e.key) && !mod) {
    const info = infoFor(sel);
    if (!info.caps.move) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    commitEach((one) => {
      const [x, y] = currentTranslate(one);
      return { translate: `${x + dx}px ${y + dy}px` };
    }, 'Nudge');
  }
}

// ------------------------------------------------------------------------------------------- selection

const same = (a: Sel, b: Sel) => a.el === b.el && a.pseudo === b.pseudo;

/**
 * keepLayers: picked on the page or in the Layers list, which keeps the Layers list of that click. Anything else (the
 * tree, Select parent, adding to a multiselection) drops it.
 */
function select(s: Sel, fromPanel: boolean, add = false, keepLayers = false): void {
  if (heldBack()) return;
  // a control's hover layer: the control (its Hover overlay is where the layer is edited)
  if (!s.pseudo && !add) {
    const owner = layerOwner(s.el);
    if (owner && owner !== s.el) s = { el: owner };
  }
  lostSel = null;
  ui?.hint(null); // the next pointer move shows what this one sits in
  // something the hover in progress brought (a button's tooltip, chosen in the tree): the hover stays on what shows it
  if (fakeFor && fakeHoverOn && !add && !s.pseudo && !inHold(s.el) && !fakeFor.contains(s.el) && !s.el.contains(fakeFor)) {
    const root = shownByHoverOf(s.el, fakeFor);
    if (root) {
      holdRoot = root;
      holdTrigger = fakeFor;
    }
  }
  // a hover faked for another element stops (one inside or around it keeps it, like a card's title)
  if (holdRoot && !inHold(s.el)) {
    holdRoot = null;
    holdTrigger = null;
  }
  // clicked on the page on something a hover just brought (a video preview): held at once, before the pointer leaves
  if (!fromPanel && !add && !s.pseudo && !inHold(s.el)) {
    const came = appearedOnHover(s.el);
    if (came) {
      holdRoot = came;
      fakeHoverOn = true; // the pointer leaving for the panel is not told to the page (it would close it)
    }
  }
  if (fakeFor && !(fakeFor.contains(s.el) || s.el.contains(fakeFor) || inHold(s.el) || (holdTrigger && fakeFor === holdTrigger))) clearFakeHover();
  // what the pointer passed over just before this was picked (what opened it, if it only shows on hover)
  if (!add) {
    const now = Date.now();
    hoverTrail = recentHover.filter((h) => now - h.at < HOVER_TRAIL_MS && h.el !== s.el && !s.el.contains(h.el)).map((h) => h.el);
  }
  if (!keepLayers || add) {
    layers = null;
    
  }
  // Shift/Ctrl-click while "All like this" is on: that element is left out of the group, or taken back in. The group
  // stays, so elements that load later still join it.
  if (add && sel && group && !s.pseudo && !same(sel, s) && groupNow().includes(s.el)) return toggleLeftOut(s, fromPanel);
  group = null;
  leftOut = [];
  if (!add || !sel) {
    lastSeen = null;
    showsOnHover = false;
    setHoverOnly(false);
    showState('normal'); // the panel opens a new selection on its normal look
  }
  if (add && sel) {
    // Ctrl/Shift-click: add it, or take it out if it is already selected
    if (same(sel, s)) {
      if (!extra.length) return clearSelection();
      sel = extra.shift()!;
    } else if (extra.some((x) => same(x, s))) {
      extra = extra.filter((x) => !same(x, s));
    } else if (extra.length < MAX_SELECTED - 1) {
      extra.push(s);
    }
    selTarget = editOf(sel)?.target ?? buildTarget(sel.el, sel.pseudo);
    if (fromPanel && extra.some((x) => same(x, s))) bringIntoView(s.el);
    ui?.show(sel);
    post({ t: 'selected', info: infoFor(sel), path: pathOf(s) });
    return;
  }
  extra = [];
  sel = s;
  syncForced();
  selTarget = editOf(s)?.target ?? buildTarget(s.el, s.pseudo);
  if (fromPanel) bringIntoView(s.el);
  ui?.show(s);
  post({ t: 'selected', info: infoFor(s), path: pathOf(s) });
}

/** The first solid background colour from this element outwards (the page's, else white): what shows behind. */
function backdropColor(from: Element | null): string {
  for (let n = from; n; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    if (alphaOf(c) >= 0.99) return c;
  }
  return '#ffffff';
}

/** Whether each overlay showed when last seen with nothing pointed at or previewed (see showsNormally). */
const normalLooks = new WeakMap<Element, boolean>();
/**
 * Does an overlay show while nothing is pointed at (a tint always over a button), or only on hover (YouTube's grey
 * layer)? Measured when it is neither pointed at nor shown as pointed at, nor fading in or out, and remembered. Before
 * it could be measured (the pointer is still on it, just clicked): when the site's CSS changes it on hover, it is a
 * hover overlay; otherwise what shows now.
 */
function showsNormally(el: Element): boolean {
  const cs = getComputedStyle(el);
  const showing = (parseFloat(cs.opacity) || 0) > 0.02 && cs.visibility !== 'hidden' && cs.display !== 'none' && (alphaOf(cs.backgroundColor) > 0.02 || cs.backgroundImage !== 'none');
  const owner = sel && !sel.pseudo ? sel.el : null;
  const pointed = el.matches(':hover') || !!el.closest(`[${HOVER_ATTR}],[${STATE_ATTR}]`) || (!!owner && (owner.matches(':hover') || owner.hasAttribute(HOVER_ATTR) || owner.hasAttribute(STATE_ATTR)));
  const fading = typeof el.getAnimations === 'function' && el.getAnimations().length > 0;
  if (!pointed && !fading) {
    normalLooks.set(el, showing);
    return showing;
  }
  return normalLooks.get(el) ?? (stateLookOf(el) ? false : showing);
}

/** The selection's rounding before a change (see cornersAfter). */
let roundingWas: { sel: Sel; r: string } | null = null;
const roundingOf = (s: Sel): string => {
  const cs = getComputedStyle(s.el, s.pseudo);
  return [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].join('|');
};
function cornersBefore(): void {
  // kept from the first step of a drag (a slider) until it settles: each step compares with the one before it
  if (sel && !(roundingWas && same(roundingWas.sel, sel))) roundingWas = { sel, r: roundingOf(sel) };
}
/** The selection's corners changed (a slider, the panel, Claude): they are shown for a moment. */
function cornersAfter(): void {
  remeasureDecoration(); // a change was just made: the selected decoration may have moved or changed size
  const was = roundingWas;
  if (!sel || !ui || !was || !same(was.sel, sel)) return;
  const r = roundingOf(sel);
  if (r === was.r) return;
  roundingWas = { sel, r };
  const rect = sel.pseudo ? selectedDecorationRect(sel.el, sel.pseudo) : sel.el.getBoundingClientRect();
  if (rect && rect.width >= 1 && rect.height >= 1) ui.showCorners(rect, getComputedStyle(sel.el, sel.pseudo));
}

/** Where the selection is and its rounding, for the corners outline (null: nothing to show). */
function cornersNow(): { rect: DOMRect; cs: CSSStyleDeclaration } | null {
  if (!sel || !sel.el.isConnected) return null;
  const rect = sel.pseudo ? selectedDecorationRect(sel.el, sel.pseudo) : sel.el.getBoundingClientRect();
  return rect && rect.width >= 1 && rect.height >= 1 ? { rect, cs: getComputedStyle(sel.el, sel.pseudo) } : null;
}

/** What was selected when picking was switched off: selected again when it is switched back on. */
let pickedBefore: ReturnType<typeof lostNow> = null;

/** Turns picking on or off (fromPanel: the panel asked, so it is not told back). */
function setPicking(on: boolean, fromPanel: boolean): void {
  if (picking === on) return;
  picking = on;
  document.documentElement.classList.toggle('ww-editing', on); // the crosshair, only while picking
  if (!on) {
    // the page works as usual again: nothing stays selected (until picking is back on)
    ui?.cancelDrag();
    document.documentElement.classList.remove('ww-move-here');
    const before = lostNow();
    if (sel) clearSelection();
    pickedBefore = before;
  } else if (pickedBefore) {
    // picking again: what was selected before is selected again (when it is still on the page)
    lostSel = pickedBefore;
    pickedBefore = null;
    selectLostAgain();
    lostSel = null;
  }
  ui?.hint(null);
  if (!fromPanel) post({ t: 'picking', on });
}

/** The selection as lostSel keeps it (to select it again when it comes back). */
function lostNow(): typeof lostSel {
  return sel ? { main: selTarget ?? baseFor(sel).target, pseudo: sel.pseudo, others: extra.map((x) => baseFor(x).target), group } : null;
}

/** A lost selection that is on the page again (an undo brought it back) is selected again, as it was. */
function selectLostAgain(): void {
  const lost = lostSel;
  if (!lost || !picking) return;
  const shown = (el: Element, pseudo?: Sel['pseudo']) => el.isConnected && (pseudo ? getComputedStyle(el, pseudo).display !== 'none' : el.getClientRects().length > 0);
  const found = resolveTarget(lost.main);
  if (found.length !== 1 || !shown(found[0], lost.pseudo)) return; // not back (yet): kept for a later undo
  select({ el: found[0], pseudo: lost.pseudo }, false);
  if (lost.group) selectSimilar();
  else for (const t of lost.others) {
    const [el] = resolveTarget(t);
    if (el && shown(el)) select({ el }, false, true);
  }
}

/**
 * Picked in the panel's tree: scroll the page so the element can be seen, unless it already fully is (or, when
 * taller than the window, its top is). A hidden element (no size) scrolls to the nearest shown element around it.
 */
function bringIntoView(el: Element): void {
  let target: Element | null = el;
  while (target && target !== document.body) {
    const b = target.getBoundingClientRect();
    if (b.width >= 1 || b.height >= 1) break;
    target = target.parentElement;
  }
  if (!target || target === document.body || target === document.documentElement) return;
  const r = target.getBoundingClientRect();
  const tall = r.height > innerHeight - 40;
  const seen = tall ? r.top >= 0 && r.top < innerHeight * 0.4 : r.top >= 0 && r.bottom <= innerHeight;
  const across = r.left >= 0 && r.right <= innerWidth;
  if (seen && across) return;
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ block: tall ? "start" : "center", inline: "nearest", behavior: smooth ? "smooth" : "auto" });
}

/** Every element like the main one (same tag and stable classes): one change for all of them. */
function selectSimilar(): void {
  if (!sel || sel.pseudo) return;
  const sim = similarOf(sel.el);
  if (!sim) return;
  let found: Element[] = [];
  try {
    found = groupMembers(sim.selector, sel.el.tagName.toLowerCase());
  } catch {
    return;
  }
  extra = found.filter((e) => e !== sel!.el).slice(0, MAX_SELECTED - 1).map((el) => ({ el }));
  group = sim.selector;
  leftOut = [];
  ui?.show(sel);
  post({ t: 'selected', info: infoFor(sel), path: pathOf(sel) });
}

/** The elements of the group now (the same ones its edit changes; empty when there is none). */
function groupNow(): Element[] {
  if (!group || !sel) return [];
  try {
    return groupMembers(group, sel.el.tagName.toLowerCase());
  } catch {
    return [];
  }
}

function toggleLeftOut(s: Sel, fromPanel: boolean): void {
  if (leftOut.some((x) => same(x, s))) {
    leftOut = leftOut.filter((x) => !same(x, s));
    if (extra.length < MAX_SELECTED - 1) extra.push(s);
  } else {
    if (!canKeep(s)) return; // it could not be kept as it is after a reload (canKeep says why)
    leftOut.push(s);
    extra = extra.filter((x) => !same(x, s));
  }
  if (fromPanel) bringIntoView(s.el);
  ui?.show(sel!);
  post({ t: 'selected', info: infoFor(sel!), path: pathOf(s) });
}

/** Who a change to the group reaches (see settleGroupChange): its members' own edits, and the elements left out. */
function groupScope(): GroupScope {
  const left = leftOut.filter((x) => x.el.isConnected);
  const out = new Set(left.map((x) => x.el));
  const included = groupNow().filter((el) => !out.has(el)).flatMap((el) => editOf({ el })?.id ?? []);
  return { included, left: left.map((x) => ({ base: baseFor(x), now: lookNow(x.el) })) };
}

/** Shorthands the editor's options change, read as well as PROPS' longhands. */
const SHORTHANDS = ['margin', 'padding', 'border', 'border-width', 'border-style', 'border-color', 'border-radius', 'background', 'font', 'inset', 'outline', 'text-decoration'];
/** What an element left out of a group change shows now, for every property the editor changes. */
function lookNow(el: Element): Record<string, string> {
  const cs = getComputedStyle(el);
  return Object.fromEntries([...PROPS, ...SHORTHANDS].map((p) => [p, cs.getPropertyValue(p)] as const).filter(([, v]) => v));
}

function selectOnly(): void {
  extra = [];
  group = null;
  leftOut = [];
  sendInfo();
}

/** The main element and every other selected one that is still on the page. */
function allSelected(): Sel[] {
  extra = extra.filter((x) => x.el.isConnected);
  return sel ? [sel, ...extra] : [];
}

function clearSelection(): void {
  if (heldBack()) return;
  lostSel = null;
  clearFakeHover();
  showState('normal');
  extra = [];
  group = null;
  leftOut = [];
  sel = null;
  selTarget = null;
  lastSeen = null;
  hoverOnly = false;
  holdRoot = null; // nothing selected: no hover-only element is being worked in
  holdTrigger = null;
  dropPlace();
  layers = null;
  syncForced();
  ui?.hide();
  post({ t: 'cleared' });
}

/**
 * The page went to another address without loading (a single-page app): what was selected, and a hover held for it,
 * belong to the page before (no pointer events at its old spot, no look-alike on the new page selected in its place).
 * While Web Whimsy works on the selection, only the hover goes.
 */
export function editorNavigated(): void {
  if (!port) return;
  holdRoot = null;
  holdTrigger = null;
  lastSeen = null;
  clearFakeHover();
  lostSel = null;
  pickedBefore = null;
  if (sel && !held) clearSelection(); // tells the panel ('cleared')
}

/**
 * Visual elements: the selected element always has a row in the tree, also when it draws nothing itself (a wrapper
 * reached with Select parent) or has hidden itself (a hover preview). Tree levels that gain or lose such a row are
 * refreshed (notify: false when the panel rebuilds the whole tree anyway).
 */
function syncForced(notify = true): void {
  const next = visualMode && sel ? sel.el : null;
  const prev = forcedElement();
  if (prev === next) return;
  const levels = new Set<string>();
  const levelOf = (el: Element | null) => {
    if (!el || !el.isConnected || isVisual(el)) return; // a visual element has its row anyway
    const p = visualParent(el);
    if (p) levels.add(idOf(p));
  };
  levelOf(prev);
  setForced(next);
  levelOf(next);
  if (notify && levels.size) post({ t: 'treeChanged', ids: [...levels] });
}

/**
 * The tree rows of the selected elements (the list each is in) and of what is inside them (a see-through child shows
 * the colour behind it) are asked again, so their background markers follow a change.
 */
function refreshRows(): void {
  const ids = new Set<string>();
  const add = (el: Element | null) => {
    const id = el ? nodeIds.get(el) : undefined;
    if (id && expanded.has(String(id))) ids.add(String(id));
  };
  for (const s of allSelected()) {
    add(visualMode ? visualParent(s.el) : s.el.parentElement);
    add(s.el);
  }
  if (ids.size) post({ t: 'treeChanged', ids: [...ids] });
}

function sendInfo(): void {
  if (!sel) return;
  if (!sel.el.isConnected) return void reattach();
  if (hoverOnly) return; // the overlay shows it again when it comes back
  ui?.show(sel);
  post({ t: 'info', info: infoFor(sel) });
}

/** The selected element was replaced by the site (a re-render): find it again, or let go of it. */
function reattach(): void {
  if (!sel) return;
  const again = selTarget ? resolveTarget(selTarget) : [];
  if (again.length === 1) {
    const g = holdPlace;
    if (g && !g.root.isConnected && !sel.pseudo) {
      // the hover-only element made again: it and the selection keep their ids, so the tree shows the same rows
      giveId(again[0], idOf(sel.el));
      let root: Element | null = again[0];
      for (let i = 0; i < g.depth && root; i++) root = root.parentElement;
      if (root) {
        giveId(root, g.node.id);
        holdRoot = root;
      }
      if (ghostShown) post({ t: 'treeChanged', ids: [idOf(g.parent)] });
      ghostShown = false;
    }
    sel = { el: again[0], pseudo: sel.pseudo };
    syncForced();
    hoverOnly = false; // the panel hears it from 'selected' below
    ui?.show(sel);
    post({ t: 'selected', info: infoFor(sel), path: pathOf(sel) });
  } else if (lastSeen) {
    // shown only on hover (or in a menu that closed): keep it selected; it is found again when it comes back. Its row
    // stays in the tree in its place, greyed, meanwhile
    setHoverOnly(true);
    const g = holdPlace;
    if (g && !g.root.isConnected && g.parent.isConnected && !ghostShown) {
      ghostShown = true;
      post({ t: 'treeChanged', ids: [idOf(g.parent)] });
    }
  } else {
    lostSel = lostNow(); // taken off the page by a change (an undone add): the undo or redo that brings it back selects it
    sel = null;
    layers = null;
    syncForced();
    ui?.hide();
    post({ t: 'gone' });
  }
}

function setHoverOnly(on: boolean): void {
  if (on) showsOnHover = true; // remembered for this selection, also once it is back (the panel's tag stays put)
  if (hoverOnly === on) return;
  hoverOnly = on;
  post({ t: 'hoverOnly', on });
}
/** The selection turned out to show only while pointed at (until another element is picked). */
let showsOnHover = false;

/** Selects what is on the page where the hover-only element was (usually what people meant: the card under a preview). */
function selectUnder(): void {
  if (!lastSeen || !sel) return;
  const away = sel.el;
  const seen = lastSeen;
  const point = () => [seen.x + seen.w / 2 - scrollX, seen.y + Math.min(seen.h / 2, 40) - scrollY];
  let [x, y] = point();
  if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) {
    scrollTo({ top: seen.y + seen.h / 2 - innerHeight / 2, left: scrollX, behavior: 'instant' as ScrollBehavior });
    [x, y] = point();
  }
  // the same rules as a click (Visual elements: the frontmost visual thing there), minus the element that went away
  const under = stackAt(x, y).find((el) => el !== away && !away.contains(el) && el !== document.body);
  if (under) select({ el: under }, true);
  else notify('Nothing else is under it. Hover it on the page and click what you want instead.');
}

/** Ids from <body> down to the element (and its decoration), for the panel to open the tree to it. */
function pathOf(s: Sel): string[] {
  // the page's own decorations (on html) are listed with the page's (body) in the tree
  if (s.el === document.documentElement) return document.body ? [idOf(document.body), ...(s.pseudo ? [idOf(s.el) + s.pseudo] : [])] : [];
  const chain: string[] = [];
  // Visual elements: only the levels that tree shows (the wrappers in between are skipped, as in its lists)
  for (let n: Element | null = s.el; n && n !== document.documentElement; n = n.parentElement) {
    if (!visualMode || n === s.el || n === document.body || inVisualTree(n)) chain.unshift(idOf(n));
  }
  if (s.pseudo) chain.push(idOf(s.el) + s.pseudo);
  return chain;
}

/** The edit (of the design being edited) for this element, if any. */
function editOf(s: Sel): VisualEdit | undefined {
  const marks = (s.el.getAttribute(EDIT_ATTR) ?? '').split(' ').filter(Boolean);
  return individualEdit(edits, marks, s.pseudo);
}

const PROPS = [
  'width', 'height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'color', 'background-color', 'background-image', 'opacity', 'border-top-width', 'border-top-style', 'border-top-color', 'border-top-left-radius', 'box-shadow',
  'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-decoration-line', 'text-transform',
  'display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'grid-template-columns', 'overflow', 'position', 'z-index',
  'object-fit', 'object-position', 'aspect-ratio', 'translate', 'scale', 'rotate', 'visibility', 'box-sizing',
  'float', 'vertical-align', 'filter', 'list-style-type', 'accent-color', 'caret-color', 'text-decoration-color', '-webkit-text-fill-color', 'border-image-source',
];

const slotsOf = (e: VisualEdit | undefined): Partial<Record<Slot, Record<string, string>>> => {
  const out: Partial<Record<Slot, Record<string, string>>> = {};
  if (e) for (const k of SLOTS) if (e[k]) out[k] = e[k];
  return out;
};

/**
 * A part (icon, hover overlay) of the selected element, with the edit its changes go to. When the element's changes
 * apply to every element like it (Select similar, or "Apply to all like this"), so do its parts' changes.
 */
/**
 * Which of ::before / ::after an element does not draw (or draws only for a decoration Claude put there): a decoration
 * can go there. One the site draws stays its own, even when it was restyled here.
 */
/** Who drew a decoration: an applied design, or the site. */
const decoOrigin = (el: Element, pseudo: Pseudo): 'webloom' | 'site' => (isDesignDecoration(el, pseudo) ? 'webloom' : 'site');

function freeDecorations(el: Element): ('::before' | '::after')[] {
  return (['::before', '::after'] as const).filter((p) => {
    const c = getComputedStyle(el, p).content;
    return !c || c === 'none' || c === 'normal' || isDecoration(editOf({ el, pseudo: p }));
  });
}

/** A decoration the Claude box made: a picture of ours, drawn by a ::before / ::after. */
const isDecoration = (e: VisualEdit | undefined): boolean => e?.label === 'Decoration' && !!e.css['background-image']?.includes('ww-asset-art:');

/** The element showing its first words (not inside an icon, link or heading in it, which keep their own colour). */
function wordsHolder(el: Element): Element | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(), i = 0; n && i < 200; n = walk.nextNode(), i++) {
    const p = n.parentElement;
    if (!p || !/\S/.test((n as Text).data) || p.closest('svg') || (p !== el && p.closest('a[href],h1,h2,h3,h4,h5,h6') !== el.closest('a[href],h1,h2,h3,h4,h5,h6'))) continue;
    if (p.getClientRects().length && getComputedStyle(p).visibility !== 'hidden') return p;
  }
  return null;
}

/** Does it show words, other than its icon's (an icon font's ligature, such as "home", is the icon, not words)? */
function wordsBesides(el: Element, icon: Element | null): boolean {
  if (icon && (icon === el || icon.contains(el))) return false;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(), i = 0; n && i < 400; n = walk.nextNode(), i++) {
    if (!/\S/.test((n as Text).data) || icon?.contains(n)) continue;
    const p = n.parentElement;
    if (p && p.getClientRects().length && getComputedStyle(p).visibility !== 'hidden') return true;
  }
  return false;
}

/** A site's SVG icon as a mask picture, worked out once per icon (it is sent with every selection). */
const svgMasks = new WeakMap<Element, string | null>();
function svgMaskOf(el: Element): string | null {
  if (!svgMasks.has(el)) svgMasks.set(el, svgAsMask(el));
  return svgMasks.get(el) ?? null;
}

/**
 * A layer that ignores the pointer (pointer-events: none, as overlays are) is never pointed at itself: its hover look
 * follows the element it sits in that people point at (how many levels up is kept with the edit).
 */
function withHoverOwner(t: EditTarget, el: Element, pseudo?: string): EditTarget {
  if (pseudo || t.hoverUp || getComputedStyle(el).pointerEvents !== 'none') return t;
  let up = 0;
  for (let n = el.parentElement; n && n !== document.body && up < 5; n = n.parentElement) {
    up++;
    if (isPointable(n) || wrapsControl(n)) return { ...t, hoverUp: up };
  }
  return t;
}

function partInfo(role: 'icon' | 'overlay', p: Sel, iconType?: IconType): PartInfo {
  const cs = getComputedStyle(p.el, p.pseudo);
  const tag = p.el.tagName.toLowerCase();
  const label = role === 'icon' ? `Icon · ${labelOf(sel!.el).label}`.slice(0, 80) : `Hover overlay · ${labelOf(sel!.el).label}`.slice(0, 80);
  const hostAll = group;
  let base: EditBase | null = null;
  if (hostAll) {
    let all: string | null = null;
    if (p.el === sel!.el) all = hostAll;
    else {
      const sim = similarOf(p.el);
      const own = sim && !sim.selector.includes('>') ? sim.selector : null;
      all = own ? `${hostAll} ${own}` : tag === 'svg' ? `${hostAll} svg` : null;
    }
    if (all) {
      const existing = edits.find((e) => e.target.all === all && e.target.pseudo === p.pseudo);
      base = { editId: existing?.id, target: existing?.target ?? { selectors: [], tag, all, ...(p.pseudo ? { pseudo: p.pseudo } : {}) }, label: `${label} (all like this)`.slice(0, 80), origin: originOf(sel!.el) };
    }
  }
  if (!base) {
    const b = baseFor(p);
    base = { ...b, label: b.editId ? b.label : label, origin: originOf(sel!.el) };
  }
  // an overlay inside what it covers, or beside it in the same wrapper (YouTube's icon buttons): its hover look follows
  // the element holding both being pointed at (counted up to the first one that holds the selection)
  if (role === 'overlay' && p.el !== sel!.el) {
    let up = 0;
    for (let n: Element | null = p.el; n && !n.contains(sel!.el) && up <= 5; n = n.parentElement) up++;
    if (up >= 1 && up <= 5) base = { ...base, target: { ...base.target, hoverUp: up } };
  }
  const pe = base.editId ? edits.find((e) => e.id === base!.editId) : undefined;
  const computed: Record<string, string> = {};
  for (const prop of ['color', 'fill', 'stroke', 'width', 'height', 'font-size', 'background-color', 'opacity', 'border-top-left-radius', 'top', 'left', 'filter']) computed[prop] = cs.getPropertyValue(prop);
  return {
    role,
    id: idOf(p.el) + (p.pseudo ?? ''),
    label,
    base,
    editCss: pe?.css ?? {},
    editSlots: slotsOf(pe),
    computed,
    ...(iconType ? { iconType } : {}),
    ...(iconType === 'svg' ? { paint: svgPaint(p.el) } : {}),
    ...(iconType === 'svg' && svgMaskOf(p.el) ? { svgMask: svgMaskOf(p.el)! } : {}),
    // (pointed at by the person, or shown as pointed at by Edit Mode)
    ...(role === 'overlay' && !p.pseudo && stateLookOf(p.el) ? { stateLook: stateLookOf(p.el)! } : {}),
    ...(role === 'overlay' && showsNormally(p.el) ? { showsNormally: true } : {}),
    ...(role === 'overlay' && (sel!.el.matches(':hover') || sel!.el.hasAttribute(HOVER_ATTR)) ? { hovered: true } : {}),
  };
}

/** Where the element is laid out, and whether it can be moved in the layout. */
function moveInfo(s: Sel, edit: VisualEdit | undefined, many: number): SelectionInfo['move'] {
  const page = /^(html|body)$/i.test(s.el.tagName);
  return {
    mode: moveMode,
    canLayout: !page && !s.pseudo && many <= 1 && !group && !(s.el instanceof SVGElement && s.el.ownerSVGElement),
    moved: !!edit?.move,
    parent: layoutOf(s.el.parentElement),
    ...(edit?.move && moveGaveUp(edit.id) ? { gaveUp: true } : {}),
  };
}

/** The stored picture an element shows: an image element's own, else the first in its background. */
/** The first picture address in a CSS image value, whole (the quotes and brackets inside an SVG never cut it short). */
function firstUrl(v: string): string {
  const m = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]*))\s*\)/.exec(v);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/\\(.)/g, '$1');
}

function artShown(el: Element, cs: CSSStyleDeclaration, tag: string, pseudo: boolean): { art?: SelectionInfo['art'] } {
  const src = !pseudo && tag === 'img' ? (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src : firstUrl(cs.backgroundImage);
  if (!src.startsWith('data:image/')) return {};
  const svg = src.startsWith('data:image/svg+xml');
  const token = artTokenOf(src);
  if (token) return { art: { token, svg } };
  // a drawing written into the design's CSS itself (not a stored picture): editable too, by its address
  return svg && src.length <= 300_000 ? { art: { svg: true, data: src } } : {};
}

function infoFor(s: Sel): SelectionInfo {
  const { el, pseudo } = s;
  const cs = getComputedStyle(el, pseudo);
  const base = pseudo ? { kind: 'decoration' as const, label: `Decoration · ${pseudo === '::before' ? 'before' : 'after'} ${labelOf(el).label}`.slice(0, 60), detail: '' } : labelOf(el);
  const computed: Record<string, string> = {};
  // the page: its background is often painted by <html> (a design's, or the site's) while <body> has none, so the
  // Background options show what is seen, not "none"
  const paintsBg = (c: CSSStyleDeclaration) => c.backgroundImage !== 'none' || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(c.backgroundColor);
  const pageBg = !pseudo && el === document.body && !paintsBg(cs) ? getComputedStyle(document.documentElement) : null;
  for (const p of PROPS) {
    const v = (pageBg && p.startsWith('background') ? pageBg : cs).getPropertyValue(p);
    computed[p] = p === 'background-image' && v.length > 200 ? v.slice(0, 200) + '…' : v;
  }
  const groupEdit = group ? edits.find((e) => e.target.all === group && !e.target.pseudo) : undefined;
  const edit = group ? groupEdit : editOf(s);
  const many = allSelected();
  const leaf = pseudo || many.length > 1 ? null : leafText(el);
  const r = el.getBoundingClientRect();
  const tag = el.tagName.toLowerCase();
  const page = tag === 'html' || tag === 'body';
  const parents: string[] = [];
  for (let p = el.parentElement, i = 0; p && p !== document.body && i < 3; p = p.parentElement, i++) {
    const pr = p.getBoundingClientRect();
    parents.push(`${labelOf(p).label} ${Math.round(pr.width)}x${Math.round(pr.height)}`);
  }
  const childCount = el.children.length;
  // the breadcrumb: everything it sits in, as the tree lists it, up to the page (a deep page is capped, far beyond
  // what a person would follow, so a broken page cannot make it endless)
  const crumbs: { id: string; label: string }[] = [];
  if (!page && many.length <= 1) for (let n = sitsIn(el), i = 0; n && i < 40; n = sitsIn(n), i++) crumbs.unshift({ id: idOf(n), label: labelOf(n).label });
  const repeated = !pseudo && !page && r.width >= 24 && r.height >= 16 ? repeatCount(el) : 0;
  // its words' width (a heading's box is often far wider than its text: a text gradient should span the words)
  let textWidth = 0;
  if (!pseudo && !page && many.length <= 1 && /\S/.test(el.textContent ?? '')) {
    const rg = document.createRange();
    rg.selectNodeContents(el);
    textWidth = Math.round(rg.getBoundingClientRect().width);
  }
  // its looks besides normal, and its parts
  const states: SelectionInfo['states'] = [];
  // also anything the site's own rules change when pointed at, pressed or focused (a hover background, an overlay layer)
  const effects = !page && !pseudo ? stateEffectsOf(el) : { hover: false, focus: false };
  if (!page) states.push('hover');
  if (!page && !pseudo && (isControl(el) || effects.focus || (!!el.querySelector('input:not([type=hidden]),textarea,select') && r.height <= 160))) states.push('focus');
  // how it looks normally and while pointed at (what keeps or takes away a hover effect); not for one that only
  // shows while pointed at (normally it is not there to measure)
  let appearsOnHover = !page && (showsOnHover || hoverOnly || inHold(el));
  if (!page && !pseudo && !appearsOnHover && many.length <= 1) {
    const root = hoverOnlyRoot(el);
    if (root) {
      holdRoot = root;
      appearsOnHover = true;
    }
  }
  if (appearsOnHover && !holdRoot && !pseudo) holdRoot = el;
  // where it sits in the tree (a menu a site makes on hover looks like any element until it is taken away)
  if (!pseudo && many.length <= 1 && el.isConnected) notePlace(el);
  else dropPlace();
  const looks = states.includes('hover') && !pseudo && !appearsOnHover ? measureLooks(el) : undefined;
  const parts: SelectionInfo['parts'] = {};
  let words: boolean | undefined;
  if (!pseudo && !page && (many.length <= 1 || group)) {
    const icon = findIcon(el);
    if (icon) parts.icon = partInfo('icon', { el: icon.el }, icon.type);
    // a field shows words (its value or placeholder); anything else only when it has some (an empty button has none)
    words = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || wordsBesides(el, icon?.el ?? null);
    const overlay = icon && icon.el === el ? null : findOverlay(el);
    if (overlay) parts.overlay = { ...partInfo('overlay', overlay), ...(overlay.around ? { around: true } : {}) };
    // the layers beside it in the same holder (YouTube's outline layer and fill layer): each listed, in drawing order
    if (overlay && !overlay.pseudo && !overlay.around) {
      const layers = [...(overlay.el.parentElement?.children ?? [])].filter((c) => c === overlay.el || layerLike(c));
      if (layers.length > 1) parts.overlays = layers.map((c) => (c === overlay.el ? parts.overlay! : partInfo('overlay', { el: c })));
    }
  }
  // how its words look, when they sit in an element inside it (a chip's label): where its text controls start from
  if (!pseudo && !page && WORDS_KINDS.includes(base.kind) && !hasOwnText(el)) {
    const w = wordsHolder(el);
    if (w) {
      const ws = getComputedStyle(w);
      for (const p of WORD_PROPS) if (p in computed) computed[p] = ws.getPropertyValue(p);
    }
  }
  // the colour seen behind it (a see-through element): what fills a gradient border so it can follow the corners
  computed['backdrop-color'] = alphaOf(cs.backgroundColor) >= 0.99 ? cs.backgroundColor : backdropColor(pseudo ? el : el.parentElement);
  computed['placeholder-color'] = /^(INPUT|TEXTAREA)$/.test(el.tagName) ? getComputedStyle(el, '::placeholder').color : '';
  const html = pseudo
    ? `${openingTag(el)}\n  ${pseudo} (a decoration drawn by the ${decoOrigin(el, pseudo) === 'webloom' ? "design's" : "site's own"} CSS)\n</${tag}>`
    : `${openingTag(el)}${leaf ? leaf.data.trim().slice(0, 120) : childCount ? `\n  … ${childCount} element${childCount === 1 ? '' : 's'} inside …\n` : ''}</${tag}>`;
  return {
    id: idOf(el) + (pseudo ?? ''),
    kind: base.kind,
    label: base.label,
    tag,
    origin: pseudo ? decoOrigin(el, pseudo) : originOf(el),
    ...(pseudo ? { pseudo } : {}),
    target: withWords(withHoverOwner(edit?.target ?? buildTarget(el, pseudo), el, pseudo), { el, pseudo }),
    ...(edit ? { editId: edit.id, editCss: edit.css, editText: edit.text, editAll: edit.target.all, ...(edit.behavior ? { editBehavior: edit.behavior } : {}) } : { editCss: {} }),
    ...byClaude(el),
    editSlots: slotsOf(edit),
    ...(edit?.rules?.length ? { editRules: edit.rules } : {}),
    states,
    ...(looks ? { looks } : {}),
    ...(!page && many.length <= 1 ? (() => {
      const o = overlapsOf(s);
      return o.length ? { overlaps: o.map((x) => ({ id: idOf(x.el), label: labelOf(x.el).label.slice(0, 50), ...(x.front !== undefined ? { front: x.front } : {}) })) } : {};
    })() : {}),
    parts,
    ...(words !== undefined ? { words } : {}),
    ...(words && !page && !pseudo && many.length <= 1 && !colourReaches(el) ? { colorReaches: false as const } : {}),
    move: moveInfo(s, edit, many.length),
    computed,
    box: { w: Math.round(r.width), h: Math.round(r.height) },
    html,
    themeRules: themeRulesFor(el, pseudo),
    text: leaf ? leaf.data : null,
    ...artShown(el, cs, tag, !!pseudo),
    caps: {
      resize: !page && !pseudo && cs.display !== 'inline' && cs.display !== 'contents',
      move: !page,
      // an added element can be given words, except a picture or a divider (they show none)
      text: !!leaf || (el.hasAttribute(ADD_ATTR) && tag !== 'hr' && !el.children.length && edit?.insert?.kind !== 'image'),
      image: !pseudo && tag === 'img',
      hide: !page,
      // one element at a time; on the page itself only inside it
      add: !pseudo && many.length <= 1,
    },
    ...(el.hasAttribute(ADD_ATTR) ? { added: true } : {}),
    ...(!pseudo && !page ? { freeDecorations: freeDecorations(el) } : {}),
    similar: pseudo ? null : similarOf(el),
    parents,
    crumbs,
    ...(repeated >= 2 ? { repeated } : {}),
    ...(textWidth > 0 && textWidth < r.width * 0.85 ? { textWidth } : {}),
    ...(showsOnHover ? { showsOnHover: true } : {}),
    ...(appearsOnHover ? { appearsOnHover: true } : {}),
    ...(!page && !pseudo && many.length <= 1 ? coverOf(el) : {}),
    ...(!page && !pseudo && many.length <= 1 && !appearsOnHover && invisibleLayer(el) ? { invisible: true } : {}),
    ...(many.length > 1 || group
      ? { multi: { count: group ? groupNow().length - leftOut.length : many.length, ...(group ? { group, left: leftOut.length, scope: groupScope() } : {}), ids: many.map((x) => idOf(x.el) + (x.pseudo ?? '')), bases: bases() } }
      : {}),
  };
}

// ------------------------------------------------------------------------------------------- changes from the page

/** What a change is written to: one group edit (Select similar), or each selected element's own edit. */
function bases(): EditBase[] {
  if (!sel) return [];
  if (group) {
    const existing = edits.find((e) => e.target.all === group && !e.target.pseudo);
    return [{ editId: existing?.id, target: existing?.target ?? { selectors: [], tag: sel.el.tagName.toLowerCase(), all: group }, label: `${labelOf(sel.el).label} (all like this)`.slice(0, 80), origin: originOf(sel.el) }];
  }
  return allSelected().map(baseFor);
}

/** The same change for every selected element, or (each) one worked out per element, e.g. a nudge from where it is. */
function applyEach(fn: (s: Sel) => Record<string, string | null>, preview = false): VisualEdit[] | null {
  if (!sel) return null;
  if (group) {
    // the group's edit, with what it replaces settled: the latest change wins for exactly the elements it includes
    const patch = fn(sel);
    const base = bases()[0];
    const before = base.editId ? edits.find((e) => e.id === base.editId) : undefined;
    const memo = dragMemoNow();
    const scope = memo ? (memo.scope ??= groupScope()) : groupScope();
    return settleGroupChange(upsertEdit(edits, base, patch).edits, before, patch, undefined, scope, { preview });
  }
  const all = allSelected();
  if (!all.every((x) => canKeep(x, true))) return null;
  let next = edits;
  for (const one of all) next = upsertEdit(next, baseFor(one), fn(one)).edits;
  return next;
}

/** The ids new edits keep during one drag on the page (see previewDelta). */
const dragIds = new Map<string, string>();
function previewEach(fn: (s: Sel) => Record<string, string | null>): void {
  const next = applyEach(fn, true);
  if (!next) return;
  // only the changed edits, updated in place (the outline follows on its next frame)
  const step = previewDelta(edits, next, dragIds);
  cornersBefore();
  if (step.changed) {
    previewChanged(designId, step.changed);
    cornersAfter();
  } else void setWorkingEdits(designId, step.edits).then(cornersAfter);
}

/** When Claude made the latest change to the edits marking this element (none: the user did, or nothing is edited). */
function byClaude(el: Element): { claudeAt?: number } {
  const ids = (el.getAttribute(EDIT_ATTR) ?? '').split(' ').filter(Boolean);
  if (!ids.length) return {};
  let last: VisualEdit | undefined;
  for (const e of currentEdits()) if (ids.includes(e.id) && (!last || e.updatedAt > last.updatedAt)) last = e;
  return last?.by === 'claude' ? { claudeAt: last.updatedAt } : {};
}

/** Applies a change to the selection and hands it to the panel as one undo step. */
function commitPatch(patch: Record<string, string | null>, label: string): void {
  commitEach(() => patch, label);
}
function commitEach(fn: (s: Sel) => Record<string, string | null>, label: string): void {
  if (!sel) return;
  if (!group && !allSelected().every((x) => canKeep(x, x !== sel))) {
    if (sel && canKeep(sel)) notify('Some of the selected elements cannot be found again reliably after a reload, so the change was not made. Try Select similar instead.');
    return;
  }
  const next = applyEach(fn);
  if (next) commit(next, allSelected().length > 1 ? `${label} (${allSelected().length})` : label);
}

/** An element that cannot be found again after a reload cannot keep an edit: say so instead of losing it silently. */
function canKeep(s: Sel, quiet = false): boolean {
  const t = baseFor(s).target;
  if (t.selectors.length || t.all) return true;
  if (!quiet) notify('This element cannot be found again reliably after a reload, so it cannot keep an edit. Try the element around it.');
  return false;
}

/** Delete: elements added by hand are removed; the site's own (and a design's) are taken out of the layout. */
function deleteSelection(): void {
  if (!sel || heldBack()) return;
  const all = group ? [sel] : allSelected();
  const page = (x: Sel) => /^(html|body)$/i.test(x.el.tagName);
  if (all.some(page)) return;
  let next = edits;
  const keep: Sel[] = [];
  for (const one of all) {
    const id = one.pseudo ? null : one.el.getAttribute(ADD_ATTR);
    if (id && next.some((e) => e.id === id)) next = removeAdded(next, id);
    else keep.push(one);
  }
  if (keep.length) {
    if (!group && !keep.every((x) => canKeep(x, x !== sel))) return;
    if (group) next = upsertEdit(next, bases()[0], { display: 'none' }).edits;
    else for (const one of keep) next = upsertEdit(next, baseFor(one), { display: 'none' }).edits;
  }
  const n = all.length;
  const lost = lostNow();
  clearSelection();
  lostSel = lost; // an undo brings it back selected
  commit(next, n > 1 ? `Delete (${n})` : 'Delete');
}

/**
 * Adds a new element, then selects it: before, after or inside the selected element, or another one (at: its tree
 * id), or free: floating where the person is looking (on the page itself, so it stays put when they scroll, and can
 * be dragged anywhere).
 */
/**
 * Adds what the Claude box made (docs/spec-claude-box.md): every item in one change (one undo step), together with its
 * other changes (`base`: the edits with them made). An item goes free (floating on top), or next to a tree id; `repeat`
 * puts it next to every element like that one instead (the pattern Select similar uses, built here), also ones loaded
 * later. A follow-up also changes or removes elements added earlier (by edit id). Nothing becomes selected (the box's
 * conversation stays the one shown); the page scrolls to show what was added.
 */
function addItems(items: AddItem[], label: string, changes: { id: string; css: Record<string, string>; text?: string }[] = [], remove: string[] = [], base?: VisualEdit[]): void {
  let next = base ? validateEdits(base) : edits;
  for (const id of remove) if (next.some((e) => e.id === id && e.insert)) next = removeAdded(next, id);
  for (const c of changes) {
    const e = next.find((x) => x.id === c.id && x.insert);
    if (e) next = upsertEdit(next, { editId: e.id, target: e.target, label: e.label, origin: e.origin }, c.css, { ...(c.text !== undefined ? { text: c.text } : {}), by: 'claude' }).edits;
  }
  const added: string[] = [];
  let floating = 0;
  for (const item of items.slice(0, MAX_ADD_ELEMENTS)) {
    const r = addOne(next, item, item.at === 'free' ? floating++ : 0);
    if (!r) continue;
    next = r.edits;
    added.push(r.editId);
  }
  if (next === edits) return;
  edits = next;
  void setWorkingEdits(designId, next).then(() => {
    post({ t: 'commit', edits: next, label });
    const el = added[0] ? document.querySelector(`[${ADD_ATTR}="${added[0]}"]`) : null;
    if (el) bringIntoView(el);
    sendInfo();
  });
}

/** One item added to `list` (nth: how many floating ones came before it, so they do not cover each other). */
function addOne(list: VisualEdit[], item: AddItem, nth: number): { edits: VisualEdit[]; editId: string } | null {
  let kind = item.kind;
  let host: Element;
  let where = item.position;
  let spot: Record<string, string> = {};
  if (item.at === 'free') {
    host = document.body;
    where = 'inside';
    spot = freeSpot(kind, nth);
  } else if (item.at) {
    const s = fromId(item.at.id);
    if (!s || s.pseudo || !s.el.isConnected) {
      notify('The place it was meant for is no longer on the page.');
      return null;
    }
    host = s.el;
  } else {
    if (!sel || sel.pseudo) return null;
    host = sel.el;
  }
  // the page itself only takes new elements inside it
  if (/^(html|body)$/i.test(host.tagName)) {
    host = document.body;
    where = 'inside';
  }
  if (!canKeep({ el: host })) return null;
  const anchor = baseFor({ el: host }).target;
  // repeating: next to every element like the host; when there is nothing else like it, once
  let repeat: { each: string; every?: number } | undefined;
  if (item.repeat && item.at !== 'free') {
    const like = similarOf(host);
    if (like) repeat = { each: like.selector, ...(item.repeat.every ? { every: item.repeat.every } : {}) };
    else notify('Nothing else like that part was found, so it was added once.', host);
  }
  // what it does: the parts of the page it names (tree ids) become targets, then everything is checked
  const b = item.behavior ? cleanBehavior(withTargets(item.behavior), true, (t) => (t && typeof t === 'object' ? (t as EditTarget) : null)) : null;
  if (item.behavior && !b) notify('It was added, but what it should do could not be set up.');
  // ones with controls or a bar inside go in a box (never in a line of text or a button)
  if (b && BOX_TYPES.includes(b.type)) kind = 'box';
  // it starts out in the page's look (a button like the buttons near it, theme included); given styles go on top
  const near = where === 'inside' ? host : (host.parentElement ?? host);
  const look = { ...pageLookFor(kind, near), ...(item.css ?? {}), ...spot };
  const r = addElement(list, anchor, kind, where, look, item.text, repeat, item.id);
  return b ? { edits: upsertEdit(r.edits, { editId: r.editId, target: anchor, label: '', origin: 'site' }, {}, { behavior: b }).edits, editId: r.editId } : r;
}

/** A behaviour's parts of the page, from tree ids to targets that find them again (the rest unchanged). */
function withTargets(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };
  for (const k of ['to', 'target']) {
    const v = out[k];
    if (v && typeof v === 'object' && 'id' in v) {
      const s = fromId(String((v as { id: unknown }).id));
      out[k] = s && !s.pseudo ? editOf(s)?.target ?? buildTarget(s.el) : null;
    }
  }
  return out;
}

/** Where a free element goes: in the middle of what the person is looking at, a third of the way down (the n-th a little lower). */
function freeSpot(kind: InsertKind, nth = 0): Record<string, string> {
  const w = Math.min(360, Math.round(innerWidth * 0.8));
  // the point in the window it should show at, then in the coordinates of what it is positioned against: the page
  // itself, or the body (or <html>) when the site makes that a positioning box (position, a transform, a filter …)
  const x = (document.documentElement.clientWidth - w) / 2;
  const y = innerHeight / 3 + nth * 36;
  const box = [document.body, document.documentElement].find(holdsAbsolute);
  const r = box?.getBoundingClientRect();
  const left = Math.max(8, Math.round(box && r ? x - r.left - box.clientLeft + box.scrollLeft : scrollX + x));
  const top = Math.max(8, Math.round(box && r ? y - r.top - box.clientTop + box.scrollTop : scrollY + y));
  return { position: 'absolute', left: `${left}px`, top: `${top}px`, 'z-index': '10', margin: '0', ...(kind === 'divider' || kind === 'box' ? { width: `${w}px` } : { 'max-width': `${w}px` }) };
}

/** Does an element position its absolutely positioned children (a containing block for them)? */
function holdsAbsolute(el: Element): boolean {
  const cs = getComputedStyle(el);
  return cs.position !== 'static' || cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain) || /transform|perspective|filter/.test(cs.willChange);
}

/**
 * How the page looks, for the Claude box to match it (also with nothing selected): its background, text colour and
 * fonts, its headings, links and one real button.
 */
function pageLook(): string {
  const cs = (el: Element | null) => (el ? getComputedStyle(el) : null);
  const shown = (sel: string) => [...document.querySelectorAll(sel)].find((el) => isEditable(el) && el.getClientRects().length > 0) ?? null;
  const body = cs(document.body)!;
  const html = cs(document.documentElement)!;
  const bg = /rgba\(0, 0, 0, 0\)|transparent/.test(body.backgroundColor) ? html.backgroundColor : body.backgroundColor;
  const lines = [`Page: background ${bg}${body.backgroundImage !== 'none' ? ' with a picture or gradient' : ''}; text ${body.color}; font ${body.fontFamily.slice(0, 80)} ${body.fontSize}`];
  const h = shown('h1, h2');
  const hs = cs(h);
  if (hs) lines.push(`Headings: ${hs.fontFamily.slice(0, 80)}, ${hs.fontWeight}, ${hs.color}`);
  const a = cs(shown('a[href]'));
  if (a) lines.push(`Links: ${a.color}`);
  const btn = cs(shown('button, [role="button"], a[class*="btn"], a[class*="button"]'));
  if (btn) lines.push(`A button: background ${btn.backgroundColor}, text ${btn.color}, padding ${btn.padding}, corners ${btn.borderRadius}, border ${btn.border.slice(0, 60)}`);
  return lines.join('\n');
}

/**
 * Parts of the page that repeat (a video card, a product tile, a list row), largest first, with how many there are:
 * The Claude box can put one next to each ("each:<ref>"). Cheap: one look per kind of element, at most 40.
 */
function repeatingParts(): { el: Element; count: number }[] {
  const seen = new Set<string>();
  const out: { el: Element; count: number; area: number }[] = [];
  let looks = 0;
  const all = (document.body ?? document.documentElement).querySelectorAll('*'); // a frameset or XML page has no body
  for (let i = 0; i < all.length && i < 5000 && looks < 40; i++) {
    const el = all[i];
    if (!isEditable(el) || el.hasAttribute(ADD_ATTR) || el.closest(`[${ADD_ATTR}]`)) continue;
    const sig = `${el.tagName}.${(typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '') || ''}`;
    if (seen.has(sig)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 20) continue;
    seen.add(sig);
    looks++;
    const like = similarOf(el);
    if (like && like.count >= 3) out.push({ el, count: like.count, area: r.width * r.height });
  }
  // an item's insides repeat too (each card's title): the outermost of those is meant, so nested ones are left out
  const kept = out.sort((a, b) => b.area - a.area).filter((p, i, list) => !list.slice(0, i).some((q) => q.el.contains(p.el) || p.el.contains(q.el)));
  return kept.slice(0, 8);
}

/** What is inside the selected element worth naming (its buttons, links, items): "between each button" needs them. */
function partsInside(el: Element): Element[] {
  const out: Element[] = [];
  for (const c of el.querySelectorAll('a[href],button,[role="button"],li,img,h1,h2,h3,h4,p,figure')) {
    if (!isEditable(c) || out.some((o) => o.contains(c)) || c.getClientRects().length === 0) continue;
    out.push(c);
    if (out.length >= 16) break;
  }
  return out;
}

/** The parts of a page worth naming when placing something: its landmarks and headings (and elements added here). */
const OUTLINE_TAGS = /^(HEADER|NAV|MAIN|SECTION|ARTICLE|ASIDE|FOOTER|H1|H2|H3|FORM|FIGURE|UL|OL|TABLE)$/;
const OUTLINE_MAX = 40;

/**
 * The page for the Claude box: its main parts, in page order and nested, each with a ref (r1, r2, …) Claude can
 * place a new element next to; mostly what is on screen, and the big parts around it. refs: each ref's tree id.
 */
function pageOutline(): { text: string; refs: Record<string, string>; bases: Record<string, EditBase> } {
  const vh = innerHeight;
  const found: Element[] = [];
  for (const el of (document.body ?? document.documentElement).querySelectorAll('*')) {
    if (!OUTLINE_TAGS.test(el.tagName) && !el.hasAttribute(ADD_ATTR) && !/^(banner|navigation|main|contentinfo|region)$/.test(el.getAttribute('role') ?? '')) continue;
    if (!isEditable(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 12) continue;
    found.push(el);
    if (found.length >= 400) break;
  }
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < vh;
  };
  const shown = found.filter(onScreen).slice(0, OUTLINE_MAX - 12);
  const keep = new Set([...shown, ...found.filter((el) => !onScreen(el)).slice(0, OUTLINE_MAX - shown.length)]);
  const chosen = found.filter((el) => keep.has(el));
  const refs: Record<string, string> = {};
  const lines = chosen.map((el, i) => {
    const ref = `r${i + 1}`;
    refs[ref] = idOf(el);
    const r = el.getBoundingClientRect();
    let depth = 0;
    for (let n = el.parentElement; n && depth < 3; n = n.parentElement) if (keep.has(n)) depth++;
    const what = `${labelOf(el).label} <${el.tagName.toLowerCase()}>${addedNote(el)}`;
    return `${'  '.repeat(depth)}${ref}: ${what}, ${Math.round(r.width)}x${Math.round(r.height)}px, top ${Math.round(r.top + scrollY)}px${onScreen(el) ? ', on screen' : ''}`;
  });
  // what is inside the selection, and the parts that repeat (one can go next to each)
  let n = chosen.length;
  const named = (el: Element, note = '') => {
    const ref = `r${++n}`;
    refs[ref] = idOf(el);
    const r = el.getBoundingClientRect();
    return `${ref}: ${labelOf(el).label} <${el.tagName.toLowerCase()}>${addedNote(el)}${note}, ${Math.round(r.width)}x${Math.round(r.height)}px, top ${Math.round(r.top + scrollY)}px`;
  };
  if (sel && !sel.pseudo && !/^(html|body)$/i.test(sel.el.tagName)) {
    const inside = partsInside(sel.el);
    if (inside.length) lines.push('Inside the selected element:', ...inside.map((el) => `  ${named(el)}`));
  }
  const repeating = repeatingParts();
  if (repeating.length) lines.push('Parts that repeat (one of each shown):', ...repeating.map((p) => `  ${named(p.el, ` ×${p.count}, repeats (more may load as you scroll)`)}`));
  const height = document.documentElement.scrollHeight;
  const head = `The user is looking at ${Math.round(scrollY)}-${Math.round(scrollY + vh)}px of a page ${height}px tall, ${document.documentElement.clientWidth}px wide.`;
  // what a change to each part keeps (parts that cannot be found again after a reload are only places)
  const bases: Record<string, EditBase> = { page: baseFor({ el: document.body }) };
  for (const [ref, id] of Object.entries(refs)) {
    const el = fromId(id)?.el;
    const b = el ? baseFor({ el }) : null;
    if (b?.target?.selectors?.length) bases[ref] = b;
  }
  return { text: [head, ...lines].join('\n'), refs, bases };
}

// ------------------------------------------------------------------------------------------- moving in the layout

/** Containers whose children must be of certain kinds (a table row holds cells): only those can be dropped in. */
function fitsIn(container: Element | null, el: Element): boolean {
  if (!container) return false;
  const c = container.tagName;
  const t = el.tagName;
  if (/^(TABLE|THEAD|TBODY|TFOOT)$/.test(c)) return /^(TR|THEAD|TBODY|TFOOT|CAPTION|COLGROUP)$/.test(t);
  if (c === 'TR') return /^(TD|TH)$/.test(t);
  if (/^(TD|TH|TR)$/.test(t)) return /^(TR|TBODY|THEAD|TFOOT|TABLE)$/.test(c);
  if (/^(SELECT|DATALIST|OPTGROUP)$/.test(c)) return false;
  return c !== 'HTML' && canHold(container);
}

export interface Drop {
  anchor: Element;
  position: MovePosition;
  /** It can be kept there (the spot can be found again after a reload, and the element fits in it). */
  ok: boolean;
  /** It is already there. */
  same: boolean;
  why?: string;
}

const containerOf = (anchor: Element, position: MovePosition) => (position === 'first' || position === 'last' ? anchor : anchor.parentElement);

function isAt(el: Element, anchor: Element, position: MovePosition): boolean {
  const sib = (n: Element | null, dir: 'previousElementSibling' | 'nextElementSibling') => n?.[dir] ?? null;
  if (position === 'before') return sib(anchor, 'previousElementSibling') === el;
  if (position === 'after') return sib(anchor, 'nextElementSibling') === el;
  if (position === 'first') return anchor.firstElementChild === el;
  return anchor.lastElementChild === el;
}

function describeDrop(el: Element, anchor: Element, position: MovePosition): Drop {
  const base = { anchor, position, same: isAt(el, anchor, position) };
  if (anchor === el || el.contains(anchor)) return { ...base, ok: false, why: 'Not inside itself' };
  if (!fitsIn(containerOf(anchor, position), el)) return { ...base, ok: false, why: 'It does not fit there' };
  let findable = keepCache.get(anchor);
  if (findable === undefined) {
    findable = anchor.hasAttribute(ADD_ATTR) || withHome(() => buildTarget(anchor)).selectors.length > 0;
    keepCache.set(anchor, findable);
  }
  if (!findable) return { ...base, ok: false, why: 'That spot cannot be found again after a reload' };
  return { ...base, ok: true };
}
/** Whether a drop spot can be found again, per drag (working it out moves nothing, but queries the page). */
const keepCache = new Map<Element, boolean>();
export const resetDropCache = (): void => keepCache.clear();

/** Where a dragged element would land if dropped at this point (null: nowhere sensible). */
export function dropAt(x: number, y: number, dragged: Element): Drop | null {
  const outer = (el: Element) => (el instanceof SVGElement && el.ownerSVGElement ? (() => { let s = el.ownerSVGElement!; while (s.ownerSVGElement) s = s.ownerSVGElement; return s; })() : el);
  const stack: Element[] = [];
  for (const raw of elementsAt(x, y)) {
    const el = outer(raw);
    if (stack.includes(el) || el === document.documentElement || !isEditable(el)) continue;
    if (ui && (el === ui.host || ui.host.contains(el))) continue;
    if (el === dragged || dragged.contains(el)) continue;
    stack.push(el);
  }
  // the frontmost element that counts in this view (Visual elements: things that draw, and boxes holding them)
  const t = stack.find((el) => el === document.body || !visualMode || isVisual(el) || inVisualTree(el));
  if (!t) return null;
  const r = t.getBoundingClientRect();
  const dr = dragged.getBoundingClientRect();
  // over a box's own empty area (between or around its children): next to the child nearest the pointer, or into it
  const roomy = canHold(t) && (t === document.body || (r.width > Math.min(dr.width, 400) * 1.15 && r.height > Math.min(dr.height, 200) * 1.15 && r.height > 32));
  const ex = Math.min(20, r.width * 0.2);
  const ey = Math.min(14, r.height * 0.2);
  const inner = roomy && (t === document.body || (x > r.left + ex && x < r.right - ex && y > r.top + ey && y < r.bottom - ey));
  if (inner) {
    const kids = [...t.children].filter((c) => c !== dragged && isEditable(c) && !(ui && c === ui.host) && c.getClientRects().length > 0);
    if (!kids.length) return describeDrop(dragged, t, 'last');
    let best = kids[0];
    let bestD = Infinity;
    for (const k of kids) {
      const kr = k.getBoundingClientRect();
      const dx = Math.max(kr.left - x, 0, x - kr.right);
      const dy = Math.max(kr.top - y, 0, y - kr.bottom);
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    const kr = best.getBoundingClientRect();
    const before = inRow(best) ? x < kr.left + kr.width / 2 : y < kr.top + kr.height / 2;
    return describeDrop(dragged, best, before ? 'before' : 'after');
  }
  if (t === document.body) return null;
  const before = inRow(t) ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
  return describeDrop(dragged, t, before ? 'before' : 'after');
}

/**
 * Runs fn with the selected element back where it was before it was moved (where it is on a fresh load), so selectors
 * built in fn describe the page as the next visit will find it. Synchronous: nothing is painted in between.
 */
function withHome<T>(fn: () => T): T {
  const el = sel?.el;
  const id = el?.getAttribute(MOVE_ATTR);
  const home = id ? movedHome(id) : null;
  if (!el || !home || !home.parent.isConnected) return fn();
  const now = { parent: el.parentNode!, next: el.nextSibling };
  const next = home.next && home.next.parentNode === home.parent ? home.next : null;
  home.parent.insertBefore(el, next);
  try {
    return fn();
  } finally {
    if (now.parent.isConnected) now.parent.insertBefore(el, now.next && now.next.parentNode === now.parent ? now.next : null);
  }
}

/** Moves the selected element in the layout (the element itself), as one undo step. */
function moveTo(anchor: Element, position: MovePosition, label = 'Move'): void {
  if (!sel || sel.pseudo || allSelected().length > 1 || group) return;
  const el = sel.el;
  keepCache.clear();
  const drop = describeDrop(el, anchor, position);
  if (!drop.ok) return void notify(drop.why === 'That spot cannot be found again after a reload' ? 'That spot cannot be found again after a reload, so the move could not be kept. Try placing it next to something else.' : `It cannot go there: ${drop.why?.toLowerCase()}.`);
  if (drop.same) return;
  const addedId = el.getAttribute(ADD_ATTR);
  const added = addedId ? edits.find((e) => e.id === addedId && e.insert) : undefined;
  if (added) {
    // an element added by hand is placed by its own anchor: that changes instead
    let a = anchor;
    let pos: InsertPosition;
    if (position === 'first') {
      const first = [...anchor.children].find((c) => c !== el);
      if (first) {
        a = first;
        pos = 'before';
      } else pos = 'inside';
    } else pos = position === 'last' ? 'inside' : position;
    const t = buildTarget(a);
    if (!t.selectors.length) return void notify('That spot cannot be found again after a reload, so the move could not be kept.');
    const target: EditTarget = { selectors: t.selectors, tag: t.tag, ...(t.text ? { text: t.text } : {}), ...(t.hint ? { hint: t.hint } : {}) };
    commit(edits.map((e) => (e.id === added.id ? { ...e, target, insert: { kind: added.insert!.kind, position: pos }, updatedAt: Date.now() } : e)), label);
    return;
  }
  if (!canKeep(sel)) return;
  const to = withHome(() => buildTarget(anchor));
  const t: EditTarget = { selectors: to.selectors, tag: to.tag, ...(to.text ? { text: to.text } : {}), ...(to.hint ? { hint: to.hint } : {}) };
  const base = baseFor(sel);
  const offset: Record<string, string | null> = editOf(sel)?.css.translate ? { translate: null } : {}; // a place in the layout replaces a free offset
  commit(upsertEdit(edits, base, offset, { move: { to: t, position } }).edits, label);
}

/** The element's neighbours that are on the page (not hidden, not ours). */
function shownSibling(el: Element, dir: 'previousElementSibling' | 'nextElementSibling'): Element | null {
  for (let n = el[dir]; n; n = n[dir]) if (isEditable(n) && !(ui && n === ui.host) && n.getClientRects().length > 0) return n;
  return null;
}

function moveStep(dir: MoveStep): void {
  if (!sel || sel.pseudo) return;
  const el = sel.el;
  const say = (text: string, out = false) => (panelAsked ? post({ t: 'moveProblem', text, ...(out ? { out: true } : {}) }) : notify(text));
  if (allSelected().length > 1 || group) return say('Select one element to move it in the layout.');
  if (dir === 'earlier' || dir === 'later') {
    const n = shownSibling(el, dir === 'earlier' ? 'previousElementSibling' : 'nextElementSibling');
    if (!n) return say(dir === 'earlier' ? 'It is already first in its box. Move it out of its box to move it further.' : 'It is already last in its box. Move it out of its box to move it further.', true);
    return moveTo(n, dir === 'earlier' ? 'before' : 'after', dir === 'earlier' ? 'Move earlier' : 'Move later');
  }
  if (dir === 'out') {
    const p = el.parentElement;
    if (!p || p === document.body || p === document.documentElement) return say('It is not inside a box it can move out of.');
    return moveTo(p, 'after', 'Move out of its box');
  }
  const prev = shownSibling(el, 'previousElementSibling');
  if (!prev || !canHold(prev)) return say('There is no box just before it to move it into.');
  moveTo(prev, 'last', 'Move into the box before');
}

/** Puts a moved element back where it was. */
function unmove(): void {
  if (!sel) return;
  const e = editOf(sel);
  if (!e?.move) return;
  commit(upsertEdit(edits, baseFor(sel), {}, { move: null }).edits, 'Put back');
}

/**
 * The element the selection overlaps most (not one it is in or one inside it), sampled at its middle and near its
 * corners: what "above it" and "behind it" refer to.
 */
function overlapping(s: Sel): Element | null {
  const r = s.el.getBoundingClientRect();
  if (s.pseudo || r.width < 1 || r.height < 1) return null;
  let best: Element | null = null;
  let most = 0;
  const seen = new Set<Element>();
  for (const [fx, fy] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
    for (const el of document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el === s.el || el.contains(s.el) || s.el.contains(el) || !isEditable(el)) continue;
      const o = el.getBoundingClientRect();
      const area = Math.max(0, Math.min(r.right, o.right) - Math.max(r.left, o.left)) * Math.max(0, Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top));
      if (area > most) {
        most = area;
        best = el;
      }
    }
  }
  return best;
}

/**
 * The z-index that decides how `el` stacks against an element elsewhere in the page: the outermost one set in its
 * branch below the element both sit in (an inner one only counts inside that branch). 0 when none is set.
 */
function branchZ(el: Element, common: Element | null): number {
  let z = 0;
  for (let n: Element | null = el; n && n !== common; n = n.parentElement) {
    const v = parseInt(getComputedStyle(n).zIndex);
    if (!Number.isNaN(v)) z = v;
  }
  return z;
}

/** What an element is, without its words ("Card", not "Card · The title of the card"): for short notes. */
const kindName = (el: Element): string => labelOf(el).label.split(' · ')[0];

/** Does it keep what is inside it stacked among themselves (a stacking context), apart from the rest of the page? */
function ownStacking(el: Element): boolean {
  const cs = getComputedStyle(el);
  const parent = el.parentElement ? getComputedStyle(el.parentElement).display : '';
  return (
    (cs.zIndex !== 'auto' && (cs.position !== 'static' || /flex|grid/.test(parent))) ||
    parseFloat(cs.opacity) < 1 ||
    cs.transform !== 'none' ||
    cs.filter !== 'none' ||
    cs.isolation === 'isolate' ||
    cs.mixBlendMode !== 'normal' ||
    /paint|layout|strict|content/.test(cs.contain) ||
    cs.position === 'fixed' ||
    cs.position === 'sticky'
  );
}

/** Stacking: a step, in front of or behind what it overlaps (or one element), or to the front or back of all of it. */
type StackDir = 'above' | 'behind' | 'forward' | 'backward' | 'front' | 'back';

/**
 * What the selection overlaps on the page (up to four, most overlapped first), and whether it is drawn in front of
 * each where they overlap (from what the browser draws there: absent when that cannot be told).
 */
function overlapsOf(s: Sel): { el: Element; front?: boolean }[] {
  const r = s.pseudo ? selectedDecorationRect(s.el, s.pseudo) : s.el.getBoundingClientRect();
  if (!r || r.width < 1 || r.height < 1) return [];
  // what is part of it (a decoration's own element is where it is drawn; its contents are its neighbours)
  const mine = (el: Element) => (s.pseudo ? el === s.el || el.contains(s.el) : el === s.el || el.contains(s.el) || s.el.contains(el));
  const found = new Map<Element, { area: number; front?: boolean }>();
  for (const [fx, fy] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
    const stack = document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy);
    // where it is in what is drawn at this point (a decoration counts as its element)
    const at = stack.findIndex((el) => (s.pseudo ? el === s.el : el === s.el || s.el.contains(el)));
    stack.forEach((el, i) => {
      if (mine(el) || !isEditable(el) || el === document.body || el === document.documentElement) return;
      const o = el.getBoundingClientRect();
      // a big box around much more than it (a page section) is what it sits in, not something it overlaps
      if (o.width * o.height > r.width * r.height * 25) return;
      const area = Math.max(0, Math.min(r.right, o.right) - Math.max(r.left, o.left)) * Math.max(0, Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top));
      if (area < 4) return;
      const was = found.get(el);
      const front = at >= 0 ? at < i : was?.front;
      found.set(el, { area: Math.max(area, was?.area ?? 0), ...(front !== undefined ? { front } : {}) });
    });
  }
  // the outermost of nested ones (a button and its label are one thing to stack against)
  const list = [...found.keys()].filter((el) => ![...found.keys()].some((o) => o !== el && o.contains(el)));
  return list.sort((a, b) => found.get(b)!.area - found.get(a)!.area).slice(0, 4).map((el) => ({ el, ...(found.get(el)!.front !== undefined ? { front: found.get(el)!.front } : {}) }));
}

/**
 * Stacking: one step forward or back; in front of or behind what it overlaps most (or the one named); or in front of
 * or behind everything it overlaps.
 */
function stackSelection(dir: StackDir, only?: Element): void {
  if (!sel) return;
  const cs = getComputedStyle(sel.el, sel.pseudo);
  const own = parseInt(cs.zIndex) || 0;
  // z-index only works on a positioned element: a static one becomes relative (it stays where it is)
  const needPos: Record<string, string> = cs.position === 'static' ? { position: 'relative' } : {};
  let z = dir === 'forward' ? own + 1 : own - 1;
  if (dir !== 'forward' && dir !== 'backward') {
    const ahead = dir === 'above' || dir === 'front';
    const others = only ? [only] : dir === 'front' || dir === 'back' ? overlapsOf(sel).map((o) => o.el) : [overlapping(sel)].filter((x): x is Element => !!x);
    if (!others.length) return notify('It does not overlap anything else.');
    z = ahead ? own : own - 1;
    for (const other of others) {
      let common: Element | null = other.parentElement;
      while (common && !common.contains(sel.el)) common = common.parentElement;
      // inside a box with its own stacking order, its z-index only counts within that box: say which box to move
      // (a decoration's own element is where it starts)
      for (let n = sel.pseudo ? sel.el : sel.el.parentElement; n && n !== common; n = n.parentElement) {
        if (!ownStacking(n)) continue;
        const box = kindName(n);
        return notify(`It sits inside ${box}, which keeps its own stacking order, so it cannot go ${ahead ? 'in front of' : 'behind'} the ${kindName(other)} by itself. Select ${box} and try again.`, n);
      }
      const theirs = branchZ(other, common);
      z = ahead ? Math.max(z, theirs + 1) : Math.min(z, theirs - 1);
    }
  }
  commitPatch({ 'z-index': String(z), ...needPos }, { above: 'Bring in front', behind: 'Send behind', forward: 'Bring forward', backward: 'Send backward', front: 'To the front', back: 'To the back' }[dir]);
}

/** Does a change made here hide it? */
function hiddenByUs(s: Sel): boolean {
  const c = editOf(s)?.css;
  return c?.visibility === 'hidden' || c?.display === 'none';
}

/** The tree's eye: hides it (its space stays; a design's decoration goes entirely), or shows it again. */
function toggleHidden(id: string): void {
  const s = fromId(id);
  if (!s || !canKeep(s)) return;
  const own = hiddenByUs(s);
  const patch: Record<string, string | null> = own ? { visibility: null, display: null } : s.pseudo || originOf(s.el) === 'webloom' ? { display: 'none' } : { visibility: 'hidden' };
  const label = `${own ? 'Show' : 'Hide'} ${s.pseudo ? 'decoration' : labelOf(s.el).label}`.slice(0, 80);
  const next = upsertEdit(edits, baseFor(s), patch).edits;
  edits = next;
  void setWorkingEdits(designId, next).then(() => {
    post({ t: 'commit', edits: next, label });
    sendInfo();
    // its row (in the list it is in) shows the eye closed or open
    const p = s.pseudo ? s.el : visualMode ? visualParent(s.el) : s.el.parentElement;
    if (p) post({ t: 'treeChanged', ids: [idOf(p)] });
    refreshRows();
  });
}

function commit(next: VisualEdit[], label: string): void {
  edits = next;
  dragIds.clear();
  ui?.release();
  // send THIS change's list (a later change may replace `edits` before pictures finish loading)
  void setWorkingEdits(designId, next).then(() => {
    post({ t: 'commit', edits: next, label });
    sendInfo();
  });
}

/** Small controls and pieces of text (not boxes): how their words look reaches the words inside them (edits.ts). */
const WORDS_KINDS = ['button', 'link', 'text', 'heading'];
function withWords(t: EditTarget, s: Sel): EditTarget {
  return !s.pseudo && !t.words && WORDS_KINDS.includes(labelOf(s.el).kind) ? { ...t, words: true } : t;
}

function baseFor(s: Sel): EditBase {
  const memo = dragMemoNow();
  const key = s.pseudo ?? '';
  const known = memo?.bases.get(s.el)?.[key];
  if (known) return known;
  const e = editOf(s);
  const base = { editId: e?.id, target: withWords(e?.target ?? (sel && same(s, sel) ? selTarget : null) ?? buildTarget(s.el, s.pseudo), s), label: s.pseudo ? 'Decoration' : labelOf(s.el).label, origin: s.pseudo ? decoOrigin(s.el, s.pseudo) : originOf(s.el) };
  if (memo) memo.bases.set(s.el, { ...memo.bases.get(s.el), [key]: base });
  return base;
}

/**
 * While a handle is dragged on the page: what each step is written to (each element's base, the group's scope) is
 * worked out once, not on every pointer move (finding an element's selector searches the page). The kept edits do
 * not change during a drag; if they do (the panel), it is worked out afresh. Dropped before the drag is kept.
 */
let dragMemo: { edits: VisualEdit[]; bases: Map<Element, Partial<Record<string, EditBase>>>; scope?: GroupScope } | null = null;
const dragMemoNow = () => (dragMemo && dragMemo.edits === edits ? dragMemo : null);
function memoDrag(on: boolean): void {
  dragMemo = on ? { edits, bases: new Map() } : null;
}

function currentTranslate(s: Sel): [number, number] {
  const v = getComputedStyle(s.el, s.pseudo).translate;
  if (!v || v === 'none') return [0, 0];
  const [x, y] = v.split(/\s+/).map((n) => parseFloat(n) || 0);
  return [x ?? 0, y ?? 0];
}

// ------------------------------------------------------------------------------------------- the tree


function nodeFor(el: Element): TreeNode {
  const { kind, label, detail } = labelOf(el);
  const cs = getComputedStyle(el);
  const kids = (visualMode ? hasVisualChild(el, isEditable) : [...el.children].some(isEditable)) || decorationsOf(el).length > 0 || (el === document.body && decorationsOf(document.documentElement).length > 0);
  // hidden: by its own style, or not shown at all right now (inside something hidden, like a hover preview that closed)
  const hidden = cs.display === 'none' || cs.visibility === 'hidden' || (visualMode && el !== document.body && el.getClientRects().length === 0);
  return {
    id: idOf(el),
    kind,
    label,
    detail,
    origin: originOf(el),
    hasChildren: kids,
    ...(hidden ? { hidden: true } : {}),
    ...(hidden && hiddenByUs({ el }) ? { hiddenByYou: true } : {}),
    ...(el.hasAttribute(EDIT_ATTR) ? { edited: true, ...(byClaude(el).claudeAt ? { byClaude: true } : {}) } : {}),
    ...(visualMode && !hidden && el !== document.body && !isVisual(el) ? { layout: true } : {}),
    ...withText(bgOf(el, cs), kind, cs),
  };
}

/** Text (a paragraph, a heading, a link): the swatch shows its text colour, on its background colour if it has one. */
function withText(b: Pick<TreeNode, 'bg'>, kind: TreeNode['kind'], cs: CSSStyleDeclaration): Pick<TreeNode, 'bg'> {
  if (kind !== 'text' && kind !== 'heading' && kind !== 'link') return b;
  // the "A" in the text colour, on its own background colour (none: on the "none" checkerboard)
  const on = b.bg?.color && !b.bg.color.includes('gradient') ? b.bg.color : undefined;
  return { bg: { ...(on ? { color: on } : {}), text: cs.color } };
}

/**
 * What an element's background is, for the tree's swatch: a video, a picture, a gradient or a colour (none: clear).
 * A decoration (`deco`: its ::before / ::after) shows only its own background: what the element holds is not its.
 */
function bgOf(el: Element, cs: CSSStyleDeclaration, deco = false): Pick<TreeNode, 'bg'> {
  if (!deco && (el.tagName === 'VIDEO' || (el.tagName === 'IFRAME' && /youtube|vimeo|player|video/i.test(el.getAttribute('src') ?? '')))) return { bg: { video: true } };
  const img = cs.backgroundImage;
  if (img && img !== 'none') {
    if (/url\(/i.test(img)) {
      // a picture, and what the box shows behind it: a gradient layer under the picture, or its colour
      const under = /(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)/.exec(img)?.[0];
      const color = under && under.length <= 400 ? under : alphaOf(cs.backgroundColor) > 0 ? cs.backgroundColor : '';
      return { bg: { image: true, ...(color ? { color } : {}) } };
    }
    // a gradient, as itself (only the gradient: nothing else of the page's value is passed on)
    const g = /^(?:repeating-)?(?:linear|radial|conic)-gradient\([^;{}]*\)$/.exec(img.trim())?.[0];
    if (g && g.length <= 400) return { bg: { color: g } };
  }
  // any colour of its own is shown as that colour (the panel shows how strong it is)
  if (alphaOf(cs.backgroundColor) > 0) return { bg: { color: cs.backgroundColor } };
  // none of its own: a card that shows a picture or a video (its thumbnail) says so; anything else is see-through
  if (!deco && !/^(IMG|PICTURE|SVG|CANVAS|INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.children.length) {
    const media = el.querySelector('video, iframe[src*="youtube" i], iframe[src*="vimeo" i], img, picture, canvas');
    const m = media?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // only when the picture is a good part of it (a card), not for a whole section that happens to hold pictures
    if (media && m && m.width >= 16 && m.width * m.height * 4 >= r.width * r.height) return { bg: { inner: /^(VIDEO|IFRAME)$/.test(media.tagName) ? 'video' : 'image' } };
  }
  return { bg: { transparent: true } };
}

function childrenOf(id: string, want: { start?: number; end?: number; reveal?: string } = {}): { nodes: TreeNode[]; start: number; end: number; total: number } {
  if (id === 'root') return { nodes: document.body ? [nodeFor(document.body)] : [], start: 0, end: 1, total: 1 };
  const s = fromId(id);
  if (!s || s.pseudo) return { nodes: [], start: 0, end: 0, total: 0 };
  // Visual elements: the nearest visual descendants (wrappers in between skipped); All elements: the real children
  // (a control's hover layers are not listed: they are edited through the control's Hover overlay)
  const kids = (visualMode ? visualChildren(s.el, isEditable) : [...s.el.children].filter(isEditable)).filter((k) => !layerOwner(k));
  const shown = want.reveal ? fromId(want.reveal) : null;
  const { start, end } = childRange(kids.length, want, shown && !shown.pseudo ? kids.indexOf(shown.el) : -1);
  const nodes: TreeNode[] = [];
  // The element's own decorations (::before / ::after) are always listed, whichever part of a long child list is
  // loaded: one picked on the page must have a row to show and scroll to, even inside a window far down the list.
  // the page's (html) decorations are listed with the page's (body): html has no row of its own
  const owners = s.el === document.body ? [document.documentElement, s.el] : [s.el];
  for (const o of owners) {
    for (const p of decorationsOf(o)) {
      const where = o === document.documentElement ? ' (page)' : '';
      nodes.push({ id: idOf(o) + p, kind: 'decoration', label: `Decoration · ${p === '::before' ? 'before' : 'after'}${where}`, detail: p, origin: decoOrigin(o, p), hasChildren: false, ...bgOf(o, getComputedStyle(o, p), true), ...(getComputedStyle(o, p).display === 'none' ? { hidden: true, ...(hiddenByUs({ el: o, pseudo: p }) ? { hiddenByYou: true } : {}) } : {}), ...(edits.some((e) => e.target.pseudo === p && (o.getAttribute(EDIT_ATTR) ?? '').includes(e.id)) ? { edited: true } : {}) });
    }
  }
  for (const k of kids.slice(start, end)) nodes.push(nodeFor(k));
  // a hover-only element the site took away while it is being worked on: its row stays where it was, greyed
  const g = holdPlace;
  if (g && !g.root.isConnected && g.parent === s.el && !nodes.some((n) => n.id === g.node.id)) {
    const at = Math.min(nodes.length, Math.max(nodes.length - (end - start), 0) + Math.max(0, g.index - start));
    nodes.splice(at, 0, { ...g.node, hidden: true, gone: true });
  }
  return { nodes, start, end, total: kids.length };
}

/** Elements whose children changed since the last tree refresh (looked at in the timer, not in the observer). */
let changed = new Set<Element>();
/** Visual elements: elements whose class or style changed (only a change in what they show refreshes the tree). */
let restyled = new Set<Element>();
let selGone = false;
/** A design's CSS (or what it inserts) changed: the whole tree and the selection's values are asked again. */
let designChanged = false;
const isDesignStyle = (n: Node) => n instanceof Element && n.tagName === 'STYLE' && n.hasAttribute('data-whimsyweb');
let changeTimer: number | undefined;
function onMutations(records: MutationRecord[]): void {
  ui?.keepOnPage();
  for (const r of records) {
    const t = r.target as Element;
    if (!(t instanceof Element) || t.tagName === 'WW-EDITOR' || (t as HTMLElement).id === 'ww-edits-style') continue;
    const ours = (n: Node) => n instanceof Element && (n.hasAttribute(PROBE_ATTR) || n.id === 'ww-probe-style' || n.tagName === 'WW-EDITOR');
    if (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].length && [...r.addedNodes, ...r.removedNodes].every(ours)) continue;
    if (isDesignStyle(t) || [...r.addedNodes, ...r.removedNodes].some(isDesignStyle)) designChanged = true;
    if (r.type === 'childList') {
      changed.add(t);
      const now = Date.now();
      for (const n of r.addedNodes) if (n instanceof Element && !n.hasAttribute(PROBE_ATTR)) addedAt.set(n, now);
    }
    else {
      // shown just now by taking its hidden attribute away (a preview kept on the page, shown when wanted)
      if (r.attributeName === 'hidden' && !t.hasAttribute('hidden')) addedAt.set(t, Date.now());
      // just after a hover was faked: something its script changed by a class or style (a button's tooltip, which may
      // still be fading in, so not yet visible): it may be what the hover brought (looked at again when it is selected)
      else if (fakeFor && Date.now() - hoverBegan < 3000 && (r.attributeName === 'class' || r.attributeName === 'style') && !t.contains(fakeFor) && !fakeFor.contains(t)) addedAt.set(t, Date.now());
      if (visualMode) restyled.add(t);
    }
  }
  if (sel && !sel.el.isConnected) selGone = true;
  if ((!changed.size && !restyled.size && !selGone && !designChanged) || changeTimer !== undefined) return;
  changeTimer = window.setTimeout(() => {
    changeTimer = undefined;
    const targets = [...changed];
    const styled = [...restyled];
    const gone = selGone;
    const redesigned = designChanged;
    changed = new Set();
    restyled = new Set();
    selGone = false;
    designChanged = false;
    if (targets.length || styled.length || redesigned) invalidateVisual(); // what is visible, and where, may have changed
    const ids = new Set<string>();
    // the list a row of this element is in (Visual elements: the nearest element the tree shows, wrappers skipped)
    const levelOf = (from: Element | null) => {
      let n = from;
      if (visualMode) while (n && n !== document.body && n.isConnected && !inVisualTree(n)) n = n.parentElement;
      const id = n ? nodeIds.get(n) : undefined;
      if (id && expanded.has(String(id))) ids.add(String(id));
    };
    // First which elements really changed what they show (before the walks below ask again and record the new answers):
    // a style change that shows or hides nothing (a progress bar moving) refreshes nothing.
    const flipped = visualMode ? [...new Set([...targets, ...styled])].filter((t) => t.isConnected && visualStateChanged(t)) : [];
    for (const t of targets) levelOf(t); // its own list (or, for a wrapper, the list its children show in)
    for (const t of flipped) {
      levelOf(t.parentElement); // its row appears in, or leaves, the list above it
      levelOf(t); // and what shows inside it changed
    }
    // a new design (a chat's change, another one switched on): every open list, and the selection's values
    if (redesigned) for (const id of expanded) ids.add(id);
    if (ids.size) post({ t: 'treeChanged', ids: [...ids] });
    if (redesigned) refreshStateSheets();
    remeasureDecoration();
    if (gone) reattach();
    else if (redesigned && sel) sendInfo();
  }, 400);
}

// ------------------------------------------------------------------------------------------- the overlay

const STYLE = `
:host { all: initial; }
.box, .chip, .h, .bar, .hint { transition: opacity .18s ease; }
/* Move is open: the element is seen as it is while it is moved (no outline, label or handles on it) */
:host(.moving) .box, :host(.moving) .chip, :host(.moving) .h, :host(.moving) .hint { visibility: hidden !important; }
:host(.quiet) .box { opacity: .14; }
:host(.quiet) .chip, :host(.quiet) .h, :host(.quiet) .hint { opacity: 0; }
:host(.held) .box, :host(.held) .chip, :host(.held) .h, :host(.held) .hint { visibility: hidden; }
.box { position: fixed; pointer-events: none; box-sizing: border-box; border: 2px solid var(--c); border-radius: 3px; box-shadow: 0 0 0 1px rgba(255,255,255,.85), 0 0 0 4px color-mix(in srgb, var(--c) 22%, transparent); display: none; }
.box.hidden-el { border-style: dashed; }
/* a selection only shown on hover, now away: nothing is drawn where it was (it covered the page; off for now) */
/* a selection that is away (shown only on hover): its dashed outline stays where it was; its label is off */
.box.away { border-style: dashed; box-shadow: 0 0 0 1px rgba(255,255,255,.7); opacity: .85; }
.chip.away { display: none !important; }
.box.more { border-style: dashed; box-shadow: 0 0 0 1px rgba(255,255,255,.7); }
.chip { position: fixed; pointer-events: none; display: none; align-items: center; gap: 5px; max-width: 260px; padding: 3px 8px; border-radius: 999px; background: var(--c); color: #fff; font: 600 11.5px/1.3 'Figtree', system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 2px 6px rgba(40,30,60,.25); }
.h { position: fixed; width: 10px; height: 10px; margin: -5px 0 0 -5px; box-sizing: border-box; border: 2px solid var(--c); background: #fffdfb; border-radius: 3px; pointer-events: auto; display: none; touch-action: none; }
.edge { position: fixed; pointer-events: auto; display: none; cursor: move; touch-action: none; }
.rh { position: fixed; width: 10px; height: 10px; margin: -5px 0 0 -5px; box-sizing: border-box; border: 2px solid var(--c); background: #fffdfb; border-radius: 50%; display: none; cursor: pointer; touch-action: none; opacity: 0; transition: opacity .12s ease; pointer-events: none; }
:host(.near) .rh, .rh.on { opacity: 1; pointer-events: auto; }
:host(.quiet) .rh, :host(.quiet) .edge { opacity: 0; pointer-events: none; }
.h[data-h=n], .h[data-h=s] { cursor: ns-resize; } .h[data-h=e], .h[data-h=w] { cursor: ew-resize; }
.h[data-h=nw], .h[data-h=se] { cursor: nwse-resize; } .h[data-h=ne], .h[data-h=sw] { cursor: nesw-resize; }
.ghost { position: fixed; pointer-events: none; box-sizing: border-box; border: 2px solid var(--c); border-radius: 6px; background: color-mix(in srgb, var(--c) 14%, transparent); box-shadow: 0 8px 24px rgba(40,30,60,.25); display: none; opacity: .85; }
.drop { position: fixed; pointer-events: none; display: none; background: #2f9e6e; border-radius: 3px; box-shadow: 0 0 0 2px rgba(255,255,255,.9); }
.drop.bad { background: #c2410c; }
.drop::before, .drop::after { content: ''; position: absolute; width: 8px; height: 8px; border-radius: 50%; background: inherit; box-shadow: 0 0 0 2px rgba(255,255,255,.9); }
.drop.h::before { left: -4px; top: -2.5px; } .drop.h::after { right: -4px; top: -2.5px; }
.drop.v::before { top: -4px; left: -2.5px; } .drop.v::after { bottom: -4px; left: -2.5px; }
.dropbox { position: fixed; pointer-events: none; display: none; box-sizing: border-box; border: 2px dashed #2f9e6e; border-radius: 6px; background: rgba(47,158,110,.07); }
.dropchip { position: fixed; pointer-events: none; display: none; max-width: 300px; padding: 4px 9px; border-radius: 999px; background: #2f9e6e; color: #fff; font: 600 11.5px/1.3 'Figtree', system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 2px 8px rgba(40,30,60,.25); }
.dropchip.bad { background: #c2410c; }
.hint { position: fixed; pointer-events: none; display: none; box-sizing: border-box; border: 2px dashed rgba(122,94,168,.9); border-radius: 4px; box-shadow: 0 0 0 1px rgba(255,255,255,.7); }
.hint span { position: absolute; left: -1.5px; bottom: 100%; margin-bottom: 2px; max-width: 220px; padding: 1px 6px; border-radius: 6px; background: rgba(255,250,246,.92); color: #7a5ea8; font: 600 10.5px/1.5 'Figtree', system-ui, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hint.below span { bottom: auto; top: 100%; margin: 2px 0 0; }
.hint.again span { left: auto; right: -1.5px; } /* the selection's own name sits top left */
.corners { position: fixed; pointer-events: none; box-sizing: border-box; border: 2px dashed #8d6fc4; box-shadow: 0 0 0 1px rgba(255,255,255,.85), inset 0 0 0 1px rgba(255,255,255,.85); opacity: 0; transition: opacity .35s ease; display: none; z-index: 1; }
/* the Corners option in use: only the shape's dashed outline shows (the selection's square outline and handles sat on it) */
:host(.cornering) .box, :host(.cornering) .chip, :host(.cornering) .h { visibility: hidden; }
/* Hover or Focus being edited: no resizing or moving on the page (rounding its corners stays) */
:host(.looking) .h, :host(.looking) .edge { display: none !important; }
.corners.on { opacity: 1; transition: opacity .12s ease; }
/* a drag on the page: over everything, it has the pointer until the drag ends (the page sees none of it) */
.cover { position: fixed; inset: 0; display: none; pointer-events: auto; cursor: move; background: transparent; touch-action: none; }
/* a note about what was just done on the page (under the Edit Bar, or at the top when it is hidden); it goes by itself */
.say { position: fixed; display: none; align-items: flex-start; gap: 8px; max-width: min(360px, calc(100vw - 12px)); box-sizing: border-box; padding: 8px 10px 8px 12px; border-radius: 12px; background: #fffaf6; border: 2px solid #9d86c6; box-shadow: 0 8px 24px rgba(60,40,80,.22); pointer-events: auto; font: 500 12.5px/1.4 'Figtree', system-ui, sans-serif; color: #2b2631; }
.say.open { display: flex; }
.say button { all: unset; cursor: pointer; }
.say .link { color: #5b4386; font-weight: 700; text-decoration: underline; }
.say .close { flex: none; margin-left: auto; padding: 0 2px; font-size: 16px; line-height: 1; color: #6c6475; }
.say .close:hover, .say .link:hover { color: #7a5ea8; }
`;

class Overlay {
  host: HTMLElement;
  private root: ShadowRoot;
  private box: HTMLElement;
  private chip: HTMLElement;
  private handles: HTMLElement[] = [];
  /** Grab strips along the selection's edges: drag one to move it (as the toolbar's Move does). */
  private edges: HTMLElement[] = [];
  /** Round handles just inside the corners (shown while the pointer is over it): drag one inward to round the corners. */
  private rounders: HTMLElement[] = [];
  /** May the selection be moved, and rounded? (from its info) */
  private canEdge = false;
  private canRound = false;
  private raf = 0;
  /** Bumped by every show() and hide(); a loop from an older one stops. */
  private loopGen = 0;
  private drag: { kind: 'move' | 'resize'; h?: string; x: number; y: number; w: number; hgt: number; tx: number; ty: number; ratio: number; pad: [number, number] } | null = null;
  private dragFn: ((one: Sel) => Record<string, string | null>) | null = null;
  /** Where each selected element was offset when the drag started. */
  private starts = new Map<Element, [number, number]>();
  private shown: Sel | null = null;
  /** Dashed outlines for the other selected elements (reused, only drawn when on screen). */
  private others: HTMLElement[] = [];
  /** Moving in the layout: a see-through copy of the outline follows the pointer, a line shows where it would land. */
  private ghost!: HTMLElement;
  private dropLine!: HTMLElement;
  private dropBox!: HTMLElement;
  private dropChip!: HTMLElement;
  private layoutDrag: { drop: Drop | null; started: boolean; cancelled: boolean } | null = null;
  private hintEl!: HTMLElement;
  private hintFor: Element | null = null;
  private hintPrefix = '';
  /** Over the whole window while the selection is dragged on the page (see follow). */
  private cover!: HTMLElement;
  /** The note about what was just done on the page (see say). */
  private sayEl!: HTMLElement;
  private sayTimer = 0;
  /** Where the selection's corners are, shown for a moment while they are changed (see showCorners). */
  private cornersEl!: HTMLElement;
  private cornersTimer = 0;

  constructor() {
    this.host = document.createElement('ww-editor');
    this.host.setAttribute('data-ww', 'editor');
    this.host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;';
    this.root = this.host.attachShadow({ mode: 'closed' }); // closed: the page's scripts can't reach in and press things
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.box = document.createElement('div');
    this.box.className = 'box';
    this.chip = document.createElement('div');
    this.chip.className = 'chip';
    for (const [k, cls] of [['ghost', 'ghost'], ['dropLine', 'drop'], ['dropBox', 'dropbox'], ['dropChip', 'dropchip']] as const) {
      const d = document.createElement('div');
      d.className = cls;
      this[k] = d;
    }
    this.cover = document.createElement('div');
    this.cover.className = 'cover';
    this.sayEl = document.createElement('div');
    this.sayEl.className = 'say';
    this.sayEl.setAttribute('role', 'status');
    this.sayEl.setAttribute('aria-live', 'polite');
    this.cornersEl = document.createElement('div');
    this.cornersEl.className = 'corners';
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'hint';
    this.hintEl.append(document.createElement('span'));
    this.root.append(style, this.hintEl, this.cornersEl, this.box, this.chip, this.sayEl, this.dropBox, this.ghost, this.dropLine, this.dropChip, this.cover);
    for (const side of ['n', 'e', 's', 'w']) {
      const d = document.createElement('div');
      d.className = 'edge';
      d.dataset.e = side;
      d.title = 'Drag to move';
      d.addEventListener('pointerdown', (e) => this.startDrag(e, 'move'));
      this.root.append(d);
      this.edges.push(d);
    }
    for (const corner of ['nw', 'ne', 'se', 'sw']) {
      const d = document.createElement('div');
      d.className = 'rh';
      d.dataset.c = corner;
      d.title = 'Drag inward to round the corners';
      d.addEventListener('pointerdown', (e) => this.startRound(e, corner));
      this.root.append(d);
      this.rounders.push(d);
    }
    for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
      const d = document.createElement('div');
      d.className = 'h';
      d.dataset.h = h;
      d.addEventListener('pointerdown', (e) => this.startDrag(e, 'resize', h));
      this.root.append(d);
      this.handles.push(d);
    }
    (document.body ?? document.documentElement).append(this.host);
    const style2 = document.createElement('style');
    style2.id = 'ww-editor-cursor';
    // the weakest rule on the page (a cascade layer): where the site sets its own cursor (a hand on links, buttons,
    // clickable cards) it shows and can be read as it is; everywhere else, the crosshair. Overriding every cursor meant
    // switching this off to read the site's, which re-styled the whole page twice each time (slow on big pages)
    style2.textContent = '@layer ww-editing-cursor { html.ww-editing, html.ww-editing * { cursor: crosshair; } } html.ww-editing.ww-move-here, html.ww-editing.ww-move-here * { cursor: move !important; }';
    document.documentElement.append(style2);
  }

  /**
   * A change is being made: the outline, its name and the handles fade almost away, so the change itself can be seen
   * (a thin border, a shadow, a colour at the edge); they come back a moment after the last change. keepBar: the change
   * comes from the toolbar's own slider or colour field, which stays.
   */
  private quietTimer = 0;
  /**
   * A change is being dragged (a slider, a colour): the outline is off and not moved, since measuring the element
   * after every step makes the browser lay out the page there and then. It comes back, placed once, when the change
   * is kept or a moment after the last step. keepBar: the toolbar's own slider or colour field, which stays.
   */
  private held = false;
  private holdTimer = 0;
  /**
   * The corners were just changed: a smooth dashed line shows the element's edge with its rounding, for a moment, so
   * it is clear where the corners are (and why a rounding may not show: something inside covers it, or there is no
   * background or border to round).
   */
  /** Shown while live (each frame, so it follows the corners and the element); null: it fades out. */
  private cornersLive: (() => { rect: DOMRect; cs: CSSStyleDeclaration } | null) | null = null;
  private cornersRaf = 0;
  liveCorners(get: (() => { rect: DOMRect; cs: CSSStyleDeclaration } | null) | null): void {
    this.cornersLive = get;
    this.host.classList.toggle('cornering', !!get);
    cancelAnimationFrame(this.cornersRaf);
    window.clearTimeout(this.cornersTimer);
    const c = this.cornersEl;
    if (!get) {
      c.classList.remove('on');
      this.cornersTimer = window.setTimeout(() => (c.style.display = 'none'), 400);
      return;
    }
    const step = () => {
      if (this.cornersLive !== get) return;
      const now = get();
      if (now) this.drawCorners(now.rect, now.cs);
      else c.classList.remove('on');
      this.cornersRaf = requestAnimationFrame(step);
    };
    step();
  }
  private drawCorners(rect: DOMRect, cs: CSSStyleDeclaration): void {
    Object.assign(this.cornersEl.style, { display: 'block', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderTopLeftRadius: cs.borderTopLeftRadius, borderTopRightRadius: cs.borderTopRightRadius, borderBottomRightRadius: cs.borderBottomRightRadius, borderBottomLeftRadius: cs.borderBottomLeftRadius });
    this.cornersEl.classList.add('on');
  }

  showCorners(rect: DOMRect, cs: CSSStyleDeclaration): void {
    if (this.cornersLive) return; // shown already, and kept while the Corners option is in use
    const c = this.cornersEl;
    Object.assign(c.style, { display: 'block', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, borderTopLeftRadius: cs.borderTopLeftRadius, borderTopRightRadius: cs.borderTopRightRadius, borderBottomRightRadius: cs.borderBottomRightRadius, borderBottomLeftRadius: cs.borderBottomLeftRadius });
    c.classList.add('on');
    window.clearTimeout(this.cornersTimer);
    this.cornersTimer = window.setTimeout(() => {
      c.classList.remove('on');
      this.cornersTimer = window.setTimeout(() => (c.style.display = 'none'), 400);
    }, 1600);
  }

  hold(keepBar = false): void {
    window.clearTimeout(this.quietTimer);
    this.host.classList.remove('quiet');
    this.host.classList.add('held');
    this.host.classList.toggle('keep-bar', keepBar);
    this.held = true;
    window.clearTimeout(this.holdTimer);
    this.holdTimer = window.setTimeout(() => this.release(), 600);
  }
  release(): void {
    window.clearTimeout(this.holdTimer);
    if (!this.held) return;
    this.held = false;
    this.host.classList.remove('held', 'keep-bar');
    this.place();
  }
  quiet(keepBar = false): void {
    this.host.classList.add('quiet');
    this.host.classList.toggle('keep-bar', keepBar);
    window.clearTimeout(this.quietTimer);
    this.quietTimer = window.setTimeout(() => this.host.classList.remove('quiet', 'keep-bar'), 900);
  }

  /** The dashed outline on what a click would select (null: none). */
  hint(el: Element | null, prefix = '', at?: { rect: DOMRect; label: string }): void {
    if (!el) {
      this.hintFor = null;
      this.hintEl.style.display = 'none';
      return;
    }
    const r = at?.rect ?? el.getBoundingClientRect();
    Object.assign(this.hintEl.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.hintEl.classList.toggle('below', r.top < 22);
    this.hintEl.classList.toggle('again', !!prefix || r.left + 230 > innerWidth); // right-aligned: by the selection's name, or near the edge
    // only the dashed outline: the name label covered what people wanted to see
    (this.hintEl.firstElementChild as HTMLElement).style.display = 'none';
    const label = at?.label ?? labelOf(el).label;
    if (this.hintFor !== el || this.hintPrefix !== prefix + label) {
      this.hintFor = el;
      this.hintPrefix = prefix + label;
      this.hintEl.firstElementChild!.textContent = `${prefix}${label}`;
    }
  }

  /** A site that swaps its whole <body> (Turbo, pjax) takes the overlay with it: it is put back. */
  keepOnPage(): void {
    if (!this.host.isConnected) (document.body ?? document.documentElement).append(this.host);
  }

  destroy(): void {
    this.cornersLive = null;
    this.host.classList.remove('cornering');
    cancelAnimationFrame(this.cornersRaf);
    this.cancelDrag();
    window.clearTimeout(this.sayTimer);
    window.clearTimeout(this.holdTimer);
    window.clearTimeout(this.quietTimer);
    window.clearTimeout(this.cornersTimer);
    document.documentElement.classList.remove('ww-move-here');
    cancelAnimationFrame(this.raf);
    this.loopGen++;
    this.host.remove();
    document.getElementById('ww-editor-cursor')?.remove();
  }

  /**
   * A note about what was just done on the page, by the Edit Bar (or at the top of the window when the bar is hidden):
   * it goes after a few seconds, with its ×, or when something else is selected. link: the element it names, which
   * a click selects (its last mention in the text).
   */
  say(text: string, link?: { label: string; pick: () => void }): void {
    window.clearTimeout(this.sayTimer);
    const words = document.createElement('span');
    const at = link ? text.lastIndexOf(link.label) : -1;
    if (link && at >= 0) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link';
      b.textContent = link.label;
      b.title = `Select ${link.label}`;
      b.addEventListener('click', () => link.pick());
      words.append(text.slice(0, at), b, text.slice(at + link.label.length));
    } else words.textContent = text;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Dismiss';
    close.setAttribute('aria-label', 'Dismiss');
    close.addEventListener('click', () => this.unsay());
    this.sayEl.replaceChildren(words, close);
    this.sayEl.classList.add('open');
    this.placeSay();
    this.sayTimer = window.setTimeout(() => this.unsay(), 8000);
  }
  unsay(): void {
    window.clearTimeout(this.sayTimer);
    this.sayEl.classList.remove('open');
    this.sayEl.textContent = '';
  }
  /** At the top of the window, in the middle. */
  private placeSay(): void {
    if (!this.sayEl.classList.contains('open')) return;
    const vw = document.documentElement.clientWidth;
    const w = this.sayEl.offsetWidth;
    const top = 8;
    const left = (vw - w) / 2;
    this.sayEl.style.left = `${Math.min(Math.max(6, left), Math.max(6, vw - w - 6))}px`;
    this.sayEl.style.top = `${top}px`;
  }

  show(s: Sel): void {
    if (this.shown && !same(this.shown, s)) {
      this.unsay(); // about the one selected before
      this.cancelDrag(); // a drag belongs to the selection it started on
    }
    this.away = false;
    this.box.classList.remove('away');
    this.chip.classList.remove('away');
    const info = infoFor(s);
    const color = info.origin === 'webloom' ? WW_COLOR : SITE_COLOR;
    this.host.style.setProperty('--c', color);
    this.box.style.setProperty('--c', color);
    for (const el of [this.chip, ...this.handles]) el.style.setProperty('--c', color);
    this.chip.textContent = `${info.origin === 'webloom' ? '✦ ' : ''}${info.multi ? `${info.multi.count} selected · ` : ''}${info.label}${info.appearsOnHover ? ' · appears on hover' : info.invisible ? ' · invisible layer' : ''}`;
    this.chip.title = info.origin === 'webloom' ? 'Created by Web Whimsy' : 'Part of the website';
    this.box.classList.toggle('hidden-el', info.computed.visibility === 'hidden' || info.computed.display === 'none' || info.box.w === 0);
    for (const h of this.handles) h.style.display = info.caps.resize ? 'block' : 'none';
    // something that only appears on hover is not moved (the site places it each time it shows)
    this.canEdge = info.caps.move && !info.appearsOnHover;
    if (info.appearsOnHover) this.armMove(false);
    this.canRound = info.caps.move && info.kind !== 'page';
    for (const d of this.edges) d.style.display = this.canEdge ? 'block' : 'none';
    for (const d of this.rounders) {
      d.style.setProperty('--c', color);
      d.style.display = this.canRound ? 'block' : 'none';
    }
    this.shown = s;
    this.box.style.display = 'block';
    this.chip.style.display = 'inline-flex';
    cancelAnimationFrame(this.raf);
    // One loop at a time: place() can call show() again (a hover-only element came back), which starts a new loop;
    // the old one sees the newer generation and stops instead of scheduling another frame.
    const gen = ++this.loopGen;
    const loop = () => {
      this.place();
      if (gen === this.loopGen) this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  /**
   * A selected element that was on screen and is now hidden or gone (shown only on hover): a dashed outline stays
   * where it was, without the toolbar. Returns whether it is away. When it shows again, everything comes back.
   */
  private away = false;
  private placeAway(s: Sel): boolean {
    const r = s.el.isConnected ? boxOf(s.el) : null;
    const cs = r ? getComputedStyle(s.el, s.pseudo) : null;
    // there (it has its box), even if see-through right now: a layer that shows on hover, picked in the tree, is
    // outlined where it is; only one that went away (removed, not displayed, no size) is drawn where it was
    const visible = !!r && !!cs && r.width >= 1 && r.height >= 1 && cs.display !== 'none';
    if (visible) {
      lastSeen = { x: r!.left + scrollX, y: r!.top + scrollY, w: r!.width, h: r!.height };
      if (this.away) {
        setHoverOnly(false);
        sendInfo(); // the toolbar and handles come back, and the panel gets fresh details
        return true;
      }
      return false;
    }
    if (!lastSeen) return false; // never seen (picked in the tree while hidden): drawn as before
    tryFakeHover(); // shown as if pointed at (when that is on): it may come straight back
    if (!this.away) {
      this.away = true;
      setHoverOnly(true);
      this.box.classList.add('away');
      this.chip.classList.add('away');
      this.chip.textContent = 'Only shown on hover. Hover it again to see it.';
      for (const h of [...this.handles, ...this.edges, ...this.rounders]) h.style.display = 'none';
      this.cancelDrag();
    }
    const left = lastSeen.x - scrollX;
    const top = lastSeen.y - scrollY;
    Object.assign(this.box.style, { left: `${left - 2}px`, top: `${top - 2}px`, width: `${Math.max(4, lastSeen.w + 4)}px`, height: `${Math.max(4, lastSeen.h + 4)}px` });
    this.chip.style.left = `${Math.min(Math.max(4, left), document.documentElement.clientWidth - this.chip.offsetWidth - 4)}px`;
    this.chip.style.top = `${top - 24 >= 4 ? top - 24 : Math.max(4, top + 4)}px`;
    return true;
  }

  /** The dashed outlines of the other selected elements (or of a hovered style); ones off screen are not drawn. */
  drawOthers(rest: { el: Element }[]): void {
    // every box measured first, then drawn: a measure after a style write would lay the page out again each time
    const vh = innerHeight;
    const vw = innerWidth;
    const rects = rest.map((one) => one.el.getBoundingClientRect()).filter((rr) => !(rr.bottom < -40 || rr.top > vh + 40 || rr.right < 0 || rr.left > vw)); // off screen: not drawn
    const c = this.box.style.getPropertyValue('--c');
    let used = 0;
    for (const rr of rects) {
      let b = this.others[used];
      if (!b) {
        b = document.createElement('div');
        b.className = 'box more';
        this.root.append(b);
        this.others.push(b);
      }
      b.style.setProperty('--c', c);
      Object.assign(b.style, { display: 'block', left: `${rr.left - 2}px`, top: `${rr.top - 2}px`, width: `${Math.max(4, rr.width + 4)}px`, height: `${Math.max(4, rr.height + 4)}px` });
      used++;
    }
    for (let i = used; i < this.others.length; i++) this.others[i].style.display = 'none';
  }

  hide(): void {
    this.cancelDrag();
    this.armMove(false); // nothing selected: nothing to move
    cancelAnimationFrame(this.raf);
    this.loopGen++;
    this.shown = null;
    this.away = false;
    this.box.classList.remove('away');
    this.chip.classList.remove('away');
    for (const el of [this.box, this.chip, ...this.handles, ...this.edges, ...this.rounders, ...this.others]) el.style.display = 'none';
    this.host.classList.remove('near');
  }

  /** Keeps everything on the element as it scrolls, resizes or moves, and the toolbar inside the window. */
  place(): void {
    this.keepOnPage();
    if (this.held) return;
    const s = this.shown;
    if (!s) {
      this.drawOthers([]);
      return;
    }
    if (this.placeAway(s) || !s.el.isConnected) return;
    // a decoration: its own box (its element's would outline the whole thing it sits on)
    const r = (s.pseudo ? selectedDecorationRect(s.el, s.pseudo) : null) ?? boxOf(s.el);
    Object.assign(this.box.style, { left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${Math.max(4, r.width + 4)}px`, height: `${Math.max(4, r.height + 4)}px` });
    const pos: Record<string, [number, number]> = { nw: [r.left, r.top], n: [r.left + r.width / 2, r.top], ne: [r.right, r.top], e: [r.right, r.top + r.height / 2], se: [r.right, r.bottom], s: [r.left + r.width / 2, r.bottom], sw: [r.left, r.bottom], w: [r.left, r.top + r.height / 2] };
    for (const h of this.handles) {
      const [x, y] = pos[h.dataset.h!];
      h.style.left = `${x}px`;
      h.style.top = `${y}px`;
    }
    this.placeEdges(s, r);
    // the other selected elements (dashed outlines)
    this.drawOthers(extra.filter((x) => x.el.isConnected));
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const cw = this.chip.offsetWidth;
    const chipTop = r.top - 24 >= 4 ? r.top - 24 : Math.min(vh - 22, r.bottom + 4);
    this.chip.style.left = `${Math.min(Math.max(4, r.left), vw - cw - 4)}px`;
    this.chip.style.top = `${Math.max(4, chipTop)}px`;
    this.placeSay();
  }

  /**
   * The grab strips along the edges (clear of the resize handles, so those stay easy to hit), and the corner handles:
   * each just inside its corner, as far in as the corners are round (at least a little way, so it can be grabbed).
   */
  private placeEdges(s: Sel, r: DOMRect): void {
    const t = 6; // how thick a strip is
    const gap = 9; // kept clear around each resize handle
    const strips: Record<string, [number, number, number, number]> = {
      n: [r.left + gap, r.top - t / 2, r.width - 2 * gap, t],
      s: [r.left + gap, r.bottom - t / 2, r.width - 2 * gap, t],
      w: [r.left - t / 2, r.top + gap, t, r.height - 2 * gap],
      e: [r.right - t / 2, r.top + gap, t, r.height - 2 * gap],
    };
    for (const d of this.edges) {
      const [x, y, w, h] = strips[d.dataset.e!];
      const show = this.canEdge && w > 4 && h > 4;
      Object.assign(d.style, { display: show ? 'block' : 'none', left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
    }
    const big = r.width >= 28 && r.height >= 28;
    if (!this.canRound || !big || !(this.host.classList.contains('near') || this.rounding)) {
      for (const d of this.rounders) d.style.display = this.canRound && big ? 'block' : 'none';
      if (!this.canRound || !big) return;
      if (!this.host.classList.contains('near') && !this.rounding) return; // see-through until the pointer is over it: not measured
    }
    const cs = getComputedStyle(s.el, s.pseudo);
    const max = Math.min(r.width, r.height) / 2;
    const radius = (v: string) => Math.min(max, /%$/.test(v) ? (parseFloat(v) / 100) * Math.min(r.width, r.height) : parseFloat(v) || 0);
    const corners: Record<string, [number, number, number, number, string]> = {
      nw: [r.left, r.top, 1, 1, cs.borderTopLeftRadius],
      ne: [r.right, r.top, -1, 1, cs.borderTopRightRadius],
      se: [r.right, r.bottom, -1, -1, cs.borderBottomRightRadius],
      sw: [r.left, r.bottom, 1, -1, cs.borderBottomLeftRadius],
    };
    for (const d of this.rounders) {
      const [x, y, sx, sy, v] = corners[d.dataset.c!];
      // inside the corner by its rounding (where the curve's centre is, as design tools put it), at least 12px in
      const inset = Math.min(max, Math.max(12, radius(v.split(' ')[0])));
      Object.assign(d.style, { display: 'block', left: `${x + sx * inset}px`, top: `${y + sy * inset}px` });
    }
  }

  /** The pointer is over the selection (or near it): its corner handles show. */
  private near(e: PointerEvent): void {
    const s = this.shown;
    if (!s || !this.canRound) return void this.host.classList.remove('near');
    const r = s.el.getBoundingClientRect();
    const m = 14;
    const inside = e.clientX >= r.left - m && e.clientX <= r.right + m && e.clientY >= r.top - m && e.clientY <= r.bottom + m;
    if (inside !== this.host.classList.contains('near')) {
      this.host.classList.toggle('near', inside);
      if (inside) this.placeEdges(s, boxOf(s.el));
    }
  }

  /** A corner handle is being dragged. */
  private rounding = false;
  /**
   * Rounds the corners by dragging a corner handle: the further in along the corner's diagonal, the rounder (all four
   * corners alike), up to a pill, or a circle for a square. Shown live, kept as one change (Corners) when let go.
   */
  private startRound(e: PointerEvent, corner: string): void {
    const s = this.shown;
    if (!s || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const r = s.el.getBoundingClientRect();
    const max = Math.min(r.width, r.height) / 2;
    const [cx, cy] = corner === 'nw' ? [r.left, r.top] : corner === 'ne' ? [r.right, r.top] : corner === 'se' ? [r.right, r.bottom] : [r.left, r.bottom];
    const [sx, sy] = [corner.includes('w') ? 1 : -1, corner.includes('n') ? 1 : -1];
    let fn: ((one: Sel) => Record<string, string | null>) | null = null;
    this.rounding = true;
    (e.target as HTMLElement).classList.add('on');
    const handle = e.target as HTMLElement;
    // how far in along the diagonal (the mean of across and down, inward)
    const along = (ev: PointerEvent) => ((ev.clientX - cx) * sx + (ev.clientY - cy) * sy) / 2;
    // from the rounding it has now, by how far the handle moves (not where it was grabbed), at half speed: it rounds
    // gradually, and dragging back toward the corner takes it back to square
    const v0 = getComputedStyle(s.el, s.pseudo).borderTopLeftRadius.split(' ')[0];
    const r0 = Math.min(max, /%$/.test(v0) ? (parseFloat(v0) / 100) * Math.min(r.width, r.height) : parseFloat(v0) || 0);
    const d0 = along(e);
    const move = (ev: PointerEvent) => {
      const px = Math.round(Math.min(max, Math.max(0, r0 + (along(ev) - d0) * 0.5)));
      const value = `${px}px`;
      fn = () => ({ 'border-radius': value });
      previewEach(fn);
      this.placeEdges(s, boxOf(s.el));
    };
    const up = (cancelled: boolean) => {
      memoDrag(false);
      this.rounding = false;
      handle.classList.remove('on');
      if (cancelled) {
        if (fn) void setWorkingEdits(designId, edits);
      } else if (fn) commitEach(fn, 'Corners');
    };
    this.follow(e, move, up);
    if (this.endDrag) memoDrag(true);
  }

  /** Esc while dragging in the layout: nothing moves. Returns whether a drag was cancelled. */
  cancelLayoutDrag(): boolean {
    if (!this.layoutDrag) return false;
    this.layoutDrag.cancelled = true;
    this.showDrop(null);
    return true;
  }

  /** Dragging the move handle in layout mode: the element is dropped between other elements, as part of the layout. */
  private startLayoutDrag(e: PointerEvent, s: Sel): void {
    const r = s.el.getBoundingClientRect();
    // the ghost follows the pointer where it was pressed on the element (a press beside it holds it by its corner)
    const within = (v: number, max: number) => (v >= 0 && v <= max ? v : 12);
    const offX = within(Math.min(e.clientX - r.left, 260), r.width);
    const offY = within(Math.min(e.clientY - r.top, 160), r.height);
    const x0 = e.clientX;
    const y0 = e.clientY;
    resetDropCache();
    this.layoutDrag = { drop: null, started: false, cancelled: false };
    const move = (ev: PointerEvent) => {
      const d = this.layoutDrag;
      if (!d || d.cancelled) return;
      if (!d.started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      d.started = true;
      Object.assign(this.ghost.style, { display: 'block', left: `${ev.clientX - offX}px`, top: `${ev.clientY - offY}px`, width: `${Math.min(r.width, 320)}px`, height: `${Math.min(r.height, 200)}px` });
      d.drop = dropAt(ev.clientX, ev.clientY, s.el);
      this.showDrop(d.drop);
    };
    const up = (cancelled: boolean) => {
      const d = this.layoutDrag;
      this.layoutDrag = null;
      this.showDrop(null);
      if (d && cancelled) d.cancelled = true;
      this.endTap(!cancelled && !d?.started);
      if (d && !d.cancelled && d.started && d.drop && d.drop.ok && !d.drop.same) moveTo(d.drop.anchor, d.drop.position);
      else if (d && !d.cancelled && d.started && d.drop && !d.drop.ok) notify(`It was not moved: ${d.drop.why?.toLowerCase() ?? 'that spot does not work'}.`);
    };
    this.follow(e, move, up);
  }

  /** The landing line (or the box it would go into) and a label saying where. */
  private showDrop(d: Drop | null): void {
    if (!d) {
      for (const el of [this.ghost, this.dropLine, this.dropBox, this.dropChip]) el.style.display = 'none';
      return;
    }
    const r = d.anchor.getBoundingClientRect();
    const name = labelOf(d.anchor).label;
    const inside = d.position === 'first' || d.position === 'last';
    let lx = 0;
    let ly = 0;
    if (inside) {
      Object.assign(this.dropBox.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      const y = d.position === 'first' ? r.top + 6 : r.bottom - 9;
      this.dropLine.className = 'drop h';
      Object.assign(this.dropLine.style, { display: 'block', left: `${r.left + 8}px`, top: `${y}px`, width: `${Math.max(12, r.width - 16)}px`, height: '3px' });
      lx = r.left + 8;
      ly = y;
    } else {
      this.dropBox.style.display = 'none';
      const row = inRow(d.anchor);
      if (row) {
        const x = d.position === 'before' ? r.left - 3 : r.right;
        this.dropLine.className = 'drop v';
        Object.assign(this.dropLine.style, { display: 'block', left: `${x}px`, top: `${r.top}px`, width: '3px', height: `${Math.max(12, r.height)}px` });
        lx = x + 6;
        ly = r.top;
      } else {
        const y = d.position === 'before' ? r.top - 3 : r.bottom;
        this.dropLine.className = 'drop h';
        Object.assign(this.dropLine.style, { display: 'block', left: `${r.left}px`, top: `${y}px`, width: `${Math.max(12, r.width)}px`, height: '3px' });
        lx = r.left;
        ly = y;
      }
    }
    this.dropLine.classList.toggle('bad', !d.ok);
    this.dropChip.classList.toggle('bad', !d.ok);
    const where = { before: 'Before', after: 'After', first: 'Inside, at the start of', last: 'Inside, at the end of' }[d.position];
    this.dropChip.textContent = !d.ok ? `Can’t go here: ${d.why?.toLowerCase()}` : d.same ? 'Already here' : `${where} ${name}`;
    this.dropChip.style.display = 'block';
    const vw = document.documentElement.clientWidth;
    this.dropChip.style.left = `${Math.min(Math.max(4, lx), vw - this.dropChip.offsetWidth - 4)}px`;
    this.dropChip.style.top = `${ly - 28 >= 4 ? ly - 28 : ly + 8}px`;
  }

  private startDrag(e: PointerEvent, kind: 'move' | 'resize', h?: string, onTap?: () => void): void {
    const s = this.shown;
    if (!s || e.button !== 0) return;
    this.tap = onTap ?? null;
    e.preventDefault();
    e.stopPropagation();
    if (isOurs(e)) (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (kind === 'move' && moveMode === 'layout' && moveInfo(s, editOf(s), allSelected().length).canLayout) return this.startLayoutDrag(e, s);
    const r = s.el.getBoundingClientRect();
    const cs = getComputedStyle(s.el, s.pseudo);
    const [tx, ty] = currentTranslate(s);
    // content-box elements: width/height exclude padding and border
    const padX = cs.boxSizing === 'border-box' ? 0 : (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    const padY = cs.boxSizing === 'border-box' ? 0 : (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    this.drag = { kind, h, x: e.clientX, y: e.clientY, w: r.width, hgt: r.height, tx, ty, ratio: r.width / Math.max(1, r.height), pad: [padX, padY] };
    this.dragFn = null;
    this.starts = new Map(allSelected().map((one) => [one.el, currentTranslate(one)]));
    const move = (ev: PointerEvent) => this.onDrag(ev);
    const up = (cancelled: boolean) => {
      memoDrag(false); // what is kept is worked out as for any change
      const fn = this.dragFn;
      const d = this.drag;
      this.drag = null;
      this.dragFn = null;
      if (cancelled) {
        if (fn) void setWorkingEdits(designId, edits); // its preview goes: the page shows the kept edits again
      } else if (fn) commitEach(fn, d?.kind === 'move' ? 'Move' : 'Resize');
      this.endTap(!cancelled && !fn);
    };
    this.follow(e, move, up);
    if (this.endDrag) memoDrag(true); // after follow, which ends a drag still going on (and its memo), and only while this one is
  }

  /**
   * Follows a drag's pointer until it is let go, through pointer capture: a press on one of our handles keeps the
   * pointer on that handle; a press on the page (the selected element, while Move is open) gives it to the cover, a
   * see-through layer over the whole window, so the page sees nothing of the drag (its moves, its release, the click
   * after it), wherever the pointer goes, also outside the window. A drag belongs to the selection it started on: it
   * is cancelled when that changes, when picking stops or Edit Mode ends (cancelDrag), and when the browser takes the
   * pointer away.
   */
  private follow(e: PointerEvent, move: (ev: PointerEvent) => void, up: (cancelled: boolean) => void): void {
    this.cancelDrag(); // never two at once
    const target = isOurs(e) ? (e.target as HTMLElement) : this.cover;
    if (target === this.cover) {
      this.cover.style.display = 'block';
      try {
        this.cover.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone: the drag ends at once below */
      }
    }
    const from = sel;
    let done = false;
    const end = (ev?: Event) => {
      if (done) return;
      done = true;
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onEnd);
      target.removeEventListener('pointercancel', onEnd);
      target.removeEventListener('lostpointercapture', onEnd);
      this.endDrag = null;
      this.cover.style.display = 'none';
      try {
        if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
      // the click the browser makes of a press on the page and its release is no click on the page
      if (target === this.cover && ev?.type === 'pointerup') this.swallowUntil = performance.now() + 400;
      // only a release, on the selection it started on, keeps the change
      up(ev?.type !== 'pointerup' || !from || !sel || !same(from, sel));
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) move(ev);
    };
    // only the pointer that started it ends it (a second finger lifting is not a release)
    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) end(ev);
    };
    this.endDrag = () => end();
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
    target.addEventListener('lostpointercapture', onEnd);
    if (target === this.cover && !this.cover.hasPointerCapture(e.pointerId)) end();
  }
  /** Until when the click that ends a drag on the page is ignored (it selects nothing). */
  private swallowUntil = 0;
  /** Ends the drag going on (if any) without keeping it. */
  private endDrag: (() => void) | null = null;
  cancelDrag(): void {
    this.endDrag?.();
  }

  /** Move is open: anywhere on the page the pointer is the move cursor, and a press drags the selected element. */
  private moveArmed = false;
  armMove(on: boolean): void {
    if (this.moveArmed !== on) post({ t: 'moveArm', on }); // the panel's Move button shows it
    this.moveArmed = on;
    this.host.classList.toggle('moving', on);
    document.documentElement.classList.toggle('ww-move-here', this.canMove());
  }
  /** Hover or Focus is being edited: the resize and move handles are hidden (the corner handles stay). */
  setLooking(on: boolean): void {
    this.host.classList.toggle('looking', on);
    if (on) this.cancelDrag();
  }

  /** Move mode from the side panel: while it is on, the selected element is dragged on the page. */
  setMoveMode(on: boolean): void {
    if (on && (!this.shown || this.away)) return;
    this.armMove(on);
  }

  /** Is Move open on a selection that can be dragged (a press anywhere on the page drags it)? */
  private canMove(): boolean {
    return this.moveArmed && !!this.shown?.el.isConnected && !this.away && picking;
  }

  /**
   * The page's pointer events, before the guard: while Move is open, the move cursor everywhere, and a press anywhere
   * starts dragging the selection (from then on the cover has the pointer). Returns whether the event was taken.
   */
  pagePointer(e: Event): boolean {
    const pe = e as PointerEvent;
    if (e.type === 'click' && performance.now() < this.swallowUntil) {
      this.swallowUntil = 0;
      return true;
    }
    if (e.type === 'pointerdown') this.swallowUntil = 0;
    if (e.type === 'pointermove') {
      document.documentElement.classList.toggle('ww-move-here', this.canMove());
      this.near(pe);
      return false;
    }
    if (e.type === 'pointerdown' && pe.button === 0 && this.canMove()) {
      this.startDrag(pe, 'move');
      return true;
    }
    return false;
  }

  /** A press on the move button: what to do when it turns out to be a click (no drag). */
  private tap: (() => void) | null = null;
  private endTap(tapped: boolean): void {
    const fn = this.tap;
    this.tap = null;
    if (tapped) fn?.();
  }

  private onDrag(e: PointerEvent): void {
    const d = this.drag;
    const s = this.shown;
    if (!d || !s) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const startOf = (one: Sel) => this.starts.get(one.el) ?? [d.tx, d.ty];
    if (d.kind === 'move') {
      this.dragFn = (one) => {
        const [x, y] = startOf(one);
        return { translate: `${Math.round(x + dx)}px ${Math.round(y + dy)}px` };
      };
    } else {
      const h = d.h ?? 'se';
      const { w, h: hh, tx, ty } = resizeBox(h, { w: d.w, h: d.hgt, tx: d.tx, ty: d.ty }, dx, dy, infoKindIsImage(s) ? d.ratio : 0);
      const patch: Record<string, string> = {};
      if (h.includes('e') || h.includes('w')) patch.width = `${Math.round(w - d.pad[0])}px`;
      if (h.includes('n') || h.includes('s') || (h.length === 2 && infoKindIsImage(s))) patch.height = `${Math.round(hh - d.pad[1])}px`;
      if (patch.width || patch.height) patch['max-width'] = 'none';
      const shiftX = tx - d.tx;
      const shiftY = ty - d.ty;
      // the same size for all; a drag from the left or top edge shifts each one from where it is
      this.dragFn = (one) => {
        if (!shiftX && !shiftY) return patch;
        const [x, y] = startOf(one);
        return { ...patch, translate: `${Math.round(x + shiftX)}px ${Math.round(y + shiftY)}px` };
      };
    }
    previewEach(this.dragFn);
  }
}

/**
 * A box (its size and translate) after a resize handle (n, ne, e, … sw, w) is dragged by dx, dy: never under 8px, and
 * a picture (ratio: its width / height; 0 for anything else) keeps its proportions when a corner is dragged. A handle
 * on the left or top moves the box by as much as it grew, so the opposite edge stays where it was.
 */
export function resizeBox(h: string, b: { w: number; h: number; tx: number; ty: number }, dx: number, dy: number, ratio = 0): { w: number; h: number; tx: number; ty: number } {
  let w = h.includes('e') ? b.w + dx : h.includes('w') ? b.w - dx : b.w;
  let hh = h.includes('s') ? b.h + dy : h.includes('n') ? b.h - dy : b.h;
  if (h.length === 2 && ratio) hh = w / ratio;
  w = Math.max(8, w);
  hh = Math.max(8, hh);
  return { w, h: hh, tx: h.includes('w') ? b.tx + b.w - w : b.tx, ty: h.includes('n') ? b.ty + b.h - hh : b.ty };
}

const infoKindIsImage = (s: Sel) => !s.pseudo && /^(IMG|VIDEO|PICTURE|SVG|CANVAS)$/i.test(s.el.tagName);

/** How near its own spot (px) the dragged Edit Bar snaps back to it (and follows the selection again). */

/** For the edit layer to know which marks belong to Edit Mode's design (tests). */
export const editorState = () => ({ designId, edits, selected: sel ? idOf(sel.el) + (sel.pseudo ?? '') : null, current: currentEdits().length });
