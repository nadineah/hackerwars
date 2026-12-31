import { useMemo, useState, type ReactNode } from 'react';
import { scopeLabel, scopeOf } from '../shared/scope';
import { scriptAsListed, type Conversation, type Design } from '../shared/types';
import { ArrowRightIcon, CalendarIcon, LibraryIcon, SearchIcon, TrashIcon } from './Icons';
import { RowMenu, type MenuItem } from './Menu';
import { ChatIcon, CheckIcon } from './Icons';
import { openScript, ScriptOffButton, setScriptOff } from './Scripts';

// ------------------------------------------------------------------------------------------ small helpers

/** Case-insensitive, number-aware text order ("Theme 2" before "Theme 10"). */
export const byText = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);
export const byName = (a: Design, b: Design): number => byText(a.name, b.name) || (a.id < b.id ? -1 : 1);

const KNOWN: Record<string, string> = {
  youtube: 'YouTube', github: 'GitHub', wikipedia: 'Wikipedia', reddit: 'Reddit', pinterest: 'Pinterest', google: 'Google', twitter: 'Twitter', x: 'X',
  ycombinator: 'Hacker News', linkedin: 'LinkedIn', stackoverflow: 'Stack Overflow', netflix: 'Netflix', amazon: 'Amazon', facebook: 'Facebook', instagram: 'Instagram',
  wikimedia: 'Wikimedia', nytimes: 'The New York Times', bbc: 'BBC', medium: 'Medium', twitch: 'Twitch', spotify: 'Spotify',
};
/** A friendly site name for a hostname: "www.youtube.com" -> "YouTube", "en.wikipedia.org" -> "Wikipedia". */
export function siteName(host: string): string {
  const labels = host.replace(/^www\./, '').split('.');
  if (labels.length < 2) return host;
  let i = labels.length - 2;
  if (labels.length >= 3 && labels[labels.length - 1].length === 2 && ['co', 'com', 'org', 'ac', 'gov', 'net'].includes(labels[i])) i--;
  const sld = labels[i];
  if (KNOWN[sld]) return KNOWN[sld];
  return sld.charAt(0).toUpperCase() + sld.slice(1);
}

type RGB = [number, number, number];
const parseColors = (css: string): { rgb: RGB; w: number }[] => {
  const out: { rgb: RGB; w: number }[] = [];
  for (const m of css.matchAll(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi)) {
    const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    out.push({ rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)], w: 1 });
  }
  for (const m of css.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+))?\s*\)/gi)) {
    if (m[4] !== undefined && parseFloat(m[4]) < 0.5) continue;
    out.push({ rgb: [+m[1], +m[2], +m[3]], w: 1 });
  }
  return out;
};
const sat = ([r, g, b]: RGB) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
};
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const paletteCache = new Map<string, string[]>();
/** Two representative colours from a design's CSS: frequent, a little saturated, and clearly different from each other. */
export function paletteOf(css: string): string[] {
  const hit = paletteCache.get(css);
  if (hit) return hit;
  const counts = new Map<string, { rgb: RGB; n: number }>();
  for (const { rgb } of parseColors(css)) {
    const key = rgb.map((v) => Math.round(v / 16)).join(',');
    const cur = counts.get(key);
    if (cur) cur.n++;
    else counts.set(key, { rgb, n: 1 });
  }
  const ranked = [...counts.values()].sort((a, b) => b.n * (0.4 + sat(b.rgb)) - a.n * (0.4 + sat(a.rgb)));
  const first = ranked[0]?.rgb;
  const second = first ? ranked.find((c) => dist(c.rgb, first) > 70)?.rgb : undefined;
  const hex = (c: RGB) => `rgb(${c.join(',')})`;
  const res = first ? [hex(first), hex(second ?? first)] : [];
  if (paletteCache.size > 300) paletteCache.clear();
  paletteCache.set(css, res);
  return res;
}

