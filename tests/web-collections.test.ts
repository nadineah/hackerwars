// Collections on the website (web/src/lib/repo/collections.ts): a maker's own themes bundled under a name; what others
// see of one; who may change it; reports and moderators.
import { newId } from '../web/src/lib/db';
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as themes from '../web/src/lib/repo/themes';
import * as col from '../web/src/lib/repo/collections';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
async function throwsStatus(name: string, status: number, fn: () => unknown) {
  try {
    await fn();
    ok(name, false, 'did not throw');
  } catch (e) {
    ok(name, e instanceof AppError && e.status === status, e instanceof AppError ? `${e.status} ${e.message}` : String(e));
  }
}

(async () => {
  const db = testDb();
  const alice = await accounts.createUser(db, { email: 'alice@example.com' });
  const bob = await accounts.createUser(db, { email: 'bob@example.com' });
  const mod = await accounts.createUser(db, { email: 'mod@example.com' });
  await db.put('config', { id: 'admins', emails: ['mod@example.com'] });

  const changed = () => db.put('gallery', { id: 'rev', to: newId() });
  /** A theme of someone's, published (straight into the database: how a theme gets published has its own tests). */
  async function theme(userId: string, title: string, hostname: string, publish = true): Promise<string> {
    const d = await themes.createDraft(db, userId, { title, hostname, appearance: 'dark' }, { css: 'body{background:#101418;color:#eee}', pathScope: { mode: 'all' } });
    if (publish) {
      const t = (await db.get('themes', d.id))!;
      const now = Date.now();
      await db.put('themes', { ...t, status: 'published', currentVersionId: t.versions[0].id, publishedAt: now, versions: [{ ...t.versions[0], state: 'published', publishedAt: now }] });
      await changed();
    }
    return d.id;
  }
  const yt = await theme(alice.id, 'Moonlit YouTube', 'www.youtube.com');
  const tw = await theme(alice.id, 'Moonlit Twitch', 'www.twitch.tv');
  const sp = await theme(alice.id, 'Moonlit Spotify', 'open.spotify.com');
  const draft = await theme(alice.id, 'Moonlit Roblox', 'www.roblox.com', false);
  const bobs = await theme(bob.id, 'Bob’s Wikipedia', 'en.wikipedia.org');
  const titles = (c: { themes: { title: string }[] } | null) => c?.themes.map((t) => t.title).join(', ') ?? null;

  // ------------------------------------------------------------------ making one
  await throwsStatus('a name of two letters is refused', 400, () => col.saveCollection(db, alice.id, { title: 'ab', themeIds: [yt, tw] }));
  await throwsStatus('a link in the name is refused', 400, () => col.saveCollection(db, alice.id, { title: 'See www.example.com now', themeIds: [yt, tw] }));
  await throwsStatus('markup in the description is refused', 400, () => col.saveCollection(db, alice.id, { title: 'Moonlit', description: '<b>bold</b>', themeIds: [yt, tw] }));
  await throwsStatus('someone else’s theme cannot be put in', 400, () => col.saveCollection(db, alice.id, { title: 'Moonlit', themeIds: [yt, bobs] }));
  await throwsStatus('a theme never published cannot be put in', 400, () => col.saveCollection(db, alice.id, { title: 'Moonlit', themeIds: [yt, draft] }));
  await throwsStatus('more themes than a collection holds is refused', 400, () => col.saveCollection(db, alice.id, { title: 'Moonlit', themeIds: Array.from({ length: col.COLLECTION_LIMITS.themes + 1 }, () => newId()) }));

  const made = await col.saveCollection(db, alice.id, { title: '  Moonlit   Nights ', description: 'One look for every site.', themeIds: [tw, yt, tw] });
  ok('a collection is made: its name tidied, its address from the name, public, each theme once and in order', made.title === 'Moonlit Nights' && made.slug === 'moonlit-nights' && made.status === 'public' && titles(made) === 'Moonlit Twitch, Moonlit YouTube' && made.listed, made);
  await throwsStatus('one is not made with a single theme (2026-12-28: only its maker would see it)', 400, () => col.saveCollection(db, alice.id, { title: 'Moonlit Nights', themeIds: [sp] }));
  const twinMade = await col.saveCollection(db, alice.id, { title: 'Moonlit Nights', themeIds: [sp, yt] });
  ok('a second one of the same name gets an address of its own', twinMade.slug === 'moonlit-nights-2', twinMade.slug);
  // (later a theme is taken out of it: one theme is left)
  const twin = await col.saveCollection(db, alice.id, { title: 'Moonlit Nights', themeIds: [sp] }, twinMade.id);

  // ------------------------------------------------------------------ what others see
  const listed = await col.listPublicCollections(db);
  // the explore page with nothing searched for: collections among the themes, a collection's themes through it only
  const explore = await col.listExplore(db, { sort: 'saved' });
  const loose = explore.items.flatMap((x) => (x.kind === 'theme' ? [x.theme.id] : []));
  ok('explore lists a collection once, and its themes through it only (2026-12-28)', explore.items.filter((x) => x.kind === 'collection').map((x) => x.kind === 'collection' && x.collection.id).join() === made.id && !loose.includes(yt) && !loose.includes(tw) && explore.collections === 1, explore.items.map((x) => (x.kind === 'theme' ? x.theme.title : `[${x.collection.title}]`)));
  ok('...a theme of no collection others see is listed by itself, and every public theme is counted', loose.includes(sp) && loose.includes(bobs) && explore.themes === loose.length + 2, { loose: loose.length, themes: explore.themes });
  const forTwitch = await col.listExplore(db, { hostname: 'www.twitch.tv' });
  ok('...a collection stands for its themes when a website is picked or words are searched for, too', forTwitch.items.some((x) => x.kind === 'collection' && x.collection.id === made.id) && !forTwitch.items.some((x) => x.kind === 'theme' && x.theme.id === tw) && (await col.listExplore(db, { q: 'moonlit nights' })).items.some((x) => x.kind === 'collection') && (await col.listExplore(db, { q: 'no such words' })).items.length === 0, forTwitch.items.map((x) => x.kind));
  ok('...page by page, and a page past the end is the last one', (await col.listExplore(db, { pageSize: 1, page: 99 })).items.length === 1 && (await col.listExplore(db, { pageSize: 1 })).pages === loose.length + 1);
  ok('it is listed, with its maker’s username and its themes', listed.length === 1 && listed[0].id === made.id && listed[0].creator.username === (await accounts.getProfile(db, alice.id))!.username && titles(listed[0]) === 'Moonlit Twitch, Moonlit YouTube', listed);
  ok('one with a single public theme is not listed, and its page is not found', !listed.some((c) => c.id === twin.id) && (await col.getPublicCollection(db, twin.slug)) === null && !twin.listed);
  ok('it is found by a website it has a theme for, by a theme’s name, and not by other words', (await col.listPublicCollections(db, { q: 'twitch' })).length === 1 && (await col.listPublicCollections(db, { q: 'moonlit you' })).length === 1 && (await col.listPublicCollections(db, { q: 'spotify' })).length === 0);
  ok('its page is found by its address, and by its id', (await col.getPublicCollection(db, 'moonlit-nights'))?.id === made.id && (await col.getPublicCollectionById(db, made.id))?.slug === 'moonlit-nights' && (await col.getPublicCollection(db, 'no-such')) === null);
  ok('a theme’s page can say which collections it is in', (await col.collectionsWith(db, yt)).map((c) => c.slug).join() === 'moonlit-nights' && (await col.collectionsWith(db, sp)).length === 0);
  ok('the websites of a collection, each once', col.sitesOf(listed[0].themes).join(', ') === 'Twitch, YouTube', col.sitesOf(listed[0].themes));

  // ------------------------------------------------------------------ changing it
  const renamed = await col.saveCollection(db, alice.id, { title: 'Moonlit Everywhere', description: '', themeIds: [yt, tw, sp] }, made.id);
  ok('renamed, reordered and a theme added: the address stays', renamed.title === 'Moonlit Everywhere' && renamed.slug === 'moonlit-nights' && titles(renamed) === 'Moonlit YouTube, Moonlit Twitch, Moonlit Spotify', renamed);
  await throwsStatus('someone else cannot change it (it is "not found" to them)', 404, () => col.saveCollection(db, bob.id, { title: 'Taken over', themeIds: [bobs] }, made.id));
  await throwsStatus('...nor make it private', 404, () => col.setCollectionStatus(db, bob.id, made.id, 'private'));
  await throwsStatus('...nor delete it', 404, () => col.deleteCollection(db, bob.id, made.id));
  ok('the themes to choose from are one’s own published ones', (await col.themesToChooseFrom(db, alice.id)).map((t) => t.title).sort().join(', ') === 'Moonlit Spotify, Moonlit Twitch, Moonlit YouTube');

  // ------------------------------------------------------------------ themes coming and going
  await themes.unpublishByOwner(db, alice.id, sp);
  ok('a theme taken offline is no longer shown in it, and stays in it for its maker', titles(await col.getPublicCollection(db, 'moonlit-nights')) === 'Moonlit YouTube, Moonlit Twitch' && (await col.getCollectionFor(db, alice, 'moonlit-nights')).all.length === 3);
  await themes.unpublishByOwner(db, alice.id, tw);
  ok('with one public theme left it is no longer listed', (await col.listPublicCollections(db)).length === 0 && !(await col.getCollectionFor(db, alice, 'moonlit-nights')).listed);
  await themes.republishByOwner(db, alice.id, tw);
  await themes.republishByOwner(db, alice.id, sp);
  ok('...and is back when they are', titles((await col.listPublicCollections(db))[0]) === 'Moonlit YouTube, Moonlit Twitch, Moonlit Spotify');
  await themes.deleteTheme(db, alice.id, sp);
  ok('a deleted theme leaves the collections it was in', (await db.get('collections', made.id))!.themeIds.join() === [yt, tw].join() && (await db.get('collections', twin.id))!.themeIds.length === 0);

  // ------------------------------------------------------------------ private
  await col.setCollectionStatus(db, alice.id, made.id, 'private');
  ok('private: not listed, not found by others, still there for its maker and for a moderator', (await col.listPublicCollections(db)).length === 0 && (await col.getPublicCollection(db, 'moonlit-nights')) === null && (await col.getCollectionFor(db, alice, 'moonlit-nights')).status === 'private' && (await col.getCollectionFor(db, (await accounts.getUserById(db, mod.id))!, 'moonlit-nights')).id === made.id);
  await throwsStatus('...and "not found" to anyone else', 404, () => col.getCollectionFor(db, bob, 'moonlit-nights'));
  await col.setCollectionStatus(db, alice.id, made.id, 'public');
  ok('made public again', (await col.listPublicCollections(db)).length === 1);

  // ------------------------------------------------------------------ reports and moderators
  await throwsStatus('a report needs a few words', 400, () => col.reportCollection(db, bob.id, made.id, 'bad'));
  await throwsStatus('a collection nobody can see cannot be reported', 404, () => col.reportCollection(db, bob.id, twin.id, 'Its name is rude to someone.'));
  const first = await col.reportCollection(db, bob.id, made.id, 'Its name is rude to someone.');
  const again = await col.reportCollection(db, bob.id, made.id, 'Its name is rude to someone, still.');
  ok('a report is kept; the same person’s second one is the same report', !first.duplicate && again.duplicate);
  await throwsStatus('only moderators read reports', 403, () => col.listCollectionReports(db, bob.id));
  const waiting = await col.listCollectionReports(db, mod.id);
  ok('the moderators see it, with the collection’s words', waiting.length === 1 && waiting[0].title === 'Moonlit Everywhere' && waiting[0].detail.startsWith('Its name is rude'), waiting);
  await throwsStatus('only a moderator can make someone’s collection private', 403, () => col.moderateCollection(db, bob.id, made.id, 'hide'));
  await col.moderateCollection(db, mod.id, made.id, 'hide', 'rude name');
  ok('the Moderation page lists it among those a moderator made private (2026-12-28: where it is allowed again), for moderators only', (await col.listHiddenCollections(db, mod.id)).map((c) => c.id).join() === made.id);
  await throwsStatus('...and nobody else is given that list', 403, () => col.listHiddenCollections(db, bob.id));
  const hidden = await col.getCollectionFor(db, alice, 'moonlit-nights');
  ok('made private by a moderator: gone for everyone else, the report answered, its maker told', hidden.byModerator && !hidden.listed && (await col.listPublicCollections(db)).length === 0 && (await col.listCollectionReports(db, mod.id)).length === 0 && (await db.find('notices', ['userId', '==', alice.id])).some((n) => n.title.includes('made private')));
  await throwsStatus('its maker cannot make it public again', 403, () => col.setCollectionStatus(db, alice.id, made.id, 'public'));
  ok('its themes are untouched', (await themes.listPublishedThemes(db)).items.some((t) => t.id === yt));
  await col.moderateCollection(db, mod.id, made.id, 'show');
  ok('allowed again, it is off that list', (await col.listHiddenCollections(db, mod.id)).length === 0);
  await col.setCollectionStatus(db, alice.id, made.id, 'public');
  ok('allowed again by a moderator, its maker can show it', (await col.listPublicCollections(db)).length === 1);
  await col.reportCollection(db, bob.id, made.id, 'I do not like the colours at all.');
  await col.moderateCollection(db, mod.id, made.id, 'dismiss');
  ok('a dismissed report changes nothing', (await col.listCollectionReports(db, mod.id)).length === 0 && (await col.listPublicCollections(db)).length === 1);

  // ------------------------------------------------------------------ suspended makers, limits, deleting
  await db.put('accounts', { id: alice.id, noSharing: true });
  await changed();
  ok('nothing of a suspended maker is shown', (await col.listPublicCollections(db)).length === 0 && (await col.getPublicCollection(db, 'moonlit-nights')) === null);
  await db.put('accounts', { id: alice.id });
  await changed();
  const pair = [await theme(alice.id, 'Pair One', 'www.youtube.com'), await theme(alice.id, 'Pair Two', 'www.twitch.tv')];
  for (let i = 0; i < col.COLLECTION_LIMITS.perPerson - 2; i++) await col.saveCollection(db, alice.id, { title: `Set ${i}`, themeIds: pair });
  await throwsStatus('there is a most one person can have', 400, () => col.saveCollection(db, alice.id, { title: 'One too many', themeIds: pair }));
  await col.deleteCollection(db, alice.id, made.id);
  ok('deleted: gone, its address free, its themes still published', (await db.get('collections', made.id)) === null && (await db.get('collectionSlugs', 'moonlit-nights')) === null && (await themes.listPublishedThemes(db)).items.some((t) => t.id === yt));
  await col.reportCollection(db, alice.id, (await col.saveCollection(db, bob.id, { title: 'Bob’s pair', themeIds: [bobs, await theme(bob.id, 'Bob’s YouTube', 'www.youtube.com')] })).id, 'This is a test report of it.');
  await col.forgetCollectionsOf(db, alice.id);
  ok('an account that goes takes its collections, and its reports no longer name it', (await db.find('collections', ['ownerId', '==', alice.id])).length === 0 && (await db.find('collectionReports', null)).every((r) => r.reporterId === null));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error('TEST CRASHED', e);
  process.exit(2);
});
