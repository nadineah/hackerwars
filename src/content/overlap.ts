import type { Box } from '../engine/types';
import { covers } from './pictureShows';

/**
 * A design's own pictures against the page's words, with no AI. An ornament takes no clicks, so nothing stops working
 * when one lies over a heading or a list: the page just cannot be read there, and the text checks do not see it. Here
 * the pictures a design placed over the page (an element it inserted, or a ::before / ::after with a picture, floating
 * in the window or hanging out of a part) are found, and what lies beneath each is asked of the page, point by point.
 * Shared by the design engine (quality.ts) and the page's checks the chat's AI reads (checks.ts).
 */

/** What is ours and never counts as the page's own words: added pictures and inserted elements. */
const OURS = '[data-ww-add],[data-ww]';

/**
 * How much of a box (window pixels) lies over the site's words or its small pictures (a logo, an icon), and a few of
 * those words. (The live designs showed why: a picture in a corner of the window over a list's file names, a garland
 * through a search field and a heading. No control was unreachable, and the page could not be read there.)
 */
export function wordsUnder(b: Box): { share: number; hits: number; words: string[] } {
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
      if (node && node.nodeType === Node.TEXT_NODE && !node.parentElement?.closest(OURS)) {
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
      if (picture && !picture.closest(OURS)) {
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
 * the picture is moved to a place that is known to be empty instead of onto other words.
 */
export function roomInCorners(shape: number): string[] {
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

/**
 * Where a ::before / ::after of `anchor` is drawn (window pixels), from its own left / right / top / bottom / width /
 * height: inside the anchor's box, or the window's when it is fixed. Null when it draws nothing.
 */
export function pseudoBox(anchor: Element, pseudo: string): Box | null {
  const cs = getComputedStyle(anchor, pseudo);
  if (!cs.content || cs.content === 'none' || cs.display === 'none') return null;
  const px = (v: string) => (v === 'auto' || v === '' ? NaN : parseFloat(v));
  let left0 = 0;
  let top0 = 0;
  let innerW = innerWidth;
  let innerH = innerHeight;
  if (cs.position !== 'fixed') {
    const r = anchor.getBoundingClientRect();
    const acs = getComputedStyle(anchor);
    left0 = r.left + (parseFloat(acs.borderLeftWidth) || 0);
    top0 = r.top + (parseFloat(acs.borderTopWidth) || 0);
    innerW = r.width - (parseFloat(acs.borderLeftWidth) || 0) - (parseFloat(acs.borderRightWidth) || 0);
    innerH = r.height - (parseFloat(acs.borderTopWidth) || 0) - (parseFloat(acs.borderBottomWidth) || 0);
  }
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
  return [Math.round(x), Math.round(y), Math.round(w), Math.round(h)];
}

export interface PlacedPicture {
  /** A name for it the design's author knows: the selector of its rule, or the inserted element. */
  name: string;
  box: Box;
  /** It was placed behind the page (a z-index below 0). */
  behind?: boolean;
  /** The element it belongs to (the inserted element, or the one its ::before / ::after is of). */
  host?: Element;
  /** It stays in the window while the page scrolls. */
  floating: boolean;
}

/** What the extension adds to each rule of a design to keep it clear of video players (media.ts). */
const OWN_PARTS = /:where\(:not\(\[data-ww-(?:holds-)?player\](?:,\s*\[data-ww-player\] \*)?\)\)/g;
/** A selector list at its commas, not the ones inside brackets. */
function topLevel(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(selector.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(selector.slice(from));
  return parts;
}

/** The element has a size and some of it is in the window. */
const inWindow = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
};
const hasPicture = (cs: CSSStyleDeclaration): boolean => /url\(/.test(cs.backgroundImage) || /url\(/.test(cs.content);
const nameOf = (el: Element): string => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;

/**
 * The pictures a design placed over the page: elements it inserted that are placed by position and show a picture,
 * and ::before / ::after of its rules that are placed by position with a picture. Not a backdrop (most of the window,
 * or behind the page: how much of that shows is another check), nothing off screen, nothing see-through.
 */
export function placedPictures(max = 8, behind = false, least: [number, number] = [20, 12], perRule = 2): PlacedPicture[] {
  const out: PlacedPicture[] = [];
  const windowArea = innerWidth * innerHeight;
  const take = (name: string, b: Box, cs: CSSStyleDeclaration, host: Element): void => {
    if (out.length >= max || b[2] < least[0] || b[3] < least[1] || b[2] * b[3] > windowArea * 0.4) return;
    if (b[0] + b[2] <= 0 || b[1] + b[3] <= 0 || b[0] >= innerWidth || b[1] >= innerHeight) return;
    if (Number(cs.opacity || 1) < 0.15 || cs.visibility === 'hidden') return;
    // (over the page, or behind it: the two are asked for apart)
    if (Number(cs.zIndex) < 0 !== behind) return;
    out.push({ name, box: b, floating: cs.position === 'fixed', ...(behind ? { behind: true } : {}), host });
  };
  for (const el of document.querySelectorAll('[data-ww]')) {
    if (el instanceof HTMLStyleElement || el.closest('ww-editor,ww-act')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || !/^(fixed|absolute|sticky)$/.test(cs.position)) continue;
    if (!(hasPicture(cs) || el.matches('img,svg') || el.querySelector('img,svg'))) continue;
    const r = el.getBoundingClientRect();
    take(nameOf(el), [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], cs, el);
  }
  const seen = new Set<string>();
  const rulesOf = (list: CSSRuleList, depth: number): void => {
    for (const rule of Array.from(list)) {
      if (out.length >= max) return;
      const style = (rule as CSSStyleRule).style;
      const selector = (rule as CSSStyleRule).selectorText;
      if (style && typeof selector === 'string') {
        // (only rules that place something by position: read from the rule itself, before any element is asked)
        if (!/::?(before|after)/.test(selector) || !/^(fixed|absolute)$/.test(style.position)) continue;
        // (as the design wrote it: without the part the extension adds to every rule to keep clear of video players)
        for (const part of topLevel(selector.replace(OWN_PARTS, ''))) {
          const m = /^(.*?)::?(before|after)/.exec(part.trim());
          if (!m) continue;
          const base = m[1].trim() || '*';
          const key = `${base}::${m[2]}`;
          if (seen.has(key)) continue;
          seen.add(key);
          let anchors: Element[] = [];
          try {
            // (the first of them that are in the window: a site keeps hidden copies of its buttons, and those say
            // nothing of the ones that show. Seen 2026-12-30: Wikipedia's two "hide" buttons, each with a hidden twin.)
            anchors = [...document.querySelectorAll(base)].slice(0, 80).filter(inWindow).slice(0, perRule);
          } catch {
            continue;
          }
          for (const anchor of anchors) {
            const cs = getComputedStyle(anchor, `::${m[2]}`);
            if (!hasPicture(cs)) continue;
            const b = pseudoBox(anchor, `::${m[2]}`);
            if (b) take(`${base.slice(0, 60)}::${m[2]}`, b, cs, anchor);
          }
        }
      } else if ('cssRules' in rule && depth < 3) rulesOf((rule as CSSGroupingRule).cssRules, depth + 1);
    }
  };
  for (const sheet of document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb]')) if (sheet.sheet) rulesOf(sheet.sheet.cssRules, 0);
  return out;
}

/**
 * The design's pictures placed BEHIND the page (a z-index below 0) that cannot be seen: at most of the points across
 * each, some part of the page that is not see-through lies over it. (Seen 2026-12-19: a balloon and a corner flourish
 * put behind a document's desk, which has a ground of its own, and described to the user as there.)
 */
export function picturesUnseen(): string[] {
  const lines: string[] = [];
  for (const p of placedPictures(8, true)) {
    let points = 0;
    let hidden = 0;
    const over = new Map<string, number>();
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const x = p.box[0] + ((i + 0.5) * p.box[2]) / 3;
        const y = p.box[1] + ((j + 0.5) * p.box[3]) / 3;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        points++;
        // (behind the page: whatever of the page is at the point and is not see-through lies over it)
        const cover = document.elementsFromPoint(x, y).find((el) => el !== document.documentElement && el !== document.body && !el.matches(OURS) && covers(el) >= 0.6);
        if (!cover) continue;
        hidden++;
        const name = `${cover.tagName.toLowerCase()}${cover.id ? `#${cover.id}` : ''}${[...cover.classList].slice(0, 2).map((c) => `.${c}`).join('')}`;
        over.set(name, (over.get(name) ?? 0) + 1);
      }
    }
    if (!points || hidden / points < 0.6) continue;
    const by = [...over].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'the page';
    lines.push(`Picture not seen (${p.name}, ${p.box[2]}x${p.box[3]} at ${p.box[0]},${p.box[1]}): it is placed behind the page (z-index ${'below 0'}) and ${by} covers it. Give it a z-index above the page's parts with pointer-events: none, where there are no words, or make it the background of a part that shows.`);
  }
  return lines;
}

/**
 * The design's inserted pictures that cannot be seen where they are: something of the page that is not see-through
 * lies over most of them (most often a bar that stays in place, with the picture in the flow of the page under it),
 * or what they are placed in cuts them off. Measured for every inserted picture, however it is placed. (Seen
 * 2026-12-24: sea glass pebbles put first in YouTube's feed, under its chip bar. Nothing measured it, so the designer
 * tried a z-index and then had the picture recoloured twice, and the user was told of pebbles that never showed.)
 */
export function picturesCovered(max = 4): string[] {
  return answeringTheMouse(() => picturesCoveredNow(max));
}

/**
 * A small picture a design hung on the edge of a part (a bow on the corner of a button: a ::before or ::after placed
 * by position, partly outside the part) whose hanging part does not show: what the part sits in cuts it off, or a
 * neighbour lies over it. Hung on the edge is the look that is wanted (owner, 2026-12-30: "i did really like the
 * ribbons outside the buttons… just having them in the button not as creative"), so the line says how to let it show
 * where that can be done, and to put it inside the part where it cannot. (Seen that day: bows at top -8px, right -6px
 * of Wikipedia's buttons, cut off on each of them, and described to the user as there.)
 */
export function decorationsCut(max = 3): string[] {
  return answeringTheMouse(() => decorationsCutNow(max));
}

function decorationsCutNow(max: number): string[] {
  const lines: string[] = [];
  const INSIDE = 'put the picture inside the part instead: a background image at one end of its label, with padding added to make room';
  // (one line for each kind of part: the same bow on forty buttons is one thing to put right)
  const told = new Set<string>();
  for (const p of placedPictures(24, false, [8, 8], 4)) {
    if (lines.length >= max) break;
    // (a decoration of a part: a ::before or ::after of it, small, placed by the part and not by the window)
    if (!/::(before|after)$/.test(p.name) || p.floating || p.box[2] > 96 || p.box[3] > 96) continue;
    const host = p.host;
    if (!host || told.has(p.name)) continue;
    const h = host.getBoundingClientRect();
    if (h.width < 4 || h.height < 4) continue;
    let outside = 0;
    let lost = 0;
    let cut = 0;
    const over = new Map<Element, number>();
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const x = p.box[0] + ((i + 0.5) * p.box[2]) / 4;
        const y = p.box[1] + ((j + 0.5) * p.box[3]) / 4;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        // (only the part of it that hangs outside: inside the part it shows with the part)
        if (x >= h.left && x <= h.right && y >= h.top && y <= h.bottom) continue;
        outside++;
        const there = document.elementsFromPoint(x, y);
        const own = there.findIndex((e) => e === host || host.contains(e));
        if (own < 0) {
          lost++;
          cut++;
          continue;
        }
        const cover = there.slice(0, own).find((e) => e !== document.documentElement && e !== document.body && !e.matches(OURS) && !e.closest(OURS) && covers(e) >= 0.6);
        if (!cover) continue;
        lost++;
        over.set(cover, (over.get(cover) ?? 0) + 1);
      }
    }
    // (a third of what hangs out is enough to see: a bow with its top sliced off. Seen 2026-12-30, four points of ten.)
    if (lost < 3 || lost / outside < 0.3) continue;
    told.add(p.name);
    const at = `${p.name}, ${p.box[2]}x${p.box[3]} at ${p.box[0]},${p.box[1]}`;
    const top = [...over].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top && cut <= lost / 2) {
      lines.push(`Decoration cut off (${at}): ${nameOf(top)} lies over the part of it that hangs outside ${nameOf(host)}. Give ${nameOf(host)} position: relative and a z-index above it. If that was tried and it is still covered, ${INSIDE}.`);
      continue;
    }
    // (what cuts it off: the first part around it that clips and does not hold the whole picture)
    let clip: Element | null = host;
    let scrolls = false;
    for (; clip && clip !== document.documentElement && clip !== document.body; clip = clip.parentElement) {
      const cs = getComputedStyle(clip);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const r = clip.getBoundingClientRect();
      if (p.box[0] >= r.left - 0.5 && p.box[1] >= r.top - 0.5 && p.box[0] + p.box[2] <= r.right + 0.5 && p.box[1] + p.box[3] <= r.bottom + 0.5) continue;
      // (it scrolls: by itself, or it hides more of its own content than this picture, as a row of chips moved by arrows does)
      scrolls = /auto|scroll/.test(`${cs.overflowX} ${cs.overflowY}`) || (clip !== host && (clip.scrollWidth - clip.clientWidth > 40 || clip.scrollHeight - clip.clientHeight > 40));
      break;
    }
    if (!clip || clip === document.documentElement || clip === document.body) lines.push(`Decoration cut off (${at}): the part of it that hangs outside ${nameOf(host)} does not show there. Give ${nameOf(host)} position: relative, a z-index and overflow: visible. If that was tried and it still does not show, ${INSIDE}.`);
    else if (scrolls) lines.push(`Decoration cut off (${at}): the part of it that hangs outside ${nameOf(host)} is cut off by ${nameOf(clip)}, which scrolls and cannot let it out. Here, ${INSIDE} (for this kind of part only: the others keep theirs on the edge).`);
    else lines.push(`Decoration cut off (${at}): the part of it that hangs outside ${nameOf(host)} is cut off by ${clip === host ? 'the part itself' : nameOf(clip)}. Let it show: overflow: visible !important on ${nameOf(clip)}, and position: relative with a z-index on ${nameOf(host)}. If that was tried and it is still cut off, ${INSIDE}.`);
  }
  return lines;
}

/**
 * Runs a look at the page with everything answering the mouse, and puts the page back as it was.
 */
function answeringTheMouse<T>(look: () => T): T {
  // What ignores the mouse is left out of what is found at a point, though it may well be painted over the picture
  // (an overlay, a decoration): for the look, everything on the page answers the mouse. It is taken away again before
  // the page is drawn. (A rule of the page's own with more weight than this one, or an inline one marked important,
  // still leaves its element out; Codex review.)
  const probe = document.createElement('style');
  probe.setAttribute('data-ww-probe', '');
  const all = '*:not(#ww-probe-a):not(#ww-probe-b):not(#ww-probe-c)';
  probe.textContent = `${all},${all}::before,${all}::after{pointer-events:auto!important}`;
  document.documentElement.append(probe);
  // (a part that ignores the mouse by its own inline style is beyond any rule: it answers it for the look, and has its
  // own style back after, whatever happens)
  const inline: [HTMLElement, string][] = [];
  for (const e of document.querySelectorAll<HTMLElement>('[style*="pointer-events"]')) {
    if (inline.length >= 200) break;
    if (e.closest(OURS) || e.style.getPropertyValue('pointer-events') !== 'none') continue;
    inline.push([e, e.style.getPropertyPriority('pointer-events')]);
    e.style.setProperty('pointer-events', 'auto', 'important');
  }
  try {
    return look();
  } finally {
    for (const [e, priority] of inline) e.style.setProperty('pointer-events', 'none', priority);
    probe.remove();
  }
}

function picturesCoveredNow(max: number): string[] {
  const lines: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-ww]')) {
    if (lines.length >= max) break;
    if (el instanceof HTMLStyleElement || el.closest('ww-editor,ww-act')) continue;
    const cs = getComputedStyle(el);
    // (behind the page on purpose: picturesUnseen; most of the window: a backdrop, measured on its own)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.zIndex) < 0 || Number(cs.opacity || 1) < 0.15) continue;
    if (!(el.matches('img,svg') || el.querySelector('img,svg') || hasPicture(cs))) continue;
    const r = el.getBoundingClientRect();
    const at = `${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`;
    if (r.width < 6 || r.height < 6) {
      lines.push(`Picture not seen (${nameOf(el)}, ${at}): it has no size where it is placed. Give it a width and a height of its own.`);
      continue;
    }
    if (r.width * r.height > innerWidth * innerHeight * 0.4) continue;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) continue;
    // (a picture that ignores the mouse is left out of what is found at a point: for the look, it answers it)
    const was = el.style.getPropertyValue('pointer-events');
    const wasImportant = el.style.getPropertyPriority('pointer-events');
    el.style.setProperty('pointer-events', 'auto', 'important');
    let points = 0;
    let hidden = 0;
    let cut = 0;
    const over = new Map<Element, number>();
    try {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          const x = r.left + ((i + 0.5) * r.width) / 3;
          const y = r.top + ((j + 0.5) * r.height) / 3;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          points++;
          const there = document.elementsFromPoint(x, y);
          const own = there.findIndex((e) => e === el || el.contains(e));
          // (not found there at all: what it is placed in cuts it off)
          if (own < 0) {
            hidden++;
            cut++;
            continue;
          }
          const cover = there.slice(0, own).find((e) => e !== document.documentElement && e !== document.body && !e.matches(OURS) && !e.closest(OURS) && covers(e) >= 0.6);
          if (!cover) continue;
          hidden++;
          over.set(cover, (over.get(cover) ?? 0) + 1);
        }
      }
    } finally {
      if (was) el.style.setProperty('pointer-events', was, wasImportant);
      else el.style.removeProperty('pointer-events');
    }
    if (!points || hidden / points < 0.6) continue;
    const top = [...over].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!top || cut > hidden / 2) {
      lines.push(`Picture not seen (${nameOf(el)}, ${at}): what it is placed in cuts it off there. Place it in a part that has room for it, or as a layer of its own (position: fixed or absolute) where it shows.`);
      continue;
    }
    // (the layer the cover is drawn in: a bar that stays in place is the usual one)
    let layer: Element | null = top;
    while (layer && !/^(fixed|sticky)$/.test(getComputedStyle(layer).position)) layer = layer.parentElement;
    const bar = layer ? ` (part of ${nameOf(layer)}, which stays in place while the page scrolls: it is drawn over whatever lies under it)` : '';
    lines.push(`Picture not seen (${nameOf(el)}, ${at}): ${nameOf(top)} lies over it${bar}. Move the picture clear of it: place it after that part in the page, or beside a part that shows. A higher z-index or a change to the picture itself does not help.`);
  }
  return lines;
}