const snippet = (t: string, n: number) => {
  const s = t.replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

// ------------------------------------------------------------------------------------------ pieces

export function Favicon({ host, favicons }: { host: string; favicons: Record<string, string> }) {
  const src = favicons[host];
  // ✦ when no icon could be saved for the site
  return src ? <img className="favicon" src={src} alt="" aria-hidden="true" /> : <span className="favicon" aria-hidden="true">✦</span>;
}

export function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="search" role="search">
      <SearchIcon size={20} />
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export interface RowActions {
  activate: (d: Design, enabled: boolean) => void;
  copyHere: (d: Design) => void;
  /** An installed theme: switched on, and its chat opened (made when it has none), to change the theme itself. */
  customize: (d: Design) => void;
  /** "Adapt to this site" (or page): the AI gives where the person is this design's look (a new design, in its own chat). */
  adapt: (d: Design) => void;
  /** A copy next to the original ("Name 2"), switched on, with its own chat. */
  duplicate: (d: Design) => void;
  /** The design stays; its chat starts over. */
  clearChat: (d: Design) => void;
  /** The cleared chat comes back (offered until something new is asked in it). */
  undoClearChat: (d: Design) => void;
  canUndoClear: (d: Design) => boolean;
  share: (d: Design) => void;
  rename: (d: Design) => void;
  remove: (d: Design) => void;
  openChat: (c: Conversation) => void;
  openSite: (host: string) => void;
  refreshPreview: (d: Design) => void;
  /** Opens a community theme's page on the website at its report form (the page takes a report also when the theme is no longer in the library). */
  reportTheme: (d: Design) => void;
  /** Opens a community theme's page on the website. */
  viewTheme: (d: Design) => void;
  /** A collection's switch: turns these themes on, or off, one after another. */
  switchAll: (themes: Design[], enabled: boolean) => void;
  /** Removes every theme of a collection (asks first). */
  removeAll: (title: string, themes: Design[]) => void;
  /** Opens a collection's page on the website. */
  viewCollection: (slug: string) => void;
}
export interface LibCtx {
  host: string | null;
  /** Does the design apply to the page that is open? (site, page and community scope rules) */
  fits: (d: Design) => boolean;
  busy: boolean;
  favicons: Record<string, string>;
  convoByDesign: Map<string, Conversation>;
  act: RowActions;
  fallbackSrc: string;
  /** The designer chosen in Settings, by name (said where the AI is about to be used). */
  designerName?: string;
  /** Chats being worked on right now (a small spinner on their design's row). */
  working?: Set<string>;
}

export function Thumb({ design, fallbackSrc }: { design: Design; fallbackSrc: string }) {
  const [broken, setBroken] = useState(false);
  const src = design.thumb && !broken ? design.thumb : fallbackSrc;
  return (
    <div className="thumb-box">
      <img src={src} alt="" loading="lazy" onError={() => src !== fallbackSrc && setBroken(true)} />
    </div>
  );
}

export function DesignRow({ d, ctx }: { d: Design; ctx: LibCtx }) {
  const { host, act } = ctx;
  const convo = ctx.convoByDesign.get(d.id);
  const colors = useMemo(() => paletteOf(d.css), [d.css]);
  const on = d.enabled;
  const sameSite = !!host && d.host === host;
  const inCollections = d.community?.collections?.map((c) => c.title) ?? [];
  const sub = d.descriptor ?? (d.community ? `${inCollections.length ? `${inCollections.join(', ')} collection${inCollections.length > 1 ? 's' : ''}` : 'Community'} · by ${d.community.creator}` : snippet(d.prompt, 42));
  const where = scopeOf(d) === 'page' ? scopeLabel(d) : '';

  // Adapting: for a design that does not already cover the page that is open. One from another site becomes this
  // site's; one of this site made for another page becomes this page's.
  const canAdapt = !!host && !(sameSite && ctx.fits(d));
  const adaptLabel = sameSite ? 'Adapt to this page' : 'Adapt to this site';
  const adaptTip = `Uses AI to give this ${sameSite ? 'page' : 'site'} this theme’s look. It’s made by the models you have selected now${ctx.designerName ? ` (${ctx.designerName})` : ''}, so it can differ from the original.`;

  // The menu, in four groups with a line between them and no headings, what is used most first: go to it; use its
  // look somewhere else; the theme itself (share, name, copy, picture); take things away.
  const groups: MenuItem[][] = [[], [], [], []];
  const [go, reuse, keep, away] = groups;
  if (convo) go.push({ label: 'Open chat', onSelect: () => act.openChat(convo) });
  go.push({ label: 'Open site', onSelect: () => act.openSite(d.host) });
  if (canAdapt) reuse.push({ label: adaptLabel, onSelect: () => act.adapt(d), disabled: ctx.busy });
  // (a plain copy only within one site, where its style sheet fits. From another site there is "Adapt to this site":
  // a style sheet written for another site names that site's parts and does next to nothing here. The owner, 2026-12-28.)
  if (sameSite && !d.community && !ctx.fits(d)) reuse.push({ label: 'Use on this page', onSelect: () => act.copyHere(d), disabled: ctx.busy });
  // An installed theme is the person's to change (the owner, 2026-12-29): its own chat opens, no copy is made. (One
  // with a chat already has "Open chat" above.)
  if (d.community && !convo) reuse.push({ label: sameSite ? 'Customize with AI' : 'Customize with AI (open the site first)', onSelect: () => act.customize(d), disabled: ctx.busy || !sameSite });
  keep.push(d.community ? { label: 'View on Web Whimsy', onSelect: () => act.viewTheme(d) } : { label: 'Share…', onSelect: () => act.share(d) });
  keep.push({ label: 'Rename', onSelect: () => act.rename(d) });
  keep.push({ label: 'Make a copy', onSelect: () => act.duplicate(d), disabled: ctx.busy });
  if (sameSite && ctx.fits(d) && d.enabled) keep.push({ label: d.thumb ? 'Refresh preview' : 'Create preview', onSelect: () => act.refreshPreview(d) });
  // (the owner, 2026-12-28: "I just want view script as a submenu option if there is a script")
  if (d.script?.code) keep.push({ label: 'View script', title: 'Opens this theme’s JavaScript in a tab of its own.', onSelect: () => openScript(d.script!.code, { title: d.name, about: d.script!.about, reviewed: scriptAsListed(d) }) });
  // (its script off, the look stays, and on again: here in the menu, not only in Advanced mode's Permissions. Owner, 2026-12-29)
  if (d.script?.code) keep.push(d.script.off ? { label: 'Turn on JavaScript', title: 'This theme’s script is off; its look is on.', onSelect: () => void setScriptOff(d, false).catch(() => undefined) } : { label: 'Turn off JavaScript', title: 'Stops this theme’s script. Its look stays.', onSelect: () => void setScriptOff(d, true).catch(() => undefined) });
  if (convo) away.push({ label: 'Clear chat', title: 'Clears the chat and removes access to older versions. Your current theme stays as it is.', onSelect: () => act.clearChat(d), disabled: ctx.busy });
  if (act.canUndoClear(d)) away.push({ label: 'Undo clear chat', onSelect: () => act.undoClearChat(d), disabled: ctx.busy });
  if (d.community) away.push({ label: 'Report theme…', onSelect: () => act.reportTheme(d) });
  away.push({ label: d.community ? 'Remove theme' : 'Delete', onSelect: () => act.remove(d), danger: true });
  const items: MenuItem[] = groups.filter((g) => g.length).flatMap((g, i) => g.map((item, j) => (i > 0 && j === 0 ? { ...item, separator: true } : item)));

  return (
    <li className={`drow${on ? ' on' : ''}`} data-design={d.id}>
      <Thumb design={d} fallbackSrc={ctx.fallbackSrc} />
      <div className="drow-text">
        <span className="drow-name" title={d.name}>{convo && ctx.working?.has(convo.id) && <span className="mini-spin" aria-label="working" />}{d.name}</span>
        <span className="drow-sub" title={d.prompt}>{[sub, where].filter(Boolean).join(' · ')}</span>
        {colors.length > 0 && (
          <span className="dots-row" aria-hidden="true">
            {colors.map((c, i) => <i key={i} style={{ background: c }} />)}
          </span>
        )}
      </div>
      <div className="drow-actions">
        <button
          className={`apply-btn${on ? ' active' : ''}`}
          aria-pressed={on}
          title={on ? 'On. Click to turn it off.' : 'Turn this theme on'}
          onClick={() => act.activate(d, !d.enabled)}
        >
          {on ? <><CheckIcon size={15} /> Active</> : 'Apply'}
        </button>
        <RowMenu label={`More for ${d.name}`} items={items} />
      </div>
      {/* quick actions: a line of their own under the row (beside the picture they had no room for their words) */}
      {((on && (convo || canAdapt || !sameSite)) || d.script?.off) && (
        <div className="drow-quick">
          {on && convo && (
            <button type="button" className="quick-btn" onClick={() => act.openChat(convo)}>
              <ChatIcon size={13} /> Open chat
            </button>
          )}
          {on && !sameSite && (
            <button type="button" className="quick-btn" title={`Opens ${d.host}, where this theme is on.`} onClick={() => act.openSite(d.host)}>
              <ArrowRightIcon size={13} /> Open site
            </button>
          )}
          {on && canAdapt && (
            <button type="button" className="quick-btn spark" title={adaptTip} disabled={ctx.busy} onClick={() => act.adapt(d)}>
              <span aria-hidden="true">✦</span> {adaptLabel}
            </button>
          )}
          {/* (only for a script that is off: "Turn on JavaScript") */}
          <ScriptOffButton design={d} className="quick-btn" />
        </div>
      )}
    </li>
  );
}

export function GroupHead({ host, count, favicons }: { host: string; count: number; favicons: Record<string, string> }) {
  return (
    <h3 className="group-head">
      <Favicon host={host} favicons={favicons} />
      <span className="group-name" title={host}>{siteName(host)}</span>
      <span className="count" aria-label={`${count} ${count === 1 ? 'theme' : 'themes'}`}>· {count}</span>
      <span className="rule" aria-hidden="true" />
    </h3>
  );
}

// ------------------------------------------------------------------------------------------ collections

/** Themes that were applied together as a collection (community.collections), as the Library lists them. */
export interface InstalledCollection {
  id: string;
  title: string;
  slug: string;
  /** Its installed themes, by website. */
  themes: Design[];
  /** The websites it has a theme for, and for how many of them one of its themes is on. */
  sites: string[];
  on: number;
}

/** The collections among the installed themes: each two or more of them were applied with, by name. */
export function collectionsOf(designs: Design[]): InstalledCollection[] {
  // (a theme may be in several: it is then listed in each)
  const by = new Map<string, Design[]>();
  for (const d of designs) for (const c of d.community?.collections ?? []) by.set(c.id, [...(by.get(c.id) ?? []), d]);
  return [...by]
    .filter(([, themes]) => themes.length >= 2)
    .map(([id, unsorted]) => {
      const themes = [...unsorted].sort((a, b) => byText(siteName(a.host), siteName(b.host)) || byName(a, b));
      // (its name as it was when it was last applied)
      const c = [...unsorted].sort((a, b) => b.community!.installedAt - a.community!.installedAt)[0].community!.collections!.find((x) => x.id === id)!;
      const sites = [...new Set(themes.map((d) => d.host))];
      return { id: c.id, title: c.title, slug: c.slug, themes, sites, on: sites.filter((h) => themes.some((d) => d.host === h && d.enabled)).length };
    })
    .sort((a, b) => byText(a.title, b.title) || (a.id < b.id ? -1 : 1));
}

/**
 * What a collection's switch changes. On: for each website where none of its themes is on, the first of them (two
 * themes for one website cannot both be on). Off: every one that is on.
 */
export function toSwitch(c: InstalledCollection, on: boolean): Design[] {
  if (!on) return c.themes.filter((d) => d.enabled);
  return c.sites.flatMap((h) => {
    const here = c.themes.filter((d) => d.host === h);
    return here.some((d) => d.enabled) ? [] : [here[0]];
  });
}

const StackIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 3 8l9 5 9-5-9-5z" />
    <path d="m3 13 9 5 9-5" />
    <path d="m3 17.5 9 5 9-5" opacity=".55" />
  </svg>
);

