/**
 * The site's own colour variables (docs/engine/LAYOUT.md has the why): many sites define their colours once
 * ("--yt-spec-base-background", "--bgColor-default") and every part refers to them. Setting such a variable on the
 * page recolours everything that uses it, also parts a style on a group does not reach (an app shell that paints over
 * the page's background, a link that keeps a colour of its own), and its name is written by the site's developers, so
 * it is sturdier than a machine-made class.
 *
 * A large site has thousands of variables, dozens of them the same white. Which ones matter cannot be told from their
 * names: this reads the page's own stylesheets for the rules that give its main parts their background and text
 * colour through a variable, and checks each against what the part really shows now. Nothing on the page is changed
 * to find out.
 */
import { parseColor, toHex } from '../shared/contrast';

export interface Token {
  name: string;
  /** Its colour now, as #rrggbb. */
  value: string;
  /** What it colours on the parts in `on` (absent: listed for its name and colour only). */
  use?: 'background' | 'text';
  /** Selectors of the listed groups it colours (the page side; the designer sees their g-numbers). */
  on?: string[];
  /** Its name looks machine-made ("--t3e41d7b17b187f69"): it works now and may be renamed when the site is next built. */
  fragile?: boolean;
}

interface VarRule {
  selector: string;
  background: string[];
  text: string[];
}

