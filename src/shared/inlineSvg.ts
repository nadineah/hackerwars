/**
 * A drawn picture shown inline, as real SVG in the page (docs/spec-picture-tool.md): a design's insert can carry a
 * stored drawing's token (`svg`), and the drawing is put into the page as SVG elements, so the design's CSS can style
 * and animate its parts ([data-part="cloud"] { animation: … }). It is cleaned again every time (shared/svgPicture.ts),
 * and made to live alongside the page safely:
 *   - its ids get a prefix of its own (its references follow), so they can never clash with the page's; a reference to
 *     anything outside the drawing (<use href="#site-logo">, url(#…), an animation starting on a page element) goes, so
 *     it never shows or follows the page's own elements;
 *   - every named part also carries data-part="name", for the design's CSS;
 *   - its own <style> sheets go: in the page they would style the whole page (motion comes from the design's CSS, which
 *     is checked like any design CSS, or from its SVG animation elements, which stay inside the drawing).
 *
 * Needs a DOM (DOMParser): it runs in the page's content script (and the tests).
 */
import { cleanSvg } from './svgPicture';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';

/**
 * A picture with motion that answers the mouse (an animation that begins on a part's event): it only does so where it
 * is shown inline. As a background image a picture never hears of the mouse.
 */
export const answersMouse = (svg: string): boolean => /\sbegin="[^"]*(?:mouse|click|focus)/i.test(svg);

/** The drawing as SVG elements for this page, or null when it is not a drawing that can be shown. */
export function inlineSvg(svgText: string, prefix: string): SVGSVGElement | null {
  const clean = cleanSvg(svgText);
  if (!clean) return null;
  const doc = new DOMParser().parseFromString(clean.svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
  for (const st of [...root.querySelectorAll('style')]) st.remove();
  // its ids made its own, with every reference to them
  // (with letters, digits and underscores only: an animation that begins on a part's event names the part by its id,
  // begin="balloon.mouseover", and the browser reads a hyphen or a dot in that id as the start of a time offset, so
  // the animation never began: 2026-12-24, a balloon that should have changed colour under the mouse)
  const ids = new Map<string, string>();
  const taken = new Set<string>();
  for (const el of root.querySelectorAll('[id]')) {
    const id = el.getAttribute('id')!;
    let own = `${prefix.replace(/[^A-Za-z0-9_]/g, '_')}_${id.replace(/[^A-Za-z0-9_]/g, '_')}`;
    for (let n = 2; taken.has(own); n++) own = `${own.replace(/_\d+$/, '')}_${n}`;
    taken.add(own);
    ids.set(id, own);
    el.setAttribute('id', own);
    if (!el.closest('defs')) el.setAttribute('data-part', id);
  }
  const swap = (v: string) => v.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (_m, q, id) => (ids.has(id) ? `url(${q}#${ids.get(id)}${q})` : 'none'));
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (a.name === 'id' || a.name === 'data-part') continue;
      if (a.localName === 'href' && a.value.trim().startsWith('#')) {
        const id = a.value.trim().slice(1);
        if (ids.has(id)) el.setAttributeNS(a.namespaceURI, a.name, `#${ids.get(id)}`);
        // something of the page's, not the drawing's: the reference goes (and a <use> of it with it)
        else if (el.localName === 'use' && el !== root) {
          el.remove();
          break;
        } else el.removeAttributeNS(a.namespaceURI, a.localName);
      } else if (a.localName === 'begin' || a.localName === 'end') {
        // an animation that starts on another element (begin="sun.click"): only the drawing's own elements
        let outside = false;
        const v = a.value.replace(/(^|[;\s])([A-Za-z_][\w.-]*)\.(?=[A-Za-z])/g, (m, lead: string, name: string) => {
          // (an id may have dots of its own, "balloon.body.mouseover": the longest of the drawing's ids the name begins
          // with is the part, and what follows it is the event; Codex review)
          const pieces = name.split('.');
          for (let n = pieces.length; n > 0; n--) {
            const own = ids.get(pieces.slice(0, n).join('.'));
            if (own) return `${lead}${own}${n < pieces.length ? `.${pieces.slice(n).join('.')}` : ''}.`;
          }
          outside = true;
          return m;
        });
        if (outside) el.removeAttributeNS(a.namespaceURI, a.localName);
        else el.setAttributeNS(a.namespaceURI, a.name, v);
      } else if (/url\(/.test(a.value)) el.setAttributeNS(a.namespaceURI, a.name, swap(a.value));
    }
  }
  // it fills the element it is put in, keeping its proportions as the background form of an inserted picture does
  // (contain); "none" is what cleanSvg sets for a CSS image, and it would stretch the picture here
  if (root.getAttribute('preserveAspectRatio') === 'none') root.removeAttribute('preserveAspectRatio');
  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');
  root.setAttribute('aria-hidden', 'true');
  root.setAttribute('focusable', 'false');
  root.removeAttribute(`xmlns:xlink`);
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', SVG_NS);
  void XLINK;
  return root as unknown as SVGSVGElement;
}