/** The design's pictures that lie over the page's words now, each with where there is room instead. */
export function picturesOverWords(): string[] {
  const lines: string[] = [];
  for (const p of placedPictures()) {
    const under = wordsUnder(p.box);
    if (under.hits < 3 || under.share < 0.05) continue;
    const room = p.floating ? roomInCorners(p.box[3] / Math.max(1, p.box[2])) : [];
    const where = p.floating
      ? room.length
        ? `The window is empty now at: ${room.join('; ')}: put it there at that size`
        : 'No corner of the window is empty: give it room of its own in the flow, make it small beside a heading, or take it off'
      : 'Move it clear of the words, or put it on a part with room';
    lines.push(`Picture over the page's words (${p.name}, ${p.box[2]}x${p.box[3]} at ${p.box[0]},${p.box[1]}): it lies over ${under.words.map((w) => `"${w}"`).join(', ')} (about ${Math.round(under.share * 100)}% of it). ${where}.`);
  }
  return lines;
}

/**
 * Something the design added that is pinned to the window (fixed, placed from the window's edges in px or %) while it
 * lies over a picture that is fitted to the window (background-size: cover on a layer that fills it). The picture is
 * cropped differently at every window shape, so the two line up at one window size only. Said to the designer, with
 * the way out (the shared instructions' picture section: place it by the picture's measure).
 * (Castle Tower Study, 2026-12-26: a glow set 18px from the window's right edge left its painted candle on resize.
 * No screenshot shows it: the page is only ever looked at in the size it has.)
 */
