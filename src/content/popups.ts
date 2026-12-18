import { parseColor, type Rgba } from '../shared/contrast';
import { HAND_COLOUR_ATTR } from '../shared/edits';
import { isProtectedMedia } from './media';

/**
 * The site's own pop-ups (tooltips, menus, dropdowns, dialogs) in the design's colours, with no AI. A design names the
 * colours in its CSS (:root { --ww-popup-bg, --ww-popup-text, --ww-popup-border }), so they are saved with it; one that
 * does not leaves pop-ups alone. WHICH elements get them is never saved and never becomes a rule about classes: each
 * pop-up is recognised when it shows and only that element is marked. A wrong guess is one box, gone when it closes.
 * Side panels too (a chat beside a video): a tall column at the window's edge the design left plain white, grey or black.
 * Only what is solid already is recoloured, so nothing covers more of the page (or its background picture) than before.
 */

const STYLE_ID = 'ww-popup-style';
/** box: the pop-up itself; layer: one inside painted the same; text: plain text in it. */
const ATTR = 'data-ww-popup';
const DIALOG = '[role="dialog"],[role="alertdialog"],dialog[open],[popover]';
const LABELLED = `[role="tooltip"],[role="menu"],[role="listbox"],${DIALOG}`;
const OURS = 'ww-editor,ww-act,[data-ww],[data-ww-add],[data-ww-preview],[data-ww-snip]';
/** Parts of the page itself: something holding or inside one of its own is only a pop-up when the site says so. */
const PAGE_PARTS = 'main,nav,header,footer,aside,[role="main"],[role="navigation"],[role="banner"]';
const MEDIA = 'video,audio,iframe';
const MAX_INSIDE = 400;
const MAX_INSIDE_PANEL = 2500;
/** How often side panels are looked for on a busy page. */
const PANEL_GAP_MS = 500;
/** A pop-up without a label has to follow something the person did. */
const ACTION_WINDOW_MS = 1500;

interface Colours {
  bg: string;
  text: string;
  border: string;
}
let colours: Colours | null = null;
/** Whether the design themes the site's pop-ups (it set --ww-popup-* colours). */
export const popupsThemed = (): boolean => colours !== null;
/** Each painted box: the site's own colour of it, and whether it is a side panel. */
const boxes = new Map<Element, { surface: Rgba; panel: boolean }>();
let lastPanels = 0;
let lastAction = 0;
let frameQueued = false;

const COLOUR = /^(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([\d\s.,%/]+(?:deg)?[\d\s.,%/]*\)|[a-z]{3,30})$/i;
function designColours(): Colours | null {
  const cs = getComputedStyle(document.documentElement);
  const read = (name: string): string => {
    const v = cs.getPropertyValue(`--ww-popup-${name}`).trim();
    return COLOUR.test(v) ? v : '';
  };
  const bg = read('bg');
  const text = read('text');
  return bg && text ? { bg, text, border: read('border') } : null;
}

const isNeutral = (c: Rgba): boolean => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) <= 26;
const near = (a: Rgba, b: Rgba): boolean => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= 10;
const floats = (cs: CSSStyleDeclaration): boolean => cs.position === 'fixed' || cs.position === 'absolute';

/** As big as a part of the page (a bar, a column, a full-screen view). One the site calls a pop-up may be a tall menu. */
function isLarge(el: Element, labelled = false): boolean {
  const r = el.getBoundingClientRect();
  if (r.width >= window.innerWidth * 0.8) return true;
  return labelled ? r.width * r.height >= window.innerWidth * window.innerHeight * 0.5 : r.height >= window.innerHeight * 0.9;
}

/** The plain white, grey or black box an element paints, or null (see-through, a picture, or a colour chosen on purpose). */
function plainSurface(el: Element): Rgba | null {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.backgroundImage && cs.backgroundImage !== 'none')) return null;
  const bg = parseColor(cs.backgroundColor);
  if (!bg || bg.a < 0.9 || !isNeutral(bg)) return null;
  const r = el.getBoundingClientRect();
  return r.width >= 24 && r.height >= 16 ? bg : null;
}

/** The design (or a hand edit) gave this box the very colour it has: that is how it should look. */
function designed(el: Element): boolean {
  const now = getComputedStyle(el).backgroundColor;
  const gives = (rules: CSSRuleList): boolean =>
    Array.from(rules).some((rule) => {
      if ('selectorText' in rule) {
        const { selectorText, style } = rule as CSSStyleRule;
        if (style.backgroundColor !== now) return false;
        try {
          return el.matches(selectorText);
        } catch {
          return false; // a selector that cannot be matched from here
        }
      }
      return 'cssRules' in rule && gives((rule as CSSGroupingRule).cssRules);
    });
  return [...document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb], #ww-edits-style')].some((s) => !!s.sheet && gives(s.sheet.cssRules));
}

