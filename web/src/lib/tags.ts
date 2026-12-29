// Tags people can pick with one click when they share a theme, and the kinds Explore groups themes by.
// A kind is just a tag (so themes shared before this list existed, and the curated ones, already carry it).

/** What a theme is for, beyond its looks: Explore's "Any kind" filter. */
export const KINDS = [
  { tag: 'accessibility', label: 'Accessibility', hint: 'Easier to see or read: contrast, larger text, calmer colours, colour-blind friendly.' },
  { tag: 'productivity', label: 'Productivity', hint: 'Fewer distractions, so you can focus on what you came for.' },
] as const;

export const kindOf = (value: string | undefined) => KINDS.find((k) => k.tag === value);

/** How strongly a Studio theme restyles: tags its themes carry, but not something to suggest browsing by (Explore's chips). */
export const INTENSITY_TAGS: readonly string[] = ['subtle', 'themed', 'bold', 'ultra'];

/** Ready-made tags, grouped for the share form. All are valid tags as they are (lowercase, under 24 characters). */
export const SUGGESTED_TAGS: { group: string; tags: string[] }[] = [
  { group: 'Style', tags: ['cozy', 'cute', 'minimal', 'pastel', 'bold', 'calm', 'watercolour', 'kawaii', 'cottagecore', 'y2k', 'retro', 'dark-mode'] },
  { group: 'Colour', tags: ['pink', 'purple', 'blue', 'green', 'beige', 'black', 'rainbow', 'colours-only'] },
  { group: 'Season', tags: ['spring', 'summer', 'autumn', 'winter', 'holiday', 'christmas', 'halloween', 'valentines'] },
  { group: 'Accessibility', tags: ['high-contrast', 'large-text', 'dyslexia', 'colour-blind', 'low-vision', 'eye-comfort'] },
  { group: 'Productivity', tags: ['focus', 'distraction-free', 'reading', 'no-shorts'] },
];

/** The tags in a comma-separated field, as typed (trimmed, lowercase), for showing which are picked. */
export const tagsIn = (field: string): string[] => field.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);

/** The field with `tag` added, or removed if it is already there. Keeps whatever else was typed. */
export function toggleTag(field: string, tag: string): string {
  const have = tagsIn(field);
  return (have.includes(tag) ? have.filter((t) => t !== tag) : [...have, tag]).join(', ');
}
