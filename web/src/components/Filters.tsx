'use client';

import { useRef } from 'react';
import Dropdown from './Dropdown';
import { KINDS } from '@/lib/tags';

interface Props {
  q: string;
  site: string;
  kind: string;
  sort: string;
  tag?: string;
  sites: { hostname: string; name: string }[];
}

/** Searching the gallery. Picking something applies it at once. */
export default function Filters({ q, site, kind, sort, tag, sites }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const submit = () => form.current?.requestSubmit();
  return (
    <form ref={form} className="filters" action="/explore" method="get" role="search" aria-label="Find themes" key={[q, site, kind, sort, tag].join('|')}>
      <div className="filters-search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input type="search" name="q" defaultValue={q} placeholder="Try “kawaii”, “cozy” or a website" aria-label="Search themes, websites or creators" maxLength={80} enterKeyHint="search" />
      </div>
      <div className="filters-picks">
        <Dropdown name="site" label="Website" value={site} on={!!site} onPick={submit} options={[['', 'All websites'], ...sites.map((s): [string, string] => [s.hostname, s.name])]} />
        <Dropdown name="kind" label="Kind of theme" value={kind} on={!!kind} onPick={submit} options={[['', 'Any kind'], ...KINDS.map((k): [string, string] => [k.tag, k.label])]} />
        <Dropdown name="sort" label="Sort by" value={sort} on={sort !== 'saved'} onPick={submit} alignEnd options={[['saved', 'Most liked'], ['recent', 'Newest']]} />
      </div>
      {tag && <input type="hidden" name="tag" value={tag} />}
      <button className="visually-hidden" type="submit">Search</button>
    </form>
  );
}
