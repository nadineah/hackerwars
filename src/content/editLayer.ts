import { ADD_ATTR, COLOUR_PROPS, EDIT_ATTR, HAND_COLOUR_ATTR, OWN_TEXT_ATTR, wordSettings, INSERT_TAG, MOVE_ATTR, SLOTS, compileEdits, editRules, validateEdits, type InsertPosition, type Slot, type VisualEdit } from '../shared/edits';
import { MAX_COPIES } from '../shared/claudePlan';
import { applyBehaviors, ownsText } from './behaviors';
import { tokensIn } from '../shared/art';
import { sanitizeCss } from '../shared/validate';
import type { Design } from '../shared/types';
import { loadArtFor, withArt } from './art';
import { answersMouse, inlineSvg } from '../shared/inlineSvg';
import { svgFromDataUrl } from '../shared/svgEdit';
import { forgetFits, isEditable, leafText, originalText, resolveTarget, stillMatches } from './identity';
import { withLiveVars } from './liveVars';
import { LAYOUT_PROPS_WRITTEN } from '../engine/layout';

/**
 * Renders the visual-editor layer: for every edit of the applied designs, the element is found again (identity.ts),
 * marked with `data-ww-e`, and one stylesheet styles the marks. Plain-text edits change the text node's characters in
 * place (never the element), so the site's own scripts keep working with the same nodes.
 * While Edit Mode is on, the design being edited shows its working copy instead of what is saved.
 */
const STYLE_ID = 'ww-edits-style';

let applied: { id: string; edits: VisualEdit[] }[] = [];
let working: { designId: string; edits: VisualEdit[] } | null = null;
/** Text nodes this layer changed, by edit id. */
const changedText = new Map<string, Text>();
let lastCss = '';

/** The edits of the designs on this page (lowest layer first). */
export function setAppliedEdits(designs: Design[]): void {
  applied = designs.map((d) => ({ id: d.id, edits: validateEdits(d.edits) }));
  // The design Edit Mode is editing shows its working copy, so its saves change nothing on the page: nothing is drawn
  // again for them (and a live preview in progress is not cleared)
  // (compared by the edits themselves, not their save time, which not every way of changing a design keeps)
  const key = JSON.stringify(applied.map((d) => (d.id === working?.designId ? d.id : d)));
  if (key === appliedKey) return;
  appliedKey = key;
  render();
  clearPreview();
}
/** What the applied edits were last drawn from (see setAppliedEdits). */
let appliedKey = '';

/** Working copies on their way (waiting for pictures): until they are drawn, a preview step takes the full way too. */
let writing = 0;

/** Edit Mode: show this design's working copy (null: back to what is saved). */
export async function setWorkingEdits(designId: string | null, edits: VisualEdit[] = []): Promise<void> {
  // validated here too (ids go into selectors, declarations into the stylesheet), whoever sent them
  working = designId ? { designId, edits: validateEdits(edits) } : null;
  writing++;
  try {
    if (working) await loadArtFor(JSON.stringify(edits));
    render();
  } finally {
    writing--;
  }
  // after the full stylesheet has the values, so nothing flashes back in between
  clearPreview(!designId);
}

// ------------------------------------------------------------------------------------------- live preview

/**
 * While a slider or colour is dragged, only the edits it changes are sent, many times a second. Rebuilding the whole
 * stylesheet for each step makes the browser re-read it and check every element on the page again. Instead the
 * changed edits get their own small sheet, adopted after every other one so it wins over the full stylesheet's
 * (equally specific) rules for them, and its values are changed in place: the browser only restyles what those rules
 * match. When the change is kept (or anything else arrives), the full stylesheet is rebuilt once and this is emptied.
 */
let previewSheet: CSSStyleSheet | null = null;
/** The selectors and properties the preview sheet's rules have now (their values change in place). */
let previewShape = '';
/** The web fonts the full stylesheet imports now: a preview step using only these can be drawn in place. */
let loadedFonts = new Set<string>();
/** The values last written into the preview sheet, by rule and property, so unchanged ones are not set again. */
let previewValues = new Map<string, string>();

