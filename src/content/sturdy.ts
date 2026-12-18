/**
 * Names that last (docs/engine/STURDY.md). A site built with CSS modules or styled components gives its parts class
 * names a machine made ("bMdVsj", "Header_title__a1b2c", "ssrcss-tq7xfh-Promo"): they find the part today and are
 * different after the site's next build. This tells such names from words, finds the part of one a build keeps, and
 * offers what a site's developers wrote by hand for finding parts (test hooks, labels).
 */
import { isStableToken } from './identity';

/** An id a framework makes up afresh on every load (React's useId): never a way to find a part again. */
export const perLoad = (s: string): boolean => /_r_[a-z0-9]{0,6}_$/i.test(s) || /^(?:radix|headlessui|react-aria)/i.test(s);

/**
 * Does a class or id look machine-made (a build's hash: "bMdVsj", "Heading-MtWFE")? Such a name finds the part today
 * and stops finding it when the site is next built. Told from real words by its shape: mixed case that is not
 * camelCase (pieces shorter than a word), or hardly a vowel in it.
 */
export function looksHashed(s: string): boolean {
  return s.split(/[-_\s]+/).some((part) => {
    // letters and digits shuffled together ("1wdn8wq", "3z2xmj"): a number inside a word, not after it
    if (/^[a-z0-9]{6,10}$/.test(part) && (part.match(/\d/g) ?? []).length >= 2 && (part.match(/[a-z]/g) ?? []).length >= 2 && /\d[a-z]/.test(part) && (/[a-z]\d/.test(part) || /^\d/.test(part))) return true;
    // a number, then letters that are no word ("1wxfves", "1jo84yo"; not "2columns")
    if (/^\d[a-z0-9]{5,9}$/.test(part) && (part.match(/[a-z]/g) ?? []).length >= 3 && (/[a-z]\d/.test(part) || (part.match(/[aeiou]/g) ?? []).length * 4 < part.length - 1)) return true;
    if (!/^[A-Za-z0-9]{2,40}$/.test(part) || !/[a-z]/.test(part) || !/[A-Z]/.test(part)) return false;
    // a short name with capitals in a row next to small letters ("eBQIRH", "UOknz", "dyeGOh"): no word is written so
    if (part.length <= 8 && /[A-Z]{2}/.test(part) && !/^[A-Z]{2,5}[a-z]*[aeiou][a-z]*$/.test(part) && !/^[a-z]{3,}[A-Z]{2,3}$/.test(part)) return true;
    // a long run of both cases with a number in the middle of it ("QsyijBlqupsaY11GFhnp")
    if (part.length >= 14 && /\d[A-Za-z]/.test(part)) return true;
    const pieces = part.match(/[A-Z]+[a-z0-9]*|[a-z0-9]+/g) ?? [];
    if (pieces.some((x, i) => (i > 0 || /^[A-Z]/.test(x)) && x.length < 3)) return true;
    return part.length <= 8 && (part.match(/[aeiou]/gi) ?? []).length <= 1 && (part.match(/[A-Z]/g) ?? []).length >= 2;
  });
}

/** A class a person named and a build will keep. */
export const sturdyClass = (c: string): boolean => isStableToken(c) && !looksHashed(c);

/** What tools put in front of or between the names they make: never the lasting part of one. */
const TOOL_WORD = /^(?:css|sc|ssrcss|dcr|jsx|jss|svelte|emotion|styled|styles?|module|makeStyles)$/i;

/** A piece of a class that reads as a word ("Header", "title", "PromoContent"), not as a hash ("ocjdkq", "bMdVsj"). */
function wordlike(t: string): boolean {
  if (!/^[A-Za-z]{4,30}$/.test(t) || TOOL_WORD.test(t)) return false;
  const vowels = (t.match(/[aeiouy]/gi) ?? []).length;
  if (vowels / t.length < 0.25 || /[^aeiouy]{5}/i.test(t)) return false;
  if (/[A-Z]/.test(t) && /[a-z]/.test(t)) {
    // mixed case reads as words only when it is camelCase (a short first piece is common: "ScCoreButton")
    const pieces = t.match(/[A-Z]+[a-z]*|[a-z]+/g) ?? [];
    if (pieces.slice(1).some((p) => p.length < 3)) return false;
  }
  return true;
}

/**
 * The part of a partly machine-made class that the next build keeps: the words a developer wrote, with the hash left
 * out. "Header_title__a1b2c" starts with "Header_title__"; "ssrcss-tq7xfh-PromoContent" ends with "-PromoContent".
 * Null when the class is all words (it needs no help) or all hash (nothing of it lasts).
 */
export function stablePart(cls: string): { start?: string; end?: string } | null {
  if (cls.length > 80 || !/^[A-Za-z][\w-]*$/.test(cls)) return null;
  const bits = cls.split(/([-_]+)/);
  const tokens = bits.filter((_, i) => i % 2 === 0);
  if (tokens.length < 2 || tokens.some((t) => !t)) return null;
  const word = tokens.map(wordlike);
  if (word.every(Boolean)) return null;
  let a = 0;
  while (a < tokens.length && word[a]) a++;
  let z = tokens.length;
  while (z > 0 && word[z - 1]) z--;
  const letters = (s: string) => s.replace(/[-_]/g, '').length;
  const start = a > 0 ? bits.slice(0, a * 2).join('') : '';
  const end = z < tokens.length ? bits.slice(z * 2 - 1).join('') : '';
  const out = { ...(letters(start) >= 5 ? { start } : {}), ...(letters(end) >= 5 ? { end } : {}) };
  return out.start || out.end ? out : null;
}

