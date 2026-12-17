/**
 * Web fonts in a shared theme. In the extension, a design may load Google Fonts for its maker. A theme shared on the
 * website is applied by other people, and must not make their browsers fetch anything from elsewhere: the font is left
 * out, and the text falls back to a close match among fonts that are already on people's computers (nothing is
 * downloaded or shipped for it). The maker is told the text may look a little different.
 *
 * Only Google Fonts are swapped like this; any other import is left alone, for the CSS check to refuse.
 */

import { LIMITS } from './format';

const GOOGLE = /fonts\.(googleapis|gstatic)\.com/i; // (a quick look only: addresses are checked properly below)

/** Fonts already on most computers, by the kind of letter a web font has (the generic family last, always). */
const STACKS = {
  serif: 'Georgia, "Times New Roman", serif',
  didone: 'Didot, "Bodoni MT", Georgia, serif',
  sans: '"Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif',
  geometric: '"Century Gothic", "Avenir Next", Futura, "Segoe UI", sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Segoe UI", sans-serif',
  condensed: 'Impact, "Arial Narrow Bold", "Arial Narrow", sans-serif',
  heavy: '"Arial Black", "Segoe UI Black", Impact, sans-serif',
  script: '"Segoe Script", "Brush Script MT", "Apple Chancery", cursive',
  hand: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
  mono: 'ui-monospace, Consolas, "Cascadia Mono", Menlo, "Courier New", monospace',
  typewriter: '"Courier New", Courier, ui-monospace, monospace',
} as const;
type Kind = keyof typeof STACKS;

/** Popular Google Fonts and their nearest kind (lower case names). Others: a guess from the name, else plain sans. */
const CLOSE: Record<string, Kind> = {
  'playfair display': 'didone', 'dm serif display': 'didone', 'abril fatface': 'didone', 'bodoni moda': 'didone',
  'cormorant garamond': 'serif', 'cormorant': 'serif', 'lora': 'serif', 'merriweather': 'serif', 'eb garamond': 'serif',
  'libre baskerville': 'serif', 'source serif 4': 'serif', 'source serif pro': 'serif', 'cinzel': 'serif', 'crimson text': 'serif',
  'pt serif': 'serif', 'noto serif': 'serif', 'roboto slab': 'serif', 'bitter': 'serif', 'zilla slab': 'serif', 'arvo': 'serif',
  'inter': 'sans', 'roboto': 'sans', 'open sans': 'sans', 'lato': 'sans', 'work sans': 'sans', 'rubik': 'sans', 'noto sans': 'sans',
  'source sans 3': 'sans', 'source sans pro': 'sans', 'pt sans': 'sans', 'ibm plex sans': 'sans', 'karla': 'sans', 'mulish': 'sans',
  'poppins': 'geometric', 'montserrat': 'geometric', 'raleway': 'geometric', 'josefin sans': 'geometric', 'outfit': 'geometric',
  'manrope': 'geometric', 'dm sans': 'geometric', 'space grotesk': 'geometric', 'urbanist': 'geometric', 'lexend': 'geometric', 'jost': 'geometric',
  'fredoka': 'rounded', 'fredoka one': 'rounded', 'nunito': 'rounded', 'comfortaa': 'rounded', 'quicksand': 'rounded', 'varela round': 'rounded',
  'baloo 2': 'rounded', 'm plus rounded 1c': 'rounded', 'nunito sans': 'rounded', 'chewy': 'rounded', 'bubblegum sans': 'rounded',
  'oswald': 'condensed', 'bebas neue': 'condensed', 'anton': 'condensed', 'barlow condensed': 'condensed', 'fjalla one': 'condensed',
  'righteous': 'heavy', 'lobster': 'script', 'archivo black': 'heavy', 'bungee': 'heavy', 'titan one': 'heavy', 'luckiest guy': 'heavy',
  'pacifico': 'script', 'dancing script': 'script', 'satisfy': 'script', 'great vibes': 'script', 'sacramento': 'script', 'parisienne': 'script',
  'caveat': 'hand', 'permanent marker': 'hand', 'shadows into light': 'hand', 'indie flower': 'hand', 'patrick hand': 'hand',
  'gloria hallelujah': 'hand', 'amatic sc': 'hand', 'kalam': 'hand', 'architects daughter': 'hand',
  'jetbrains mono': 'mono', 'ibm plex mono': 'mono', 'space mono': 'mono', 'fira code': 'mono', 'roboto mono': 'mono', 'source code pro': 'mono',
  'special elite': 'typewriter', 'press start 2p': 'typewriter', 'courier prime': 'typewriter', 'vt323': 'typewriter',
};
const guess = (name: string): Kind =>
  CLOSE[name] ??
  (/mono|code/.test(name) ? 'mono' : /script|hand|brush/.test(name) ? 'hand' : /round/.test(name) ? 'rounded' : /serif|slab|garamond|baskerville/.test(name) && !/sans/.test(name) ? 'serif' : 'sans');

