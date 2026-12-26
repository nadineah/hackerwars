import type { Appearance, PathScope } from '../../../theme-core/src';

/** Plain values shared by the server pages and the client form (kept out of the 'use client' file so both can import it). */
export interface ThemeFormValues {
  title: string;
  hostname: string;
  scopeMode: 'all' | 'prefix' | 'exact';
  scopePaths: string;
  description: string;
  tags: string;
  appearance: Appearance;
  compatNotes: string;
  changeNotes: string;
  css: string;
  /** Its JavaScript as the form carries it: the JSON of `{ code, about, siteCode? }`, or empty for none. */
  script: string;
}

export const EMPTY_VALUES: ThemeFormValues = { title: '', hostname: '', scopeMode: 'all', scopePaths: '', description: '', tags: '', appearance: 'light', compatNotes: '', changeNotes: '', css: '', script: '' };

export const scopeToForm = (s: PathScope): Pick<ThemeFormValues, 'scopeMode' | 'scopePaths'> => (s.mode === 'all' ? { scopeMode: 'all', scopePaths: '' } : { scopeMode: s.mode, scopePaths: s.paths.join('\n') });
