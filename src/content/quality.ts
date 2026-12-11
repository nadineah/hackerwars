/**
 * The quality engine (spec §10): a fixed bundle of checks the page runs on itself, with no AI. It measures what can
 * be measured (contrast on solid backgrounds, what the window scrolls, where the design's own ornaments are, whether a
 * control can still be reached, how the site's parts moved since the baseline) and says plainly what it could not look
 * at. Alike findings are one line. A finding may carry a fix, but only one that takes the design's own work off again.
 *
 * It looks at the state the page is in now. Menus that are not open and pages not visited are listed as untested.
 */
import type { Box, Issue, Look, QualityReport } from '../engine/types';
import { getContrastReport } from './contrast';
import { popupsThemed } from './popups';
import { ADD_ATTR, CONTROL_SELECTOR, EDIT_ATTR, MOVE_ATTR } from '../shared/edits';
import { isEditable } from './identity';
import { parseColor, luminance } from '../shared/contrast';
import { groupSelector, sceneRevision } from './scene';
import { toHex } from '../shared/contrast';
import { tokensUsedBy } from './tokens';

export interface QualityInput {
  /** The design's ornaments and inline pictures: where each is drawn. */
  decorations: { id: string; selector: string; pseudo?: '::before' | '::after'; placement: string; inline?: boolean }[];
  /** The groups the design styles (their selectors). */
  styled: string[];
  /** The design changes the site's structure itself (the layout tools were used): shifts are notes, not faults. */
  layoutAllowed: boolean;
  /** What the layout tools did, per part: checked for having taken effect and for what it left of the part. */
  layout?: { selector: string; tools: string[]; hidden?: boolean; move?: { to: string; position: string }; size?: { w?: number; h?: number; minW?: number; maxW?: number; minH?: number; maxH?: number } }[];
  /** Whether the readability fixes run (the person's setting). */
  contrastOn: boolean;
  /** The design gives the page itself a background: is it what shows? */
  pageBackground?: boolean;
  /** Groups the design gives a text colour: does it reach their words? */
  coloured?: string[];
  /** Groups the design gives a background of their own: one of these over the page's background is the design, not a miss. */
  surfaces?: string[];
  /** The design sets a typeface, a text size or its spacing: words then take other room, and parts sized by their words with them. */
  typography?: boolean;
}

/** The page before the design touched it: where its main parts were, what scrolled, which controls could be reached. */
export interface Baseline {
  at: number;
  path: string;
  scrollW: number;
  /** The width there was for the page then (it changes when the page's scrollbar comes or goes). */
  clientW?: number;
  scrollH: number;
  boxes: Record<string, Box[]>;
  reachable: string[];
  /** The same controls, as the elements themselves (their place in a list changes when the layout does). */
  reachableEls?: WeakSet<Element>;
  /** The same again as a list, to ask of each afterwards whether it is still there to be reached at all. */
  reachableList?: Element[];
  /** How far the page was scrolled then. */
  scrollY?: number;
  /** How many members of a group showed (had a size), of how many looked at. */
  shown?: Record<string, { shown: number; of: number }>;
  tone: number;
}

const FIELDS = 'input:not([type="hidden"]),textarea,select';
const box = (r: DOMRect): Box => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
const area = (b: Box) => Math.max(0, b[2]) * Math.max(0, b[3]);
const cross = (a: Box, b: Box): number => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));

/** A short, stable name for a control (its place among the controls shown), to compare before and after. */
function controlsInWindow(): { el: Element; key: string; box: Box }[] {
  const vw = innerWidth;
  const vh = innerHeight;
  const out: { el: Element; key: string; box: Box }[] = [];
  const counts = new Map<string, number>();
  for (const el of document.querySelectorAll(`${CONTROL_SELECTOR},${FIELDS}`)) {
    if (out.length >= 120) break;
    if (!isEditable(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility !== 'visible' || cs.display === 'none' || cs.pointerEvents === 'none') continue;
    const base = `${el.tagName.toLowerCase()}${el.id && /^[\w-]{1,40}$/.test(el.id) ? `#${el.id}` : ''}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}`;
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    out.push({ el, key: `${base}:${n}`, box: box(r) });
  }
  return out;
}

/** Can a click at the control's middle reach it (or something inside or around it that belongs to it)? */
function reachable(el: Element, b: Box): boolean {
  const x = Math.min(innerWidth - 1, Math.max(0, b[0] + b[2] / 2));
  const y = Math.min(innerHeight - 1, Math.max(0, b[1] + b[3] / 2));
  const at = (px: number, py: number): boolean => {
    const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, px)), Math.min(innerHeight - 1, Math.max(0, py)));
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
  };
  if (at(x, y)) return true;
  // a link that runs over two lines: the middle of the box around both lines can lie on other words (after a change
  // of typeface it often does). It is reached where its own pieces are
  const pieces = [...el.getClientRects()].filter((r) => r.width > 2 && r.height > 2).slice(0, 4);
  return pieces.length > 1 && pieces.some((r) => at(r.left + r.width / 2, r.top + r.height / 2));
}