function CollectionRow({ c, ctx }: { c: InstalledCollection; ctx: LibCtx }) {
  const { act } = ctx;
  const all = c.on === c.sites.length;
  const names = c.sites.map(siteName);
  // (short: the panel is narrow)
  const state = all ? 'All on' : c.on ? `${c.on} of ${c.sites.length} on` : 'Off';
  const sites = `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''}`;
  const items: MenuItem[] = [];
  if (!all) items.push({ label: 'Turn all on', onSelect: () => act.switchAll(toSwitch(c, true), true) });
  if (c.on) items.push({ label: 'Turn all off', onSelect: () => act.switchAll(toSwitch(c, false), false) });
  items.push({ label: 'View on Web Whimsy', onSelect: () => act.viewCollection(c.slug) });
  items.push({ label: 'Remove collection', onSelect: () => act.removeAll(c.title, c.themes), danger: true, separator: true });
  return (
    <li className={`drow${c.on ? ' on' : ''}`}>
      <div className="cpile">
        <Thumb design={c.themes[0]} fallbackSrc={ctx.fallbackSrc} />
      </div>
      <div className="drow-text">
        <span className="drow-name" title={c.title}>{c.title}</span>
        <span className="drow-sub">{state} · {c.themes.length} themes</span>
        <span className="drow-sub" title={names.join(', ')}>{sites}</span>
      </div>
      <div className="drow-actions">
        <button
          className={`apply-btn${all ? ' active' : ''}`}
          aria-pressed={all}
          title={all ? 'All of its themes are on. Click to turn them all off.' : 'Turn on its theme for every website'}
          onClick={() => act.switchAll(toSwitch(c, !all), !all)}
        >
          {all ? <><CheckIcon size={15} /> Active</> : 'Apply all'}
        </button>
        <RowMenu label={`More for the collection ${c.title}`} items={items} />
      </div>
    </li>
  );
}

