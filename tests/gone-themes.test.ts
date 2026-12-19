// A theme that was public and is gone leaves a small record (web/src/lib/repo/gone.ts): someone who still has it
// installed can report it, the moderators can block its exact pictures for good and pause its maker, and when the maker's
// account is deleted the record knows them only by the one-way mark of their address.
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as themes from '../web/src/lib/repo/themes';
import { decideGone, findGone, listGoneReports, reportGone } from '../web/src/lib/repo/gone';
import { closeAccount } from '../web/src/lib/close-account';
import type { Theme } from '../web/src/lib/tables';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};
const why = (p: Promise<unknown>): Promise<string> => p.then(() => '', (e: Error) => e.message);
const NOW = Date.UTC(2026, 11, 19, 12);

(async () => {
  const db = testDb();
  await db.put('config', { id: 'admins', emails: ['admin@example.com'] });
  const admin = await accounts.createUser(db, { email: 'admin@example.com' });
  const maker = await accounts.createUser(db, { email: 'maker@example.com' });
  const fan = await accounts.createUser(db, { email: 'fan@example.com' });
  const theme = (id: string, slug: string, over: Partial<Theme> = {}): Theme =>
    ({
      id, ownerId: maker.id, slug, title: 'Cosy Forest', description: '', hostname: 'example.com', tags: [], appearance: 'light', status: 'published', license: 'cc0', compatNotes: '', unpublishedBy: null, hiddenAt: null,
      clearedVersionId: null, currentVersionId: `${id}-v2`,
      versions: [{ id: `${id}-v2`, version: 2, state: 'published', publishedAt: NOW - 5000, changeNotes: '', cssHash: 'c2', pictures: ['hash-b', 'hash-c'] }, { id: `${id}-v1`, version: 1, state: 'retired', publishedAt: NOW - 9000, changeNotes: '', cssHash: 'c1', pictures: ['hash-a'] }],
      previews: [], saves: 0, check: null, createdAt: NOW - 10_000, updatedAt: NOW - 5000, publishedAt: NOW - 9000, previewIds: [], pictures: ['hash-b', 'hash-c'], appealed: false, ...over,
    }) as unknown as Theme;
  const T1 = '11111111-1111-4111-8111-111111111111';
  const T2 = '22222222-2222-4222-8222-222222222222';
  const T3 = '33333333-3333-4333-8333-333333333333';
  await db.put('themes', theme(T1, 'cosy-forest'));
  await db.put('themes', theme(T2, 'never-public', { status: 'draft', publishedAt: null, versions: [{ id: `${T2}-v1`, version: 1, state: 'draft', publishedAt: null, changeNotes: '', cssHash: 'd', pictures: ['hash-x'] }], pictures: ['hash-x'] } as Partial<Theme>));
  await db.put('themes', theme(T3, 'second-theme', { pictures: ['hash-d'], versions: [{ id: `${T3}-v1`, version: 1, state: 'published', publishedAt: NOW - 100, changeNotes: '', cssHash: 'e', pictures: ['hash-d'] }] } as Partial<Theme>));

  // ---- deleting a theme
  await themes.deleteTheme(db, maker.id, T1);
  await themes.deleteTheme(db, maker.id, T2);
  const left = await db.get('goneThemes', T1);
  ok('a theme that was public leaves a record when it is deleted: which it was, the fingerprints of every picture it ever had, when, and its maker', !!left && left.slug === 'cosy-forest' && left.hostname === 'example.com' && [...left.pictures].sort().join() === 'hash-a,hash-b,hash-c' && left.uid === maker.id && left.marks.length === 0 && left.deletedAt > 0, left);
  ok('...nothing of the theme itself: no stylesheet, no title, no description', !/Cosy Forest|css|description/i.test(JSON.stringify(Object.keys(left ?? {}))) && !JSON.stringify(left).includes('Cosy Forest'), left);
  ok('...and the theme is gone', (await db.get('themes', T1)) === null);
  await db.put('slugs', { id: 'cosy-forest', to: T1 });
  await db.put('themes', theme('44444444-4444-4444-8444-444444444444', 'kept-link'));
  await db.put('slugs', { id: 'kept-link', to: '44444444-4444-4444-8444-444444444444' });
  await themes.deleteTheme(db, maker.id, '44444444-4444-4444-8444-444444444444');
  ok('its link stays its own: no later theme can be given it', (await db.get('slugs', 'kept-link'))?.to === '44444444-4444-4444-8444-444444444444');
  ok('a theme that was never public leaves none', (await db.get('goneThemes', T2)) === null);

  // ---- finding it again, the ways a person might have it
  ok('it is found by its id, its old link, or the end of that link', (await findGone(db, T1))?.id === T1 && (await findGone(db, 'https://webwhimsy.com/themes/cosy-forest#report'))?.id === T1 && (await findGone(db, 'cosy-forest'))?.id === T1 && (await findGone(db, '/themes/cosy-forest/'))?.id === T1);
  ok('...and something that never was is not', (await findGone(db, 'no-such-theme')) === null && (await findGone(db, '')) === null && (await findGone(db, T2)) === null);

  // ---- reporting it
  ok('a report needs someone signed in, and a few words', /sign in|could not be found|Please/i.test(await why(reportGone(db, null, T1, 'it shows something terrible'))) && /few words/.test(await why(reportGone(db, fan.id, T1, 'bad'))));
  ok('a theme that never was cannot be reported', /could not be found/.test(await why(reportGone(db, fan.id, 'no-such-theme', 'it shows something terrible'))));
  const r1 = await reportGone(db, fan.id, 'https://webwhimsy.com/themes/cosy-forest', 'One of its pictures shows something terrible.', NOW);
  const r2 = await reportGone(db, fan.id, T1, 'Saying it again, in other words.', NOW);
  ok('someone who still has it reports it; saying it again is the same report', !r1.duplicate && r2.duplicate && r2.id === r1.id);
  ok('only moderators see such reports', /Moderators only/.test(await why(listGoneReports(db, fan.id))));
  let list = await listGoneReports(db, admin.id);
  ok('the moderators see it: the record, the report, and that its maker has an account now', list.length === 1 && list[0].themeId === T1 && list[0].pictures === 3 && list[0].reports.length === 1 && /terrible/.test(list[0].reports[0].detail) && list[0].makers.length === 1 && list[0].makers[0].uid === maker.id && !list[0].blocked, list);

  // ---- the moderators' decision
  ok('only a moderator decides', /Moderators only/.test(await why(decideGone(db, fan.id, T1, 'block', ''))));
  // (one of its pictures is refused already, for a reason of its own)
  await db.put('refusedPictures', { id: 'hash-c', reason: 'refused when it was uploaded', createdAt: 5 });
  await decideGone(db, admin.id, T1, 'block', 'described clearly', NOW);
  const blocked = await Promise.all(['hash-a', 'hash-b', 'hash-c'].map((h) => db.get('refusedPictures', h)));
  ok('block: its exact pictures can never be uploaded again (one refused before keeps its own reason)', blocked.every((b) => !!b) && /reported for child safety/.test(blocked[0]!.reason) && blocked[2]!.reason === 'refused when it was uploaded' && (await db.get('refusedPictures', 'hash-d')) === null, blocked);
  ok('...its maker may not share, and their account cannot be deleted meanwhile', (await db.get('people', maker.id))?.sharingPaused === `gone:${T1}` && /can’t be deleted right now/.test(await why(closeAccount(db, maker.id, { cancelPlan: false }))));
  const afterBlock = await listGoneReports(db, admin.id);
  ok('...the report is closed as acted on, and the theme stays in the moderators’ sight as blocked (so the block can be lifted)', afterBlock.length === 1 && afterBlock[0].blocked && afterBlock[0].reports.length === 0 && (await db.get('reports', r1.id))?.status === 'actioned' && (await db.get('goneThemes', T1))?.blockedAt === NOW, afterBlock);
  await decideGone(db, admin.id, T1, 'lift', 'a mistake', NOW);
  ok('lift: both are taken back, and it leaves the moderators’ list', (await db.get('refusedPictures', 'hash-a')) === null && !(await db.get('people', maker.id))?.sharingPaused && !(await db.get('goneThemes', T1))?.blockedAt && (await listGoneReports(db, admin.id)).length === 0);
  ok('...a picture that was refused for another reason stays refused', (await db.get('refusedPictures', 'hash-c'))?.reason === 'refused when it was uploaded');

  // ---- two removed themes of one maker blocked at once (they share a picture)
  const T5 = '55555555-5555-4555-8555-555555555555';
  await db.put('themes', theme(T5, 'shares-a-picture', { pictures: ['hash-a', 'hash-e'], versions: [{ id: `${T5}-v1`, version: 1, state: 'published', publishedAt: NOW - 50, changeNotes: '', cssHash: 'f', pictures: ['hash-a', 'hash-e'] }] } as Partial<Theme>));
  await themes.deleteTheme(db, maker.id, T5);
  await decideGone(db, admin.id, T1, 'block', '', NOW);
  await decideGone(db, admin.id, T5, 'block', '', NOW);
  ok('both are blocked: the maker is paused (for the first), every picture of both refused', (await db.get('people', maker.id))?.sharingPaused === `gone:${T1}` && !!(await db.get('refusedPictures', 'hash-a')) && !!(await db.get('refusedPictures', 'hash-e')));
  await decideGone(db, admin.id, T1, 'lift', '', NOW);
  ok('lifting the first: the picture the other one has too stays refused, and the maker stays paused, for the other', !!(await db.get('refusedPictures', 'hash-a')) && (await db.get('refusedPictures', 'hash-b')) === null && (await db.get('people', maker.id))?.sharingPaused === `gone:${T5}`, [await db.get('refusedPictures', 'hash-a'), (await db.get('people', maker.id))?.sharingPaused]);
  await decideGone(db, admin.id, T5, 'lift', '', NOW);
  ok('lifting the other too: nothing of either is left', (await db.get('refusedPictures', 'hash-a')) === null && (await db.get('refusedPictures', 'hash-e')) === null && !(await db.get('people', maker.id))?.sharingPaused);

  // ---- the maker deletes their account: the records know them only by the mark of their address
  await db.put('accounts', { id: maker.id, plan: 'free', claimKey: 'mark-of-maker' });
  await db.put('claims', { id: 'mark-of-maker', uid: maker.id, intro: 0, themes: 0, at: 1 });
  await closeAccount(db, maker.id, { cancelPlan: false });
  const after1 = await db.get('goneThemes', T1);
  const after3 = await db.get('goneThemes', T3);
  ok('deleting the account leaves a record of each of its public themes, the one deleted before too', !!after1 && !!after3 && (await db.get('themes', T3)) === null && after3.pictures.join() === 'hash-d', [after1, after3]);
  ok('...which no longer name the account: only the one-way mark of its address', after1?.uid === '' && after3?.uid === '' && after1.marks.join() === 'mark-of-maker' && after3.marks.join() === 'mark-of-maker' && !JSON.stringify([after1, after3]).includes('maker@example.com') && !JSON.stringify([after1, after3]).includes(maker.id), [after1, after3]);
  await reportGone(db, fan.id, 'second-theme', 'This one too: a picture in it is terrible.', NOW);
  list = await listGoneReports(db, admin.id);
  ok('a report after that: the moderators see its maker has no account now', list.length === 1 && list[0].themeId === T3 && list[0].makers.length === 0, list);

  // the same person comes back (the server holds their address's record under the same mark)
  const back = await accounts.createUser(db, { email: 'maker@example.com' });
  await db.put('accounts', { id: back.id, plan: 'free', claimKey: 'mark-of-maker' });
  await db.put('claims', { id: 'mark-of-maker', uid: back.id, intro: 0, themes: 0, at: 2 });
  list = await listGoneReports(db, admin.id);
  ok('...and when the same person has an account again, it is found by that mark', list[0].makers.length === 1 && list[0].makers[0].uid === back.id, list[0].makers);
  await decideGone(db, admin.id, T3, 'block', '', NOW);
  ok('...and blocking pauses that account, and refuses the pictures', (await db.get('people', back.id))?.sharingPaused === `gone:${T3}` && !!(await db.get('refusedPictures', 'hash-d')));
  await reportGone(db, fan.id, T1, 'And the first one again.', NOW);
  await decideGone(db, admin.id, T1, 'dismiss', 'nothing to go on', NOW);
  const end = await listGoneReports(db, admin.id);
  ok('dismiss: the report is closed and nothing else happens', (await db.get('refusedPictures', 'hash-a')) === null && !end.some((g) => g.themeId === T1) && end.every((g) => g.blocked));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