const VAR = /var\(\s*(--[A-Za-z0-9_-]{1,60})/g;
const namesIn = (value: string): string[] => [...value.matchAll(VAR)].map((m) => m[1]);

let pen: CanvasRenderingContext2D | null | undefined;
/**
 * A colour written any way a stylesheet can ("#fafafa", "hsl(…)", "white") as #rrggbb, or null when it is not a
 * colour. Asked of a canvas that is never put on the page.
 */
export function colourOf(raw: string): { hex: string; a: number } | null {
  const text = raw.trim();
  if (!text || text.length > 60) return null;
  const direct = parseColor(text);
  if (direct) return { hex: toHex(direct).toLowerCase(), a: direct.a };
  if (pen === undefined) {
    try {
      pen = document.createElement('canvas').getContext('2d');
    } catch {
      pen = null;
    }
  }
  if (!pen || !/^[#a-z0-9(),.%/\s-]+$/i.test(text)) return null;
  pen.fillStyle = '#010203';
  pen.fillStyle = text;
  const got = String(pen.fillStyle);
  if (got === '#010203' && text.replace(/\s/g, '').toLowerCase() !== '#010203') return null;
  if (/^#[0-9a-f]{6}$/i.test(got)) return { hex: got.toLowerCase(), a: 1 };
  const c = parseColor(got);
  return c ? { hex: toHex(c).toLowerCase(), a: c.a } : null;
}

/** The rules of the page's own stylesheets that colour something through a variable. Read once per page. */
let rulesCache: { doc: Document; rules: VarRule[] } | null = null;
function varRules(): VarRule[] {
  if (rulesCache?.doc === document) return rulesCache.rules;
  const rules: VarRule[] = [];
  let scanned = 0;
  const take = (list: CSSRuleList, depth: number): void => {
    for (let i = 0; i < list.length && scanned < 80_000 && rules.length < 6000; i++) {
      const r = list[i] as CSSStyleRule & { cssRules?: CSSRuleList; conditionText?: string; media?: MediaList };
      scanned++;
      if (r.style && typeof r.selectorText === 'string') {
        // (a shorthand that holds a variable is kept whole by the browser: its longhands read empty)
        const bg = `${r.style.getPropertyValue('background-color')} ${r.style.getPropertyValue('background')}`;
        const fg = r.style.getPropertyValue('color');
        const background = bg.includes('var(') ? namesIn(bg) : [];
        const text = fg.includes('var(') ? namesIn(fg) : [];
        if ((background.length || text.length) && r.selectorText.length <= 400) rules.push({ selector: r.selectorText, background, text });
      }
      if (r.cssRules && depth < 4) {
        // rules inside a condition count only while the condition holds
        const media = r.media?.mediaText;
        if (media && !matchMedia(media).matches) continue;
        take(r.cssRules, depth + 1);
      }
    }
  };
  for (const sheet of [...document.styleSheets].slice(0, 120)) {
    // (the design's own stylesheets are not the site's)
    const owner = sheet.ownerNode as Element | null;
    if (owner?.id?.startsWith('ww-') || owner?.hasAttribute?.('data-ww')) continue;
    try {
      take(sheet.cssRules, 0);
    } catch {
      /* a stylesheet from another site cannot be read: its variables are found by name only */
    }
  }
  rulesCache = { doc: document, rules };
  return rules;
}

/**
 * The variables that give this element its background or text colour now: named by a rule that matches it, and
 * holding the very colour it shows (so a rule that lost to a stronger one is not counted).
 */
export function tokensUsedBy(el: Element, use: 'background' | 'text'): { name: string; value: string }[] {
  const cs = getComputedStyle(el);
  const shown = parseColor(use === 'background' ? cs.backgroundColor : cs.color);
  if (!shown || shown.a < 0.5) return [];
  const want = toHex(shown).toLowerCase();
  const out = new Map<string, string>();
  for (const r of varRules()) {
    const names = use === 'background' ? r.background : r.text;
    if (!names.length) continue;
    let fits = false;
    try {
      fits = el.matches(r.selector);
    } catch {
      fits = false;
    }
    if (!fits) continue;
    for (const name of names) {
      if (out.has(name) || name.startsWith('--ww-')) continue;
      const c = colourOf(cs.getPropertyValue(name));
      if (c && c.hex === want) out.set(name, c.hex);
    }
    if (out.size >= 4) break;
  }
  return [...out].map(([name, value]) => ({ name, value }));
}

/** Does a rule of the site's own stylesheets (one that can be read) still colour something through this variable? */
export const siteUsesVar = (name: string): boolean => varRules().some((r) => r.background.includes(name) || r.text.includes(name));

/** For tests: read the page's stylesheets afresh. */
export const forgetVarRules = (): void => {
  rulesCache = null;
};

/** A variable name that is a hash, not a word. */
export const machineMade = (name: string): boolean => /[0-9a-f]{8,}/i.test(name) || /^--[a-z]?\d[\w-]*$/i.test(name);

const ROLE_WORD = /(?:^|-)(?:bg|background|surface|base|canvas|text|fg|foreground|primary|secondary|accent|brand|border|link|heading|title|muted|card|header|nav)(?:-|[A-Z]|$)/i;

/**
 * The colour variables worth telling the designer about: first the ones the page's main parts really use (with the
 * parts), then, to fill the list, variables that hold one of the page's main colours and whose name says what they
 * are for. `parts`: the first element of each listed group that matters, with its selector.
 */
export function colourTokens(palette: string[], parts: { el: Element; selector: string }[], max = 24): Token[] {
  const out: Token[] = [];
  const at = new Map<string, Token>();
  for (const use of ['background', 'text'] as const) {
    for (const p of parts.slice(0, 16)) {
      for (const t of tokensUsedBy(p.el, use)) {
        const key = `${use}|${t.name}`;
        const have = at.get(key);
        if (have) {
          if (have.on!.length < 4 && !have.on!.includes(p.selector)) have.on!.push(p.selector);
          continue;
        }
        if (out.length >= max) continue;
        const token: Token = { name: t.name, value: t.value, use, on: [p.selector], ...(machineMade(t.name) ? { fragile: true } : {}) };
        at.set(key, token);
        out.push(token);
      }
    }
  }
  if (out.length >= max) return out;
  // the rest by name: what the browser lists for the page's body (its own variables and those it inherits)
  const cs = getComputedStyle(document.body);
  const names = new Set<string>();
  const typed = (document.body as unknown as { computedStyleMap?: () => Iterable<[string, unknown]> }).computedStyleMap;
  if (typeof typed === 'function') {
    try {
      for (const [n] of typed.call(document.body)) if (n.startsWith('--') && names.size < 6000) names.add(n);
    } catch {
      /* the other way follows */
    }
  }
  for (let i = 0; i < cs.length && names.size < 6000; i++) if (cs[i].startsWith('--')) names.add(cs[i]);
  const main = new Map(palette.map((c, i) => [c.toLowerCase(), i]));
  const known = new Set(out.map((t) => t.name));
  const found: { name: string; value: string; rank: number }[] = [];
  for (const name of names) {
    if (known.has(name) || name.startsWith('--ww-') || name.length > 60 || !/^--[A-Za-z0-9_-]+$/.test(name)) continue;
    const raw = cs.getPropertyValue(name).trim();
    if (!raw || raw.length > 40 || /var\(|url\(|gradient/.test(raw)) continue;
    const c = colourOf(raw);
    if (!c || c.a < 0.5) continue;
    const place = main.get(c.hex);
    // only a main colour of the page held by a variable whose name says what it is for
    if (place === undefined || !ROLE_WORD.test(name)) continue;
    found.push({ name, value: c.hex, rank: place * 4 + name.length / 100 });
  }
  found.sort((a, b) => a.rank - b.rank);
  // (several names for one colour: two of each, so one colour does not fill the list)
  const per = new Map<string, number>();
  for (const f of found) {
    const n = per.get(f.value) ?? 0;
    if (n >= 2 || out.length >= max) continue;
    per.set(f.value, n + 1);
    out.push({ name: f.name, value: f.value });
  }
  return out;
}