const allowed = (el: Element, labelled = false): boolean => !isLarge(el, labelled) && !el.closest(OURS) && !isProtectedMedia(el) && !el.matches(MEDIA) && !el.querySelector(MEDIA);

/** The box of a pop-up the site labels as one: itself, or the first plain box in it (a dialog's panel on its backdrop). */
function labelledBox(root: Element): Element | null {
  if (root.checkVisibility?.() === false) return null; // closed
  if (root.closest(OURS) || isProtectedMedia(root)) return null;
  const dialog = root.matches(DIALOG);
  let floating = dialog;
  for (let n: Element | null = root, i = 0; !floating && n && n !== document.body && i < 4; n = n.parentElement, i++) floating = floats(getComputedStyle(n)) && !isLarge(n, true);
  if (!floating) return null; // a list or menu that is part of the page
  let seen = 0;
  const queue: Element[] = [root];
  for (let el = queue.shift(); el && seen < 40; el = queue.shift()) {
    seen++;
    if (plainSurface(el)) return allowed(el, true) ? el : null;
    queue.push(...el.children);
  }
  // the label is on the words, the box around them
  const parent = root.parentElement;
  return !dialog && parent && parent !== document.body && floats(getComputedStyle(parent)) && plainSurface(parent) && allowed(parent, true) ? parent : null;
}

/** Layers a site keeps apart from its page for pop-ups: a child of <body> that holds no part of the page. */
function inLayer(el: Element): boolean {
  let top = el;
  let depth = 0;
  for (; top.parentElement && top.parentElement !== document.body; top = top.parentElement) depth++;
  if (top.parentElement !== document.body || top.matches(PAGE_PARTS) || top.querySelector(PAGE_PARTS)) return false;
  return depth <= 3 || !!document.querySelector(PAGE_PARTS);
}

/** Mostly outside what it belongs to, as a dropdown is (a badge or label sits on its card). */
function hangsOut(el: Element): boolean {
  const p = el.parentElement?.getBoundingClientRect();
  if (!p) return false;
  const r = el.getBoundingClientRect();
  const w = Math.max(0, Math.min(r.right, p.right) - Math.max(r.left, p.left));
  const h = Math.max(0, Math.min(r.bottom, p.bottom) - Math.max(r.top, p.top));
  return r.width * r.height > 0 && w * h < r.width * r.height * 0.5;
}

/** A pop-up without a label: a small box floating over the page, that just showed. */
function unlabelledBox(shown: Element): Element | null {
  if (shown.matches(PAGE_PARTS) || shown.querySelector(PAGE_PARTS) || shown.closest(OURS)) return null;
  const layer = inLayer(shown);
  let seen = 0;
  for (const el of [shown, ...shown.querySelectorAll('*')]) {
    if (++seen > 20) return null;
    const cs = getComputedStyle(el);
    if (!floats(cs) || (!layer && !(Number(cs.zIndex) >= 1 && hangsOut(el)))) continue;
    let inside = 0;
    for (const box of [el, ...el.querySelectorAll('*')]) {
      if (++inside > 12) break;
      if (plainSurface(box)) return allowed(box) && !!box.textContent?.trim() ? box : null;
    }
  }
  return null;
}

function unmark(box: Element): void {
  for (const b of [...boxes.keys()]) if (box.contains(b)) boxes.delete(b);
  for (const el of [box, ...box.querySelectorAll(`[${ATTR}]`)]) el.removeAttribute(ATTR);
}

/**
 * What to mark in a box, from these elements down: layers painted like it, and plain text (not what sits on its own
 * colour, like a button). Read first, marked after, so the page's styles are worked out once.
 */
function marksIn(roots: Iterable<Element>, surface: Rgba, max: number): [Element, string][] {
  const marks: [Element, string][] = [];
  let seen = 0;
  const walk = (el: Element): void => {
    if (++seen > max || el.hasAttribute(HAND_COLOUR_ATTR) || el.matches('svg,img,picture,canvas,script,style')) return;
    const cs = getComputedStyle(el);
    const bg = parseColor(cs.backgroundColor);
    const painted = !!bg && bg.a > 0.15;
    const same = painted && bg.a >= 0.9 && near(bg, surface) && (!cs.backgroundImage || cs.backgroundImage === 'none');
    if (painted && !same) return; // its own colour: it and what is on it stay as they are
    const colour = parseColor(cs.color);
    const kind = [same ? 'layer' : '', colour && isNeutral(colour) ? 'text' : ''].filter(Boolean).join(' ');
    if (kind) marks.push([el, kind]);
    for (const child of el.children) walk(child);
  };
  for (const el of roots) walk(el);
  return marks;
}