/** At the top of the Library, when themes were applied as a collection: one switch for all of them. They stay listed under their websites too. */
function CollectionGroup({ list, ctx }: { list: InstalledCollection[]; ctx: LibCtx }) {
  if (!list.length) return null;
  return (
    <section className="group">
      <h3 className="group-head">
        <span className="favicon" aria-hidden="true"><StackIcon /></span>
        <span className="group-name">Collections</span>
        <span className="count" aria-label={`${list.length} ${list.length === 1 ? 'collection' : 'collections'}`}>· {list.length}</span>
        <span className="rule" aria-hidden="true" />
      </h3>
      <ul className="rows">{list.map((c) => <CollectionRow key={c.id} c={c} ctx={ctx} />)}</ul>
    </section>
  );
}

// ------------------------------------------------------------------------------------------ Library

function SiteGroups({ list, ctx }: { list: Design[]; ctx: LibCtx }) {
  // Alphabetical by the name people see, and stable: editing something never moves it.
  const hosts = [...new Set(list.map((d) => d.host))].sort((a, b) => byText(siteName(a), siteName(b)) || byText(a, b));
  return (
    <>
      {hosts.map((h) => {
        const rows = list.filter((d) => d.host === h).sort(byName);
        return (
          <section className="group" key={h}>
            <GroupHead host={h} count={rows.length} favicons={ctx.favicons} />
            <ul className="rows">{rows.map((d) => <DesignRow key={d.id} d={d} ctx={ctx} />)}</ul>
          </section>
        );
      })}
    </>
  );
}

