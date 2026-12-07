import { parseColor, type Rgba } from '../shared/contrast';
import { HAND_COLOUR_ATTR } from '../shared/edits';
import { isProtectedMedia } from './media';

/**
 * The site's own pop-ups (tooltips, menus, dropdowns, dialogs) in the design's colours, with no AI. A design names the
 * colours in its CSS (:root { --ww-popup-bg, --ww-popup-text, --ww-popup-border }), so they are saved with it; one that
 * does not leaves pop-ups alone. WHICH elements get them is never saved and never becomes a rule about classes: each
 * pop-up is recognised when it shows and only that element is marked. A wrong guess is one box, gone when it closes.
 */

const STYLE_ID = 'ww-popup-style';
/** box: the pop-up itself; clear: a layer inside painted the same; text: plain text in it. */
const ATTR = 'data-ww-popup';
const DIALOG = '[role="dialog"],[role="alertdialog"],dialog[open],[popover]';
const LABELLED = `[role="tooltip"],[role="menu"],[role="listbox"],${DIALOG}`;
const OURS = 'ww-editor,ww-act,[data-ww],[data-ww-add],[data-ww-preview],[data-ww-snip]';
/** Parts of the page itself: something holding or inside one of its own is only a pop-up when the site says so. */
const PAGE_PARTS = 'main,nav,header,footer,aside,[role="main"],[role="navigation"],[role="banner"]';
const MEDIA = 'video,audio,iframe';
const MAX_INSIDE = 400;
/** A pop-up without a label has to follow something the person did. */
const ACTION_WINDOW_MS = 1500;

interface Colours {
  bg: string;
  text: string;
  border: string;
}
let colours: Colours | null = null;
/** Each pop-up's painted box, and everything marked with it (the box included). */
const boxes = new Map<Element, Element[]>();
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
const near = (a: Rgba, b: Rgba): boolean => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= 6;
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
  for (const el of boxes.get(box) ?? []) el.removeAttribute(ATTR);
  boxes.delete(box);
}

/** Marks one pop-up: its box, layers inside painted the same, and its plain text (not what sits on its own colour, like a button). */
function mark(box: Element): void {
  const surface = plainSurface(box);
  if (!surface) return;
  const marks: [Element, string][] = [[box, 'box']];
  let seen = 0;
  const walk = (el: Element): void => {
    for (const child of el.children) {
      if (++seen > MAX_INSIDE) return;
      if (child.matches('svg,img,picture,canvas,script,style') || child.hasAttribute(HAND_COLOUR_ATTR)) continue;
      const cs = getComputedStyle(child);
      const bg = parseColor(cs.backgroundColor);
      const painted = !!bg && bg.a > 0.15;
      const same = painted && bg.a >= 0.9 && near(bg, surface) && cs.backgroundImage === 'none';
      if (painted && !same) continue; // its own colour: it and what is on it stay as they are
      const colour = parseColor(cs.color);
      if (same) marks.push([child, colour && isNeutral(colour) ? 'clear text' : 'clear']);
      else if (colour && isNeutral(colour)) marks.push([child, 'text']);
      walk(child);
    }
  };
  walk(box);
  for (const [el, kind] of marks) el.setAttribute(ATTR, kind);
  boxes.set(box, marks.map(([el]) => el));
}

function consider(box: Element | null): void {
  if (!box || boxes.has(box) || box.closest(`[${ATTR}]`)) return;
  mark(box);
}

/** Boxes that closed, or turned into something else (grew into a page part, got a video), are let go. */
function prune(): void {
  for (const box of [...boxes.keys()]) {
    const r = box.isConnected ? box.getBoundingClientRect() : null;
    if (!r || r.width < 2 || r.height < 2 || !allowed(box, true)) unmark(box);
  }
}

/** What the site added or rebuilt inside a pop-up that is already marked: it is read again as a whole. */
function reread(changed: readonly Element[]): void {
  const stale = new Set<Element>();
  for (const el of changed) {
    const box = el.parentElement?.closest(`[${ATTR}="box"]`);
    if (box) stale.add(box);
  }
  for (const box of stale) {
    unmark(box);
    mark(box);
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

/** The page changed: called before the browser draws it, so a pop-up opens in its colours. */
export function checkPopups(records: readonly MutationRecord[] = []): void {
  if (!colours || document.hidden) return;
  prune();
  const added = records.flatMap((r) => (r.type === 'childList' ? [...r.addedNodes] : [])).filter((n): n is Element => n.nodeType === Node.ELEMENT_NODE && (n as Element).isConnected);
  reread(added);
  checkLabelled();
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
  // before the designs' own styles and without specificity: what a design says about a pop-up itself wins
  document.documentElement.insertBefore(st, document.documentElement.querySelector(':scope > style[data-whimsyweb]'));
  st.textContent = [
    `:where([${ATTR}="box"]){background-color:${next.bg}!important;color:${next.text}!important${next.border ? `;border-color:${next.border}!important` : ''}}`,
    `:where([${ATTR}~="clear"]){background-color:transparent!important}`,
    `:where([${ATTR}~="text"]){color:${next.text}!important}`,
  ].join('\n');
  checkPopups();
}

/** Every pop-up is the site's own again. */
export function clearPopups(): void {
  colours = null;
  for (const type of ACTIONS) document.removeEventListener(type, onAction, LISTEN);
  for (const box of [...boxes.keys()]) unmark(box);
  document.getElementById(STYLE_ID)?.remove();
}