/** What lies at the middle of a control now, in a few words for the designer. */
function coverOf(b: Box): string {
  const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, b[0] + b[2] / 2)), Math.min(innerHeight - 1, Math.max(0, b[1] + b[3] / 2)));
  if (!hit) return 'nothing of the page';
  const cls = typeof hit.className === 'string' ? hit.className.trim().split(/\s+/).filter(Boolean)[0] : '';
  return `<${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id.slice(0, 30)}` : cls ? `.${cls.slice(0, 30)}` : ''}>${hit.hasAttribute(ADD_ATTR) ? ' (a picture the design added)' : ''}`;
}

/**
 * What lies over a control that a click no longer reaches, and whether that is the design's doing. A site's own
 * floating bar (a banner, a cookie notice, a sticky header) lies over whatever is beneath it at the moment: when a
 * layout change shifts a link under one, the link is still reached by scrolling, and nothing was broken. Only what the
 * design itself added, moved or laid out there counts (`laidOut`: the selectors its layout tools and ornaments are on).
 */
function coveredByDesign(el: Element, b: Box, laidOut: string[]): boolean {
  const x = Math.min(innerWidth - 1, Math.max(0, b[0] + b[2] / 2));
  const y = Math.min(innerHeight - 1, Math.max(0, b[1] + b[3] / 2));
  const hit = document.elementFromPoint(x, y);
  if (!hit) return true;
  const ours = (n: Element): boolean => {
    // what the design added or moved, or laid out with a layout tool (a colour on a part does not put it in the way:
    // the page itself carries the design's mark as soon as its background is set)
    if (n.hasAttribute(ADD_ATTR) || n.hasAttribute(MOVE_ATTR)) return true;
    return laidOut.some((sel) => {
      try {
        return n.matches(sel);
      } catch {
        return false;
      }
    });
  };
  for (let n: Element | null = hit; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (ours(n)) return true;
    const pos = getComputedStyle(n).position;
    // the site's own floating part: it lies over whatever is beneath it
    if (pos === 'fixed' || pos === 'sticky') return false;
  }
  // one of the site's own controls lying over another (rows of links that overlap by the site's own making, more so
  // when a typeface changes how words wrap): a click there still reaches the site, and the design put nothing there
  if (hit.closest('a[href],button,input,select,textarea,[role="button"],[role="link"]')) return false;
  // ordinary content of the page that now overlaps the control
  return true;
}

/** How many of a group's members show (have a size), of the first forty. */
function shownOf(selector: string): { shown: number; of: number } {
  try {
    const els = [...document.querySelectorAll(selector)].slice(0, 40);
    return { shown: els.filter((e) => area(box(e.getBoundingClientRect())) >= 16).length, of: els.length };
  } catch {
    return { shown: 0, of: 0 };
  }
}

function firstBoxes(selector: string, n = 3): Box[] {
  try {
    return [...document.querySelectorAll(selector)].slice(0, n).map((e) => box(e.getBoundingClientRect())).filter((b) => b[2] > 0 && b[3] > 0);
  } catch {
    return [];
  }
}

const pageLuminance = (): number => {
  for (const el of [document.body, document.documentElement]) {
    const c = el ? parseColor(getComputedStyle(el).backgroundColor) : null;
    if (c && c.a > 0.5) return luminance(c);
  }
  return 1;
};

/**
 * Before a step of the draft is shown: where the parts the layout tools are about to change are now, for those not
 * measured yet (so "it has no size now" and "it left the page" are said only of parts that had one, and were on it).
 */
export function noteBefore(baseline: Baseline | null, selectors: string[]): void {
  if (!baseline) return;
  baseline.shown ??= {};
  for (const s of selectors.slice(0, 60)) {
    if (!(s in baseline.boxes) && Object.keys(baseline.boxes).length < 200) baseline.boxes[s] = firstBoxes(s);
    if (!(s in baseline.shown) && Object.keys(baseline.shown).length < 200) baseline.shown[s] = shownOf(s);
  }
}

/** Taken before a design is shown (or with the design switched off): what "unchanged" means. */
export function captureBaseline(selectors: string[]): Baseline {
  const boxes: Record<string, Box[]> = {};
  for (const s of selectors.slice(0, 80)) boxes[s] = firstBoxes(s);
  const reached = controlsInWindow().filter((c) => reachable(c.el, c.box));
  return {
    at: Date.now(),
    path: location.pathname,
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    boxes,
    reachable: reached.map((c) => c.key),
    reachableEls: new WeakSet(reached.map((c) => c.el)),
    reachableList: reached.map((c) => c.el),
    scrollY: Math.round(scrollY),
    shown: Object.fromEntries(selectors.slice(0, 80).map((s) => [s, shownOf(s)])),
    tone: pageLuminance(),
  };
}

/**
 * How much of a box (window pixels) lies over the site's words or its small pictures (a logo, an icon), and a few of
 * those words. An ornament takes no clicks, so what is asked at a point is what lies beneath it. (The live designs
 * showed why: a picture in a corner of the window over a list's file names, a garland through a search field and a
 * heading. No control was unreachable, and the page could not be read there.)
 */
function wordsUnder(b: Box): { share: number; hits: number; words: string[] } {
  const cols = Math.min(12, Math.max(3, Math.round(b[2] / 16)));
  const rows = Math.min(12, Math.max(3, Math.round(b[3] / 16)));
  const words = new Set<string>();
  let points = 0;
  let hits = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const x = b[0] + ((i + 0.5) * b[2]) / cols;
      const y = b[1] + ((j + 0.5) * b[3]) / rows;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      points++;
      const at = document.caretRangeFromPoint?.(x, y);
      const node = at?.startContainer;
      if (node && node.nodeType === Node.TEXT_NODE && !node.parentElement?.closest('[data-ww-add]')) {
        const text = node.textContent ?? '';
        // (the caret falls before or after the letter at the point: either may be the one under it)
        const letter = [at!.startOffset - 1, at!.startOffset].find((k) => {
          if (k < 0 || k >= text.length || !text[k].trim()) return false;
          const one = document.createRange();
          one.setStart(node, k);
          one.setEnd(node, k + 1);
          const r = one.getBoundingClientRect();
          return x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom;
        });
        if (letter !== undefined) {
          hits++;
          if (words.size < 3) words.add((text.slice(0, letter).match(/\S*$/)?.[0] ?? '') + (text.slice(letter).match(/^\S*/)?.[0] ?? ''));
          continue;
        }
      }
      const picture = document.elementFromPoint(x, y)?.closest('svg, img, video, canvas');
      if (picture && !picture.closest('[data-ww-add]')) {
        hits++;
        const r = picture.getBoundingClientRect();
        if (words.size < 3) words.add(r.width * r.height < 20_000 ? 'a logo or icon' : 'a picture of the site');
      }
    }
  }
  return { share: points ? hits / points : 0, hits, words: [...words].map((w) => w.slice(0, 24)) };
}

/**
 * Where a picture of this shape could float in the window without lying over words: for each corner the largest of a
 * few widths that is clear now, widest first (none: no corner has room even for a small one). Said with the fault, so
 * the designer moves the picture to a place that is known to be empty instead of onto other words.
 */
function roomInCorners(shape: number): string[] {
  const pad = 16;
  const found: { corner: string; w: number }[] = [];
  for (const corner of ['bottom-right', 'bottom-left', 'top-right', 'top-left']) {
    const [v, h] = corner.split('-');
    const w = [240, 180, 130, 96].find((size) => {
      const height = size * shape;
      const b: Box = [h === 'left' ? pad : innerWidth - pad - size, v === 'top' ? pad : innerHeight - pad - height, size, height];
      return height < innerHeight * 0.6 && wordsUnder(b).hits < 2;
    });
    if (w) found.push({ corner, w });
  }
  return found.sort((a, b) => b.w - a.w).map((f) => `${f.corner} up to ${f.w}px wide`);
}

/** Where a decoration is drawn now (window pixels), or null when it draws nothing. */
function decorationBox(d: QualityInput['decorations'][number]): { box: Box; anchor: Element } | null {
  let anchor: Element | null = null;
  try {
    anchor = d.inline ? null : document.querySelector(d.selector);
  } catch {
    return null;
  }
  if (d.inline) {
    // an added picture is a real element next to its anchor
    let near: Element | null = null;
    try {
      near = document.querySelector(d.selector);
    } catch {
      return null;
    }
    const added = near && [near.previousElementSibling, near.nextElementSibling].find((e) => e?.hasAttribute('data-ww-add'));
    return added ? { box: box(added.getBoundingClientRect()), anchor: added } : null;
  }
  if (!anchor) return null;
  const r = anchor.getBoundingClientRect();
  if (!d.pseudo) return { box: box(r), anchor };
  const cs = getComputedStyle(anchor, d.pseudo);
  if (!cs.content || cs.content === 'none' || cs.display === 'none') return null;
  const px = (v: string) => (v === 'auto' || v === '' ? NaN : parseFloat(v));
  const acs = getComputedStyle(anchor);
  const left0 = r.left + (parseFloat(acs.borderLeftWidth) || 0);
  const top0 = r.top + (parseFloat(acs.borderTopWidth) || 0);
  const innerW = r.width - (parseFloat(acs.borderLeftWidth) || 0) - (parseFloat(acs.borderRightWidth) || 0);
  const innerH = r.height - (parseFloat(acs.borderTopWidth) || 0) - (parseFloat(acs.borderBottomWidth) || 0);
  let w = px(cs.width);
  let h = px(cs.height);
  const l = px(cs.left);
  const rt = px(cs.right);
  const t = px(cs.top);
  const b = px(cs.bottom);
  if (Number.isNaN(w)) w = !Number.isNaN(l) && !Number.isNaN(rt) ? innerW - l - rt : innerW;
  if (Number.isNaN(h)) h = !Number.isNaN(t) && !Number.isNaN(b) ? innerH - t - b : innerH;
  const x = !Number.isNaN(l) ? left0 + l : !Number.isNaN(rt) ? left0 + innerW - rt - w : left0;
  const y = !Number.isNaN(t) ? top0 + t : !Number.isNaN(b) ? top0 + innerH - b - h : top0;
  return { box: [Math.round(x), Math.round(y), Math.round(w), Math.round(h)], anchor };
}

/**
 * The box that cuts off what is drawn outside it, for something placed on `anchor` (null: the window only). A part
 * that floats (fixed) is cut off by nothing above it, and one placed by position (absolute) only by the boxes it is
 * placed in: an ancestor that hides its overflow but is not such a box does not clip it. (Headers and sidebars that
 * stay while the page scrolls are exactly these.)
 */
function clipBox(anchor: Element, own: boolean): Box | null {
  const clips = (cs: CSSStyleDeclaration) => /^(hidden|clip|auto|scroll)$/.test(cs.overflowX) || /^(hidden|clip|auto|scroll)$/.test(cs.overflowY);
  // an ornament is placed by position inside its part, so the part itself (when it clips) cuts it off
  if (own) {
    const cs = getComputedStyle(anchor);
    if (clips(cs)) return box(anchor.getBoundingClientRect());
  }
  // above that: follow the boxes the part is laid out in
  let pos = getComputedStyle(anchor).position;
  for (let n: Element | null = anchor.parentElement; n && n !== document.documentElement; n = n.parentElement) {
    if (pos === 'fixed') return null;
    const cs = getComputedStyle(n);
    // (a part placed by position skips ancestors that are not themselves positioning boxes)
    if (pos === 'absolute' && cs.position === 'static') continue;
    if (clips(cs)) return box(n.getBoundingClientRect());
    pos = cs.position;
  }
  return null;
}

let issueNo = 0;

/** Runs the bundle on the page as it is now. Never throws: a check that fails is listed as untested. */
export function runQuality(input: QualityInput, baseline: Baseline | null): QualityReport {
  const issues: Issue[] = [];
  const untested = ['menus, pop-ups and dialogs that are not open', 'other pages of the site', 'hover and focus looks (nothing was pointed at)'];
  let checked = 0;
  let passed = 0;
  const add = (i: Omit<Issue, 'id'>) => {
    const same = issues.find((x) => x.kind === i.kind && x.target === i.target);
    if (same) same.count = (same.count ?? 1) + 1;
    else if (issues.length < 40) issues.push({ id: `q${++issueNo}`, ...i });
  };
  const attempt = (name: string, run: () => void) => {
    try {
      run();
    } catch {
      untested.push(`${name} (the check failed)`);
    }
  };
  const vw = innerWidth;
  const vh = innerHeight;

  attempt('readability', () => {
    if (!input.contrastOn) return void untested.push('text contrast (the readability fixes are switched off)');
    const r = getContrastReport();
    checked += r.checked;
    const left = r.failures.filter((f) => !f.reached);
    passed += Math.max(0, r.checked - left.length - r.unknown);
    for (const f of left) add({ kind: 'contrast', target: f.selector.slice(0, 80), severity: f.ratio < 2.5 ? 'high' : 'medium', confidence: 'high', details: `${f.ratio.toFixed(1)}:1 (${f.color} on ${f.background})`, suggestion: `a colour like ${f.suggested}` });
    if (r.unknown) untested.push(`${r.unknown} texts over a picture or gradient (their contrast cannot be measured: look at them)`);
  });

  // the site's logo, when it is a picture: a design that darkens (or lightens) what is behind it can leave it
  // unreadable, and the text checks do not look at pictures
  attempt('logo', () => {
    let seen = 0;
    for (const img of Array.from(document.querySelectorAll('img'))) {
      if (seen >= 3) break;
      const hint = `${img.alt} ${img.className} ${img.id} ${img.getAttribute('src') ?? ''} ${img.closest('a')?.className ?? ''}`;
      if (!/logo|wordmark|brand/i.test(hint) || img.hasAttribute('data-ww-add')) continue;
      const r = img.getBoundingClientRect();
      if (r.width < 12 || r.height < 8 || r.top > 220 || r.bottom < 0 || r.width * r.height > 80_000 || !img.complete || !img.naturalWidth) continue;
      seen++;
      // what is behind it: the nearest colour painted under it
      let behind: ReturnType<typeof parseColor> = null;
      for (let n: Element | null = img; n && !behind; n = n.parentElement) {
        const c = parseColor(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0.5) behind = c;
      }
      const groundLum = behind ? luminance(behind) : pageLuminance();
      let lum = 0, n = 0;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0, 24, 24);
        const px = ctx.getImageData(0, 0, 24, 24).data;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 128) continue;
          lum += luminance({ r: px[i], g: px[i + 1], b: px[i + 2], a: 1 });
          n++;
        }
      } catch {
        // (a picture from elsewhere cannot be read)
        untested.push('the site logo against what is behind it (a picture from another address: look at it)');
        continue;
      }
      if (!n) continue;
      checked++;
      // (as it is shown: a filter on the picture or around it changes what is seen, and the pixels read above are the file's)
      let mean = lum / n;
      for (let el: Element | null = img, depth = 0; el && depth < 3; el = el.parentElement, depth++) {
        const filter = getComputedStyle(el).filter;
        if (!filter || filter === 'none') continue;
        if (/brightness\(0(\.0+)?%?\)/.test(filter)) mean = 0;
        const up = /brightness\(([\d.]+)(%?)\)/.exec(filter);
        if (up && Number(up[1]) > 0) mean = Math.min(1, mean * (up[2] ? Number(up[1]) / 100 : Number(up[1])));
        if (/invert\((1|100%|0\.[5-9]\d*|[5-9]\d%)\)/.test(filter)) mean = 1 - mean;
      }
      const contrast = (Math.max(mean, groundLum) + 0.05) / (Math.min(mean, groundLum) + 0.05);
      const cls = Array.from(img.classList).filter((c) => /^[\w-]{1,40}$/.test(c));
      if (contrast < 2) add({ kind: 'contrast', target: `img${img.id && /^[\w-]{1,40}$/.test(img.id) ? `#${img.id}` : cls.length ? `.${cls[0]}` : ''}`, severity: 'medium', confidence: 'medium', details: `the site's logo is a ${mean < 0.4 ? 'dark' : 'light'} picture on a ${groundLum < 0.4 ? 'dark' : 'light'} ground (about ${contrast.toFixed(1)}:1): it can hardly be seen`, suggestion: groundLum < 0.4 ? 'give the logo a light backing (a style on it or its link: a light background-color, a little border-radius) and leave the logo itself as it is, or lighten the logo and leave what is behind it dark: one of the two, not both' : 'give the logo a dark backing, or a darker colour to what is behind it' });
      else passed++;
    }
  });

  attempt('overflow', () => {
    checked++;
    const wide = document.documentElement.scrollWidth - vw;
    const before = baseline ? baseline.scrollW - vw : 0;
    if (wide > 4 && wide > before + 4) add({ kind: 'overflow', target: 'page', severity: 'high', confidence: 'high', details: `the page now scrolls sideways by ${wide}px`, suggestion: 'something added or sized is wider than the window' });
    else passed++;
  });

  attempt('layout', () => {
    if (!baseline || baseline.path !== location.pathname) return void untested.push('layout shift (no baseline for this page)');
    const bar = Math.min(40, Math.abs((baseline.clientW ?? document.documentElement.clientWidth) - document.documentElement.clientWidth));
    for (const [selector, was] of Object.entries(baseline.boxes)) {
      if (!was.length) continue;
      checked++;
      const now = firstBoxes(selector);
      if (!now.length) {
        // gone: hidden by the design (asked for, or not), or the site removed it
        if (input.styled.includes(selector)) add({ kind: 'missing-target', target: selector, severity: 'low', confidence: 'medium', details: 'it is no longer shown' });
        continue;
      }
      const a = was[0];
      const b = now[0];
      // the page may have scrolled: compare size, and place sideways
      // (and the page's scrollbar may have come or gone, when the site opens or closes something of its own over the
      // page: everything then lies that much further left or right, and no style did it)
      // (and under another typeface a heading is a little wider or narrower and what follows it lies a little
      // elsewhere: that is the typeface asked for, not a broken page. Only a large change is looked into then)
      const type = input.typography === true;
      const moved = Math.abs(a[0] - b[0]) > (type ? 64 : 8) + bar || Math.abs(a[2] - b[2]) > Math.max(8, a[2] * (type ? 0.3 : 0.05)) + bar || Math.abs(a[3] - b[3]) > Math.max(8, a[3] * (type ? 0.5 : 0.08));
      if (!moved) passed++;
      else add({ kind: 'layout-shift', target: selector, severity: input.layoutAllowed ? 'low' : 'high', confidence: 'medium', details: `was ${a[2]}x${a[3]} at x ${a[0]}, now ${b[2]}x${b[3]} at x ${b[0]}`, ...(input.layoutAllowed ? {} : { suggestion: 'a style changed its size or place: take that value off' }) });
    }
  });

  attempt('controls', () => {
    const before = new Set(baseline?.reachable ?? []);
    // (ornaments are drawn by the part that carries them: a floating part with one is the design's doing too)
    const laid = [...(input.layout ?? []).map((l) => l.selector), ...input.decorations.filter((d) => d.pseudo).map((d) => d.selector)];
    for (const c of controlsInWindow()) {
      checked++;
      if (reachable(c.el, c.box)) passed++;
      // only what could be reached before: a site's own covered control is not the design's doing
      // (by the element itself when it is known: after a layout change the same place in the list is another control)
      else if ((baseline?.reachableEls ? baseline.reachableEls.has(c.el) : before.has(c.key)) && coveredByDesign(c.el, c.box, laid)) add({ kind: 'obstruction', target: c.key, severity: 'high', confidence: 'medium', details: `${coverOf(c.box)} now lies over it: a click no longer reaches it` });
    }
    // A control that could be reached and is now not there to be reached at all (no size, not drawn, outside the page)
    // is not in the list above, so it is asked after here. Only when the design changes structure, only while the
    // page has not been scrolled since, and not for what lies inside a part the design hides on purpose. A control
    // that merely moved down the page is still reached by scrolling: that is no fault.
    const structural = input.layout ?? [];
    if (structural.length && baseline?.reachableList && Math.abs(Math.round(scrollY) - (baseline.scrollY ?? 0)) <= 4) {
      const hiddenOnPurpose = structural.filter((l) => l.hidden).map((l) => l.selector);
      const pageWidth = Math.max(document.documentElement.scrollWidth, innerWidth);
      let lost = 0;
      for (const el of baseline.reachableList) {
        if (!el.isConnected || lost >= 6) continue;
        const inHidden = hiddenOnPurpose.some((sel) => {
          try {
            return !!el.closest(sel);
          } catch {
            return false;
          }
        });
        if (inHidden) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const gone = r.width < 2 || r.height < 2 || cs.visibility !== 'visible' || cs.display === 'none' || r.right <= 0 || r.left >= pageWidth || r.bottom + scrollY <= 0;
        if (!gone) continue;
        lost++;
        checked++;
        const name = `${el.tagName.toLowerCase()}${el.id && /^[\w-]{1,40}$/.test(el.id) ? `#${el.id}` : ''}${el.getAttribute('aria-label') ? ` "${(el.getAttribute('aria-label') ?? '').slice(0, 24)}"` : ''}`;
        add({ kind: 'obstruction', target: `${name} (gone)`, severity: 'high', confidence: 'medium', details: 'a control that could be reached is no longer there to reach: it has no size, is not drawn, or lies outside the page', suggestion: 'a layout change on it or on a part around it did that: reset it' });
      }
    }
  });

  attempt('decorations', () => {
    const controls = controlsInWindow();
    for (const d of input.decorations) {
      checked++;
      const found = decorationBox(d);
      if (!found) {
        add({ kind: 'missing-target', target: d.id, severity: 'low', confidence: 'high', details: 'its part is not on this page (it shows where that part is)' });
        continue;
      }
      const b = found.box;
      // (a picture in a corner or along an edge of the page itself is one of its background layers: nothing to measure)
      if (d.placement === 'background' || d.placement === 'overlay' || (!d.pseudo && !d.inline)) {
        passed++;
        continue;
      }
      if (area(b) < 4) {
        add({ kind: 'clipping', target: d.id, severity: 'medium', confidence: 'medium', details: 'it has no size (its part is empty or collapsed)', fix: { detach: [d.id] } });
        continue;
      }
      let fine = true;
      const clip = clipBox(found.anchor, !d.inline);
      if (clip) {
        const inside = cross(b, clip) / area(b);
        if (inside < 0.25) {
          fine = false;
          add({ kind: 'clipping', target: d.id, severity: 'high', confidence: 'high', details: 'almost all of it is cut off by the part it sits in', suggestion: 'place it inside the part, or on the part around it', fix: { detach: [d.id] } });
        } else if (inside < 0.85) {
          fine = false;
          add({ kind: 'clipping', target: d.id, severity: 'medium', confidence: 'medium', details: `${Math.round((1 - inside) * 100)}% of it is cut off`, suggestion: 'a smaller offset or size' });
        }
      }
      if (d.pseudo && b[0] + b[2] > vw + 4 && document.documentElement.scrollWidth > vw + 4 && document.documentElement.scrollWidth > (baseline?.scrollW ?? vw) + 4) {
        fine = false;
        add({ kind: 'overflow', target: d.id, severity: 'high', confidence: 'high', details: 'it reaches past the right edge of the page and makes the page scroll sideways', suggestion: 'keep it inside the page: a smaller size, no outward offset, or a part that is not at the edge', fix: { detach: [d.id] } });
      }
      if (area(b) > vw * vh * 0.6) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'medium', confidence: 'medium', details: 'it covers most of the window', suggestion: 'make it a background, or smaller' });
      } else if (area(b) > vw * vh * 0.1 && !/^(top|bottom|left|right|around)$/.test(d.placement)) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'medium', confidence: 'medium', details: `it takes up a large part of the window (${b[2]}x${b[3]})`, suggestion: 'an accent is small (about 80 to 140px wide); a large picture belongs behind the page as its background' });
      }
      // an ornament draws over its own part's content and over neighbours: how much of a control does it cover?
      // (a picture added in the flow takes room of its own: it lies over nothing. A floating part of the site may pass
      // over it, which is that part's way and covers no control)
      let worst = 0;
      // A picture floating in a corner of the window (on the page itself) has the page scrolling beneath it: what it
      // lies over now it lies over for a moment, and a click passes through it. Only a control that stays in that
      // corner too (a fixed chat or help button, a pinned bar) would be hidden for good.
      const floating = d.selector === 'body' && !!d.pseudo;
      const stays = (el: Element): boolean => {
        for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
          const pos = getComputedStyle(n).position;
          if (pos === 'fixed' || pos === 'sticky') return true;
        }
        return false;
      };
      if (!d.inline) for (const c of controls) if (!floating || stays(c.el)) worst = Math.max(worst, cross(b, c.box) / Math.max(1, area(c.box)));
      // a field people type in: anything of an ornament across it is in the way of the words typed there
      let field = 0;
      if (!d.inline) for (const c of controls) if ((!floating || stays(c.el)) && c.el.matches('input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], textarea, [role="searchbox"], [role="textbox"], [role="combobox"], [contenteditable="true"]')) field = Math.max(field, cross(b, c.box) / Math.max(1, area(c.box)));
      if (worst <= 0.25 && field > 0.05) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'medium', confidence: 'high', details: `it runs through a field people type in (${Math.round(field * 100)}% of the field)`, suggestion: 'keep it clear of the field: the other edge of the part, a part with no field in it, or shorter so it ends before the field' });
      }
      if (worst > 0.6) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'high', confidence: 'high', details: `it covers ${Math.round(worst * 100)}% of a control`, suggestion: 'move it off the control (a corner with an outward offset, or the part around)', fix: { detach: [d.id] } });
      } else if (worst > 0.25) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'medium', confidence: 'medium', details: `it covers ${Math.round(worst * 100)}% of a control`, suggestion: 'move or shrink it' });
      }
      // …and how much of the page's words? (As the person sees the page now: beneath a picture floating in a corner
      // the page scrolls on, and where it stands on arrival is still what is seen first.)
      const under = d.inline ? null : wordsUnder(b);
      if (under && under.hits >= 3 && under.share >= 0.05) {
        fine = false;
        add({ kind: 'overlap', target: d.id, severity: 'medium', confidence: 'medium', details: `it lies over words of the page (${under.words.map((w) => `"${w}"`).join(', ')}; about ${Math.round(under.share * 100)}% of it)`, suggestion: floating ? ((room) => (room.length ? `the window is empty now at: ${room.join('; ')} (with dx, dy of 16px). Put it there at that size` : 'no corner of the window is empty: give it room of its own in the flow (inline-before the main content), or make it small (under 90px) beside a heading or on the header, or take it off'))(roomInCorners(b[3] / Math.max(1, b[2]))) : 'move it clear of the words (dx, dy, the other edge), or put it on a part with room' });
      }
      if (fine) passed++;
    }
  });

  attempt('layout tools', () => {
    const tools = input.layout ?? [];
    if (!tools.length) return;
    untested.push('other window widths (the layout was checked at this width only)');
    const pageW = Math.max(vw, document.documentElement.scrollWidth);
    for (const l of tools) {
      let els: Element[];
      try {
        els = [...document.querySelectorAll(l.selector)].slice(0, 40);
      } catch {
        continue;
      }
      if (!els.length) {
        add({ kind: 'missing-target', target: l.selector, severity: 'low', confidence: 'high', details: 'its part is not on this page (the layout change shows where that part is)' });
        continue;
      }
      checked++;
      if (l.hidden) {
        const shown = els.filter((e) => {
          const r = e.getBoundingClientRect();
          return getComputedStyle(e).display !== 'none' && r.width > 1 && r.height > 1;
        });
        if (shown.length) add({ kind: 'layout-failed', target: l.selector, severity: 'medium', confidence: 'high', details: `hide did not take: ${shown.length} of ${els.length} still show`, suggestion: 'hide the part around it, or a group with a more particular selector' });
        else passed++;
        continue;
      }
      let fine = true;
      // members of a group that showed and no longer do (the first one may be fine while others collapsed)
      const had = baseline?.shown?.[l.selector];
      const has = shownOf(l.selector);
      if (had && had.shown >= 2 && has.of >= had.of && has.shown < had.shown && !els.some((e) => getComputedStyle(e).display === 'contents')) {
        fine = false;
        add({ kind: 'collapsed', target: l.selector, severity: 'high', confidence: 'medium', details: `${had.shown - has.shown} of its ${had.shown} parts that showed have no size now`, suggestion: 'reset it, or give its parts room' });
      }
      // the first one that shows (a site often keeps a hidden twin of a part: that one says nothing about the layout)
      const el = els.find((e) => { const k = e.getBoundingClientRect(); return k.width > 0 && k.height > 0; }) ?? els[0];
      if (l.move && !el.hasAttribute(MOVE_ATTR)) {
        fine = false;
        add({ kind: 'layout-failed', target: l.selector, severity: 'medium', confidence: 'high', details: 'the move was not made (the part or its new place was not found exactly once, the place lies inside the part itself, or the site keeps putting it back)', suggestion: 'reset it; reorder it or arrange its container instead' });
      }
      const cs = getComputedStyle(el);
      // a dissolved wrapper has no box of its own: its parts are what shows
      if (cs.display === 'contents') {
        if (fine) passed++;
        continue;
      }
      const r = el.getBoundingClientRect();
      const b = box(r);
      const was = baseline?.boxes[l.selector]?.[0];
      // only a part that was seen to have a size before can have lost it; one that never showed is not the design's doing
      const shownBefore = !!was && area(was) >= 16;
      if (area(b) < 16 && !shownBefore) {
        if (fine) passed++;
        continue;
      }
      if (area(b) < 16) {
        fine = false;
        add({ kind: 'collapsed', target: l.selector, severity: 'high', confidence: 'high', details: 'it has no size now: nothing of it shows', suggestion: 'reset it, or give it room (a size, or a container that is not a row with no width to spare)' });
      } else if (r.right <= 0 || r.left >= pageW || r.bottom + scrollY <= 0) {
        fine = false;
        add({ kind: 'offscreen', target: l.selector, severity: 'high', confidence: 'high', details: `it now lies outside the page (at x ${b[0]}, y ${b[1] + Math.round(scrollY)})`, suggestion: 'reset it, or a smaller shift' });
      } else if (l.size) {
        const off = (got: number, want: number | undefined) => want !== undefined && Math.abs(got - want) > Math.max(8, want * 0.15);
        const over = (got: number, most: number | undefined) => most !== undefined && got > most + 8;
        const under = (got: number, least: number | undefined) => least !== undefined && got < least - 8;
        const asked = [l.size.w !== undefined && `${l.size.w}px wide`, l.size.h !== undefined && `${l.size.h}px high`, l.size.maxW !== undefined && `at most ${l.size.maxW}px wide`, l.size.minW !== undefined && `at least ${l.size.minW}px wide`, l.size.maxH !== undefined && `at most ${l.size.maxH}px high`, l.size.minH !== undefined && `at least ${l.size.minH}px high`].filter(Boolean).join(', ');
        if (off(r.width, l.size.w) || off(r.height, l.size.h) || over(r.width, l.size.maxW) || under(r.width, l.size.minW) || over(r.height, l.size.maxH) || under(r.height, l.size.minH)) {
          fine = false;
          add({ kind: 'layout-failed', target: l.selector, severity: 'low', confidence: 'medium', details: `resize asked for ${asked}; it is ${b[2]}x${b[3]}`, suggestion: 'its container or its own minimum decides its size: resize or arrange the container, or set min/max as well' });
        }
      }
      if (fine) passed++;
    }
    // the page as a whole: a layout change must not take the page's controls with it
    const before = baseline?.reachable.length ?? 0;
    if (before >= 4) {
      checked++;
      const now = controlsInWindow().filter((c) => reachable(c.el, c.box)).length;
      if (now === 0) add({ kind: 'collapsed', target: 'page', severity: 'high', confidence: 'high', details: `none of the ${before} controls that were in the window can be reached any more`, suggestion: 'a layout change took the page with it: reset it' });
      else if (now < before * 0.4) add({ kind: 'collapsed', target: 'page', severity: 'medium', confidence: 'medium', details: `only ${now} of the ${before} controls that were in the window can still be reached`, suggestion: 'fine if that is what was asked for (a focus mode); otherwise something hidden or moved took more with it than meant' });
      else passed++;
    }
  });

  attempt('consistency', () => {
    // a theme that turned the page dark (or light) leaves big surfaces of the old tone standing out
    if (!baseline) return;
    const now = pageLuminance();
    if (Math.abs(now - baseline.tone) < 0.35) return;
    let found = 0;
    for (const el of document.querySelectorAll('header,nav,aside,main,footer,section,article,form,[role],div')) {
      if (found >= 5 || checked > 4000) break;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < vw * vh * 0.04 || r.bottom <= 0 || r.top >= vh || !isEditable(el)) continue;
      checked++;
      const c = parseColor(getComputedStyle(el).backgroundColor);
      if (!c || c.a < 0.9) {
        passed++;
        continue;
      }
      if (Math.abs(luminance(c) - now) > 0.6) {
        found++;
        const cls = [...el.classList].filter((k) => /^[\w-]{2,30}$/.test(k)).slice(0, 1);
        add({ kind: 'consistency', target: `${el.tagName.toLowerCase()}${el.id && /^[\w-]{1,40}$/.test(el.id) ? `#${el.id}` : cls.length ? `.${cls[0]}` : ''}`, severity: 'medium', confidence: 'medium', details: 'a large surface kept the old tone', suggestion: 'style the group it belongs to' });
      } else passed++;
    }
  });

  attempt('showing', () => {
    // work that was applied and that nobody can see: the page's own background under a wrapper that paints over it,
    // a text colour that stops at a link or an inner part with a colour of its own
    const nameOf = (el: Element): string => groupSelector(el) ?? `${el.tagName.toLowerCase()}${el.id && /^[\w-]{1,40}$/.test(el.id) ? `#${el.id}` : ''}`;
    // (a part the design coloured itself is the design showing, whatever lies under or around it)
    const ownWork = (el: Element, selectors: string[] | undefined): boolean => (selectors ?? []).some((s) => { try { return el.matches(s); } catch { return false; } });
    const solid = (el: Element) => {
      const c = parseColor(getComputedStyle(el).backgroundColor);
      return c && c.a > 0.9 ? c : null;
    };
    if (input.pageBackground && typeof document.elementsFromPoint === 'function') {
      checked++;
      const want = solid(document.documentElement) ?? solid(document.body);
      const picture = [document.documentElement, document.body].some((el) => el && getComputedStyle(el).backgroundImage !== 'none');
      const covers = new Map<Element, number>();
      const points = [[8, vh - 8], [vw / 2, vh - 8], [vw - 24, vh - 8], [8, vh / 2], [vw / 2, vh / 2], [vw - 24, vh / 2], [vw * 0.25, vh * 0.75], [vw * 0.75, vh * 0.75], [vw / 2, vh * 0.3]];
      for (const [x, y] of points) {
        for (const el of document.elementsFromPoint(x, y)) {
          if (el === document.documentElement || el === document.body) break;
          if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(el.tagName) || !isEditable(el)) continue;
          const c = solid(el);
          if (!c) continue;
          const r = el.getBoundingClientRect();
          // (a small box is content lying on the page: look beneath it; a sheet over most of the window hides the
          // background wherever it lies in the stack)
          if (r.width * r.height < vw * vh * 0.1) continue;
          if ((picture || !want || toHex(c) !== toHex(want)) && !ownWork(el, input.surfaces)) covers.set(el, (covers.get(el) ?? 0) + 1);
          break;
        }
      }
      const worst = [...covers].sort((a, b) => b[1] - a[1])[0];
      const covered = [...covers.values()].reduce((n, k) => n + k, 0);
      // (hidden at four of the nine points or more: the background is mostly not what shows)
      if (worst && covered >= 4) add({ kind: 'consistency', target: nameOf(worst[0]), severity: 'medium', confidence: 'high', details: `the page background you set does not show: this part paints ${toHex(solid(worst[0])!)} over it${covers.size > 1 ? ` (and ${covers.size - 1} more large part${covers.size > 2 ? 's' : ''} do the same)` : ''}`, suggestion: (() => {
        const v = tokensUsedBy(worst[0], 'background')[0];
        return v ? `its colour comes from the site's variable ${v.name}: set that in a style on "page" (it recolours every part that uses it), or style this part's group` : 'give that part the background too (style its group)';
      })() });
      else passed++;
    }
    for (const selector of (input.coloured ?? []).slice(0, 24)) {
      let els: Element[];
      try {
        els = [...document.querySelectorAll(selector)].slice(0, 12);
      } catch {
        continue;
      }
      const el = els.find((e) => { const k = e.getBoundingClientRect(); return k.width > 0 && k.height > 0 && k.bottom > 0 && k.top < vh; });
      if (!el) continue;
      checked++;
      const own = getComputedStyle(el).color;
      // where its words are: the element itself, or parts inside it
      let total = 0;
      let reached = 0;
      let blocker: Element | null = null;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(), seen = 0; n && seen < 40; n = walk.nextNode(), seen++) {
        if (!(n.textContent ?? '').trim() || !n.parentElement) continue;
        const holder = n.parentElement;
        if (holder.closest('svg,[aria-hidden="true"]')) continue;
        total++;
        if (getComputedStyle(holder).color === own) reached++;
        else if (!blocker) blocker = holder.closest('a[href],h1,h2,h3,h4,h5,h6,button') ?? holder;
      }
      if (total && reached === 0 && blocker && blocker !== el && !ownWork(blocker, input.coloured)) {
        const b: Element = blocker;
        add({ kind: 'consistency', target: selector.slice(0, 80), severity: 'medium', confidence: 'high', details: `the text colour you set does not reach its words: they are inside ${nameOf(b)} (<${b.tagName.toLowerCase()}>), which keeps a colour of its own`, suggestion: (() => {
          const v = tokensUsedBy(b, 'text')[0];
          return `style ${b.tagName === 'A' ? 'the link' : 'that part'} itself (its group)${v ? `, or set the site's variable ${v.name} that gives it its colour (in a style on "page")` : ''}`;
        })() });
      } else passed++;
    }
  });

  attempt('pop-ups', () => {
    checked++;
    if (popupsThemed()) passed++;
    else add({ kind: 'popup', target: 'page', severity: 'low', confidence: 'high', details: 'menus and pop-ups will keep the site\'s own colours', suggestion: 'give the theme a palette with bg, surface and text (they are then themed as they open)' });
  });

  const order = { high: 0, medium: 1, low: 2 } as const;
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { revision: sceneRevision(), checked, passed, fixed: 0, issues: issues.slice(0, 12), untested, truncated: issues.length > 12 };
}

/** For the fixes: which style values of the design changed a part's size or place (never used to guess at the site's own). */
export type Unstyle = { selector: string; look: Look; props: string[] };
