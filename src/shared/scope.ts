import { pathInScope } from '../../theme-core/src/scope';
import type { Design, DesignScope } from './types';

/** The name a new theme gets until it has one of its own: "My theme", then "My theme 2", ... (the first one free). */
export function nextHandName(taken: string[]): string {
  const names = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!names.has('my theme')) return 'My theme';
  for (let i = 2; ; i++) if (!names.has(`my theme ${i}`)) return `My theme ${i}`;
}

/** A copy's name: the same name with the next free number ("Bamboo" -> "Bamboo 2", "Bamboo 2" -> "Bamboo 3"). */
export function copyName(name: string, taken: string[]): string {
  const names = new Set(taken.map((n) => n.trim().toLowerCase()));
  const base = name.trim().replace(/ \d+$/, '') || 'Theme';
  for (let i = 2; ; i++) {
    // names are at most 60 characters: the name is shortened, never the number
    const name = `${base.slice(0, 60 - ` ${i}`.length).trimEnd()} ${i}`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

/** A name given automatically ("My theme 2", or "My design" / "My edits" from before), not chosen by anyone. */
export const isAutoName = (name: string): boolean => /^my (theme|design|edits)( \d+)?$/i.test(name.trim());

/** "/watch/" and "/watch" are the same page; the query string and hash are ignored. */
export const normalizePath = (p: string): string => p.replace(/\/+$/, '') || '/';

/**
 * The kind of page an address is, for "has this chat worked on a page like this one?": its path with the parts that
 * name one item taken out. A part that holds a digit or is long is an id (a document, a video, an issue number); in a
 * path of two parts or more the last one names the item (an article, a profile). So every Wikipedia article is
 * "/wiki/(item)", every Google Doc "/document/d/(id)/(item)", and YouTube's "/watch" and "/results" stay themselves
 * (the item is written as a star in what this gives back).
 * A rule of thumb: where it is wrong it tells two like pages apart, and the offer is merely shown once more.
 */
export const pageKind = (path: string): string => {
  const parts = normalizePath(path).split('/').filter(Boolean);
  return `/${parts.map((p, i) => (/\d/.test(p) || p.length >= 20 || (parts.length > 1 && i === parts.length - 1) ? '*' : p.toLowerCase())).join('/')}`;
};

/** Designs saved before scopes existed are site-wide (so is any other stored scope, such as an old all-sites one). */
export const scopeOf = (d: Pick<Design, 'scope'>): DesignScope => (d.scope === 'page' ? 'page' : 'site');

/**
 * A "slot" is a place a design can live. At most one design is enabled per slot: one site-wide design per site,
 * plus one per page. Designs in different slots can be on together.
 */
export const slotOf = (d: Pick<Design, 'scope' | 'path'>): string => {
  return scopeOf(d) === 'page' ? `page:${normalizePath(d.path ?? '/')}` : 'site';
};

/** Stacking order: the site, then the page on top. */
export const layerOf = (d: Pick<Design, 'scope'>): number => (scopeOf(d) === 'page' ? 2 : 1);

/** Does the design's SCOPE cover this path? (The host is checked by `appliesOn`.) */
export const appliesTo = (d: Pick<Design, 'scope' | 'path' | 'community'>, path: string): boolean =>
  // Community themes declare their own pages (and never cover sign-in, security or payment pages).
  d.community ? pathInScope(path, d.community.pathScope) : scopeOf(d) !== 'page' || normalizePath(d.path ?? '/') === normalizePath(path);

/** Should this design be applied on `host` + `path`? */
export const appliesOn = (d: Pick<Design, 'scope' | 'path' | 'host' | 'community'>, host: string, path: string): boolean =>
  d.host === host && appliesTo(d, path);

export const scopeLabel = (d: Pick<Design, 'scope' | 'path'>): string => (scopeOf(d) === 'page' ? `Page · ${normalizePath(d.path ?? '/')}` : 'Whole site');