export function LibraryView({ designs, ctx, query, setQuery, onExplore, header }: { designs: Design[]; ctx: LibCtx; query: string; setQuery: (v: string) => void; onExplore: () => void; header?: ReactNode }) {
  const q = query.trim().toLowerCase();
  const shown = q ? designs.filter((d) => `${d.name} ${siteName(d.host)} ${d.host} ${d.descriptor ?? ''} ${d.prompt} ${d.community?.collections?.map((c) => c.title).join(' ') ?? ''}`.toLowerCase().includes(q)) : designs;
  // (a collection is shown whole, when the search finds any of its themes)
  const collections = collectionsOf(designs).filter((c) => !q || c.themes.some((d) => shown.includes(d)));
  return (
    <div className="lib">
      {header}
      <Search value={query} onChange={setQuery} label="Find a theme or site…" />
      {designs.length === 0 ? (
        <div className="empty-note lib-intro">
          <span aria-hidden="true"><LibraryIcon size={24} /></span>
          <strong>Your theme collection starts here</strong>
          Create one in Chat or find a favorite in the gallery.
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-note"><strong>Nothing matches “{query.trim()}”</strong>Try a website or a shorter theme name.</div>
      ) : (
        <>
          <CollectionGroup list={collections} ctx={ctx} />
          <SiteGroups list={shown} ctx={ctx} />
        </>
      )}
      <button className="explore-link" onClick={onExplore}>
        Explore the theme gallery <ArrowRightIcon size={18} />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ History

const dayStart = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
function dayLabel(t: number, now: number): string {
  const diff = Math.round((dayStart(now) - dayStart(t)) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'Earlier this week';
  return new Date(t).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
const timeOf = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function HistoryView({ convos, designsById, favicons, currentId, working, query, setQuery, onOpen, onRemove, onNew, now = Date.now() }: { convos: Conversation[]; designsById: Map<string, Design>; favicons: Record<string, string>; currentId: string | null; working?: Set<string>; query: string; setQuery: (v: string) => void; onOpen: (c: Conversation) => void; onRemove: (c: Conversation) => void; onNew: () => void; now?: number }) {
  const q = query.trim().toLowerCase();
  const shown = (q ? convos.filter((c) => `${c.title} ${siteName(c.host)} ${c.host}`.toLowerCase().includes(q)) : convos).slice().sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
  const groups: { label: string; items: Conversation[] }[] = [];
  for (const c of shown) {
    const label = dayLabel(c.updatedAt, now);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(c);
    else groups.push({ label, items: [c] });
  }
  return (
    <div className="lib">
      <div className="search-row">
        <Search value={query} onChange={setQuery} label="Find a chat…" />
        <button className="apply-btn new-chat-btn" onClick={onNew}>New theme</button>
      </div>
      {convos.length === 0 ? (
        <div className="empty-note lib-intro">
          <span aria-hidden="true"><ChatIcon size={24} /></span>
          <strong>Your chats will appear here</strong>
          Choose New theme to start your first one.
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-note"><strong>Nothing matches “{query.trim()}”</strong>Try a website or a shorter chat title.</div>
      ) : (
        groups.map((g) => (
          <section key={g.label} className="group">
            <h3 className="group-head">
              <span className="favicon" aria-hidden="true">{g.label === 'Today' ? '✦' : <CalendarIcon size={20} />}</span>
              <span className="group-name">{g.label}</span>
              <span className="count" aria-label={`${g.items.length} ${g.items.length === 1 ? 'chat' : 'chats'}`}>· {g.items.length}</span>
              <span className="rule" aria-hidden="true" />
            </h3>
            <ul className="rows hrows">
              {g.items.map((c) => {
                const design = c.designId ? designsById.get(c.designId) : undefined;
                const last = [...c.messages].reverse().find((m) => m.role === 'assistant') ?? c.messages[c.messages.length - 1];
                return (
                  <li key={c.id} className={`hrow${c.id === currentId ? ' on' : ''}`}>
                    <span className="hrow-icon"><Favicon host={c.host} favicons={favicons} /></span>
                    <button className="hrow-main" onClick={() => onOpen(c)}>
                      <span className="hrow-title">{working?.has(c.id) && <span className="mini-spin" aria-label="working" />}{c.title}</span>
                      {last && <span className="hrow-snippet">{snippet(last.text, 90)}</span>}
                      <span className="hrow-meta">
                        <span>{siteName(c.host)}</span>
                        <span>·</span>
                        <span>{timeOf(c.updatedAt)}</span>
                        {c.designId && (design ? <><span>·</span><span title={design.name}>{snippet(design.name, 22)}</span></> : <><span>·</span><span className="gone">Theme deleted</span></>)}
                      </span>
                    </button>
                    <button className="more-btn" aria-label={`Delete chat ${c.title}`} title="Delete chat" onClick={() => onRemove(c)}>
                      <TrashIcon size={17} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