function mark(box: Element, panel: boolean): void {
  const surface = plainSurface(box);
  if (!surface) return;
  const marks = marksIn(box.children, surface, panel ? MAX_INSIDE_PANEL : MAX_INSIDE);
  box.setAttribute(ATTR, 'box');
  for (const [el, kind] of marks) el.setAttribute(ATTR, kind);
  boxes.set(box, { surface, panel });
}

function consider(box: Element | null, panel = false): void {
  // (one inside a marked box that is not marked with it is a box of its own, in another colour)
  if (!box || box.hasAttribute(ATTR) || designed(box)) return;
  mark(box, panel);
}

/** A tall column at the left or right edge of the window (a chat, a side bar), not one mostly filled by a video. */
function isPanel(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.height < window.innerHeight * 0.5 || r.width < 160 || r.width > window.innerWidth * 0.45) return false;
  if (r.left > 8 && r.right < window.innerWidth - 24) return false;
  if (el.closest(OURS) || isProtectedMedia(el) || el.matches(MEDIA)) return false;
  return ![...el.querySelectorAll(MEDIA)].some((m) => {
    const b = m.getBoundingClientRect();
    return b.width * b.height > r.width * r.height * 0.3;
  });
}

/** The side panels the design left plain: what lies under a few points near the window's edges. */
function checkPanels(): void {
  if (!document.elementsFromPoint || Date.now() - lastPanels < PANEL_GAP_MS) return;
  lastPanels = Date.now();
  const found = new Set<Element>();
  for (const x of [30, window.innerWidth - 40]) {
    for (const y of [0.3, 0.5, 0.7]) {
      // outermost first: a layer inside one is marked with it
      for (const el of document.elementsFromPoint(x, window.innerHeight * y).reverse()) if (el !== document.body && el !== document.documentElement) found.add(el);
    }
  }
  for (const el of found) if (!el.hasAttribute(ATTR) && isPanel(el) && plainSurface(el)) consider(el, true);
}

/** Boxes that closed, or turned into something else (grew into a page part, got a video), are let go. */
function prune(): void {
  for (const [box, { panel }] of [...boxes]) {
    const r = box.isConnected ? box.getBoundingClientRect() : null;
    if (!r || r.width < 2 || r.height < 2 || !(panel ? isPanel(box) : allowed(box, true))) unmark(box);
  }
}

/** What the site added inside a box that is marked (a new chat message), unless it sits on a colour of its own there. */
function extend(added: readonly Element[]): void {
  for (const el of added) {
    const box = el.parentElement?.closest(`[${ATTR}="box"]`);
    const known = box && boxes.get(box);
    if (!box || !known) continue;
    let onBox = true;
    for (let p = el.parentElement; onBox && p && p !== box && !p.hasAttribute(ATTR); p = p.parentElement) onBox = (parseColor(getComputedStyle(p).backgroundColor)?.a ?? 0) <= 0.15;
    if (onBox) for (const [n, kind] of marksIn([el], known.surface, MAX_INSIDE)) n.setAttribute(ATTR, kind);
  }
}

function checkLabelled(): void {
  for (const el of document.querySelectorAll(LABELLED)) consider(labelledBox(el));
  // what an open button says it opened
  for (const button of document.querySelectorAll('[aria-expanded="true"][aria-controls]')) {
    const opened = document.getElementById(button.getAttribute('aria-controls')!);
    if (opened) consider(labelledBox(opened));
  }
}

/**
 * Looking the whole page over (every labelled pop-up, the side panels, the boxes that closed) costs a few
 * milliseconds on a large page, and a busy site changes itself dozens of times a second, as does a moving mouse. So
 * the whole page is looked over at most this often (at once when it has been quiet, else once the wait is over):
 * four times a second while the person is doing something (pop-ups follow what people do), once a second otherwise
 * (a notice the site shows by itself). What a change itself brings or shows is looked at straight away (labelledIn).
 */
const SCAN_GAP_MS = 250;
const IDLE_SCAN_GAP_MS = 1000;
let lastScan = 0;
let scanTimer: number | undefined;

