import { parseColor, ratio } from '../shared/contrast';

/**
 * Text a design made show twice, with no AI. Many sites size a text field with a second copy of its words: the words
 * are shown in a label, and the field over it holds the same words unseen (see-through, or in the colour of what is
 * behind it), or the other way round. A design that recolours what is behind, or gives "the title" a colour, makes
 * both show, one over the other, often in two faces. (Seen 2026-12-19 on a Google Docs title: its field has the
 * header's own colour, so on a recoloured header the readability fixes took it for faint text and made it dark.)
 *
 * unseenCopyOf is asked by the readability fixes (contrast.ts), so they leave such a field's words alone; doubledText
 * is a line in the page's checks for when a design's own rules made both show.
 */

const SAFE = /^[\w-]{1,40}$/;
const nameOf = (el: Element): string => {
  const cls = Array.from(el.classList).filter((c) => SAFE.test(c));
  return `${el.tagName.toLowerCase()}${el.id && SAFE.test(el.id) ? `#${el.id}` : cls.length ? `.${cls[0]}` : ''}`;
};

/** The colour painted behind an element (the nearest one that is not see-through), or null. */
function groundOf(el: Element): ReturnType<typeof parseColor> {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const c = parseColor(getComputedStyle(n).backgroundColor);
    if (c && c.a > 0.5) return c;
  }
  return null;
}

/** Whether an element's own words can be seen: it shows, and its colour is neither see-through nor that of what is behind it. */
function showsWords(el: Element): boolean {
  for (let n: Element | null = el, depth = 0; n && depth < 4; n = n.parentElement, depth++) {
    const cs = getComputedStyle(n);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity || 1) < 0.3) return false;
  }
  const cs = getComputedStyle(el);
  const colour = parseColor(cs.getPropertyValue('-webkit-text-fill-color')) ?? parseColor(cs.color);
  if (!colour) return true;
  if (colour.a <= 0.4) return false;
  const ground = groundOf(el);
  return !ground || ratio(colour, ground) >= 1.3;
}
const same = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

/**
 * For a text field with words in it: the element lying under it that shows the very same words (so the field's own
 * copy is the one the site keeps unseen), or null.
 */
export function unseenCopyOf(field: Element): Element | null {
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) || typeof document.elementsFromPoint !== 'function') return null;
  const words = (field.value ?? '').trim();
  if (words.length < 3) return null;
  const r = field.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(r.width / 2, 40)));
  const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
  return document.elementsFromPoint(x, y).find((el) => el !== field && !el.contains(field) && !field.contains(el) && !el.querySelector('*:not(br)') && same(el.textContent ?? '', words) && showsWords(el)) ?? null;
}

export function doubledText(max = 3): string[] {
  const lines: string[] = [];
  for (const field of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type]), input[type="text"], input[type="search"], textarea')).slice(0, 60)) {
    if (lines.length >= max) break;
    if (!showsWords(field)) continue;
    const twin = unseenCopyOf(field);
    if (!twin) continue;
    lines.push(`Text shown twice (${nameOf(field)} over ${nameOf(twin)}, "${field.value.trim().slice(0, 30)}"): the site shows these words once, in ${nameOf(twin)}, and keeps the field's own copy unseen; your rules made both show. Take the rules you wrote for ${nameOf(field)} that set its color (or opacity, visibility, display) out of the design (submit_design remove: their selectors; a new rule over them does not undo them), and hide neither of the two: the site sizes the field by them. Give both the same font, size and weight.`);
  }
  return lines;
}
