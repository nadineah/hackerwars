import type { Design, DomOp, Position } from '../shared/types';
import { sanitizeCss, sanitizeOps } from '../shared/validate';
import { scrollbarReset } from '../shared/scrollbars';
import { withArt } from './art';
import { swapQuietly } from './designOff';
import { inlineSvg } from '../shared/inlineSvg';
import { svgFromDataUrl } from '../shared/svgEdit';

/** Each inline drawing gets its own id prefix. */
let inlineCount = 0;
import { HOLDS_PLAYER_EXCLUSION, MEDIA_BOUNDARY, markMediaPlayers, mediaExclusion, recogniseMediaPlayers } from './media';

/**
 * Each DOM op becomes a runner with an idempotent ensure(): it re-checks the
 * page and fixes only what a re-render undid, so it's safe to call on every
 * mutation. A per-runner budget stops us fighting a page that keeps reverting us.
 */
interface Runner {
  ensure(): void;
  undo(): void;
  /** True only while this op's effect is really present in the page. */
  applied(): boolean;
}

interface Applied {
  id: string;
  /** 0 = site-wide, 1 = page-scoped. Page styles are kept after site styles so they win the cascade. */
  rank: number;
  updatedAt: number;
  styleEl: HTMLStyleElement;
  runners: Runner[];
}

const FIX_BUDGET = 150;
const MAX_MATCHES = 200;
// Compared against lowercase localName: SVG elements keep their case, so tagName.toUpperCase() checks miss <svg><style>.
const UNSAFE_TEXT_TARGETS = new Set(['style', 'script', 'noscript', 'textarea', 'input', 'select']);

const active = new Map<string, Applied>();
const MEDIA_STYLE = 'ww-media-inheritance';
/** On a player whose inherited colours are pinned (refreshMediaInheritance). */
export const MEDIA_PIN = 'data-ww-media';
const MEDIA_MARK = MEDIA_PIN;
const INHERITED_MEDIA_STYLE = ['color', '-webkit-text-fill-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-shadow', 'text-transform'];
let seenMedia = new WeakSet<Element>();
const inheritedMedia = new Map<Element, string>();
let nextMediaId = 1;

function readInheritedMedia(el: Element, properties: readonly string[]): string[] {
  const style = getComputedStyle(el);
  return properties.map((property) => style.getPropertyValue(property));
}

function mediaProperties(sheets: readonly CSSStyleSheet[]): string[] {
  const properties = new Set(INHERITED_MEDIA_STYLE);
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if ('style' in rule && 'selectorText' in rule) {
        const declarations = (rule as CSSStyleRule).style;
        for (let i = 0; i < declarations.length; i++) {
          const key = declarations[i];
          if (key.startsWith('--')) properties.add(key);
        }
      }
      if ('cssRules' in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of sheets) walk(sheet.cssRules);
  return [...properties];
}

/** Takes every pinned player colour off the page (the setting was switched off, or no design needs it). */
export function clearMediaInheritance(): void {
  for (const el of inheritedMedia.keys()) el.removeAttribute(MEDIA_MARK);
  inheritedMedia.clear();
  seenMedia = new WeakSet<Element>();
  document.getElementById(MEDIA_STYLE)?.remove();
}

