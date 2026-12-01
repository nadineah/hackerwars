/**
 * The fonts Edit Mode offers: Google Fonts (loaded by the edits' stylesheet when used) and a few system stacks. Each
 * Google font has the fallback family it should land on while it loads, and the weights it actually has (asking
 * Google for a weight a font lacks fails the whole request).
 */

export type FontCategory = 'serif' | 'sans-serif' | 'display' | 'handwriting' | 'monospace';

export interface GoogleFont {
  name: string;
  category: FontCategory;
  /** Only the regular weight (bold is then drawn by the browser). */
  single?: true;
}

export const FONT_CATALOGUE: readonly GoogleFont[] = [
  { name: 'Playfair Display', category: 'serif' },
  { name: 'Cormorant Garamond', category: 'serif' },
  { name: 'Lora', category: 'serif' },
  { name: 'Merriweather', category: 'serif' },
  { name: 'EB Garamond', category: 'serif' },
  { name: 'Libre Baskerville', category: 'serif' },
  { name: 'Source Serif 4', category: 'serif' },
  { name: 'Cinzel', category: 'serif' },
  { name: 'DM Serif Display', category: 'serif', single: true },
  { name: 'Inter', category: 'sans-serif' },
  { name: 'Roboto', category: 'sans-serif' },
  { name: 'Open Sans', category: 'sans-serif' },
  { name: 'Lato', category: 'sans-serif' },
  { name: 'Poppins', category: 'sans-serif' },
  { name: 'Montserrat', category: 'sans-serif' },
  { name: 'Raleway', category: 'sans-serif' },
  { name: 'Work Sans', category: 'sans-serif' },
  { name: 'Nunito', category: 'sans-serif' },
  { name: 'Quicksand', category: 'sans-serif' },
  { name: 'Josefin Sans', category: 'sans-serif' },
  { name: 'Outfit', category: 'sans-serif' },
  { name: 'Manrope', category: 'sans-serif' },
  { name: 'Rubik', category: 'sans-serif' },
  { name: 'Space Grotesk', category: 'sans-serif' },
  { name: 'DM Sans', category: 'sans-serif' },
  { name: 'Oswald', category: 'sans-serif' },
  { name: 'Fredoka', category: 'display' },
  { name: 'Comfortaa', category: 'display' },
  { name: 'Bebas Neue', category: 'display', single: true },
  { name: 'Abril Fatface', category: 'display', single: true },
  { name: 'Righteous', category: 'display', single: true },
  { name: 'Lobster', category: 'display', single: true },
  { name: 'Press Start 2P', category: 'display', single: true },
  { name: 'Special Elite', category: 'display', single: true },
  { name: 'Pacifico', category: 'handwriting', single: true },
  { name: 'Caveat', category: 'handwriting' },
  { name: 'Dancing Script', category: 'handwriting' },
  { name: 'Satisfy', category: 'handwriting', single: true },
  { name: 'Permanent Marker', category: 'handwriting', single: true },
  { name: 'Shadows Into Light', category: 'handwriting', single: true },
  { name: 'JetBrains Mono', category: 'monospace' },
  { name: 'IBM Plex Mono', category: 'monospace' },
  { name: 'Space Mono', category: 'monospace' },
  { name: 'Fira Code', category: 'monospace' },
];

export const GOOGLE_FONTS: readonly string[] = FONT_CATALOGUE.map((f) => f.name);

export const FONT_GROUPS: [FontCategory, string][] = [
  ['serif', 'Serif'],
  ['sans-serif', 'Sans serif'],
  ['display', 'Display'],
  ['handwriting', 'Handwriting'],
  ['monospace', 'Monospace'],
];

/** System stacks, as [css value, name]. */
export const SYSTEM_FONTS: [string, string][] = [
  ['system-ui, sans-serif', 'System sans'],
  ['Georgia, serif', 'Georgia'],
  ['ui-monospace, monospace', 'Monospace'],
];

const FALLBACK: Record<FontCategory, string> = { serif: 'serif', 'sans-serif': 'sans-serif', display: 'sans-serif', handwriting: 'cursive', monospace: 'monospace' };

/** The font-family value for a Google font: the font, then its kind of fallback. */
export function fontStack(name: string): string {
  const f = FONT_CATALOGUE.find((x) => x.name === name);
  return `'${name}', ${FALLBACK[f?.category ?? 'serif']}`;
}

/** The Google Fonts stylesheet for one font (only the weights it has). */
export function fontImportUrl(name: string): string {
  const f = FONT_CATALOGUE.find((x) => x.name === name);
  return `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}${f?.single ? '' : ':wght@400;700'}&display=swap`;
}

/** The offered font a font-family value uses (its value as offered), or '' (the theme's, or one not offered). */
export function matchFont(value: string): string {
  // longest first, so "DM Serif Display" is not taken for a shorter name inside it
  const f = [...GOOGLE_FONTS].sort((a, b) => b.length - a.length).find((g) => value.includes(g));
  if (f) return fontStack(f);
  return SYSTEM_FONTS.find(([css]) => value.startsWith(css.split(',')[0]))?.[0] ?? '';
}

/** The name to show for a font-family value. */
export function fontName(value: string): string {
  const m = matchFont(value);
  if (!m) return value.split(',')[0].replace(/['"]/g, '').trim() || 'Default';
  return SYSTEM_FONTS.find(([css]) => css === m)?.[1] ?? m.split(',')[0].replace(/'/g, '');
}