function clearPreview(drop = false): void {
  if (previewSheet && previewShape) {
    previewSheet.replaceSync('');
    previewShape = '';
    previewValues = new Map();
  }
  if (drop && previewSheet) {
    const sheet = previewSheet;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    previewSheet = null;
  }
}

/**
 * A live preview step: these edits (validated here) changed; the rest of the working copy is as it was. Shown in place
 * when that is safe, else the full way (the working copy with them in it).
 */
export function previewChanged(designId: string, raw: VisualEdit[]): void {
  if (!working || working.designId !== designId) return; // Edit Mode is not on for this design (any more)
  const changed = validateEdits(raw);
  if (!writing && canPreviewInPlace(changed, working.edits) && writePreview(changed)) return;
  const byId = new Map(changed.map((e) => [e.id, e]));
  const merged = working.edits.map((e) => byId.get(e.id) ?? e);
  const have = new Set(working.edits.map((e) => e.id));
  for (const e of changed) if (!have.has(e.id)) merged.push(e);
  void setWorkingEdits(designId, merged);
}

type StyleSet = 'css' | Slot;
const SETS: StyleSet[] = ['css', ...SLOTS];
const setOf = (e: VisualEdit, s: StyleSet): Record<string, string> => e[s] ?? {};

/**
 * The preview sheet can only add or change values of edits that are already on the page: a new edit's elements are
 * not marked yet, a removed value is still in the full stylesheet, and a new target, text, move or picture changes
 * more than styles.
 */
function canPreviewInPlace(changed: VisualEdit[], current: VisualEdit[]): boolean {
  const all = currentEdits();
  const at = new Map(all.map((e, i) => [e.id, i]));
  const before = new Map(current.map((e) => [e.id, e]));
  for (const c of changed) {
    const w = before.get(c.id);
    if (!w || !at.has(c.id)) return false;
    if (JSON.stringify(w.target) !== JSON.stringify(c.target) || w.text !== c.text || JSON.stringify(w.insert) !== JSON.stringify(c.insert) || JSON.stringify(w.move) !== JSON.stringify(c.move) || JSON.stringify(w.behavior) !== JSON.stringify(c.behavior)) return false;
    for (const s of SETS) {
      const now = setOf(c, s);
      for (const p of Object.keys(setOf(w, s))) if (!(p in now)) return false;
    }
    // a text colour set by hand for the first time: its element is marked first (readability corrections leave it)
    if (setsHandColour(c) && !setsHandColour(w)) return false;
    if (tokensIn(JSON.stringify(c)).length) return false;
    if (beatenLater(c, all, at)) return false;
  }
  return true;
}

/**
 * Another edit on one of the same elements, later in the full stylesheet and just as specific, sets one of the same
 * properties: today it wins, but the preview sheet (adopted after everything) would beat it.
 */
function beatenLater(c: VisualEdit, all: VisualEdit[], at: Map<string, number>): boolean {
  const i = at.get(c.id)!;
  for (const el of markedEls.get(c.id) ?? []) {
    for (const id of marks.get(el) ?? []) {
      const j = at.get(id);
      if (j === undefined || j <= i) continue;
      const o = all[j];
      if (!!o.target.all !== !!c.target.all) continue;
      for (const s of SETS) {
        const theirs = setOf(o, s);
        if (Object.keys(setOf(c, s)).some((p) => p in theirs)) return true;
      }
    }
  }
  return false;
}

