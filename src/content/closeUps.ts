import { withDesignCss } from './apply';
import { matchesOf } from './designOff';
import { splitSelectors } from '../shared/cssRules';

/**
 * What a follow-up's new rules style, to be looked at close up after the save (2026-12-23: the AI said fixes worked
 * that it had never looked at). The background takes the pictures with the screenshot tool, hovering or focusing a part
 * first when the rule is for that look; a part further down is scrolled to (and the scroll put back after). Parts not
 * shown now (a closed menu, a pop-up) are named, in plain words, as not checked.
 */

const MARK = 'data-ww-verify';
const STATE = /:(hover|focus-visible|focus-within|focus|active)\b/i;
const HIDES = /(?:^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:!important)?\s*(?:;|$))/i;

export type Target = { ref: string; state: 'view' | 'hover' | 'focus'; label: string; /** Where a part hidden by the rule was. */ hidden?: boolean };

const shown = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** A part named as people see it: its label or words, else what it is. */
export function plainLabel(el: Element): string {
  const said = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt') || ((el as HTMLElement).innerText ?? el.textContent ?? '').trim().split('\n')[0] || '';
  if (said) return `“${said.slice(0, 40)}”`;
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute('role') ?? '';
  if (tag === 'button' || role === 'button') return 'a button';
  if (/^(input|textarea|select)$/.test(tag)) return 'a field';
  if (/^(img|svg|picture|canvas)$/.test(tag)) return 'a picture';
  if (/menu|listbox|dialog/.test(role)) return 'a menu';
  return 'a part of the page';
}

/** Where the window and the boxes around the parts were scrolled (a close-up scrolls a part into view). */
let scroll: { x: number; y: number } | null = null;
const scrolled = new Map<Element, { top: number; left: number }>();

/**
 * A frame over the place a hidden part had (seen 2026-12-23: a side panel hidden left its space behind, and a close-up of
 * its parent did not show it): what is around it should fill that place now. Unseen itself; only the close-up uses it.
 */
function frameWhere(r: { left: number; top: number; width: number; height: number }, n: number): Element {
  const pad = 24;
  const x = Math.max(0, r.left - pad);
  const y = Math.max(0, r.top - pad);
  const w = Math.min(innerWidth, r.left + r.width + pad) - x;
  const h = Math.min(innerHeight, r.top + r.height + pad) - y;
  const frame = document.createElement('div');
  frame.setAttribute(MARK, String(n));
  frame.setAttribute('data-ww-frame', '');
  frame.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;visibility:hidden;pointer-events:none;`;
  document.documentElement.append(frame);
  return frame;
}

/**
 * Marks up to `max` parts the rules style, for close-ups, and names the ones that cannot be seen now. A part a rule
 * hides is looked at where it was (with `prev`, the version before), first: that is where a gap is left.
 */
export function closeUpTargets(rules: { selector: string; body: string }[], max = 3, prev?: { id: string; css: string } | null): { targets: Target[]; unseen: string[] } {
  clearCloseUps();
  scroll = { x: window.scrollX, y: window.scrollY };
  const screen = innerWidth * innerHeight;
  const targets: Target[] = [];
  const unseen = new Set<string>();
  const taken = new Set<Element>();
  const ordered = [...rules.slice(0, 40)].sort((a, b) => Number(HIDES.test(b.body)) - Number(HIDES.test(a.body)));
  for (const r of ordered) {
    for (const selector of splitSelectors(r.selector)) {
      if (targets.length >= max) break;
      const state = selector.match(STATE)?.[1].toLowerCase();
      const found = matchesOf(selector, 20).filter((el) => el !== document.documentElement && el !== document.body && !el.closest('[data-ww-part]'));
      if (!found.length) continue; // (nothing of it on the page now: a pop-up not open, or a rule for another page)
      let el = found.find(shown) ?? null;
      if (!el && HIDES.test(r.body) && prev) {
        // where it was, as the version before showed it
        const was = withDesignCss(prev.id, prev.css, () => found.map((f) => f.getBoundingClientRect()).find((b) => b.width > 0 && b.height > 0) ?? null);
        if (was && was.bottom > 0 && was.top < innerHeight && was.right > 0 && was.left < innerWidth) {
          targets.push({ ref: `[${MARK}="${targets.length}"]`, state: 'view', label: plainLabel(found[0]), hidden: true });
          frameWhere(was, targets.length - 1);
          continue;
        }
      }
      // (else a part hidden is looked at in its nearest shown parent)
      if (!el && HIDES.test(r.body)) {
        let p = found[0].parentElement;
        while (p && !shown(p)) p = p.parentElement;
        el = p;
      }
      if (!el) {
        unseen.add(plainLabel(found[0]));
        continue;
      }
      const b = el.getBoundingClientRect();
      if (b.width * b.height > screen * 0.5 || taken.has(el)) continue; // (the whole window is in the view already)
      taken.add(el);
      for (let p = el.parentElement; p; p = p.parentElement) if (!scrolled.has(p) && p.scrollHeight > p.clientHeight) scrolled.set(p, { top: p.scrollTop, left: p.scrollLeft });
      el.setAttribute(MARK, String(targets.length));
      targets.push({ ref: `[${MARK}="${targets.length}"]`, state: state === 'hover' || state === 'active' ? 'hover' : state ? 'focus' : 'view', label: plainLabel(el) });
    }
  }
  return { targets, unseen: [...unseen].slice(0, 3) };
}

/** The marks taken off, and the page scrolled back to where the user had it. */
export function clearCloseUps(): void {
  for (const el of Array.from(document.querySelectorAll(`[${MARK}]`))) {
    if (el.hasAttribute('data-ww-frame')) el.remove();
    else el.removeAttribute(MARK);
  }
  for (const [p, at] of scrolled) if (p.isConnected && (p.scrollTop !== at.top || p.scrollLeft !== at.left)) p.scrollTo(at.left, at.top);
  scrolled.clear();
  if (scroll && (window.scrollX !== scroll.x || window.scrollY !== scroll.y)) window.scrollTo(scroll.x, scroll.y);
  scroll = null;
}
