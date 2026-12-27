import { over, parseColor, ratio } from '../shared/contrast';
import { designStyles, nameOf, OURS, withoutDesign } from './designOff';

/**
 * Controls that, pointed at, still get the site's own background under a design that changed what is behind them, with
 * no AI (2026-12-26, Google Docs: a night theme made the top bar dark and its icons light; pointed at, each icon got
 * the site's near-white circle, and the light icon on it could not be read; the same had been reported on earlier
 * themes). The site's rules for the pointed-at look are read from its stylesheets (":hover", and the classes a site
 * sets from its own script: "…-hover", ".hovered"), the background each gives is worked out on the control with and
 * without the design, and a control is named when that background is the site's own still, was a slight change on the
 * site, and is a strong one on the design's ground (light on dark, or dark on light).
 */

type Rgba = NonNullable<ReturnType<typeof parseColor>>;
type HoverRule = { base: string; classes: string[]; value: string; important: boolean; key: string; token: string };

const HOVER = /:hover(?![\w-])|\.[\w-]*hover(?:ed)?(?![\w-])/gi;
const CONTROLS = 'button, [role="button"], [role="menuitem"], [role="tab"], a[href], summary, input[type="button"], input[type="submit"]';
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

let rules: HoverRule[] | null = null;
let rulesStamp = '';
let designHover: string[] = [];

const stamp = (): string => {
  const n = document.styleSheets.length;
  let last = 0;
  try {
    last = n ? document.styleSheets[n - 1].cssRules.length : 0;
  } catch {
    /* from another server */
  }
  return `${n}:${last}:${designStyles().map((s) => s.textContent?.length ?? 0).join(',')}`;
};

/** A quick way to skip rules that cannot match an element: the id or last class of the selector's last part ('*' when it has neither). */
function keyOf(base: string): string {
  const last = base.split(/\s*[>+~]\s*|\s+/).filter(Boolean).pop() ?? '';
  const id = /#([\w-]+)/.exec(last);
  if (id) return `#${id[1]}`;
  const classes = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  return classes.length ? `.${classes[classes.length - 1]}` : '*';
}

/** The site's rules that give a background to something pointed at, and the design's own selectors for that state. */
function collect(): HoverRule[] {
  const now = stamp();
  if (rules && now === rulesStamp) return rules;
  rulesStamp = now;
  const out: HoverRule[] = [];
  const mine: string[] = [];
  const ours = new Set<Element>(designStyles());
  const visit = (list: CSSRuleList, design: boolean) => {
    for (const r of Array.from(list)) {
      if (out.length > 4000) return;
      if (r instanceof CSSStyleRule) {
        const sel = r.selectorText;
        HOVER.lastIndex = 0;
        if (!HOVER.test(sel)) continue;
        const prop = r.style.getPropertyValue('background-color') ? 'background-color' : r.style.getPropertyValue('background') ? 'background' : '';
        if (!prop) continue;
        const value = r.style.getPropertyValue(prop);
        if (/^\s*(none|initial|unset|inherit|revert)\s*$/.test(value)) continue;
        for (const part of sel.split(',')) {
          const tokens = part.match(HOVER);
          if (!tokens) continue;
          const base = part.replace(HOVER, '').replace(/\s+/g, ' ').replace(/\s*[>+~]\s*$/, '').trim();
          if (!base) continue;
          if (design) mine.push(base);
          else out.push({ base, classes: tokens.filter((t) => t[0] === '.').map((t) => t.slice(1)), value, important: r.style.getPropertyPriority(prop) === 'important', key: keyOf(base), token: tokens[tokens.length - 1] });
        }
      } else if ('cssRules' in r) {
        try {
          visit((r as CSSGroupingRule).cssRules, design);
        } catch {
          /* unreadable */
        }
      }
    }
  };
  for (const sh of Array.from(document.styleSheets)) {
    const owner = sh.ownerNode;
    if (owner instanceof Element && owner.closest('[data-ww]')) continue; // (the extension's own fixes)
    try {
      visit(sh.cssRules, owner instanceof Element && ours.has(owner));
    } catch {
      /* from another server */
    }
  }
  rules = out;
  designHover = mine;
  return out;
}