/** Writes the changed edits' rules into the preview sheet. False when it cannot (the full way is taken). */
function writePreview(changed: VisualEdit[]): boolean {
  if (typeof CSSStyleSheet === 'undefined' || !('adoptedStyleSheets' in document)) return false;
  const { rules, fonts } = editRules(changed);
  // a web font is loaded by the full stylesheet's @import: in place only when that one is loaded already (an element
  // with a chosen font would otherwise rebuild everything at every step of a colour or slider)
  for (const f of fonts) if (!loadedFonts.has(f)) return false;
  const sheet = (previewSheet ??= new CSSStyleSheet());
  const sheets = document.adoptedStyleSheets;
  if (sheets[sheets.length - 1] !== sheet) document.adoptedStyleSheets = [...sheets.filter((s) => s !== sheet), sheet];
  // Selectors come from validated edit ids and fixed parts; values were cleaned by validateEdits, and setProperty
  // cannot reach outside its one declaration.
  const shape = rules.map((r) => `${r.selector}{${r.decls.map(([p]) => p).join(';')}}`).join('\n');
  if (shape !== previewShape) {
    sheet.replaceSync(rules.map((r) => `${r.selector}{}`).join('\n'));
    previewValues = new Map();
    if (sheet.cssRules.length !== rules.length) {
      // a selector this browser does not take: the rules would not line up
      sheet.replaceSync('');
      previewShape = '';
      return false;
    }
    previewShape = shape;
  }
  rules.forEach((r, i) => {
    const style = (sheet.cssRules[i] as CSSStyleRule).style;
    for (const [p, v] of r.decls) {
      const key = `${i}|${p}`;
      if (previewValues.get(key) === v) continue;
      style.setProperty(p, v, 'important');
      previewValues.set(key, v);
    }
  });
  return true;
}

export function currentEdits(): VisualEdit[] {
  const out: VisualEdit[] = [];
  let workingShown = false;
  for (const d of applied) {
    if (working && working.designId === d.id) {
      out.push(...working.edits);
      workingShown = true;
    } else out.push(...d.edits);
  }
  // a design that does not exist yet (the first edit on a page with none) is still previewed
  if (working && !workingShown) out.push(...working.edits);
  return out;
}

/**
 * Where each edit's element(s) were found. Busy pages (feeds, players) change all the time, so an element that is still
 * in the page and still fits is reused instead of searching the whole document again; only edits whose element is
 * missing are looked for again, and at most every couple of seconds.
 */
const found = new Map<string, { key: string; els: Element[]; at: number }>();
const RETRY_MS = 2000;

function elementsFor(e: VisualEdit, now: number): Element[] {
  const key = JSON.stringify(e.target);
  const hit = found.get(e.id);
  // "All like this" is one selector query, cheap enough to run every time, and the site may have added more
  // (a feed loading new cards): those get the edit straight away.
  if (hit && hit.key === key && !e.target.all) {
    // one element is kept while it is still there and still fits
    const stillThere = hit.els.length > 0 && hit.els.every((el) => stillMatches(el, e.target));
    if (stillThere) return hit.els;
    if (now - hit.at < RETRY_MS) {
      // not found (yet): look again when the wait is over, even if the page stays quiet meanwhile
      retryLater(RETRY_MS - (now - hit.at));
      return hit.els.filter((el) => el.isConnected);
    }
  }
  const els = resolveTarget(e.target, changesStructure(e));
  found.set(e.id, { key, els, at: now });
  if (!els.length) retryLater(RETRY_MS);
  return els;
}

/** Does an edit move, size or hide what it is on (so that a wrong element would do harm, not only look odd)? */
const STRUCTURAL = /^(?:display|position|order|translate|rotate|scale|overflow|(?:min-|max-)?(?:width|height)|flex|grid|margin|gap|top|right|bottom|left|inset|white-space|visibility)/;
/** (everything the layout tools can write counts, whatever its name: padding too, which the space tool sets) */
const TOOL_PROPS = new Set<string>(LAYOUT_PROPS_WRITTEN);
const changesStructure = (e: VisualEdit): boolean => Object.keys(e.css).some((p) => (TOOL_PROPS.has(p) || STRUCTURAL.test(p)) && !(p === 'position' && e.css[p] === 'relative'));

