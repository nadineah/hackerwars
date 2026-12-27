/**
 * What the page is like without the design, for the page's checks: the design's styles are switched off for a moment,
 * `read` runs, and they are switched on again. It all happens at once, so nothing is drawn in between.
 */
/**
 * What the design itself put on the page, which the checks of the site's own parts leave out: its styles, what its ops
 * and edits added, and what its script added (the elements a script adds carry a class or an id beginning "ww-").
 * Seen 2026-12-26: a script's floating widget, placed by the design's CSS, was named as a part of the site "laid out
 * against the window by your rules" after every turn, and every reply began by explaining it.
 */
export const OURS = '[data-whimsyweb], [data-ww], [data-ww-add], [data-ww-live], [class^="ww-"], [class*=" ww-"], [id^="ww-"]';

export function designStyles(): HTMLStyleElement[] {
  return Array.from(document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb], style#ww-live-style'));
}

/**
 * Swaps styles for a measurement (`swap`), reads, and swaps them back (`back`), with the page's values settled each
 * time (seen 2026-12-23 on Google Docs: its bars ease their background colour, so with the design switched off a moment
 * the colour read was still the design's, and the one read after it was back easing in from the site's). Only the
 * transitions the swaps themselves start are let go, so they land at once; the site's own, running meanwhile, are
 * left alone (Codex review 2026-12-23: holding every transition cut short a menu opening).
 */
export function swapQuietly<T>(swap: () => void, read: () => T, back: () => void): T {
  const all = () => (typeof document.getAnimations === 'function' ? document.getAnimations() : []);
  const isTransition = (a: Animation): a is CSSTransition => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition;
  const had = new Set(all());
  // (a transition of the site's own, running when the swap retargets it, is replaced by a new one: that one is left to
  // run, so the site's own ends as it would have; Codex review 2026-12-23)
  const runningOn = new Map<Element, Set<string>>();
  for (const a of had) {
    if (!isTransition(a)) continue;
    const el = (a.effect as KeyframeEffect | null)?.target;
    if (el instanceof Element) runningOn.set(el, (runningOn.get(el) ?? new Set()).add(a.transitionProperty));
  }
  const settle = () => {
    void document.documentElement.offsetWidth; // (the style is worked out now, which is when transitions start)
    for (const a of all()) {
      if (had.has(a) || !isTransition(a)) continue;
      const el = (a.effect as KeyframeEffect | null)?.target;
      if (el instanceof Element && runningOn.get(el)?.has(a.transitionProperty)) continue;
      a.cancel();
    }
  };
  swap();
  settle();
  try {
    return read();
  } finally {
    back();
    settle();
  }
}

export function withoutDesign<T>(read: () => T): T {
  const ours = designStyles();
  return swapQuietly(
    () => ours.forEach((s) => (s.disabled = true)),
    read,
    () => ours.forEach((s) => (s.disabled = false)),
  );
}

const SAFE = /^[\w-]{1,40}$/;
/** An element named for the AI: its tag, and its id or first plain class. */
export const nameOf = (el: Element): string => {
  const cls = Array.from(el.classList).filter((c) => SAFE.test(c));
  return `${el.tagName.toLowerCase()}${el.id && SAFE.test(el.id) ? `#${el.id}` : cls.length ? `.${cls[0]}` : ''}`;
};

/** The elements a selector of the design finds (its :hover, ::before and the like taken off), or none when it cannot be read. */
export function matchesOf(selector: string, max = 30): Element[] {
  const plain = selector
    .replace(/::?(before|after|placeholder|selection|marker|first-line|first-letter|-webkit-[\w-]+)(\([^)]*\))?/gi, '')
    .replace(/:(hover|focus|focus-visible|focus-within|active|visited|checked|disabled|enabled)\b/gi, '')
    .trim();
  if (!plain) return [];
  try {
    return Array.from(document.querySelectorAll(plain)).slice(0, max);
  } catch {
    return [];
  }
}
