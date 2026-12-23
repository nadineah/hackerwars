/**
 * What the page is like without the design, for the page's checks: the design's styles are switched off for a moment,
 * `read` runs, and they are switched on again. It all happens at once, so nothing is drawn in between.
 */
export function designStyles(): HTMLStyleElement[] {
  return Array.from(document.querySelectorAll<HTMLStyleElement>('style[data-whimsyweb], style#ww-live-style'));
}

export function withoutDesign<T>(read: () => T): T {
  const ours = designStyles();
  try {
    ours.forEach((s) => (s.disabled = true));
    return read();
  } finally {
    ours.forEach((s) => (s.disabled = false));
  }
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