let retryTimer: ReturnType<typeof setTimeout> | undefined;
/** One timer for all edits still waiting for their element (pages that finish drawing after load). */
function retryLater(ms: number): void {
  if (retryTimer !== undefined) return;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    if (currentEdits().length) render();
  }, Math.max(50, ms) + 20);
}

/** What this layer last wrote into a text node. */
const textState = new WeakMap<Text, { ours: string }>();
/** Text nodes the site took back (it changed them after an edit), with the edit text they were yielded for. */
const yielded = new WeakMap<Text, string>();

/**
 * Elements added by hand: each is created once next to (or inside) its anchor and kept there; one whose edit is gone is
 * removed. Their text is set with textContent (never HTML).
 */
function placeAdded(edits: VisualEdit[], now: number): void {
  const keep = new Set<Element>();
  for (const e of edits) {
    const ins = e.insert;
    if (!ins) continue;
    const tag = INSERT_TAG[ins.kind];
    const copies = [...document.querySelectorAll(`[${ADD_ATTR}="${e.id}"]`)];
    for (const anchor of anchorsOf(e, now)) {
      // the copy already next to this anchor (of the right kind), else a new one there
      let el = copies.find((c) => !keep.has(c) && c.tagName.toLowerCase() === tag && besideAnchor(c, anchor, ins.position));
      if (!el) {
        el = document.createElement(tag);
        el.setAttribute(ADD_ATTR, e.id);
        anchor.insertAdjacentElement(ins.position === 'before' ? 'beforebegin' : ins.position === 'after' ? 'afterend' : 'beforeend', el);
      }
      keep.add(el);
      // (a picture element: no words of its own, and its picture inline when that answers the mouse)
      if (ins.kind === 'image') {
        showInline(el as HTMLElement, e);
        continue;
      }
      const text = e.text ?? '';
      // a countdown or show/hide button on it writes its own words
      if (tag !== 'hr' && !ownsText(e) && el.textContent !== text) el.textContent = text;
    }
  }
  document.querySelectorAll(`[${ADD_ATTR}]`).forEach((el) => {
    if (!keep.has(el)) el.remove();
  });
}

const INLINE_ATTR = 'data-ww-inline';
let inlineCount = 0;
/**
 * A picture element whose picture has motion that answers the mouse (the illustrator's: an animation that begins on a
 * part's event) shows it inline, as real SVG, in place of the background image: a background never hears of the
 * mouse (2026-12-24, so that such motion works in Edit Mode as in the chat). Any other picture stays a background.
 */
function showInline(el: HTMLElement, e: VisualEdit): void {
  const token = /ww-asset-art:[0-9a-f]{12}/.exec(String(e.css?.['background-image'] ?? ''))?.[0] ?? '';
  const had = el.getAttribute(INLINE_ATTR) ?? '';
  const data = token ? withArt(token) : '';
  const text = data && data !== token ? svgFromDataUrl(data) : null;
  const wanted = text && answersMouse(text) ? token : '';
  if (wanted === had && (!wanted || el.querySelector('svg'))) return;
  for (const old of [...el.querySelectorAll(':scope > svg')]) old.remove();
  el.style.removeProperty('background-image');
  el.removeAttribute(INLINE_ATTR);
  if (!wanted || !text) return;
  const svg = inlineSvg(text, `wwe${(++inlineCount).toString(36)}`);
  if (!svg) return;
  el.append(document.importNode(svg, true));
  el.style.setProperty('background-image', 'none', 'important');
  el.setAttribute(INLINE_ATTR, wanted);
}

/**
 * Is an added element still in its place? Several can go after (or before) the same anchor, so it only has to be in
 * the run of added elements right next to it, not the very next one (else each would push the others out, every render).
 */
function besideAnchor(el: Element, anchor: Element, pos: InsertPosition): boolean {
  if (pos === 'inside') return el.parentElement === anchor;
  const step = (n: Element) => (pos === 'after' ? n.nextElementSibling : n.previousElementSibling);
  for (let n = step(anchor); n && n.hasAttribute(ADD_ATTR); n = step(n)) if (n === el) return true;
  return false;
}

