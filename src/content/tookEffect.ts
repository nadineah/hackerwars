import { withDesignCss } from './apply';
import { matchesOf, nameOf } from './designOff';
import { splitSelectors } from '../shared/cssRules';

/**
 * Rules a save added that change nothing on the page, with no AI (seen 2026-12-23 on Google Docs: a fix that made the
 * toolbar's inner boxes see-through lost to an older rule of the same design, so nothing changed, and the AI said it
 * was fixed). Each new rule's properties are read on the parts it finds as the page is now and as it was with the
 * version before (`prev`), with nothing drawn in between. A rule for a hover or focus look, or for parts not on the
 * page now (a closed menu), is not judged here: the close-ups after the save look at those.
 */

type Rule = { selector: string; body: string };

/** Shorthands read through one of their longhands (computed styles give longhands). */
const LONGHANDS: Record<string, string[]> = {
  background: ['background-color', 'background-image'],
  border: ['border-top-width', 'border-top-style', 'border-top-color'],
  'border-top': ['border-top-width', 'border-top-color'],
  'border-right': ['border-right-width', 'border-right-color'],
  'border-bottom': ['border-bottom-width', 'border-bottom-color'],
  'border-left': ['border-left-width', 'border-left-color'],
  'border-color': ['border-top-color', 'border-bottom-color'],
  'border-width': ['border-top-width', 'border-bottom-width'],
  'border-style': ['border-top-style', 'border-bottom-style'],
  'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius'],
  margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  inset: ['top', 'right', 'bottom', 'left'],
  outline: ['outline-style', 'outline-color', 'outline-width'],
  font: ['font-size', 'font-family', 'font-weight'],
  gap: ['row-gap', 'column-gap'],
  overflow: ['overflow-x', 'overflow-y'],
  flex: ['flex-grow', 'flex-basis'],
};
/** Properties a still page cannot show (or that only matter while something happens). */
const SKIP = /^(--|transition|animation|will-change|cursor|pointer-events|user-select|content$|counter-|scroll-|touch-action|caret)/;
const STATE = /:(hover|focus|focus-visible|focus-within|active|visited|checked|target)\b/i;

function propsOf(body: string): string[] {
  const out = new Set<string>();
  for (const decl of body.split(';')) {
    const name = decl.split(':')[0]?.trim().toLowerCase();
    if (!name || SKIP.test(name)) continue;
    for (const p of LONGHANDS[name] ?? [name]) out.add(p);
  }
  return [...out];
}

function pseudoOf(selector: string): string | null {
  const m = selector.match(/::?(before|after|placeholder|marker)\s*$/i);
  return m ? `::${m[1].toLowerCase()}` : null;
}

const HIDES = /(?:^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden)/i;

/**
 * For the AI: parts a save hid whose place nothing took (seen 2026-12-23 on Google Docs: the side panel was hidden, the
 * room the site keeps for it stayed, and the AI said the page now reached the edge). Where the part was, the page is
 * asked what lies there now and what lay there before (each layer, not only the top one): when nothing new is there,
 * the space was kept.
 */
export function spaceKept(prev: { id: string; css: string }, added: Rule[], max = 2): string[] {
  const hidden: Element[] = [];
  for (const r of added.slice(0, 60)) {
    if (!HIDES.test(r.body)) continue;
    for (const selector of splitSelectors(r.selector)) {
      for (const el of matchesOf(selector, 5)) {
        const b = el.getBoundingClientRect();
        if (!(b.width > 0 && b.height > 0) && !hidden.includes(el)) hidden.push(el);
      }
    }
  }
  if (!hidden.length) return [];
  const points = (b: DOMRect) => [0.25, 0.5, 0.75].map((fy) => [b.left + b.width / 2, b.top + b.height * fy] as const).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
  const was = withDesignCss(prev.id, prev.css, () => hidden.map((el) => {
    const b = el.getBoundingClientRect();
    const at = b.width >= 24 && b.height >= 24 ? points(b) : [];
    return { b, at, stacks: at.map(([x, y]) => document.elementsFromPoint(x, y)) };
  }));
  if (!was) return [];
  const out: string[] = [];
  hidden.forEach((el, i) => {
    const w = was[i];
    if (!w.at.length) return;
    const took = w.at.some(([x, y], k) => document.elementsFromPoint(x, y).some((e) => !w.stacks[k].includes(e) && !el.contains(e) && !e.closest('[data-ww-part], [data-ww-frame]')));
    if (!took) out.push(`${nameOf(el)} (${Math.round(w.b.width)}x${Math.round(w.b.height)} at ${Math.round(w.b.left)},${Math.round(w.b.top)})`);
  });
  return out.length ? [`Hidden, but the space it had is still kept (nothing around it took its place, so a gap is left): ${out.slice(0, max).join('; ')}. Unless the user wants the gap, find what keeps room for it (a width, margin or padding on a parent, or a variable for its size) and give that room to what is beside it.`] : [];
}

/** For the AI: the new rules that change nothing where they apply. */
export function rulesWithoutEffect(prev: { id: string; css: string }, added: Rule[], max = 4): string[] {
  const jobs: { selector: string; els: Element[]; pseudo: string | null; props: string[] }[] = [];
  for (const r of added.slice(0, 60)) {
    for (const selector of splitSelectors(r.selector)) {
      if (STATE.test(selector)) continue;
      const props = propsOf(r.body);
      if (!props.length) continue;
      const els = matchesOf(selector, 8).filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.height > 0;
      });
      if (els.length) jobs.push({ selector, els, pseudo: pseudoOf(selector), props });
    }
  }
  if (!jobs.length) return [];
  // (transitions are held for the moment of reading: a colour that is animating to its new value would read as unchanged)
  const still = document.createElement('style');
  still.setAttribute('data-ww', '');
  still.textContent = '*,*::before,*::after{transition:none!important}';
  document.documentElement.append(still);
  try {
    const read = () => jobs.map((j) => j.els.map((el) => { const cs = getComputedStyle(el, j.pseudo); return j.props.map((p) => cs.getPropertyValue(p)).join('|'); }));
    const now = read();
    const was = withDesignCss(prev.id, prev.css, read);
    if (!was) return [];
    const idle = jobs.filter((_, i) => now[i].every((v, k) => v === was[i][k]));
    if (!idle.length) return [];
    const named = idle.slice(0, max).map((j) => `${j.selector.slice(0, 80)} (${[...new Set(j.els.map(nameOf))].slice(0, 2).join(', ')})`);
    return [`New rules that changed nothing on the page: ${named.join('; ')}${idle.length > max ? ` and ${idle.length - max} more` : ''}. Another rule wins over them (an older rule of yours with !important or a stronger selector, or the site's own), or it was so already. Find what wins (inspect), and change or remove that rule instead of adding another.`];
  } finally {
    still.remove();
  }
}