/** Pin inherited text and palette values changed by the theme. New players are handled on insertion. */
export function refreshMediaInheritance(added?: readonly Element[]): void {
  if (!added) clearMediaInheritance();
  const protectedLayers = [...active.values()];
  if (!protectedLayers.length) return;
  // (the page observer recognises and marks players for what was added; a full pass does it here)
  if (!added) {
    recogniseMediaPlayers();
    markMediaPlayers();
  }
  const boundary = MEDIA_BOUNDARY;
  const candidates = new Set<Element>();
  if (!added) {
    for (const el of document.querySelectorAll(boundary)) candidates.add(el);
  } else {
    for (const root of added) {
      if (!root.isConnected) continue;
      if (root.matches(boundary)) candidates.add(root);
      else for (const el of root.querySelectorAll(boundary)) candidates.add(el);
      const enclosing = root.closest(boundary);
      if (enclosing) candidates.add(enclosing);
    }
  }
  const nodes = [...candidates].filter((el) => !seenMedia.has(el) && !el.parentElement?.closest(boundary));
  const sheets = protectedLayers.flatMap((layer) => layer.styleEl.sheet && !layer.styleEl.sheet.disabled ? [layer.styleEl.sheet] : []);
  if (!nodes.length || !sheets.length) return;
  const properties = mediaProperties(sheets);
  const themed = nodes.map((el) => readInheritedMedia(el, properties));
  let original: string[][];
  try {
    for (const sheet of sheets) sheet.disabled = true;
    original = nodes.map((el) => readInheritedMedia(el, properties));
  } finally {
    for (const sheet of sheets) sheet.disabled = false;
  }
  nodes.forEach((el, index) => {
    seenMedia.add(el);
    const baseline = original[index];
    const css = document.createElement('span').style;
    properties.forEach((property, p) => {
      if (baseline[p] === themed[index][p]) return;
      if (property === '-webkit-text-fill-color' && baseline[p] === baseline[0] && themed[index][p] === themed[index][0]) return;
      css.setProperty(property, baseline[p] || 'initial', 'important');
    });
    if (css.length) {
      el.setAttribute(MEDIA_MARK, String(nextMediaId++));
      inheritedMedia.set(el, css.cssText);
    }
  });
  if (!inheritedMedia.size) return;
  let style = document.getElementById(MEDIA_STYLE);
  if (!style) {
    style = document.createElement('style');
    style.id = MEDIA_STYLE;
    document.documentElement.append(style);
  }
  const css: string[] = [];
  for (const [el, declarations] of inheritedMedia) {
    if (!el.isConnected) inheritedMedia.delete(el);
    else css.push(`[${MEDIA_MARK}="${el.getAttribute(MEDIA_MARK)}"]{${declarations}}`);
  }
  const text = css.join('\n');
  if (style.textContent !== text) style.textContent = text;
}

// Layers (site design, then page design) can edit the SAME text node or move the SAME element.
// The runner created last (highest seq) owns it; earlier layers stand down instead of fighting
// it, which would rewrite the node on every refresh and burn both repair budgets.
let seqCounter = 0;
const owners = new WeakMap<object, number>();

function q(selector: string, boundary: string): Element | null {
  try {
    const el = document.querySelector(selector);
    return el && boundary && el.closest(boundary) ? null : el;
  } catch {
    return null;
  }
}

function qa(selector: string, boundary: string): Element[] {
  try {
    return Array.from(document.querySelectorAll(selector)).filter((el) => !boundary || !el.closest(boundary)).slice(0, MAX_MATCHES);
  } catch {
    return [];
  }
}

/** A row of columns: a flex row, or a grid of several columns, with more than one child. */
function isRow(el: Element): boolean {
  if (el.children.length < 2) return false;
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  const cs = view.getComputedStyle(el);
  if (/flex/.test(cs.display)) return !/column/.test(cs.flexDirection);
  if (/grid/.test(cs.display)) return cs.gridTemplateColumns.trim().split(/\s+/).filter((t) => t && t !== 'none').length > 1;
  return false;
}

/**
 * Where an inserted picture goes so that it is never one of a row's columns: asked for inside a row of columns (or
 * beside one of its columns), it goes just before that row. (Seen 2026-12-19: a banner put first in YouTube's
 * two-column results row, then stretched to the row's width, pushed every result off the screen.)
 */
export function outOfRows(target: Element, position: Position): { target: Element; position: Position } {
  let t = target;
  let p = position;
  for (let i = 0; i < 4; i++) {
    const row = p === 'afterbegin' || p === 'beforeend' ? t : t.parentElement;
    if (!row || row === document.body || row === document.documentElement || !isRow(row)) break;
    t = row;
    p = 'beforebegin';
  }
  return { target: t, position: p };
}