/**
 * Where an added element shows: next to its one target, or, repeating, next to every element matching its pattern
 * (queried each time, so ones the page loads later get a copy too), about every n-th of them, at most MAX_COPIES.
 */
function anchorsOf(e: VisualEdit, now: number): Element[] {
  const each = e.insert?.each;
  if (!each) return elementsFor(e, now).slice(0, 1);
  let all: Element[];
  try {
    all = [...document.querySelectorAll(each)];
  } catch {
    return [];
  }
  const step = e.insert!.every ?? 1;
  return all
    .filter((el) => isEditable(el) && !el.closest(`[${ADD_ATTR}]`))
    .filter((_, i) => (i + 1) % step === 0)
    .slice(0, MAX_COPIES);
}

/**
 * Elements moved in the layout. The element itself is moved (never a copy), so the site's scripts, listeners and state
 * keep working with it. Where it came from is remembered for this page session, so taking the move away (undo, reset)
 * puts it back. If the site keeps putting it back itself (it redraws that part), the move is given up for this page
 * view instead of fighting it.
 */
interface Moved {
  el: Element;
  home: { parent: Node; next: Node | null };
  /** When the site undid the move (it was in place and is not any more). */
  undone: number[];
  placed: boolean;
  gaveUp: boolean;
}
const moved = new Map<string, Moved>();
const anchors = new Map<string, { key: string; el: Element }>();
const FIGHT_WINDOW = 10_000;
const MAX_FIGHTS = 4;

function anchorFor(e: VisualEdit): Element | null {
  const t = e.move!.to;
  const key = JSON.stringify(t);
  const hit = anchors.get(e.id);
  if (hit && hit.key === key && stillMatches(hit.el, t)) return hit.el;
  const [el] = resolveTarget(t);
  if (el) anchors.set(e.id, { key, el });
  return el ?? null;
}

const inPlace = (el: Element, anchor: Element, pos: string): boolean =>
  pos === 'before' ? anchor.previousElementSibling === el : pos === 'after' ? anchor.nextElementSibling === el : pos === 'first' ? anchor.firstElementChild === el : anchor.lastElementChild === el;

function placeMoved(edits: VisualEdit[], now: number): void {
  const live = new Set<string>();
  for (const e of edits) {
    if (!e.move) continue;
    live.add(e.id);
    const prev = moved.get(e.id);
    if (prev?.gaveUp) continue;
    let el: Element | null = prev && prev.el.isConnected ? prev.el : null;
    if (!el) {
      const found = elementsFor(e, now);
      el = found.length === 1 ? found[0] : null;
    }
    const anchor = el ? anchorFor(e) : null;
    if (!el || !anchor || anchor === el || el.contains(anchor) || !anchor.isConnected) continue;
    if ((e.move.position === 'before' || e.move.position === 'after') && !anchor.parentElement) continue;
    const rec: Moved = prev && prev.el === el ? prev : { el, home: { parent: el.parentNode!, next: el.nextSibling }, undone: [], placed: false, gaveUp: false };
    moved.set(e.id, rec);
    if (!inPlace(el, anchor, e.move.position)) {
      if (rec.placed) {
        rec.undone = [...rec.undone.filter((t) => now - t < FIGHT_WINDOW), now];
        if (rec.undone.length > MAX_FIGHTS) {
          rec.gaveUp = true;
          console.warn('[Web Whimsy] The site keeps putting a moved element back, so it is left where the site wants it.');
          continue;
        }
      }
      const where = { before: 'beforebegin', after: 'afterend', first: 'afterbegin', last: 'beforeend' } as const;
      anchor.insertAdjacentElement(where[e.move.position], el);
      rec.placed = true;
    }
    if (el.getAttribute(MOVE_ATTR) !== e.id) el.setAttribute(MOVE_ATTR, e.id);
  }
  for (const [id, rec] of moved) {
    if (live.has(id)) continue;
    // the move was taken away: back where it came from (if that is still there)
    moved.delete(id);
    anchors.delete(id);
    const { el, home } = rec;
    if (el.getAttribute(MOVE_ATTR) === id) el.removeAttribute(MOVE_ATTR);
    if (!el.isConnected || !home.parent.isConnected || rec.gaveUp) continue;
    const next = home.next && home.next.parentNode === home.parent ? home.next : null;
    if (el.parentNode !== home.parent || el.nextSibling !== next) home.parent.insertBefore(el, next);
  }
}

