import { withDesignCss } from './apply';
import { nameOf, withoutDesign } from './designOff';

/**
 * Parts of the page the design moved or resized without meaning to, with no AI (investigated 2026-12-22 on Google
 * Docs: a header given position: relative and a z-index to cover a line became the anchor of the side panel inside it,
 * which shrank to the header's height and took its show/hide arrow up with it). The page's main parts (positioned boxes
 * and large regions) are measured twice, as they are now and as they were, with nothing drawn in between:
 * - after an edit to a design the user has: as the version before this turn (`before`). Anything that moved, shrank or
 *   is now laid out against another box is named: an edit changes only what was asked.
 * - for a new design: as the site is. A redesign may move things on purpose, so only a part now laid out against
 *   another box (its anchor taken by the design's rules) is named, which is hardly ever meant.
 */

type Geo = { x: number; y: number; w: number; h: number; anchor: Element | null; seen: boolean };

/** The main parts: positioned boxes and large regions, shown in the window (a few hundred at most). */
function mainParts(): Element[] {
  const screen = innerWidth * innerHeight;
  const out: Element[] = [];
  for (const el of Array.from(document.querySelectorAll('body *')).slice(0, 6000)) {
    if (out.length >= 400) break;
    if (el.closest('[data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 24 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const pos = getComputedStyle(el).position;
    if (pos === 'absolute' || pos === 'fixed' || pos === 'sticky' || r.width * r.height > screen * 0.02) out.push(el);
  }
  return out;
}

const geoOf = (el: Element): Geo => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height, anchor: el instanceof HTMLElement ? el.offsetParent : null, seen: r.width > 0 && r.height > 0 };
};

const px = (n: number) => String(Math.round(n));

export function layoutShifts(before?: { id: string; css: string } | null, max = 3): string[] {
  const parts = mainParts();
  if (!parts.length) return [];
  const now = parts.map(geoOf);
  const was = before ? withDesignCss(before.id, before.css, () => parts.map(geoOf)) : withoutDesign(() => parts.map(geoOf));
  if (!was) return [];
  // (after an edit: a part now where the site has it was put back, which is no fault)
  const site = before ? withoutDesign(() => parts.map(geoOf)) : null;
  const atSite = (i: number) => !!site && Math.abs(now[i].x - site[i].x) + Math.abs(now[i].y - site[i].y) + Math.abs(now[i].w - site[i].w) + Math.abs(now[i].h - site[i].h) <= 12;
  const found: { el: Element; line: string; anchor: boolean }[] = [];
  parts.forEach((el, i) => {
    const a = was[i];
    const b = now[i];
    if (!a.seen || !b.seen || atSite(i)) return; // shown or hidden on purpose is the design's call
    const moved = Math.hypot(b.x - a.x, b.y - a.y);
    const shrank = (b.h < a.h * 0.7 && a.h - b.h > 40) || (b.w < a.w * 0.7 && a.w - b.w > 40);
    const reanchored = a.anchor !== b.anchor && (moved > 8 || Math.abs(b.w - a.w) > 8 || Math.abs(b.h - a.h) > 8);
    if (!reanchored && !(before && (moved > 40 || shrank))) return;
    const size = `${px(a.w)}x${px(a.h)} at ${px(a.x)},${px(a.y)} -> ${px(b.w)}x${px(b.h)} at ${px(b.x)},${px(b.y)}`;
    const why = reanchored && b.anchor ? `: it is now laid out against ${nameOf(b.anchor)}${a.anchor ? ` instead of ${nameOf(a.anchor)}` : ''}, which your rules made its anchor (position, transform, filter or contain on it)` : '';
    found.push({ el, line: `${nameOf(el)} (${size}${why})`, anchor: reanchored });
  });
  // after an edit: a part the design laid out against another box earlier (a rule of an earlier turn) is named too, as
  // a user's "it looks weird, do it another way" may be about it (seen 2026-12-22: the side panel stayed broken)
  if (site)
    parts.forEach((el, i) => {
      const s = site[i];
      const b = now[i];
      if (found.some((f) => f.el === el) || !s.seen || !b.seen || s.anchor === b.anchor || atSite(i)) return;
      if (Math.abs(b.x - s.x) + Math.abs(b.y - s.y) + Math.abs(b.w - s.w) + Math.abs(b.h - s.h) <= 8) return;
      found.push({ el, line: `${nameOf(el)} (${px(s.w)}x${px(s.h)} at ${px(s.x)},${px(s.y)} on the site -> ${px(b.w)}x${px(b.h)} at ${px(b.x)},${px(b.y)}: laid out against ${b.anchor ? nameOf(b.anchor) : 'the window'} instead of ${s.anchor ? nameOf(s.anchor) : 'the window'} since an earlier change, by a rule of the design's)`, anchor: true });
    });
  // (the outermost part that moved is named, not each part inside it that moved with it)
  const named = found.filter((f) => !found.some((o) => o !== f && o.el.contains(f.el)));
  const list = (fs: typeof named) => `${fs.slice(0, max).map((f) => f.line).join('; ')}${fs.length > max ? `; and ${fs.length - max} more` : ''}`;
  const lines: string[] = [];
  const anchored = named.filter((f) => f.anchor);
  const moved = named.filter((f) => !f.anchor);
  // a part laid out against another box is a fault (hardly ever meant); a part moved or resized may be what was asked
  if (anchored.length)
    lines.push(`Layout moved by your rules: ${list(anchored)}. Unless the user asked for this move, put them back without moving anything else (take the rule that made the new anchor out with remove, or give the part its own place): for a visual fix use colour, border, shadow or outline, not position, z-index, transform or overflow on a container.`);
  if (moved.length) lines.push(`Moved or resized since this turn began: ${list(moved)}. If the user did not ask for that, put them back.`);
  return lines;
}