export function pinnedOverFittedPicture(max = 3): string[] {
  // the layers that fill the window and show a picture fitted to it
  const fills = (cs: CSSStyleDeclaration): boolean => cs.position === 'fixed' && /url\(/.test(cs.backgroundImage) && /cover/.test(cs.backgroundSize) && parseFloat(cs.width) >= innerWidth * 0.9 && parseFloat(cs.height) >= innerHeight * 0.9;
  let layer = '';
  for (const el of [document.documentElement, document.body]) {
    if (!el) continue;
    for (const pseudo of ['', '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo || null);
      if (pseudo ? cs.content !== 'none' && fills(cs) : /url\(/.test(cs.backgroundImage) && /cover/.test(cs.backgroundSize) && cs.backgroundAttachment === 'fixed') layer = layer || `${el.localName}${pseudo}`;
    }
  }
  if (!layer) return [];
  // the design's own rules, also those inside @media and the like
  const rules: CSSStyleRule[] = [];
  const walk = (list: CSSRuleList): void => {
    for (const r of list) {
      if (r instanceof CSSStyleRule) rules.push(r);
      else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const st of document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb]')) {
    try {
      if (st.sheet) walk(st.sheet.cssRules);
    } catch {
      /* a sheet that cannot be read has no word on it */
    }
  }
  const lines: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-ww]:not(style)')) {
    if (lines.length >= max) break;
    if (getComputedStyle(el).position !== 'fixed') continue;
    const r = el.getBoundingClientRect();
    // (a band across the window, or something as large as the window, is placed by the window on purpose)
    if (!r.width || !r.height || r.width > innerWidth * 0.6 || r.height > innerHeight * 0.6) continue;
    let placed = '';
    for (const rule of rules) {
      let hit = false;
      try {
        hit = el.matches(rule.selectorText);
      } catch {
        /* a selector the page cannot match is not this element's */
      }
      if (hit) placed += ` ${rule.style.left} ${rule.style.right} ${rule.style.top} ${rule.style.bottom}`;
    }
    if (!placed.trim() || /vw|vh|vmin|vmax|cq[wh]/.test(placed)) continue;
    const name = `${el.localName}${el.classList.length ? `.${[...el.classList].slice(0, 2).join('.')}` : ''}`;
    lines.push(`Placed by the window's edges over a picture fitted to the window (${name} over ${layer}): the picture is cropped differently at every window shape, so this leaves its spot when the window is resized. If it belongs to a spot of the picture, place it by the picture's measure (the picture section says how); if it belongs to the window, leave it.`);
  }
  return lines;
}
