import { withDesignCss } from './apply';
import { designStyles, matchesOf, nameOf } from './designOff';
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
  // (the version before is read with the page's values settled: withDesignCss lets the transitions it starts land at once)
  const read = () => jobs.map((j) => j.els.map((el) => { const cs = getComputedStyle(el, j.pseudo); return j.props.map((p) => cs.getPropertyValue(p)).join('|'); }));
  const now = read();
  const was = withDesignCss(prev.id, prev.css, read);
  if (!was) return [];
  const idle = jobs.filter((_, i) => now[i].every((v, k) => v === was[i][k]));
  if (!idle.length) return [];
  const named = idle.slice(0, max).map((j) => `${j.selector.slice(0, 80)} (${[...new Set(j.els.map(nameOf))].slice(0, 2).join(', ')})`);
  return [`New rules that changed nothing on the page: ${named.join('; ')}${idle.length > max ? ` and ${idle.length - max} more` : ''}. Another rule wins over them (an older rule of yours with !important or a stronger selector, or the site's own), or it was so already. Find what wins (inspect), and change or remove that rule instead of adding another.`];
}

const kebab = (p: string): string => (p === 'cssFloat' ? 'float' : p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`));

/**
 * Animations of the design's that show nothing, because a rule of the design holds what they animate with !important
 * (an important declaration wins over any animation), with no AI. Seen 2026-12-26: a script's fireflies were given
 * "transform: … !important; opacity: … !important" and an animation of the same two; for three turns they did not
 * move, and each time the script was rewritten to hear the keys better. Each running or paused animation of the
 * design's is stepped through its cycle for a moment (nothing is drawn in between) and what it gives is read; one that
 * changes nothing is named when a rule of the design sets what it animates with !important.
 */
export function animationsHeld(max = 3): string[] {
  const sheets = designStyles();
  if (!sheets.length || typeof document.getAnimations !== 'function' || typeof CSSAnimation === 'undefined') return [];
  const names = new Set<string>();
  const important: { selector: string; props: Set<string> }[] = [];
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      if (r instanceof CSSKeyframesRule) names.add(r.name);
      else if (r instanceof CSSStyleRule) {
        const props = new Set<string>();
        for (let i = 0; i < r.style.length; i++) if (r.style.getPropertyPriority(r.style[i]) === 'important') props.add(r.style[i]);
        if (props.size) important.push({ selector: r.selectorText, props });
      } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const s of sheets) {
    try {
      if (s.sheet) walk(s.sheet.cssRules);
    } catch {
      /* a sheet that cannot be read holds nothing here */
    }
  }
  if (!names.size) return [];
  const found = new Map<string, string>();
  for (const a of document.getAnimations().slice(0, 400)) {
    if (!(a instanceof CSSAnimation) || !names.has(a.animationName)) continue;
    const effect = a.effect instanceof KeyframeEffect ? a.effect : null;
    const el = effect?.target;
    if (!effect || !(el instanceof Element) || effect.pseudoElement || a.currentTime === null) continue;
    const key = `${a.animationName}|${nameOf(el)}`;
    if (found.has(key)) continue;
    const props = [...new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p)).map(kebab);
    const timing = effect.getComputedTiming();
    const cycle = Number(timing.duration) || 0;
    if (!props.length || !cycle) continue;
    const cs = getComputedStyle(el);
    const seen = new Set<string>();
    const was = a.currentTime;
    try {
      for (const at of [0.05, 0.3, 0.55, 0.8]) {
        a.currentTime = (Number(timing.delay) || 0) + cycle * at;
        seen.add(props.map((p) => cs.getPropertyValue(p)).join('|'));
      }
    } finally {
      a.currentTime = was;
    }
    if (seen.size > 1) continue;
    const holder = important.find((r) => {
      try {
        return el.matches(r.selector) && props.some((p) => r.props.has(p));
      } catch {
        return false;
      }
    });
    if (holder) found.set(key, `${a.animationName} on ${nameOf(el)} (its ${props.filter((p) => holder.props.has(p)).join(', ')} held by your rule "${holder.selector.replace(/:where\(:not\(\[data-ww[^)]*\)\)/g, '').slice(0, 80)}")`);
  }
  if (!found.size) return [];
  const all = [...found.values()];
  return [`An animation of yours shows nothing: ${all.slice(0, max).join('; ')}${all.length > max ? `; and ${all.length - max} more` : ''}. A declaration with !important wins over any animation of the same property: take !important off that property in the rule named, or take the property out of it.`];
}
