'use client';

import { useRef } from 'react';

interface Props {
  q: string;
  site: string;
  look: string;
  sort: string;
  tag?: string;
  sites: { hostname: string; name: string }[];
}

/** Searching the gallery. Picking something applies it at once. */
export default function Filters({ q, site, look, sort, tag, sites }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const pick = (name: string, label: string, value: string, options: [string, string][]) => (
    <select name={name} aria-label={label} defaultValue={value} data-on={value && value !== 'recent' ? '' : undefined} onChange={() => form.current?.requestSubmit()}>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
  return (
    <form ref={form} className="filters" action="/explore" method="get" role="search" aria-label="Find themes" key={[q, site, look, sort, tag].join('|')}>
      <div className="filters-search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input type="search" name="q" defaultValue={q} placeholder="Search themes, websites or makers" aria-label="Search" maxLength={80} enterKeyHint="search" />
      </div>
      <div className="filters-picks">
        {pick('site', 'Website', site, [['', 'All websites'], ...sites.map((s): [string, string] => [s.hostname, s.name])])}
        {pick('look', 'Appearance', look, [['', 'Any look'], ['light', 'Light'], ['dark', 'Dark'], ['mixed', 'Light and dark']])}
        {pick('sort', 'Sort by', sort, [['recent', 'Newest'], ['saved', 'Most saved']])}
      </div>
      {tag && <input type="hidden" name="tag" value={tag} />}
      <button className="visually-hidden" type="submit">Search</button>
    </form>
  );
}