/** Is `el` where insertAdjacentElement(position, el) would have put it relative to `target`? */
function inPlace(el: Element, target: Element, position: Position): boolean {
  switch (position) {
    // "Before/after the target among its siblings", NOT "immediately adjacent": two moves aimed at the same
    // target would otherwise keep pushing each other out of adjacency forever.
    case 'beforebegin':
      return el.parentNode === target.parentNode && !!(el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
    case 'afterend':
      return el.parentNode === target.parentNode && !!(el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING);
    default:
      return el.parentNode === target; // afterbegin / beforeend: other children may come and go
  }
}

function makeRunner(op: Exclude<DomOp, { op: 'hide' }>, designId: string, boundary: string): Runner {
  let budget = FIX_BUDGET;
  const spend = () => budget-- > 0;
  const seq = ++seqCounter;

  switch (op.op) {
    case 'addClass': {
      const classes = op.className.split(/\s+/).filter(Boolean);
      // Remember exactly which classes WE added so undo never strips the page's own.
      const added = new Map<Element, string[]>();
      return {
        ensure() {
          for (const el of qa(op.selector, boundary)) {
            if (boundary && el.querySelector(boundary)) continue;
            const missing = classes.filter((c) => !el.classList.contains(c));
            if (!missing.length || !spend()) continue;
            el.classList.add(...missing);
            added.set(el, [...(added.get(el) ?? []), ...missing]);
          }
        },
        undo() {
          for (const [el, cls] of added) el.classList.remove(...cls);
          added.clear();
        },
        applied() {
          return [...added.keys()].some((el) => el.isConnected && classes.some((c) => el.classList.contains(c)));
        },
      };
    }

    case 'setText': {
      // Edit a single text node, never textContent, so child elements/listeners survive.
      const originals = new Map<Text, string>();
      const findNode = (el: Element): Text | null => {
        // Never rewrite text that the browser executes or parses as code (CSS/JS), in any namespace.
        if (UNSAFE_TEXT_TARGETS.has(el.localName.toLowerCase()) || el.closest('style, script, noscript')) return null;
        for (const n of el.childNodes) {
          if (n.nodeType === Node.TEXT_NODE && (n as Text).data.trim()) return n as Text;
        }
        return null;
      };
      return {
        ensure() {
          for (const [node] of originals) if (!node.isConnected) originals.delete(node);
          let node = [...originals.keys()][0];
          if (!node) {
            const el = q(op.selector, boundary);
            node = (el && findNode(el)) as Text;
            if (!node) return;
            originals.set(node, node.data);
          }
          const owner = owners.get(node);
          if (owner !== undefined && owner > seq) return; // a later layer owns this text
          if (node.data !== op.text && spend()) {
            node.data = op.text;
            owners.set(node, seq);
          }
        },
        undo() {
          for (const [node, orig] of originals) node.data = orig;
          originals.clear();
        },
        applied() {
          return [...originals.keys()].some((n) => n.isConnected && n.data === op.text);
        },
      };
    }

    case 'move': {
      let el: Element | null = null;
      let moved = false;
      let origParent: Node | null = null;
      let origNext: Node | null = null;
      return {
        ensure() {
          if (!el || !el.isConnected) {
            el = q(op.selector, boundary);
            moved = false;
            if (el) {
              origParent = el.parentNode;
              origNext = el.nextSibling;
            }
          }
          const target = q(op.target, boundary);
          if (!el || !target || el === target || el.contains(target) || (boundary && (el.closest(boundary) || el.querySelector(boundary)))) return;
          if (inPlace(el, target, op.position)) return; // already where it belongs (siblings included)
          const owner = owners.get(el);
          if (owner !== undefined && owner > seq) return; // a later layer owns this element
          if (!spend()) return;
          target.insertAdjacentElement(op.position, el);
          moved = true;
          owners.set(el, seq);
        },
        undo() {
          if (el && origParent?.isConnected) {
            const ref = origNext && origNext.parentNode === origParent ? origNext : null;
            origParent.insertBefore(el, ref);
          }
          el = null;
          moved = false;
        },
        applied() {
          const target = q(op.target, boundary);
          return moved && !!el && el.isConnected && !!target && inPlace(el, target, op.position);
        },
      };
    }

    case 'insert': {
      let el: HTMLElement | null = null;
      const build = (): HTMLElement => {
        const e = document.createElement(op.tag);
        e.setAttribute('data-ww', designId);
        if (op.text) e.textContent = op.text;
        if (op.className) e.className = op.className;
        // pointer-events without !important: it still ignores the mouse, but Edit Mode can find it (its hit test beats
        // every rule except an inline !important), so a picture a design inserted can be picked and edited
        if (op.style) e.setAttribute('style', withArt(op.style).replace(/(pointer-events\s*:\s*[a-z-]+)\s*!\s*important/gi, '$1'));
        if (op.src && e instanceof HTMLImageElement) e.src = withArt(op.src);
        // a drawn picture as real SVG in the page, cleaned again here, with its own ids and data-part names
        if (op.svg) {
          const text = svgFromDataUrl(withArt(op.svg));
          const svg = text ? inlineSvg(text, `ww${(++inlineCount).toString(36)}`) : null;
          if (svg) e.append(document.importNode(svg, true));
        }
        return e;
      };
      return {
        ensure() {
          if (el?.isConnected) return;
          const target = q(op.target, boundary);
          if (!target || !spend()) return;
          el ??= build();
          // (a picture is a block of its own: never one of a row's columns)
          const at = op.svg ? outOfRows(target, op.position) : { target, position: op.position };
          at.target.insertAdjacentElement(at.position, el);
        },
        undo() {
          el?.remove();
          el = null;
        },
        applied() {
          return !!el?.isConnected;
        },
      };
    }
  }
}

/** A design's page changes, checked again before they touch the page. */
const designOps = (design: Pick<Design, 'ops'>): DomOp[] => sanitizeOps(design.ops);

function compileCss(design: Pick<Design, 'css' | 'scope' | 'ops'>, boundary: string): string {
  const hides = designOps(design)
    .filter((o): o is Extract<DomOp, { op: 'hide' }> => o.op === 'hide')
    .map((o) => `${o.selector}{display:none!important}`)
    .join('\n');
  // Sanitize the COMBINED text: the hide rules are built from validated selectors, but anything that ends up
  // inside the <style> must have been through the sanitizer, not just the model's own CSS.
  // Stored-picture tokens become real images only now, after sanitizing, so the size limit never cuts a picture off.
  // its scrollbar styling would be ignored wherever the site sets scrollbar-color/width: reset those for its scrollbars
  // Players are marked in script (media.ts, markMediaPlayers), so keeping clear of them is a plain attribute test.
  return withArt(sanitizeCss(`${design.css}\n${hides}\n${scrollbarReset(design.css)}`, mediaExclusion(boundary), boundary ? HOLDS_PLAYER_EXCLUSION : ''));
}

const LIVE_ID = 'ww-live-style';
/**
 * A design shown while it is still being written (background/liveCss.ts): the rules that are whole so far, compiled as
 * a saved design's are (sanitised, clear of video players), in a style of its own after every design's. Each call
 * replaces what the last one showed; an empty one takes it away (the design was saved and shows itself, or the turn
 * ended).
 */
export function showLive(css: string): void {
  const old = document.getElementById(LIVE_ID);
  if (!css.trim()) {
    old?.remove();
    return;
  }
  const st = old ?? document.createElement('style');
  if (!old) {
    st.id = LIVE_ID;
    st.setAttribute('data-ww', '');
    // (players are marked so its rules keep clear of them, as a saved design's do)
    recogniseMediaPlayers();
    markMediaPlayers();
  }
  st.textContent = compileCss({ css, ops: [], scope: 'page' }, MEDIA_BOUNDARY);
  if (st.parentNode !== document.documentElement || st.nextElementSibling) document.documentElement.append(st);
}

function ensureStyleEl(applied: Applied): void {
  // The style lives on <html> (present at document_start). Re-attach if a page wipes it,
  // and keep it last so it wins the cascade over late-added site styles.
  const html = document.documentElement;
  if (applied.styleEl.parentNode === html) return;
  const later = Array.from(html.querySelectorAll(':scope > style[data-whimsyweb]')).find(
    (el) => Number(el.getAttribute('data-ww-rank')) > applied.rank,
  );
  html.insertBefore(applied.styleEl, later ?? null);
}

function runAll(applied: Applied): void {
  for (const r of applied.runners) {
    try {
      r.ensure();
    } catch {
      /* a broken op must never break the page or the other ops */
    }
  }
}

export function activate(design: Design, rank = 0): void {
  const existing = active.get(design.id);
  if (existing && existing.updatedAt === design.updatedAt) {
    ensureStyleEl(existing);
    runAll(existing);
    return;
  }
  if (existing) deactivate(design.id);

  const styleEl = document.createElement('style');
  const boundary = MEDIA_BOUNDARY;
  styleEl.setAttribute('data-whimsyweb', design.id);
  styleEl.setAttribute('data-ww-rank', String(rank));
  styleEl.textContent = compileCss(design, boundary);
  const applied: Applied = {
    id: design.id,
    rank,
    updatedAt: design.updatedAt,
    styleEl,
    runners: designOps(design)
      .filter((o): o is Exclude<DomOp, { op: 'hide' }> => o.op !== 'hide')
      .map((o) => makeRunner(o, design.id, boundary)),
  };
  active.set(design.id, applied);
  ensureStyleEl(applied);
  runAll(applied);
}

/**
 * Runs `read` as if design `id`'s stylesheet were `css` instead, and returns what it read (null: the design is not on
 * this page). It runs at once, so nothing is drawn in between; the trial sheet is adopted (no change to the page's
 * elements that its own scripts could see).
 */
export function withDesignCss<T>(id: string, css: string, read: () => T): T | null {
  const a = active.get(id);
  const own = a?.styleEl.sheet;
  if (!a || !own || !('adoptedStyleSheets' in document)) return null;
  const trial = new CSSStyleSheet();
  trial.replaceSync(compileCss({ css, scope: undefined, ops: [] }, MEDIA_BOUNDARY));
  // adopted sheets come after every <style>: the designs after this one in the cascade (a page design over a site
  // design) are put after the trial too, so equal rules are decided as they would be with the real replacement
  const later = [...active.values()].filter((x) => x !== a && !!x.styleEl.sheet && !!(a.styleEl.compareDocumentPosition(x.styleEl) & Node.DOCUMENT_POSITION_FOLLOWING));
  const copies = later.map((x) => {
    const copy = new CSSStyleSheet();
    copy.replaceSync(x.styleEl.textContent ?? '');
    return copy;
  });
  const ours = new Set<CSSStyleSheet>([trial, ...copies]);
  // (with the page's values settled over the swap and back: designOff.ts swapQuietly)
  return swapQuietly(
    () => {
      own.disabled = true;
      for (const x of later) x.styleEl.sheet!.disabled = true;
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, trial, ...copies];
    },
    read,
    () => {
      // taken out by name: in Chrome the list is live, so a list kept from before would already hold them, and putting
      // that back left Claude's stylesheet on the page for good (beyond the reach of undo)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => !ours.has(s));
      for (const x of later) x.styleEl.sheet!.disabled = false;
      own.disabled = false;
    },
  );
}

