// The Library panel's Collections section: themes that were applied together as a collection are listed together at the
// top, with one switch for all of them, and stay listed under their websites.
import { renderToStaticMarkup } from 'react-dom/server';
import { collectionsOf, LibraryView, toSwitch, type LibCtx } from '../src/sidepanel/Library';
import type { Design } from '../src/shared/types';

let fails = 0;
const ok = (n: string, c: boolean, x?: unknown) => {
  if (!c) fails++;
  console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x)?.slice(0, 400));
};

const NIGHT = { id: 'c-night', title: 'Enchanted Night', slug: 'enchanted-night' };
const TEA = { id: 'c-tea', title: 'Panda Tea House', slug: 'panda-tea-house' };
let n = 0;
const theme = (host: string, name: string, enabled: boolean, collection?: typeof NIGHT, installedAt = 1): Design => ({
  id: `d${++n}`, host, scope: 'site', name, prompt: '', css: 'body{color:#123456}', ops: [], enabled, createdAt: 1, updatedAt: 1,
  community: { themeId: `t${n}`, versionId: `v${n}`, version: 1, slug: `s${n}`, hash: 'h', creator: '@studio', pathScope: { mode: 'all' }, displacedIds: [], origin: 'https://webwhimsy.com', installedAt, ...(collection ? { collections: [collection] } : {}) },
});
const own = (host: string, name: string): Design => ({ id: `d${++n}`, host, scope: 'site', name, prompt: 'make it green', css: 'body{color:green}', ops: [], enabled: true, createdAt: 1, updatedAt: 1 });

const yt = theme('www.youtube.com', 'Night for YouTube', true, NIGHT);
const yt2 = theme('www.youtube.com', 'Night for YouTube, brighter', false, NIGHT);
const tw = theme('www.twitch.tv', 'Night for Twitch', false, NIGHT);
const sp = theme('open.spotify.com', 'Night for Spotify', true, { ...NIGHT, title: 'Enchanted Nights' }, 9);
const teaOne = theme('www.youtube.com', 'Tea for YouTube', false, TEA);
const loose = theme('en.wikipedia.org', 'Paper Trail', true);
const mine = own('www.twitch.tv', 'My green Twitch');
const all = [yt, yt2, tw, sp, teaOne, loose, mine];
// a theme that is in two collections is listed in both
const both = collectionsOf([{ ...yt, community: { ...yt.community!, collections: [NIGHT, TEA] } }, tw, teaOne]);
ok('a theme in two collections is in each of them', both.map((c) => `${c.title}:${c.themes.length}`).join() === 'Enchanted Night:2,Panda Tea House:2', both.map((c) => `${c.title}:${c.themes.length}`));

const found = collectionsOf(all);
ok('themes applied with a collection are one collection; a single theme of one, and themes of none, are not', found.length === 1 && found[0].id === 'c-night' && found[0].themes.length === 4, found);
ok('its name is the one it had when it was last applied', found[0].title === 'Enchanted Nights', found[0].title);
ok('it knows its websites, and for how many one of its themes is on', found[0].sites.length === 3 && found[0].on === 2, found[0]);
ok('switched on: the first theme for each website where none of them is on (never a second one for a website)', toSwitch(found[0], true).map((d) => d.name).join() === 'Night for Twitch', toSwitch(found[0], true).map((d) => d.name));
ok('switched off: every one of its themes that is on', toSwitch(found[0], false).map((d) => d.name).sort().join() === 'Night for Spotify,Night for YouTube', toSwitch(found[0], false).map((d) => d.name));
const allOn = collectionsOf([yt, { ...tw, enabled: true }, sp])[0];
ok('all on when each website has one of its themes on', allOn.on === allOn.sites.length && toSwitch(allOn, true).length === 0);

const noop = () => undefined;
const ctx: LibCtx = {
  host: 'www.youtube.com', fits: () => false, busy: false, favicons: {}, convoByDesign: new Map(), fallbackSrc: 'fallback.webp',
  act: { activate: noop, copyHere: noop, customize: noop, adapt: noop, duplicate: noop, clearChat: noop, undoClearChat: noop, canUndoClear: () => false, share: noop, rename: noop, remove: noop, openChat: noop, openSite: noop, refreshPreview: noop, reportTheme: noop, viewTheme: noop, switchAll: noop, removeAll: noop, viewCollection: noop },
};
const render = (designs: Design[], query = '') => renderToStaticMarkup(<LibraryView designs={designs} ctx={ctx} query={query} setQuery={noop} onExplore={noop} />);
const html = render(all);
ok('the Library has a Collections section, before the websites', html.includes('>Collections<') && html.indexOf('>Collections<') < html.indexOf('>YouTube<'), html.slice(0, 600));
ok('the collection says for how many websites it is on, and offers to apply all', html.includes('2 of 3 on · 4 themes') && html.includes('Apply all') && html.includes('Spotify, Twitch, YouTube'), html.match(/[0-9] of [0-9] on[^<]*/)?.[0]);
ok('its themes are still listed under their websites, each saying its collection', (html.match(/Enchanted Night(s)? collection · by @studio/g) ?? []).length === 4 && html.includes('Community · by @studio'), html.match(/[A-Za-z ]+collection · by[^<]*/g));
ok('all on: the switch says Active', render([yt, { ...tw, enabled: true }, sp]).includes('aria-pressed="true" title="All of its themes are on'));
ok('no collection, no section', !render([loose, mine, teaOne]).includes('>Collections<'));
ok('a search that finds one of its themes shows the collection whole; one that finds none hides it', render(all, 'twitch').includes('>Collections<') && render(all, 'enchanted').includes('>Collections<') && !render(all, 'paper').includes('>Collections<'));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