export interface WebFontSwap {
  css: string;
  /** The fonts that were left out, as written, with the fonts used instead (when one was needed). */
  swapped: { font: string; instead: string | null }[];
}

const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2').trim();

/** The families a Google Fonts address asks for (css2: family=A+B:wght@…&family=…; the old api: family=A|B:400). */
function familiesIn(url: string): string[] {
  const out: string[] = [];
  for (const m of url.matchAll(/[?&]family=([^&]*)/gi)) {
    let v = m[1];
    try {
      v = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      v = v.replace(/\+/g, ' ');
    }
    for (const part of v.split('|')) {
      const name = part.split(':')[0].trim();
      if (name) out.push(name);
    }
  }
  return out;
}

/** Font families every browser has: a list that reaches one of these always lands on a font. */
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong']);
const GOOGLE_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const isGoogle = (url: string): boolean => {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' && GOOGLE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
};
/** Strings and comments blanked out, the same length, so what is found in this copy is never inside one. */
const masked = (css: string) =>
  css.replace(/\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"|'(?:[^'\\\n]|\\[\s\S])*'/g, (m) => (m[0] === '/' ? ' '.repeat(m.length) : m[0] + 'x'.repeat(m.length - 2) + m[m.length - 1]));
type Edit = { at: number; end: number; text: string };
/** Changes made at places found in the blanked copy, applied to the CSS itself (from the end, so places stay right). */
const apply = (css: string, edits: Edit[]) => [...edits].sort((a, b) => b.at - a.at).reduce((out, e) => out.slice(0, e.at) + e.text + out.slice(e.end), css);
/** The addresses in url(…), found in the blanked copy (never inside a string such as local("…")), read from the CSS itself. */
const urlsIn = (text: string, blank = masked(text)) =>
  [...blank.matchAll(/url\(\s*(?:"x*"|'x*'|[^"')]*)\s*\)/gi)].map((m) => /url\(\s*(["']?)([^"')]*)\1\s*\)/i.exec(text.slice(m.index!, m.index! + m[0].length))?.[2] ?? '');

/**
 * Leaves out Google Fonts: their @import and @font-face rules go, and every font list naming one of them gets a close
 * match, unless it already reaches a generic family (serif, sans-serif…) that every browser has. A name left in the
 * list is harmless: someone who happens to have that font installed still sees it. Only addresses on Google's own
 * font hosts are taken out; anything else is left for the CSS check to refuse. Strings and comments are never changed.
 */
export function swapWebFonts(input: string): WebFontSwap {
  // (nothing to do, or more than a theme may hold: the CSS check refuses that anyway, and this is not worth running)
  if (typeof input !== 'string' || !GOOGLE.test(input) || input.length > 2 * LIMITS.cssBytes) return { css: input, swapped: [] };
  const gone = new Map<string, string>(); // lower case: as written
  const keep = (name: string) => name && !gone.has(name.toLowerCase()) && gone.set(name.toLowerCase(), name);

  // @import url(…) / @import "…" (a Google address may hold ";" inside, as in wght@400;700), and @font-face from Google
  const blank = masked(input);
  const out: Edit[] = [];
  for (const m of blank.matchAll(/@import\s+(?:url\([^)]*\)|"x*"|'x*')[^;{}]*;?/gi)) {
    const statement = input.slice(m.index!, m.index! + m[0].length);
    const url = urlsIn(statement)[0] ?? /^@import\s+(["'])(.*?)\1/i.exec(statement)?.[2] ?? '';
    if (!isGoogle(url)) continue;
    familiesIn(url).forEach(keep);
    out.push({ at: m.index!, end: m.index! + m[0].length, text: '' });
  }
  for (const m of blank.matchAll(/@font-face\s*\{[^{}]*\}/gi)) {
    const block = input.slice(m.index!, m.index! + m[0].length);
    const sources = urlsIn(block);
    // (only one that loads from Google alone: a mixed one is left for the check to refuse)
    if (!sources.length || !sources.every(isGoogle)) continue;
    const fam = /font-family\s*:\s*([^;}]*)/i.exec(block)?.[1];
    if (fam) keep(unquote(fam.replace(/!important/i, '')));
    out.push({ at: m.index!, end: m.index! + m[0].length, text: '' });
  }
  let css = apply(input, out);
  if (!gone.size) return { css, swapped: [] };

  const names = [...gone.keys()];
  const named = (entry: string) => names.find((n) => entry === n || entry.endsWith(' ' + n));
  const used = new Map<string, string | null>(); // as written: what was put in (null: the list already reached a generic family)
  const fixes: Edit[] = [];
  // font-family, the font shorthand, and custom properties holding fonts (--title-font: "Fredoka"), outside strings and comments
  for (const m of masked(css).matchAll(/(^|[;{\s])((?:--[\w-]*font[\w-]*)|font-family|font)(\s*:\s*)([^;{}]*)/gi)) {
    const at = m.index! + m[1].length + m[2].length + m[3].length;
    const value = css.slice(at, at + m[4].length);
    const important = /!\s*important\s*$/i.exec(value);
    const parts = (important ? value.slice(0, important.index) : value).split(',');
    // (quotes left out to compare; in the font shorthand the first part also holds the size: 600 16px/1.2 "Fredoka")
    const bare = parts.map((p) => p.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '').trim()); // (comments left out)
    const plain = bare.map((p) => p.replace(/["']/g, '').trim().toLowerCase());
    const i = plain.findIndex((e) => !!named(e));
    if (i < 0) continue;
    const written = gone.get(named(plain[i])!)!;
    const rest = plain.slice(i + 1);
    // ("serif" in quotes is a font called serif, not the generic family)
    if (bare.slice(i + 1).some((p) => GENERIC.has(p.toLowerCase()))) {
      if (!used.has(written)) used.set(written, null);
      continue;
    }
    const stack = STACKS[guess(written.toLowerCase())];
    // only swapped fonts after it: they go too, and the close match follows; others stay, with the close match last
    const next = rest.every((p) => !p || gone.has(p)) ? [...parts.slice(0, i + 1), ' ' + stack] : [...parts, ' ' + stack];
    used.set(written, stack);
    fixes.push({ at, end: at + value.length, text: next.join(',') + (important ? ' !important' : '') });
  }
  css = apply(css, fixes);
  // (a font that was loaded but never named is simply gone: nothing to say about it)
  return { css: css.trim(), swapped: [...used].map(([font, instead]) => ({ font, instead })) };
}

/** What a maker is told when fonts were swapped (the design check shows it). */
export function webFontNote(swapped: WebFontSwap['swapped']): string {
  const names = swapped.map((s) => s.font);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Shared themes cannot load fonts from Google Fonts, so ${list} ${names.length === 1 ? 'is' : 'are'} shown with a similar font already on people’s computers. The text may look a little different from your design in the extension.`;
}
