/**
 * Other ways to find a group (docs/engine/STURDY.md). When a design is saved, each part it changes is looked at once
 * more: besides the selector it goes by, which other selectors find the very same elements now? Those are kept with
 * the edit. If the site's next build renames the class the edit goes by, one of the others still finds the part.
 *
 * Only ways that match exactly the same elements today are kept, so none of them means something else. Ways by a name
 * (a test hook, a label, the lasting part of a class, a class of words) come first; ways by place (a path of tags from
 * a named part) last, and those are never used for an edit that moves, sizes or hides (identity.ts).
 */
import { isSafeSelector } from '../shared/validate';
import { MAX_TARGET_SELECTOR } from '../shared/edits';
import { isStableToken } from './identity';
import { classPartWay, hookWay, labelWay, looksHashed, perLoad, sturdyClass } from './sturdy';

const esc = (s: string) => CSS.escape(s);
const LANDMARK = /^(header|nav|main|aside|footer)$/;

/** The page's path as designs know it (no trailing slash). */
export const pagePath = (): string => location.pathname.replace(/\/+$/, '') || '/';

/** Is a way one by place (a path of tags), not by a name? */
export const byPlace = (selector: string): boolean => / > /.test(selector);

/** A path of tags from the nearest part with a lasting name down to the element; with positions only for one element. */
function pathTo(el: Element, single: boolean, siblings = false): string | null {
  const steps: string[] = [];
  let n: Element | null = el;
  for (; n && n !== document.body && steps.length <= 8; n = n.parentElement) {
    const tag = n.tagName.toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
    if (n !== el) {
      // a part with a name of its own ends the path
      if (n.id && isStableToken(n.id) && !perLoad(n.id) && !looksHashed(n.id)) return `#${esc(n.id)} > ${steps.join(' > ')}`;
      if ((LANDMARK.test(tag) || tag.includes('-')) && document.getElementsByTagName(tag).length === 1) return `${tag} > ${steps.join(' > ')}`;
    }
    const parent: Element | null = n.parentElement;
    const same = parent ? [...parent.children].filter((c) => c.tagName === n!.tagName && !c.hasAttribute('data-ww-add')) : [n];
    // (siblings: a list under one parent, where every step but the last says which one)
    steps.unshift((single || (siblings && n !== el)) && same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(n) + 1})` : tag);
  }
  return n === document.body && steps.length ? `body > ${steps.join(' > ')}` : null;
}

/**
 * The other ways to find what `selector` finds now: `n` elements, and up to four selectors that match exactly those.
 * Null when it finds nothing.
 */
export function otherWays(selector: string): { n: number; alts: string[] } | null {
  let els: Element[];
  try {
    els = [...document.querySelectorAll(selector)];
  } catch {
    return null;
  }
  if (!els.length) return null;
  const n = els.length;
  if (n > 500) return { n, alts: [] };
  // (sites keep hidden twins of a part: the one that shows is the better witness)
  const first = els.find((e) => e.getClientRects().length > 0) ?? els[0];
  const tag = first.tagName.toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return { n, alts: [] };
  const named: (string | null)[] = [hookWay(first), n === 1 && first.id && isStableToken(first.id) && !perLoad(first.id) && !looksHashed(first.id) ? `#${esc(first.id)}` : null];
  const sturdy = [...first.classList].filter(sturdyClass).slice(0, 3);
  if (sturdy.length > 1) named.push(`${tag}${sturdy.slice(0, 2).map((c) => `.${esc(c)}`).join('')}`);
  for (const c of sturdy) named.push(`${tag}.${esc(c)}`);
  named.push(classPartWay(first), labelWay(first));
  if (tag.includes('-') || LANDMARK.test(tag)) named.push(tag);
  const role = (first.getAttribute('role') ?? '').toLowerCase();
  if (/^[a-z]+$/.test(role)) named.push(`${tag}[role="${role}"]`);
  const name = first.getAttribute('name') ?? '';
  if (/^(input|select|textarea|button)$/.test(tag) && isStableToken(name)) named.push(`${tag}[name="${name}"]`);
  const placed = [pathTo(first, n === 1), ...(n > 1 ? [pathTo(first, false, true)] : [])];
  const alts: string[] = [];
  for (const way of [...named, ...placed]) {
    if (!way || way === selector || alts.includes(way) || alts.length >= 4 || !isSafeSelector(way, MAX_TARGET_SELECTOR)) continue;
    let found: NodeListOf<Element>;
    try {
      found = document.querySelectorAll(way);
    } catch {
      continue;
    }
    if (found.length !== n) continue;
    let same = true;
    for (let i = 0; i < n && same; i++) same = found[i] === els[i];
    if (same) alts.push(way);
  }
  return { n, alts };
}

/** For each selector: how many it finds now and the other ways to find the same (absent: it finds nothing). */
export function anchorsFor(selectors: string[]): { at: string; ways: Record<string, { n: number; alts: string[] }> } {
  const ways: Record<string, { n: number; alts: string[] }> = {};
  for (const s of selectors.slice(0, 200)) {
    if (s === 'body' || !isSafeSelector(s)) continue;
    const w = otherWays(s);
    if (w) ways[s] = w;
  }
  return { at: pagePath(), ways };
}
