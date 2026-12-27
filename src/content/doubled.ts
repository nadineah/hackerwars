import { parseColor, ratio } from '../shared/contrast';
import { nameOf, withoutDesign } from './designOff';

/**
 * Text a design made show twice, with no AI. Many sites size a text field with a second copy of its words: the words
 * are shown in a label, and the field over it holds the same words unseen (see-through, or in the colour of what is
 * behind it), or the other way round. A design that recolours what is behind, or gives "the title" a colour, makes
 * both show, one over the other, often in two faces. (Seen 2026-12-19 on a Google Docs title: its field has the
 * header's own colour, so on a recoloured header the readability fixes took it for faint text and made it dark.)
 *
 * unseenCopyOf is asked by the readability fixes (contrast.ts), so they leave such a field's words alone;
 * keepUnseenCopies keeps a copy the site hides by its colour hidden under any design; doubledText is a line in the
 * page's checks for when a design's own rules still made both show.
 */

/** The colour painted behind an element (the nearest one that is not see-through), or null. */
function groundOf(el: Element): ReturnType<typeof parseColor> {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const c = parseColor(getComputedStyle(n).backgroundColor);
    if (c && c.a > 0.5) return c;
  }
  return null;
}

/** Whether an element's own words can be seen: it shows, and its colour is neither see-through nor that of what is behind it. */
export function showsWords(el: Element): boolean {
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
 * For a text field with words in it: the element lying where it lies that holds the very same words (the site's other
 * copy), seen or not, or null. Found by where things are, not by what is under a point: a site's label usually lets
 * the pointer through (pointer-events: none), and the browser's "what is here" skips such elements.
 */
function copyBeside(field: Element): Element | null {
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return null;
  const words = (field.value ?? '').trim();
  if (words.length < 3) return null;
  const r = field.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
  // (a twin lies close: within the field's few nearest containers)
  let near: Element = field;
  for (let i = 0; i < 4 && near.parentElement && near.parentElement !== document.body; i++) near = near.parentElement;
  for (const el of Array.from(near.querySelectorAll('*')).slice(0, 400)) {
    if (el === field || el.contains(field) || field.contains(el) || el.querySelector('*:not(br)') || !same(el.textContent ?? '', words)) continue;
    const q = el.getBoundingClientRect();
    const w = Math.min(r.right, q.right) - Math.max(r.left, q.left);
    const h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
    // (mostly over each other: a copy beside the field, or further down, is not its twin)
    if (w > 0 && h > 0 && w * h >= 0.5 * Math.min(r.width * r.height, Math.max(1, q.width * q.height))) return el;
  }
  return null;
}

/** For a text field with words in it: the element lying under it that shows the very same words (so the field's own copy is the one the site keeps unseen), or null. */
export function unseenCopyOf(field: Element): Element | null {
  const twin = copyBeside(field);
  return twin && showsWords(twin) ? twin : null;
}

const UNSEEN = 'data-ww-unseen';
const UNSEEN_STYLE = 'ww-unseen-style';
/** Whether the site keeps a field's own copy unseen (measured once for a field: the site's own look does not change). */
const siteHides = new WeakMap<Element, boolean>();

/**
 * Keeps unseen the copies the site keeps unseen. The site gives such a field's words the colour of what is behind the
 * field; a design that recolours what is behind makes them show over the label, though no rule of the design touched
 * the field, so there is nothing of the AI's to take out (2026-12-26: a Google Docs title was doubled from a theme's
 * first version on, and the AI was told to remove rules it had not written). The words are made see-through, as good
 * as the site has them, except while the field is being typed in (the site shows them itself then). How many now.
 */
export function keepUnseenCopies(): number {
  const pairs: { field: Element; twin: Element }[] = [];
  for (const field of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type]), input[type="text"], input[type="search"], textarea')).slice(0, 60)) {
    const twin = copyBeside(field);
    if (twin) pairs.push({ field, twin });
  }
  const fresh = pairs.filter((p) => !siteHides.has(p.field));
  if (fresh.length) {
    const hides = withoutDesign(() => fresh.map((p) => !showsWords(p.field) && showsWords(p.twin)));
    fresh.forEach((p, i) => siteHides.set(p.field, hides[i]));
  }
  const keep = new Set(pairs.filter((p) => siteHides.get(p.field)).map((p) => p.field));
  for (const el of Array.from(document.querySelectorAll(`[${UNSEEN}]`))) if (!keep.has(el)) el.removeAttribute(UNSEEN);
  for (const el of keep) el.setAttribute(UNSEEN, '');
  let style = document.getElementById(UNSEEN_STYLE);
  if (keep.size && !style) {
    style = document.createElement('style');
    style.id = UNSEEN_STYLE;
    style.setAttribute('data-ww', '');
    style.textContent = `[${UNSEEN}]:not(:focus){-webkit-text-fill-color:transparent!important}`;
    document.documentElement.append(style);
  }
  if (!keep.size) style?.remove();
  return keep.size;
}

/** Takes that away (the design is off, or the page shows the site as it is). */
export function clearUnseenCopies(): void {
  for (const el of Array.from(document.querySelectorAll(`[${UNSEEN}]`))) el.removeAttribute(UNSEEN);
  document.getElementById(UNSEEN_STYLE)?.remove();
}

/** Whether an element's words do not fit its box (or, for a label's words, the box holding them, short of `stop`'s own). */
function cutOff(el: Element, stop?: Element): boolean {
  let n: Element | null = el;
  for (let i = 0; n && i < 3 && !(stop && n.contains(stop)); i++, n = n.parentElement) {
    if (n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1) return true;
  }
  return false;
}

export function doubledText(max = 3): string[] {
  const lines: string[] = [];
  for (const field of Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type]), input[type="text"], input[type="search"], textarea')).slice(0, 60)) {
    if (lines.length >= max) break;
    const twin = copyBeside(field);
    if (!twin) continue;
    const fieldShows = showsWords(field);
    const twinShows = showsWords(twin);
    const words = `"${field.value.trim().slice(0, 30)}"`;
    // (the site sizes the pair by the words in its own font: a wider face, size, weight or spacing does not fit)
    const metrics = `leave the font, size, weight and letter spacing of both as the site has them (the site sizes the pair by its own font: a wider one is cut off), and colour them as you like`;
    if (fieldShows && twinShows) {
      lines.push(`Text shown twice (${nameOf(field)} over ${nameOf(twin)}, ${words}): the site shows these words once, in ${nameOf(twin)}, and keeps the field's own copy unseen; your rules made both show. Take the rules you wrote for ${nameOf(field)} that set its color (or opacity, visibility, display) out of the design (submit_design remove: their selectors; a new rule over them does not undo them), hide neither of the two, and ${metrics} (the words show in ${nameOf(twin)}).`);
    } else if (((fieldShows && cutOff(field)) || (twinShows && cutOff(twin, field))) && !withoutDesign(() => cutOff(field) || cutOff(twin, field))) {
      lines.push(`Text cut off (${nameOf(fieldShows ? field : twin)}, ${words}): ${metrics}. Take the rules that changed them out (submit_design remove: their selectors).`);
    }
  }
  return lines;
}