function scan(): void {
  lastScan = Date.now();
  prune();
  checkLabelled();
  checkPanels();
}
function scanSoon(): void {
  const wait = (Date.now() - lastAction < ACTION_WINDOW_MS ? SCAN_GAP_MS : IDLE_SCAN_GAP_MS) - (Date.now() - lastScan);
  if (wait <= 0) {
    window.clearTimeout(scanTimer);
    scanTimer = undefined;
    scan();
  } else if (scanTimer === undefined) {
    scanTimer = window.setTimeout(() => {
      scanTimer = undefined;
      if (colours && !document.hidden) scan();
    }, wait);
  }
}

/** The labelled pop-ups a change points at: added, in what was added, the element whose attribute changed, or around it. */
function labelledIn(records: readonly MutationRecord[], added: readonly Element[]): Set<Element> {
  const found = new Set<Element>();
  const take = (el: Element | null): void => void (el && found.size < 40 && found.add(el));
  for (const el of added) {
    if (el.matches(LABELLED)) take(el);
    // (a pop-up comes with one or two labelled parts; a stretch of page content with many closed tooltips in it is
    // left to the next look over the whole page)
    const inside = el.querySelectorAll(LABELLED);
    if (inside.length <= 3) for (const n of inside) take(n);
  }
  for (const r of records) {
    if (r.type !== 'attributes' || !(r.target as Element).isConnected) continue;
    const target = r.target as Element;
    take(target.closest(LABELLED));
    // what an open button says it opened
    if (target.getAttribute('aria-expanded') === 'true' && target.hasAttribute('aria-controls')) take(document.getElementById(target.getAttribute('aria-controls')!));
  }
  return found;
}

/** The page changed: called before the browser draws it, so a pop-up opens in its colours. */
export function checkPopups(records: readonly MutationRecord[] = []): void {
  if (!colours || document.hidden) return;
  const added = records.flatMap((r) => (r.type === 'childList' ? [...r.addedNodes] : [])).filter((n): n is Element => n.nodeType === Node.ELEMENT_NODE && (n as Element).isConnected);
  extend(added);
  for (const el of labelledIn(records, added)) consider(labelledBox(el));
  scanSoon();
  if (Date.now() - lastAction >= ACTION_WINDOW_MS) return;
  const shown = new Set(added);
  for (const r of records) if (r.type === 'attributes' && (r.target as Element).isConnected) shown.add(r.target as Element);
  for (const el of [...shown].slice(0, 60)) if (el !== document.body && el !== document.documentElement) consider(unlabelledBox(el));
}

/** Pop-ups the site shows with CSS alone (on hover or focus) change nothing on the page: looked for on the next frame. */
const onAction = (): void => {
  lastAction = Date.now();
  if (frameQueued) return;
  frameQueued = true;
  requestAnimationFrame(() => {
    frameQueued = false;
    checkPopups();
  });
};
const ACTIONS = ['pointerover', 'pointerdown', 'focusin', 'keydown'] as const;
const LISTEN = { capture: true, passive: true } as const;

/** The designs on the page changed: their pop-up colours from now on (none: pop-ups stay the site's own). */
export function syncPopups(): void {
  const next = designColours();
  if (!next) {
    clearPopups();
    return;
  }
  if (!colours) for (const type of ACTIONS) document.addEventListener(type, onAction, LISTEN);
  colours = next;
  let st = document.getElementById(STYLE_ID);
  if (!st) {
    st = document.createElement('style');
    st.id = STYLE_ID;
  }
  // specific enough to win against a site's own !important colours (Twitch's), but not against a readability fix
  // (contrast.ts). A pop-up the design coloured itself is never marked.
  const strong = (kind: string) => `[${ATTR}${kind}]:is(#${STYLE_ID},[${ATTR}])`;
  document.documentElement.append(st);
  st.textContent = [
    `${strong('="box"')}{background-color:${next.bg}!important;color:${next.text}!important${next.border ? `;border-color:${next.border}!important` : ''}}`,
    `${strong('~="layer"')}{background-color:${next.bg}!important}`,
    `${strong('~="text"')}{color:${next.text}!important}`,
  ].join('\n');
  // (new colours: the whole page now, whatever was looked at a moment ago)
  lastScan = 0;
  checkPopups();
}

/** Every pop-up is the site's own again. */
export function clearPopups(): void {
  colours = null;
  window.clearTimeout(scanTimer);
  scanTimer = undefined;
  lastScan = 0;
  for (const type of ACTIONS) document.removeEventListener(type, onAction, LISTEN);
  for (const box of [...boxes.keys()]) unmark(box);
  document.getElementById(STYLE_ID)?.remove();
}
