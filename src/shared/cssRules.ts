/**
 * A design's rules, read plainly (selector and declarations), to tell what a save added: no full parser, the rules
 * inside @media and the like are read as rules of their own. For the page's checks and the follow-up guard.
 */
export type Rule = { selector: string; body: string };

export function rulesOf(css: string): Rule[] {
  const out: Rule[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    if (!selector || selector.startsWith('@') || /^(from|to|\d+%)/.test(selector)) continue;
    out.push({ selector, body: m[2].trim() });
  }
  return out;
}

const tight = (s: string) => s.replace(/\s+/g, ' ').replace(/\s*([:;{},>+~()])\s*/g, '$1').trim();
const declsOf = (body: string) => body.split(';').map(tight).filter(Boolean);

/**
 * The rules in `after` that are not in `before` (new, or changed), however they are spaced. A rule that only lost
 * declarations (an edit took its place for some: dropRules.ts supersede) is not new.
 */
export function newRules(before: string, after: string): Rule[] {
  const had = new Map<string, Set<string>[]>();
  for (const r of rulesOf(before)) {
    const k = tight(r.selector);
    had.set(k, [...(had.get(k) ?? []), new Set(declsOf(r.body))]);
  }
  return rulesOf(after).filter((r) => {
    const decls = declsOf(r.body);
    return !(had.get(tight(r.selector)) ?? []).some((old) => decls.every((d) => old.has(d)));
  });
}

/** The selectors of those rules, one by one (a list of selectors split at its commas). */
export function selectorsOf(rules: Rule[]): string[] {
  return [...new Set(rules.flatMap((r) => splitSelectors(r.selector)))];
}

/** A selector list split at its top-level commas (not those inside :is(), :not() or attribute values). */
export function splitSelectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const ch of list) {
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Whether a rule sets a colour (text, background, an icon's fill, a border's). */
export const setsColour = (body: string): boolean => /(?:^|;)\s*(color|background(?:-color)?|fill|stroke|border(?:-(?:top|right|bottom|left))?(?:-color)?)\s*:/i.test(body);

/** Declarations that change where a container's positioned parts are placed, what they stack over, or what is clipped. */
const STRUCTURAL = /(?:^|;)\s*(position|z-index|overflow(?:-x|-y)?|transform|filter|contain|will-change|isolation|perspective)\s*:\s*([^;!]+)/gi;
const HARMLESS = /^(static|visible|none|auto|normal|initial|unset|revert)$/i;

/** The structural properties a rule sets (those that change nothing, like position: static, left out). */
export function structuralProps(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(STRUCTURAL)) if (!HARMLESS.test(m[2].trim())) out.push(m[1].toLowerCase());
  return [...new Set(out)];
}