const fits = (el: Element, sel: string): boolean => {
  try {
    return el.matches(sel);
  } catch {
    return false;
  }
};

/** The colour painted behind a control: its nearest container with a colour that mostly covers (null: a picture, or none). */
function groundOf(el: Element): Rgba | null {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (/url\(/.test(cs.backgroundImage)) return null;
    const c = parseColor(cs.backgroundColor);
    if (c && c.a > 0.5) return over(c, WHITE);
  }
  return WHITE;
}

/** The background a control has while pointed at, by the site's rule: tried on it for a moment (the class set, or the rule's own value), read, and put back. */
function hoverColour(el: Element, rule: HoverRule): Rgba | null {
  if (rule.classes.length) {
    const add = rule.classes.filter((c) => !el.classList.contains(c));
    el.classList.add(...add);
    const c = parseColor(getComputedStyle(el).backgroundColor);
    el.classList.remove(...add);
    return c;
  }
  if (!(el instanceof HTMLElement)) return null;
  const had = el.getAttribute('style');
  el.style.setProperty('background', rule.value, rule.important ? 'important' : '');
  const c = parseColor(getComputedStyle(el).backgroundColor);
  if (had === null) el.removeAttribute('style');
  else el.setAttribute('style', had);
  return c;
}

export function hoverLeft(max = 5): string[] {
  if (!designStyles().length) return [];
  const all = collect();
  if (!all.length) return [];
  const byKey = new Map<string, HoverRule[]>();
  for (const r of all) byKey.set(r.key, [...(byKey.get(r.key) ?? []), r]);
  // the controls shown in the window, each with the site's last rule for its pointed-at background
  const found: { el: Element; rule: HoverRule }[] = [];
  for (const el of Array.from(document.querySelectorAll(CONTROLS)).slice(0, 1500)) {
    if (found.length >= 200) break;
    if (el.closest(OURS)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.width > 420 || r.height > 90 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const keys = [el.id ? `#${el.id}` : '', ...Array.from(el.classList).map((c) => `.${c}`), '*'].filter(Boolean);
    const mine = keys.flatMap((k) => byKey.get(k) ?? []).filter((x) => fits(el, x.base));
    if (!mine.length) continue;
    // (the design's own look for the state wins over the site's)
    if (designHover.some((sel) => fits(el, sel))) continue;
    // (the rule the site applies last: by an id before a class, else the later one)
    const rule = mine.filter((x) => x.key[0] === '#').pop() ?? mine[mine.length - 1];
    found.push({ el, rule });
  }
  if (!found.length) return [];
  // (a control the design paints itself keeps the design's colour when the state is tried on it, and is not named)
  const read = () => found.map(({ el, rule }) => ({ ground: groundOf(el), hover: hoverColour(el, rule) }));
  const site = withoutDesign(read);
  const now = read();
  const named: { name: string; token: string; line: string }[] = [];
  const css = (c: Rgba) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
  found.forEach(({ el, rule }, i) => {
    const a = site[i];
    const b = now[i];
    if (!a.ground || !b.ground || !a.hover || !b.hover || b.hover.a < 0.3) return;
    const was = over(a.hover, a.ground);
    const is = over(b.hover, b.ground);
    // the site's own colour still, a slight change there and a strong one here
    if (Math.abs(is.r - was.r) + Math.abs(is.g - was.g) + Math.abs(is.b - was.b) > 12) return;
    if (ratio(was, a.ground) > 1.6 || ratio(is, b.ground) < 3) return;
    named.push({ name: nameOf(el), token: rule.token, line: `${nameOf(el)}${rule.token} (${css(is)} on your ${css(b.ground)})` });
  });
  if (!named.length) return [];
  const once = named.filter((n, i) => named.findIndex((o) => o.name === n.name) === i);
  return [
    `Pointed at, still the site's own background: ${once.slice(0, max).map((n) => n.line).join('; ')}${once.length > max ? `; and ${once.length - max} more` : ''}. It was made for the site's own look, so what is on these (coloured for your background) cannot be read while the pointer is on them. Give the pointed-at look a tint from your palette, with the selector as written here (it is how this site marks the state).`,
  ];
}