/** The site kept undoing this edit's move, so it was given up for this page view. */
export const moveGaveUp = (id: string): boolean => !!moved.get(id)?.gaveUp;
/** Where an edit's moved element came from in this page view (null: it has not been moved). */
export const movedHome = (id: string): Moved['home'] | null => moved.get(id)?.home ?? null;

/** A text colour set by hand (not by Claude): readability corrections are only for Claude's changes. */
const setsHandColour = (e: VisualEdit) => e.colourBy !== 'claude' && COLOUR_PROPS.some((p) => p in e.css);

/**
 * Marks the elements whose text colour was set by hand, so the readability layer leaves them (and the text inside
 * them) alone: in its CSS at once, and in its checks.
 */
function markHandColour(edits: VisualEdit[]): void {
  const want = new Set(edits.filter(setsHandColour).flatMap((e) => markedEls.get(e.id) ?? []));
  document.querySelectorAll(`[${HAND_COLOUR_ATTR}]`).forEach((el) => {
    if (!want.has(el)) el.removeAttribute(HAND_COLOUR_ATTR);
  });
  for (const el of want) if (!el.hasAttribute(HAND_COLOUR_ATTR)) el.setAttribute(HAND_COLOUR_ATTR, '');
  markOwnText(edits);
}

/** Marks the text settings each element's own edits set (anyone's): the same setting on a control around it does not reach it. */
function markOwnText(edits: VisualEdit[]): void {
  const want = new Map<Element, Set<string>>();
  for (const e of edits) {
    if (e.target.pseudo) continue;
    const props = wordSettings(e);
    if (!props.length) continue;
    for (const el of markedEls.get(e.id) ?? []) {
      const s = want.get(el) ?? new Set<string>();
      for (const p of props) s.add(p);
      want.set(el, s);
    }
  }
  document.querySelectorAll(`[${OWN_TEXT_ATTR}]`).forEach((el) => {
    if (!want.has(el)) el.removeAttribute(OWN_TEXT_ATTR);
  });
  for (const [el, s] of want) {
    const v = [...s].sort().join(' ');
    if (el.getAttribute(OWN_TEXT_ATTR) !== v) el.setAttribute(OWN_TEXT_ATTR, v);
  }
}

/** The edit ids each marked element carries, and the elements each edit marked, as of the last render. */
let marks = new Map<Element, string[]>();
let markedEls = new Map<string, Element[]>();