export function deactivate(id: string): void {
  const applied = active.get(id);
  if (!applied) return;
  // Reverse order so stacked moves restore correctly.
  for (const r of [...applied.runners].reverse()) {
    try {
      r.undo();
    } catch {
      /* element may be gone */
    }
  }
  applied.styleEl.remove();
  active.delete(id);
}

/** Active design ids in the order they were applied (oldest first). */
export function activeIds(): string[] {
  return [...active.keys()];
}

/** The version (updatedAt) of each design that is applied right now. */
export function activeVersions(): Record<string, number> {
  return Object.fromEntries([...active.values()].map((a) => [a.id, a.updatedAt]));
}

/**
 * Whether our CSS or inserted HTML is genuinely in the document right now. Checks the live DOM,
 * not our own bookkeeping, so a design the page stripped out (or that never attached) reports false.
 */
export function appliedInDom(): boolean {
  const hasCss = Array.from(document.querySelectorAll('style[data-whimsyweb]')).some(
    (el) => el.isConnected && !!el.textContent?.trim(),
  );
  if (hasCss) return true;
  // Designs with no CSS can still change the page through text/class/move/insert ops.
  return [...active.values()].some((a) => a.runners.some((r) => r.applied()));
}

export function hasActive(): boolean {
  return active.size > 0;
}

/** Re-check every active design against the live DOM (called on page mutations). */
export function refresh(): void {
  for (const a of active.values()) {
    ensureStyleEl(a);
    runAll(a);
  }
}