/** A selector piece for "has a class with this lasting part" (whole class names only: never the middle of one). */
export function partSelector(part: { start?: string; end?: string }): string {
  if (part.start) return `:is([class^="${part.start}"],[class*=" ${part.start}"])`;
  return `:is([class$="${part.end}"],[class*="${part.end} "])`;
}

/** The way to find an element by the lasting part of one of its machine-made classes, or null. */
export function classPartWay(el: Element): string | null {
  for (const c of [...el.classList].slice(0, 8)) {
    if (sturdyClass(c)) continue;
    const part = stablePart(c);
    if (part) return `${el.tagName.toLowerCase()}${partSelector(part)}`;
  }
  return null;
}

/** Attributes developers add so that tests and scripts find a part: written by hand, kept across builds. */
const HOOK = /^data-(?:testid|test-id|test|qa|cy|e2e|component|component-name|module|section|block|widget|target|a-target|role|type|name)$/;
const LABEL = /^[\p{L}\p{N} .,'&-]{2,40}$/u;

/** The way to find an element by a hook its developers gave it (a test id, a component name), or null. */
export function hookWay(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  for (const a of [...el.attributes].slice(0, 24)) {
    if (!HOOK.test(a.name) || !sturdyClass(a.value)) continue;
    return `${tag}[${a.name}="${a.value}"]`;
  }
  return null;
}

/** The way to find a landmark or control by the label it carries for screen readers, or null. */
export function labelWay(el: Element): string | null {
  const label = (el.getAttribute('aria-label') ?? '').trim();
  return LABEL.test(label) && label === el.getAttribute('aria-label') ? `${el.tagName.toLowerCase()}[aria-label="${label}"]` : null;
}

/**
 * An element's classes as a design should write them (what the model is shown of a page: the outline, the lookups):
 * the ones a person named as they are, a partly machine-made one by the part that lasts ([class*="Header_title__"]),
 * and nothing for a name that is all hash. A design written from these keeps finding its parts after the site's
 * next build.
 */
export function lastingClasses(el: Element, max = 3): string {
  const out: string[] = [];
  for (const c of [...el.classList].slice(0, 12)) {
    if (out.length >= max) break;
    if (c.length > 60 || c.startsWith('ww-') || !/^-?[_a-zA-Z][\w-]*$/.test(c)) continue;
    const way = lastingClass(c);
    if (way) out.push(way);
  }
  return out.join('');
}

/**
 * A short hash after a component's name that looksHashed lets through: "contextRegion__Wb1-GR",
 * "prc-Button-IconButton-fyge7", "UnderlineItem-7fP-n" (a word in CamelCase, then four to seven characters with a
 * number or a capital among them that read as no word).
 */
function hashAfterName(c: string): boolean {
  const tokens = c.split(/[-_]+/);
  // (the hash is the last piece, or the last two: "7fP-n")
  for (const take of [1, 2]) {
    const name = tokens[tokens.length - take - 1];
    if (!name || !/^[A-Za-z]*[A-Z][a-z]+[A-Za-z]*$/.test(name) || !wordlike(name)) continue;
    const tail = tokens.slice(-take).join('');
    if (tail.length >= 4 && tail.length <= 7 && (/\d/.test(tail) || /[A-Z]/.test(tail)) && !wordlike(tail)) return true;
  }
  return false;
}

/**
 * One class as a design should write it: ".video-card" for a name a person gave, the part that lasts of a partly
 * machine-made one ('[class*="Header_title__"]', '[class*="-IconButton-"]'), or null when nothing of it lasts.
 */
export function lastingClass(c: string): string | null {
  if (sturdyClass(c) && !hashAfterName(c)) return `.${c}`;
  const part = stablePart(c);
  if (part) return `[class*="${part.start ?? part.end}"]`;
  // the longest word in it, with what joins it to the rest (so "-IconButton-" is not found inside another name)
  const bits = c.split(/([-_]+)/);
  let best = -1;
  for (let i = 0; i < bits.length; i += 2) if (bits[i].length >= 8 && wordlike(bits[i]) && (best < 0 || bits[i].length > bits[best].length)) best = i;
  return best < 0 ? null : `[class*="${bits[best - 1] ?? ''}${bits[best]}${bits[best + 1] ?? ''}"]`;
}

/** A selector with each machine-made class in it written by the part that lasts (one with nothing lasting stays). */
export const lastingSelector = (selector: string): string => selector.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (whole, c: string) => lastingClass(c) ?? whole);

/** An element's id when it is one to write in a design (not made anew on every load, not a hash), as "#id", or ''. */
export const lastingId = (el: Element): string => (el.id && el.id.length <= 40 && /^-?[_a-zA-Z][\w-]*$/.test(el.id) && !perLoad(el.id) && !looksHashed(el.id) ? `#${el.id}` : '');