/** Puts the marks, the stylesheet and the text where they belong now. Cheap when nothing changed. */
export function render(): void {
  const edits = currentEdits();
  const now = Date.now();
  const want = new Map<Element, string[]>();
  const textFor = new Map<string, Element>();
  const live = new Set<string>();
  forgetFits();
  placeMoved(edits, now);
  placeAdded(edits, now);
  for (const e of edits) {
    live.add(e.id);
    // an added element is styled itself; its target only says where it goes
    const els = e.insert ? [...document.querySelectorAll(`[${ADD_ATTR}="${e.id}"]`)].slice(0, MAX_COPIES) : elementsFor(e, now);
    for (const el of els) {
      const ids = want.get(el) ?? [];
      ids.push(e.id);
      want.set(el, ids);
    }
    if (e.text !== undefined && els.length === 1 && !e.insert) textFor.set(e.id, els[0]);
  }
  marks = want;
  markedEls = new Map();
  want.forEach((ids, el) => {
    for (const id of ids) {
      const els = markedEls.get(id);
      if (els) els.push(el);
      else markedEls.set(id, [el]);
    }
  });
  for (const id of found.keys()) if (!live.has(id)) found.delete(id);
  applyBehaviors(edits, markedEls); // what marked elements do (and undone where an edit no longer has one)
  document.querySelectorAll(`[${EDIT_ATTR}]`).forEach((el) => {
    if (!want.has(el)) el.removeAttribute(EDIT_ATTR);
  });
  want.forEach((ids, el) => {
    const v = ids.join(' ');
    if (el.getAttribute(EDIT_ATTR) !== v) el.setAttribute(EDIT_ATTR, v);
  });
  markHandColour(edits);

  // Text: the characters of the one text node are changed in place. If the SITE changes that text afterwards (a live
  // price, a status), the site wins: the edit stops being forced on that node, and its new text becomes the original.
  const textNodeOf = (id: string, el: Element): Text | null => {
    const prev = changedText.get(id);
    return prev && prev.parentNode === el ? prev : leafText(el); // an emptied node is still the same node
  };
  for (const [id, node] of changedText) {
    const el = textFor.get(id);
    if (el && textNodeOf(id, el) === node) continue;
    // the edit is gone or moved: put the site's text back, unless the site already wrote its own
    const st = textState.get(node);
    if (node.isConnected && st && node.data === st.ours && originalText.has(node)) node.data = originalText.get(node)!;
    changedText.delete(id);
  }
  for (const e of edits) {
    const el = textFor.get(e.id);
    if (!el || e.text === undefined) continue;
    const node = textNodeOf(e.id, el);
    if (!node) continue;
    const st = textState.get(node);
    if (st && node.data !== st.ours && node.data !== e.text) {
      // the site updated it since: keep the site's text and leave this node alone
      originalText.set(node, node.data);
      textState.delete(node);
      changedText.delete(e.id);
      yielded.set(node, e.text);
      continue;
    }
    // yielded to the site for this text; a NEW text typed in the editor applies again
    if (yielded.get(node) === e.text) continue;
    yielded.delete(node);
    if (!originalText.has(node)) originalText.set(node, node.data);
    if (node.data !== e.text) node.data = e.text;
    textState.set(node, { ours: e.text });
    changedText.set(e.id, node);
  }

  const css = edits.length ? withArt(sanitizeCss(compileEdits(withLiveVars(edits, render)))) : '';
  loadedFonts = edits.length ? editRules(edits).fonts : new Set();
  let st = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!css) {
    st?.remove();
    lastCss = '';
    return;
  }
  if (!st) {
    st = document.createElement('style');
    st.id = STYLE_ID;
  }
  if (css !== lastCss || st.textContent !== css) {
    st.textContent = css;
    lastCss = css;
  }
  // after every design stylesheet, so equal rules are decided in its favour too
  if (!st.isConnected || st.nextElementSibling) document.documentElement.append(st);
}

/** The element edits of one applied design (its working copy while Edit Mode edits it). */
export function editsOfDesign(id: string): VisualEdit[] {
  if (working?.designId === id) return working.edits;
  return applied.find((d) => d.id === id)?.edits ?? [];
}

/** The elements an edit marked at the last render. */
export const elementsOfEdit = (id: string): Element[] => markedEls.get(id) ?? [];

/** Runs `read` with the element edits switched off, and returns what it read (it runs at once: nothing is drawn). */
export function withoutEdits<T>(read: () => T): T {
  const sheets = [(document.getElementById(STYLE_ID) as HTMLStyleElement | null)?.sheet, previewSheet].filter((s): s is CSSStyleSheet => !!s);
  for (const s of sheets) s.disabled = true;
  try {
    return read();
  } finally {
    for (const s of sheets) s.disabled = false;
  }
}

export function clearEditLayer(): void {
  applied = [];
  appliedKey = '';
  render();
  clearPreview(true);
}

export const hasEdits = (): boolean => currentEdits().length > 0;
