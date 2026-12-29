import { mkdtempSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

// Point uploads at a throwaway directory BEFORE the modules read it.
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-test-'));

import type { Table } from '../web/src/lib/db';
import { testDb } from './support/library-db';
import * as accounts from '../web/src/lib/repo/accounts';
import * as themes from '../web/src/lib/repo/themes';
import * as moderation from '../web/src/lib/repo/moderation';
import * as copyright from '../web/src/lib/repo/copyright';
import { checkRateLimit, enforceRateLimit } from '../web/src/lib/ratelimit';
import { processImage, sniffImage, storeMedia, readMedia, requireOwnMedia } from '../web/src/lib/media';
import { AppError, compareVersions, normalizeTags, slugify, validateUsername } from '../web/src/lib/validation';
import { versionHash } from '../theme-core/src';
import { publishViaReview } from './support/review';
import * as review from '../web/src/lib/review/admin';
import { escalateReport, reportChildSafety } from '../web/src/lib/safety/incidents';
import type { Report } from '../web/src/lib/tables';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
/** Asserts a call throws an AppError with the given HTTP status. */
async function throwsStatus(name: string, status: number, fn: () => unknown) {
  try {
    await fn();
    ok(name, false, 'did not throw');
  } catch (e) {
    ok(name, e instanceof AppError && e.status === status, e instanceof AppError ? `${e.status} ${e.message}` : String(e));
  }
}

const GOOD_CSS = 'body{background:#faf6ee;color:#3b2f3f}a{color:#7b4b94}';
const meta = (over: Record<string, unknown> = {}) => ({
  title: 'Paper Trail', description: 'Warm paper tones.', hostname: 'en.wikipedia.org', tags: ['warm', 'paper'], appearance: 'light', license: 'cc-by-4.0', compatNotes: '', ...over,
});
const ver = (over: Record<string, unknown> = {}) => ({ css: GOOD_CSS, pathScope: { mode: 'prefix', paths: ['/wiki'] }, changeNotes: 'first', ...over });

async function png(w = 800, h = 500, color = '#ffffff') {
  return sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();
}

(async () => {
  const db = testDb();
  const admins = (...emails: string[]) => db.put('config', { id: 'admins', emails });
  const none = async (table: Table, field: string, value: string) => (await db.find(table, null)).every((x) => (x as unknown as Record<string, unknown>)[field] !== value);
  const mk = (email: string) => accounts.createUser(db, { email });
  const alice = await mk('alice@example.com');
  const bob = await mk('bob@example.com');
  const mod = await mk('mod@example.com');
  await admins('MOD@example.com');
  // (these tests publish many themes in a row: more than one person could submit in a day)
  await db.put('config', { id: 'moderation', moderation: { perDay: 500, outstanding: 100 } });

  // =================================================================== accounts + privacy
  const ap = (await accounts.getProfile(db, alice.id))!;
  ok('new profiles get a cheerful made-up handle, not the email name', /^[a-z]+-[a-z]+-\d{2}$/.test(ap.username) && ap.username.length <= 24 && !ap.username.includes('alice'), ap.username);
  ok('profile objects carry no email', !('email' in ap) && !JSON.stringify(ap).includes('example.com'));
  ok('signing in again makes no second account', (await accounts.createUser(db, { id: alice.id, email: 'alice@example.com', name: 'Other' })).id === alice.id && (await accounts.getProfile(db, alice.id))!.username === ap.username);
  await throwsStatus('invalid email is rejected', 400, () => accounts.createUser(db, { email: 'not-an-email' }));
  ok('the admins are the moderators, however their email is written', (await accounts.getUserById(db, mod.id))!.role === 'moderator' && (await accounts.getUserById(db, alice.id))!.role === 'user');
  await admins('mod@example.com', 'bob@example.com');
  ok('someone added to them is one at once', (await accounts.getUserById(db, bob.id))!.role === 'moderator');
  await admins('mod@example.com');
  ok('...and someone taken off is one no longer', (await accounts.getUserById(db, bob.id))!.role === 'user');

  // =================================================================== the door
  const inside = (email: string) => accounts.letIn(db, email);
  ok('closed until it is said to be open; admins are let in', !(await inside('x@example.com')) && (await inside('mod@example.com')));
  await db.put('config', { id: 'door', open: false, emails: ['Tester@example.com'] });
  ok('testers are let in', (await inside('tester@example.com')) && !(await inside('x@example.com')));
  await db.put('config', { id: 'door', open: true, emails: [] });
  ok('open: everyone is', await inside('x@example.com'));

  const up = (await accounts.updateProfile(db, alice.id, { username: 'Alice_Art', displayName: 'Alice', bio: 'I like paper.' }));
  ok('profile update normalizes username to lowercase', up.username === 'alice_art' && up.displayName === 'Alice');
  await throwsStatus('taken username is a 409', 409, () => accounts.updateProfile(db, bob.id, { username: 'ALICE_ART', displayName: 'Bob', bio: '' }));
  for (const bad of ['ab', 'a'.repeat(25), 'has space', 'UPPER!!', '-lead', 'admin', 'whimsyweb', 'login']) {
    await throwsStatus(`username ${JSON.stringify(bad)} is rejected`, 400, () => validateUsername(bad));
  }
  await throwsStatus('empty display name is rejected', 400, () => accounts.updateProfile(db, bob.id, { username: 'bobby', displayName: '   ', bio: '' }));
  const ctl = (await accounts.updateProfile(db, bob.id, { username: 'bobby', displayName: 'Bo\u0000b‮', bio: 'x'.repeat(500) }));
  ok('control/bidi characters are stripped and the bio is capped', ctl.displayName === 'Bob' && ctl.bio.length === 280, ctl);

  // =================================================================== drafts are private
  // its own CSS: a moderator takes this theme down later, and its owner may not publish that CSS again
  const d = await themes.createDraft(db, alice.id, meta(), ver({ css: 'body{background:#f4ecdc;color:#3b2f3f}' }));
  ok('a new draft is created in draft status with a valid version 1', d.status === 'draft' && d.draft?.version === 1 && d.draft.validationStatus === 'valid', d);
  ok('slug derives from the title', d.slug === 'paper-trail');
  const d2 = await themes.createDraft(db, alice.id, meta(), ver());
  ok('same title gets a unique slug', d2.slug === 'paper-trail-2', d2.slug);
  ok('the gallery never lists drafts', (await themes.listPublishedThemes(db)).total === 0);
  ok('a draft slug resolves to nothing for the public', (await themes.getPublishedThemeBySlug(db, d.slug)) === null);
  await throwsStatus('a stranger gets 404 (not 403) for someone else\'s draft', 404, () => themes.getThemeForOwner(db, bob.id, d.id));
  ok('the extension payload endpoint does not serve drafts', (await themes.getVersionPayload(db, d.id)) === null && (await themes.getVersionPayload(db, d.id, d.draft!.id)) === null);

  // draft with bad CSS is saved but flagged
  const bad = await themes.createDraft(db, alice.id, meta({ title: 'Broken One' }), ver({ css: '@import url(https://evil.example/x.css);a{background:url(https://evil.example/p)}' }));
  ok('an invalid draft is saved, flagged invalid, with specific errors', bad.draft!.validationStatus === 'invalid' && bad.draft!.validationReport.errors.some((e) => e.code === 'import') && bad.draft!.validationReport.errors.some((e) => e.code === 'external-url'), bad.draft!.validationReport);
  await throwsStatus('a private address is rejected', 400, () => themes.createDraft(db, alice.id, meta({ hostname: 'router.local' }), ver()));
  await throwsStatus('a sign-in website is rejected', 400, () => themes.createDraft(db, alice.id, meta({ hostname: 'accounts.google.com' }), ver()));
  await throwsStatus('wildcard hostname is rejected', 400, () => themes.createDraft(db, alice.id, meta({ hostname: '*.wikipedia.org' }), ver()));
  ok('every theme is CC0, whatever license is sent', (await themes.createDraft(db, alice.id, meta({ title: 'Any License', license: 'all-rights-reserved' }), ver())).license === 'cc0');
  await throwsStatus('short title is rejected', 400, () => themes.createDraft(db, alice.id, meta({ title: 'ab' }), ver()));
  const sens = await themes.createDraft(db, alice.id, meta({ title: 'Login Theme' }), ver({ pathScope: { mode: 'prefix', paths: ['/login'] } }));
  ok('a scope covering a sign-in path makes the version invalid', sens.draft!.validationStatus === 'invalid' && sens.draft!.validationReport.errors.some((e) => e.code === 'scope'), sens.draft!.validationReport);

  // =================================================================== ownership
  await throwsStatus('stranger cannot edit metadata', 404, () => themes.updateMeta(db, bob.id, d.id, meta({ title: 'Hijacked' })));
  await throwsStatus('stranger cannot save a draft version', 404, () => themes.saveDraftVersion(db, bob.id, d.id, ver({ css: 'a{color:red}' })));
  await throwsStatus('stranger cannot publish', 404, () => publishViaReview(db, bob.id, d.id, { permissionConfirmed: true }));
  await throwsStatus('stranger cannot delete', 404, () => themes.deleteTheme(db, bob.id, d.id));
  await throwsStatus('stranger cannot unpublish', 404, () => themes.unpublishByOwner(db, bob.id, d.id));
  const ownMedia = (await storeMedia(db, alice.id, await processImage(await png(), 'preview')));
  const bobMedia = (await storeMedia(db, bob.id, await processImage(await png(), 'preview')));
  await throwsStatus('stranger cannot attach previews to your theme', 404, () => themes.addPreview(db, bob.id, d.id, bobMedia.id, 'after', ''));
  await throwsStatus('you cannot attach someone else\'s uploaded image', 403, () => themes.addPreview(db, alice.id, d.id, bobMedia.id, 'after', ''));
  await throwsStatus('attaching a non-existent image is a 404', 404, () => themes.addPreview(db, alice.id, d.id, crypto.randomUUID(), 'after', ''));
  const metaBefore = (await themes.getThemeForOwner(db, alice.id, d.id));
  ok('failed hijack attempts changed nothing', metaBefore.title === 'Paper Trail');
  const upd = (await themes.updateMeta(db, alice.id, d.id, meta({ title: 'Paper Trail', hostname: 'news.ycombinator.com', description: 'Updated.' })));
  ok('the target website cannot be changed after creation', upd.hostname === 'en.wikipedia.org' && upd.description === 'Updated.', upd.hostname);

  // =================================================================== publish checklist
  let pc = (await themes.publishChecks(db, alice.id, d.id, false));
  ok('publish is blocked without a preview and without the permission confirmation', !pc.ok && pc.problems.some((p) => /screenshot/i.test(p)) && pc.problems.some((p) => /right to share/i.test(p)), pc);
  await throwsStatus('server refuses to publish without a preview', 400, () => publishViaReview(db, alice.id, d.id, { permissionConfirmed: true }));
  (await themes.addPreview(db, alice.id, d.id, ownMedia.id, 'after', 'After'));
  await throwsStatus('server refuses to publish without confirming permission', 400, () => publishViaReview(db, alice.id, d.id, { permissionConfirmed: false }));
  await throwsStatus('server refuses to publish invalid CSS', 400, async () => { (await themes.addPreview(db, alice.id, bad.id, ownMedia.id, 'after', '')); return (await publishViaReview(db, alice.id, bad.id, { permissionConfirmed: true })); });

  const pub = (await publishViaReview(db, alice.id, d.id, { permissionConfirmed: true }));
  ok('publishing makes the theme public with version 1 current', pub.status === 'published' && pub.current?.version === 1 && pub.draft === null, pub);
  ok('the published theme appears in the gallery with real data', (await themes.listPublishedThemes(db)).total === 1 && (await themes.getPublishedThemeBySlug(db, 'paper-trail'))?.creator.username === 'alice_art');
  const publicly = (await themes.getPublishedThemeBySlug(db, 'paper-trail'))!.current!;
  ok('public detail never has the CSS', publicly.css === '' && publicly.version === 1);
  ok('public detail never exposes a draft version', (await themes.getPublishedThemeBySlug(db, 'paper-trail'))!.draft === null);

  // =================================================================== versions never change silently
  const p1 = (await themes.getVersionPayload(db, d.id))!;
  ok('extension payload has the full versioned contract', p1.formatVersion === 1 && p1.version === 1 && p1.hostname === 'en.wikipedia.org' && p1.pathScope.mode === 'prefix' && /^[0-9a-f]{64}$/.test(p1.hash) && p1.creator.username === 'alice_art' && !JSON.stringify(p1).includes('example.com'), p1);
  ok('payload hash matches the data', p1.hash === (await versionHash({ hostname: p1.hostname, pathScope: p1.pathScope, css: p1.css })));
  const v2css = 'body{background:#fff8ee}';
  const withDraft = await themes.saveDraftVersion(db, alice.id, d.id, ver({ css: v2css, changeNotes: 'warmer' }));
  ok('editing a published theme creates draft version 2 and leaves version 1 LIVE', withDraft.draft?.version === 2 && withDraft.current?.version === 1 && withDraft.current.css === p1.css, withDraft);
  const stillV1 = (await themes.getVersionPayload(db, d.id))!;
  ok('the extension still receives version 1 while version 2 is a draft', stillV1.version === 1 && stillV1.css === p1.css);
  ok('the public page still shows version 1', (await themes.getPublishedThemeBySlug(db, 'paper-trail'))!.current!.version === 1);
  const again = await themes.saveDraftVersion(db, alice.id, d.id, ver({ css: 'body{background:#fff0e0}' }));
  ok('further edits reuse the same draft version (no version spam)', again.draft?.version === 2 && again.versions.filter((v) => v.state === 'draft').length === 1);
  (await publishViaReview(db, alice.id, d.id, { permissionConfirmed: true }));
  const p2 = (await themes.getVersionPayload(db, d.id))!;
  ok('publishing makes version 2 current', p2.version === 2 && p2.versionId !== p1.versionId && p2.css === 'body{background:#fff0e0}');
  const oldStill = await themes.getVersionPayload(db, d.id, p1.versionId);
  ok('version 1 is retired but still fetchable by id for anyone who installed it, unchanged', oldStill?.version === 1 && oldStill.css === p1.css && oldStill.hash === p1.hash, oldStill);
  ok('a version id from a DIFFERENT theme is not served under this theme', (await themes.getVersionPayload(db, d2.id, p1.versionId)) === null);
  await throwsStatus('nothing left to publish', 400, () => publishViaReview(db, alice.id, d.id, { permissionConfirmed: true }));

  // =================================================================== tampering
  const intact = (await db.get('versions', p2.versionId))!;
  await db.put('versions', { ...intact, css: 'body{background:red}' });
  await throwsStatus('a row whose CSS was altered in the database fails the integrity check and is never served', 500, () => themes.getVersionPayload(db, d.id));
  await db.put('versions', intact);
  ok('...and serving resumes once the data is intact', (await themes.getVersionPayload(db, d.id))?.version === 2);

  // =================================================================== unpublish / republish
  const un = (await themes.unpublishByOwner(db, alice.id, d.id));
  ok('owner can take a theme offline', un.status === 'unpublished' && un.unpublishedBy === 'owner');
  ok('unpublished themes vanish from the gallery and slug lookup', (await themes.listPublishedThemes(db)).total === 0 && (await themes.getPublishedThemeBySlug(db, 'paper-trail')) === null);
  ok('unpublished themes can no longer be newly installed (current or a specific version)', (await themes.getVersionPayload(db, d.id)) === null && (await themes.getVersionPayload(db, d.id, p1.versionId)) === null);
  ok('the owner can still see it in their own list', (await themes.listOwnThemes(db, alice.id)).some((t) => t.id === d.id && t.status === 'unpublished'));
  const re = (await themes.republishByOwner(db, alice.id, d.id));
  ok('the owner can bring back a theme they unpublished', re.status === 'published' && (await themes.getVersionPayload(db, d.id))?.version === 2);

  // =================================================================== Fable review L1: republish edge cases
  const l1 = await pubTheme0();
  async function pubTheme0() {
    const t = await themes.createDraft(db, bob.id, meta({ title: 'Edge Case Theme' }), ver());
    (await themes.addPreview(db, bob.id, t.id, (await storeMedia(db, bob.id, await processImage(await png(), 'preview'))).id, 'after', ''));
    return (await publishViaReview(db, bob.id, t.id, { permissionConfirmed: true }));
  }
  (await themes.unpublishByOwner(db, bob.id, l1.id));
  const l1checks = (await themes.publishChecks(db, bob.id, l1.id, true));
  ok('an owner-unpublished theme with no draft says to use Publish in My themes (no crash)', !l1checks.ok && l1checks.problems.some((p) => /"Publish" in My themes/.test(p)), l1checks);
  await throwsStatus('publish() on it is a clean 400, not a TypeError/500', 400, () => publishViaReview(db, bob.id, l1.id, { permissionConfirmed: true }));
  await themes.saveDraftVersion(db, bob.id, l1.id, ver({ css: 'body{color:#222}', changeNotes: 'tweak' }));
  ok('after editing, an unpublished theme CAN publish its new version', (await themes.publishChecks(db, bob.id, l1.id, true)).ok);
  const l1pub = (await publishViaReview(db, bob.id, l1.id, { permissionConfirmed: true }));
  ok('...and it goes live as version 2', l1pub.status === 'published' && l1pub.current?.version === 2, l1pub.current);
  (await themes.deleteTheme(db, bob.id, l1.id));
  const gone = (await db.find('adminActions', ['targetId', '==', l1.id])).find((a) => a.action === 'deleted');
  ok('deleting a published theme is kept in the moderators\' history (who, and what it was)', !!gone && gone.adminId === bob.id && gone.before.startsWith('published · ') && gone.before.includes(l1pub.title), gone);
  ok('...and in the Notification Center of its maker, without a count or an email', (await db.find('notices', ['userId', '==', bob.id])).some((n) => n.kind === 'deleted' && n.title.includes(l1pub.title) && n.mail === 'off'));

  // =================================================================== Fable review L2: official accounts can edit their profile
  const studio = (await accounts.ensureOfficialAccount(db, { email: 'studio@example.com', username: 'whimsyweb-studio', displayName: 'Web Whimsy Studio', bio: 'Official starter themes.' }));
  const studioAs = (await accounts.updateProfile(db, studio.userId, { username: 'whimsyweb-studio', displayName: 'Web Whimsy Studio ✨', bio: 'Original themes by the team.' }));
  ok('an official account can edit its display name and bio while keeping its handle', studioAs.displayName === 'Web Whimsy Studio ✨' && studioAs.bio.startsWith('Original') && studioAs.username === 'whimsyweb-studio' && studioAs.official, studioAs);
  const reservedOfficial = (await accounts.ensureOfficialAccount(db, { email: 'brand@example.com', username: 'whimsyweb', displayName: 'Web Whimsy', bio: '' }));
  const keepsReserved = (await accounts.updateProfile(db, reservedOfficial.userId, { username: 'whimsyweb', displayName: 'Web Whimsy Official', bio: 'x' }));
  ok('an official account with a RESERVED handle can still edit its profile', keepsReserved.username === 'whimsyweb' && keepsReserved.displayName === 'Web Whimsy Official', keepsReserved);
  await throwsStatus('...but cannot switch to a different reserved handle', 400, () => accounts.updateProfile(db, reservedOfficial.userId, { username: 'admin', displayName: 'x', bio: '' }));
  await throwsStatus('a regular user still cannot claim a reserved handle', 400, () => accounts.updateProfile(db, bob.id, { username: 'whimsyweb', displayName: 'Bob', bio: '' }));
  await throwsStatus('a regular user cannot claim the official reserved handle even if they type it exactly', 400, () => accounts.updateProfile(db, bob.id, { username: 'official', displayName: 'Bob', bio: '' }));

  // =================================================================== saves / library
  ok('saving a published theme works and counts', ((await themes.saveTheme(db, bob.id, d.id)), (await themes.isSavedBy(db, bob.id, d.id))) && ((await themes.listPublishedThemes(db)).items[0].saveCount === 1));
  (await themes.saveTheme(db, bob.id, d.id));
  ok('saving twice is harmless (no double count)', (await themes.listPublishedThemes(db)).items[0].saveCount === 1);
  await throwsStatus('cannot save a draft', 404, () => themes.saveTheme(db, bob.id, d2.id));
  ok('saves are private per user', !(await themes.isSavedBy(db, alice.id, d.id)) && (await themes.listSaved(db, alice.id)).length === 0 && (await themes.listSaved(db, bob.id)).length === 1);
  (await themes.unsaveTheme(db, bob.id, d.id));
  ok('removing from the collection leaves the theme itself intact', !(await themes.isSavedBy(db, bob.id, d.id)) && (await themes.getPublishedThemeBySlug(db, 'paper-trail')) !== null);
  (await themes.saveTheme(db, bob.id, d.id));

  // =================================================================== a report alone hides nothing; an admin can, at once
  const DAY = 24 * 3600_000;
  const visible = async () => (await themes.getPublishedThemeBySlug(db, 'paper-trail')) !== null;
  const rep0 = await moderation.createReport(db, bob.id, d.id, 'security', 'It hides the nav');
  ok('a report goes to the queue, and hides nothing by itself', !rep0.hidden && (await visible()) && (await moderation.listReports(db, mod.id)).length === 1);
  ok('...recording the version that was reported', (await db.get('reports', rep0.id))?.versionId === (await db.get('themes', d.id))?.currentVersionId);
  await throwsStatus('reporting needs an account', 401, () => moderation.createReport(db, null, d.id, 'broken', 'It breaks the page'));
  await throwsStatus('only admins can hide a theme', 403, () => review.suspendTheme(db, bob.id, d.id, { reason: 'I do not like it at all', confirm: 'on' }));
  await review.suspendTheme(db, mod.id, d.id, { reason: 'Looking into the report', confirm: 'on' });
  ok('an admin hides it at once: not listed, not installable', !(await visible()) && (await themes.listPublishedThemes(db)).items.every((t) => t.id !== d.id) && (await themes.getVersionPayload(db, d.id)) === null);
  await throwsStatus('...and its owner cannot bring it back', 403, () => themes.republishByOwner(db, alice.id, d.id));
  const seen = (await moderation.listReports(db, mod.id))[0];
  ok('the moderator sees it is hidden, and what it does', seen.hidden && seen.css.includes('body'));
  (await moderation.resolveReport(db, mod.id, seen.id, 'dismiss', 'fine'));
  ok('found fine, it is back', (await visible()) && (await themes.getVersionPayload(db, d.id)) !== null);

  // =================================================================== a report of sexual content hides at once, within limits
  {
    const sexual = (who: string, id: string) => moderation.createReport(db, who, id, 'inappropriate', 'Nudity or sexual content: in the header picture', Date.now(), { hide: 'sexual' });
    const again = await sexual(bob.id, d.id);
    ok('sexual content, on a version an admin cleared after review: not hidden again, and the queue says why', !again.hidden && (await visible()) && (await db.get('reports', again.id))?.whyNotHidden === 'cleared');
    await db.drop('reports');
    const hot = await themes.createDraft(db, alice.id, meta({ title: 'Hot Header' }), ver({ css: 'body{background:#fde4e4;color:#3b1f2f}' }));
    await themes.addPreview(db, alice.id, hot.id, ownMedia.id, 'after', '');
    await publishViaReview(db, alice.id, hot.id, { permissionConfirmed: true });
    const shown = async () => (await themes.getPublishedThemeBySlug(db, 'hot-header')) !== null;
    // someone whose reports already hid the most themes allowed today, or whose hiding reports were dismissed too often
    const past = (who: string, n: number, over: Partial<Report>) => Promise.all(Array.from({ length: n }, (_, k) => db.put('reports', { id: `past-${who}-${over.hideKind ?? 'any'}-${over.status ?? 'open'}-${k}`, themeId: 'elsewhere', reporterId: who, reason: 'inappropriate', detail: '', status: 'open', createdAt: Date.now() - 3600_000, resolvedBy: null, resolvedAt: null, resolutionNote: null, hid: true, ...over })));
    const carol = await accounts.createUser(db, { email: 'carol@example.com' });
    await past(carol.id, moderation.HIDES_PER_DAY.sexual, {});
    const busy = await sexual(carol.id, hot.id);
    ok('...past their hiding allowance for the day: the report goes to the queue, the theme stays', !busy.hidden && (await shown()) && (await db.get('reports', busy.id))?.whyNotHidden === 'allowance');
    await past(alice.id, moderation.DISMISSED_BEFORE_DISTRUST, { status: 'dismissed', resolvedAt: Date.now() - DAY, createdAt: Date.now() - 2 * DAY });
    const doubted = await moderation.createReport(db, alice.id, hot.id, 'inappropriate', 'Violent, hateful or disturbing: everywhere', Date.now(), { hide: 'violent' });
    ok('...after too many dismissed hiding reports (of either kind): the report goes to the queue, the theme stays', !doubted.hidden && (await shown()) && (await db.get('reports', doubted.id))?.whyNotHidden === 'distrusted');
    const other = await moderation.createReport(db, bob.id, hot.id, 'inappropriate', 'Not suitable for everyone in some other way: the banner', Date.now(), { hide: null });
    ok('content "not suitable in some other way" goes to the queue without hiding', !other.hidden && (await shown()));
    await db.drop('reports');
    const hid = await sexual(bob.id, hot.id);
    const rec = await db.get('reports', hid.id);
    ok('a report of sexual content hides the theme at once: not listed, not installable', !!hid.hidden && !(await shown()) && (await themes.getVersionPayload(db, hot.id)) === null && rec?.hid === true && !rec?.whyNotHidden);
    ok('...the admins are to be emailed about it', rec?.tell === true);
    await throwsStatus('...and its owner cannot bring it back', 403, () => themes.republishByOwner(db, alice.id, hot.id));
    ok('...the queue shows it hidden until an admin decides', (await moderation.listReports(db, mod.id)).some((r) => r.id === hid.id && r.hidden));
    // an admin finds it involves a child
    await throwsStatus('only admins can move a report to child safety', 403, () => escalateReport(db, bob.id, hid.id, ''));
    const { incidentId } = await escalateReport(db, mod.id, hid.id, 'The person pictured looks like a child');
    const i = (await db.get('incidents', incidentId))!;
    const held = (await db.get('themes', hot.id))!;
    ok('"It involves a child": a child safety incident, the theme and its pictures held from everyone, the report out of the ordinary queue', i.classification === 'allegation' && i.access === 'restricted' && held.heldBy === incidentId && (await db.get('media', ownMedia.id))?.heldBy === incidentId && (await db.get('reports', hid.id))?.incidentId === incidentId && (await moderation.listReports(db, mod.id)).length === 0);
    ok('...reported to NCMEC only on an admin’s say', i.report.state === 'assessment');
    await throwsStatus('...and it cannot be moved twice', 409, () => escalateReport(db, mod.id, hid.id, ''));
    ok('a child safety report of a theme already hidden by a report still opens its incident', !!(await reportChildSafety(db, bob.id, hot.id, 'It shows a child in a sexual way', null)).incidentId);
    // violent, hateful or disturbing content: hides too, with its own, lower allowance
    await db.drop('reports');
    await db.put('media', { ...(await db.get('media', ownMedia.id))!, heldBy: null }); // (the screenshot again, held above)
    const grim = await themes.createDraft(db, alice.id, meta({ title: 'Grim Banner' }), ver({ css: 'body{background:#2b2b2b;color:#eaeaea}' }));
    await themes.addPreview(db, alice.id, grim.id, ownMedia.id, 'after', '');
    await publishViaReview(db, alice.id, grim.id, { permissionConfirmed: true });
    const grimShown = async () => (await themes.getPublishedThemeBySlug(db, 'grim-banner')) !== null;
    const violent = (who: string) => moderation.createReport(db, who, grim.id, 'inappropriate', 'Violent, hateful or disturbing: the banner', Date.now(), { hide: 'violent' });
    await past(bob.id, moderation.HIDES_PER_DAY.violent, { hideKind: 'violent' });
    const capped = await violent(bob.id);
    ok(`violent or hateful content, past the reporter's ${moderation.HIDES_PER_DAY.violent} a day: the report goes to the queue, the theme stays`, !capped.hidden && (await grimShown()) && (await db.get('reports', capped.id))?.whyNotHidden === 'allowance');
    // (carol used up today's allowance for sexual content, and has hidden one less than hers for violent content)
    await past(carol.id, moderation.HIDES_PER_DAY.sexual, {});
    await past(carol.id, moderation.HIDES_PER_DAY.violent - 1, { hideKind: 'violent' });
    const v = await violent(carol.id);
    const vr = await db.get('reports', v.id);
    ok('...within it: hidden at once, the admins to be emailed (each kind has its own allowance)', !!v.hidden && !(await grimShown()) && vr?.hid === true && vr?.hideKind === 'violent' && vr?.tell === true);
    const vq = (await moderation.listReports(db, mod.id)).find((r) => r.id === capped.id);
    ok('...the queue says which kind did not hide it, and why', vq?.hideKind === 'violent' && vq?.whyNotHidden === 'allowance');
    await moderation.resolveReport(db, mod.id, v.id, 'dismiss', 'Not violent');
    ok('...found fine, it is back (and that version is cleared)', await grimShown());
    // an admin: no limits, and their report hides even a cleared version
    await past(mod.id, moderation.HIDES_PER_DAY.violent, { hideKind: 'violent' });
    await past(mod.id, moderation.DISMISSED_BEFORE_DISTRUST, { hideKind: 'violent', status: 'dismissed', resolvedAt: Date.now() - DAY });
    await past(mod.id, 60, { hid: false, reason: 'other' });
    const byAdmin = await violent(mod.id);
    ok('an admin’s report has no limits, and hides at once even a cleared version, past any allowance', !!byAdmin.hidden && !(await grimShown()) && !(await db.get('reports', byAdmin.id))?.whyNotHidden);
    await themes.deleteTheme(db, alice.id, grim.id);
    // (cleaned up, for the tests below: as an admin's "Nothing wrong, give it back" would, but left unpublished)
    await db.put('media', { ...(await db.get('media', ownMedia.id))!, heldBy: null });
    await db.put('themes', { ...(await db.get('themes', hot.id))!, heldBy: null, hiddenAt: null });
    await db.drop('incidents');
    await db.drop('incidentLog');
  }
  await db.drop('reports');
  void DAY;
  await db.drop('modLog');

  // =================================================================== moderation
  await throwsStatus('reports of unpublished/draft themes are 404', 404, () => moderation.createReport(db, bob.id, d2.id, 'other', ''));
  await throwsStatus('invalid report reason is rejected', 400, () => moderation.createReport(db, bob.id, d.id, 'because', ''));
  const r1 = (await moderation.createReport(db, bob.id, d.id, 'security', 'It hides the nav'));
  const r1b = (await moderation.createReport(db, bob.id, d.id, 'security', 'again'));
  ok('a repeat open report by the same user is idempotent', r1.id === r1b.id && r1b.duplicate);
  const r1c = await moderation.createReport(db, bob.id, d.id, 'misleading', 'Its screenshots are of another website');
  ok('...but the same person reporting it for something else is a report of its own', !r1c.duplicate && r1c.id !== r1.id, r1c);
  const r2 = (await moderation.createReport(db, mod.id, d.id, 'broken', ''));
  ok('another person’s report is its own', !!r2.id && !r2.duplicate);
  await throwsStatus('regular users cannot list reports', 403, () => moderation.listReports(db, alice.id));
  await throwsStatus('anonymous cannot list reports', 401, () => moderation.listReports(db, null));
  await throwsStatus('regular users cannot resolve reports', 403, () => moderation.resolveReport(db, alice.id, r1.id, 'unpublish', ''));
  await throwsStatus('regular users cannot read the moderation log', 403, () => moderation.listModerationLog(db, bob.id));
  const open = (await moderation.listReports(db, mod.id));
  ok('moderators see open reports with usernames and no emails', open.length === 3 && open[0].ownerUsername === 'alice_art' && !JSON.stringify(open).includes('@example.com'), open);
  (await moderation.resolveReport(db, mod.id, r1.id, 'unpublish', 'Hides navigation'));
  const removedNotice = (await db.find('notices', ['userId', '==', alice.id])).find((n) => n.kind === 'removed' && n.themeId === d.id);
  ok('its maker is told it was removed, without the admin’s internal note', !!removedNotice && !JSON.stringify(removedNotice).includes('Hides navigation'), removedNotice);
  ok('actioning a report unpublishes the theme by moderation and closes every open report on it', (await themes.getThemeForOwner(db, alice.id, d.id)).status === 'unpublished' && (await themes.getThemeForOwner(db, alice.id, d.id)).unpublishedBy === 'moderation' && (await moderation.listReports(db, mod.id)).length === 0, (await moderation.listReports(db, mod.id, 'all')).map((r) => r.status));
  const modName = (await accounts.getProfile(db, mod.id))!.username;
  ok('the action is written to the audit log', (await moderation.listModerationLog(db, mod.id)).some((l) => l.action === 'unpublish' && l.themeTitle === 'Paper Trail' && l.note === 'Hides navigation' && l.actor === modName));
  ok('a moderated theme can no longer be installed', (await themes.getVersionPayload(db, d.id)) === null);
  await throwsStatus('the owner cannot republish a moderated theme', 403, () => themes.republishByOwner(db, alice.id, d.id));
  await throwsStatus('...and publish checks say so', 400, () => publishViaReview(db, alice.id, d.id, { permissionConfirmed: true }));
  const copy = await themes.createDraft(db, alice.id, meta({ title: 'Paper Trail again' }), ver({ css: 'body{background:#f4ecdc;color:#3b2f3f}' }));
  (await themes.addPreview(db, alice.id, copy.id, ownMedia.id, 'after', ''));
  await throwsStatus('…nor can its owner publish the same CSS again as a new theme', 400, () => publishViaReview(db, alice.id, copy.id, { permissionConfirmed: true }));
  (await themes.deleteTheme(db, alice.id, copy.id));
  await throwsStatus('handling an already-handled report is a 409', 409, () => moderation.resolveReport(db, mod.id, r2.id, 'dismiss', ''));
  ok('the saver still sees it in their library, now marked unavailable', (await themes.listSaved(db, bob.id)).some((t) => t.id === d.id && t.status === 'unpublished'));
  // a fresh theme: dismiss path
  const d3 = await themes.createDraft(db, alice.id, meta({ title: 'Quiet Focus', hostname: 'en.wikipedia.org' }), ver({ css: 'body{background:#eef2f6}' }));
  (await themes.addPreview(db, alice.id, d3.id, ownMedia.id, 'after', ''));
  (await publishViaReview(db, alice.id, d3.id, { permissionConfirmed: true }));
  const r3 = (await moderation.createReport(db, bob.id, d3.id, 'other', 'meh'));
  (await moderation.resolveReport(db, mod.id, r3.id, 'dismiss', 'Looks fine'));
  ok('dismissing leaves the theme published and logs it', (await themes.getPublishedThemeBySlug(db, d3.slug)) !== null && (await moderation.listModerationLog(db, mod.id)).some((l) => l.action === 'dismiss'));
  (await moderation.moderatorUnpublish(db, mod.id, d3.id, 'direct action'));
  ok('a moderator can unpublish directly (audited)', (await themes.getPublishedThemeBySlug(db, d3.slug)) === null && (await moderation.listModerationLog(db, mod.id))[0].action === 'unpublish');
  await throwsStatus('regular users cannot moderator-unpublish', 403, () => moderation.moderatorUnpublish(db, bob.id, d3.id, ''));

  // =================================================================== search / filters / pagination
  const pubTheme = async (user: typeof alice, over: Record<string, unknown>, css = GOOD_CSS) => {
    const t = await themes.createDraft(db, user.id, meta(over), ver({ css }));
    (await themes.addPreview(db, user.id, t.id, (await storeMedia(db, user.id, await processImage(await png(), 'preview'))).id, 'after', ''));
    return (await publishViaReview(db, user.id, t.id, { permissionConfirmed: true }));
  };
  const hn = await pubTheme(bob, { title: 'Terminal Green', hostname: 'news.ycombinator.com', appearance: 'dark', tags: ['terminal', 'green'], description: 'Restrained terminal look.' });
  const hn2 = await pubTheme(bob, { title: 'Sunday Edition', hostname: 'news.ycombinator.com', appearance: 'light', tags: ['newspaper'], description: 'Newspaper-like.' });
  const gh = await pubTheme(bob, { title: '100% Contrast_Mode', hostname: 'github.com', appearance: 'mixed', tags: ['contrast'], description: 'Clear borders' });
  const names = async (o: themes.ListOptions) => (await themes.listPublishedThemes(db, o)).items.map((t) => t.title).sort();
  ok('search matches titles', (await names({ q: 'terminal' })).join() === 'Terminal Green');
  ok('search matches descriptions', (await names({ q: 'newspaper-like' })).join() === 'Sunday Edition');
  ok('search matches tags', (await names({ q: 'contrast' })).includes('100% Contrast_Mode'));
  ok('search matches the friendly site name ("hacker")', (await names({ q: 'hacker' })).join() === 'Sunday Edition,Terminal Green', (await names({ q: 'hacker' })));
  ok('search matches the hostname', (await names({ q: 'github' })).join() === '100% Contrast_Mode');
  ok('search matches the creator name', (await names({ q: 'bo' })).length >= 3);
  ok('a lone "%" is escaped and does NOT match everything', (await names({ q: '%' })).join() === '100% Contrast_Mode', (await names({ q: '%' })));
  ok('a lone "_" is escaped too', (await names({ q: '_' })).join() === '100% Contrast_Mode', (await names({ q: '_' })));
  ok('a SQL-ish query is just text', (await names({ q: "'; DROP TABLE themes;--" })).length === 0 && (await themes.listPublishedThemes(db)).total >= 3);
  ok('filter by website', (await names({ hostname: 'news.ycombinator.com' })).join() === 'Sunday Edition,Terminal Green');
  ok('filter by appearance', (await names({ appearance: 'dark' })).join() === 'Terminal Green' && (await names({ appearance: 'mixed' })).join() === '100% Contrast_Mode');
  ok('filter by tag', (await names({ tag: 'green' })).join() === 'Terminal Green');
  ok('filter by kind, on top of a tag', (await names({ kind: 'terminal' })).join() === 'Terminal Green' && (await names({ kind: 'terminal', tag: 'newspaper' })).length === 0);
  ok('combined filters intersect', (await names({ hostname: 'news.ycombinator.com', appearance: 'light' })).join() === 'Sunday Edition');
  (await themes.saveTheme(db, alice.id, hn.id));
  (await themes.saveTheme(db, mod.id, hn.id));
  (await themes.saveTheme(db, bob.id, hn.id));
  (await themes.saveTheme(db, alice.id, hn2.id));
  const bySaved = (await themes.listPublishedThemes(db, { sort: 'saved' })).items;
  ok('"most saved" uses real counts (3, then 1)', bySaved[0].title === 'Terminal Green' && bySaved[0].saveCount === 3 && bySaved[1].title === 'Sunday Edition' && bySaved[1].saveCount === 1, bySaved.map((t) => [t.title, t.saveCount]));
  // our curation (Theme.rank) comes before saves in "most saved", and changes nothing else
  const rank = async (id: string, r: number | null) => {
    await db.put('themes', { ...(await db.get('themes', id))!, rank: r });
    await db.put('gallery', { id: 'rev', to: `rank-${id}-${r}` }); // (as setting a rank in production does: the gallery changed)
  };
  await rank(gh.id, 1);
  await rank(hn2.id, 2);
  const curated = (await themes.listPublishedThemes(db, { sort: 'saved' })).items;
  ok('"most saved" puts ranked themes first, lowest rank first, then real saves', curated.map((t) => t.title).slice(0, 3).join() === '100% Contrast_Mode,Sunday Edition,Terminal Green' && curated[0].saveCount === 0, curated.map((t) => [t.title, t.saveCount]));
  ok('a rank is never shown on a card', !curated.some((t) => 'rank' in t));
  const newest = (await themes.listPublishedThemes(db, { sort: 'recent', pageSize: 100 })).items;
  ok('"newest" ignores the rank', newest.every((t, i) => i === 0 || newest[i - 1].publishedAt! >= t.publishedAt!), newest.map((t) => t.title));
  await rank(gh.id, null);
  await rank(hn2.id, null);
  ok('"recently added" is newest first', (await themes.listPublishedThemes(db, { sort: 'recent', pageSize: 100 })).items[0].publishedAt! >= (await themes.listPublishedThemes(db, { sort: 'recent', pageSize: 100 })).items.at(-1)!.publishedAt!);
  for (let i = 0; i < 14; i++) await pubTheme(bob, { title: `Filler ${i}`, hostname: 'github.com' });
  const pg1 = (await themes.listPublishedThemes(db, { pageSize: 5, page: 1 }));
  const pg2 = (await themes.listPublishedThemes(db, { pageSize: 5, page: 2 }));
  ok('pagination reports total and pages', pg1.total >= 17 && pg1.pages === Math.ceil(pg1.total / 5) && pg1.items.length === 5 && pg2.items.length === 5, [pg1.total, pg1.pages]);
  ok('pages do not overlap', pg1.items.every((a) => !pg2.items.some((b) => b.id === a.id)));
  const past = await themes.listPublishedThemes(db, { pageSize: 5, page: 999 });
  ok('a page past the end shows the last page (not an empty one)', past.page === past.pages && past.items.length > 0, past);
  ok('absurd page size is clamped', (await themes.listPublishedThemes(db, { pageSize: 100000 })).pageSize === 48 && (await themes.listPublishedThemes(db, { pageSize: -5 })).pageSize === 1);
  const facets = (await themes.galleryFacets(db));
  ok('facets only list websites/tags that have published themes (and never the moderated one\'s tags)', facets.hostnames.every((h) => h.count > 0) && facets.tags.find((t) => t.tag === 'paper')?.count === 14 /* the 14 fillers; the moderated theme is not counted */ && facets.tags.some((t) => t.tag === 'terminal'), facets);
  ok('a creator page lists only their PUBLISHED themes', (await themes.listThemesByCreator(db, 'bobby')).every((t) => t.status === 'published') && (await themes.listThemesByCreator(db, 'alice_art')).length === 0);
  ok('featured is real data (most saved first)', (await themes.listFeatured(db, 3))[0].title === 'Terminal Green');
  ok('previews appear on cards', !!(await themes.listPublishedThemes(db, { q: 'terminal' })).items[0].previewMediaId);

  // =================================================================== suspending someone
  const suspend = async (frozen: boolean) => {
    await db.put('accounts', { id: bob.id, noSharing: frozen });
    await db.put('gallery', { id: 'rev', to: crypto.randomUUID() });
  };
  const bobsMedia = (await themes.listPublishedThemes(db, { q: 'terminal' })).items[0].previewMediaId!;
  const shownOfBob = async () => [(await themes.listThemesByCreator(db, 'bobby')).length > 0, (await themes.getPublishedThemeBySlug(db, hn.slug)) !== null, (await themes.getVersionPayload(db, hn.id)) !== null, await themes.mediaVisibleTo(db, bobsMedia, null), (await accounts.getProfileByUsername(db, 'bobby')) !== null, (await themes.listSaved(db, alice.id)).some((t) => t.id === hn.id && t.status === 'published')];
  const wasShown = await shownOfBob();
  await suspend(true);
  ok('nothing of someone suspended is shown', wasShown.every(Boolean) && !(await shownOfBob()).some(Boolean), [wasShown, await shownOfBob()]);
  const { requireSharing } = await import('../web/src/lib/safety/ready');
  await throwsStatus('...and they cannot share more', 403, async () => requireSharing(db, await db.get('people', bob.id)));
  ok('...but they can still sign in', !(await accounts.isSuspended(db, bob.id)));
  await suspend(false);
  ok('let back in, it all is again', (await shownOfBob()).every(Boolean));

  // =================================================================== delete (cascade)
  const delFiles = (await themes.deleteTheme(db, bob.id, gh.id));
  ok('deleting a theme removes it and its previews, returning files to clean up', (await themes.getPublishedThemeBySlug(db, gh.slug)) === null && delFiles.length === 1 && (await db.get('media', delFiles[0])) === null && (await none('versions', 'themeId', gh.id)));
  ok('a theme\'s saves disappear with it', await none('saves', 'themeId', gh.id));
  const neverShared = await themes.createDraft(db, bob.id, meta({ title: 'Never shared' }), ver({ css: 'body{color:#333}' }));
  const draftShot = await storeMedia(db, bob.id, await processImage(await png(), 'preview'));
  await themes.addPreview(db, bob.id, neverShared.id, draftShot.id, 'after', '');
  const draftFiles = await themes.deleteTheme(db, bob.id, neverShared.id);
  ok('deleting a theme that was never published removes the draft, its versions, its name and its screenshots', (await db.get('themes', neverShared.id)) === null && (await none('versions', 'themeId', neverShared.id)) && (await db.get('slugs', neverShared.slug)) === null && draftFiles.includes(draftShot.id) && (await db.get('media', draftShot.id)) === null);

  // =================================================================== rate limiting
  const t0 = 1_000_000_000_000;
  ok('rate limit allows up to the limit then blocks', (await checkRateLimit(db, 'x', 3, 60_000, t0 + 1)).ok && (await checkRateLimit(db, 'x', 3, 60_000, t0 + 2)).ok && (await checkRateLimit(db, 'x', 3, 60_000, t0 + 3)).ok && !(await checkRateLimit(db, 'x', 3, 60_000, t0 + 10)).ok);
  ok('the block reports when to retry', (await checkRateLimit(db, 'x', 3, 60_000, t0 + 10)).retryAfterMs > 0);
  ok('limits reset in the next window', (await checkRateLimit(db, 'x', 3, 60_000, t0 + 61_000)).ok);
  ok('limits are per bucket', (await checkRateLimit(db, 'y', 3, 60_000, t0 + 20)).ok);
  await throwsStatus('enforceRateLimit throws 429', 429, async () => { for (let i = 0; i < 5; i++) (await enforceRateLimit(db, 'z', 2, 3_600_000)); });

  // =================================================================== uploads
  ok('sniffImage accepts real PNG/JPEG/WebP', sniffImage(await png()) === 'png' && sniffImage(await sharp(await png()).jpeg().toBuffer()) === 'jpeg' && sniffImage(await sharp(await png()).webp().toBuffer()) === 'webp');
  ok('sniffImage rejects SVG, GIF, HTML, PDF, EXE and empty data', [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), Buffer.from('GIF89a....'), Buffer.from('<!doctype html><script>1</script>'), Buffer.from('%PDF-1.7'), Buffer.from('MZ\x90\x00'), Buffer.alloc(0)].every((b) => sniffImage(b) === null));
  await throwsStatus('an SVG upload is refused (415)', 415, () => processImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'preview'));
  await throwsStatus('a file renamed to look like an image but containing HTML is refused', 415, () => processImage(Buffer.from('<html><script>alert(1)</script></html>'), 'preview'));
  await throwsStatus('an empty upload is refused', 400, () => processImage(Buffer.alloc(0), 'preview'));
  await throwsStatus('an oversized upload is refused (413)', 413, () => processImage(Buffer.alloc(7 * 1024 * 1024, 1), 'preview'));
  await throwsStatus('a tiny preview is refused', 400, async () => processImage(await png(100, 60), 'preview'));
  await throwsStatus('PNG header with garbage after it is refused cleanly (400)', 400, () => processImage(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('garbage garbage garbage')]), 'preview'));
  const withExif = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#336699' } }).jpeg().withExif({ IFD0: { Copyright: 'SECRET-LOCATION-TAG', Artist: 'Jane Private' } }).toBuffer();
  ok('the test image really carries metadata', withExif.toString('latin1').includes('SECRET-LOCATION-TAG'));
  const clean = await processImage(withExif, 'preview');
  const cleanMeta = await sharp(clean.data).metadata();
  ok('re-encoding strips EXIF and the private strings are gone from the bytes', !cleanMeta.exif && !clean.data.toString('latin1').includes('SECRET-LOCATION-TAG') && !clean.data.toString('latin1').includes('Jane Private'));
  ok('output is always WebP', clean.mime === 'image/webp' && sniffImage(clean.data) === 'webp' && cleanMeta.format === 'webp');
  const big = await processImage(await png(4000, 3000), 'preview');
  ok('large previews are scaled down (max edge 1600)', Math.max(big.width, big.height) === 1600 && big.width === 1600, big);
  const av = await processImage(await png(900, 400), 'avatar');
  ok('avatars become 256x256', av.width === 256 && av.height === 256);
  const stored = (await storeMedia(db, alice.id, clean));
  ok('stored media can be read back', (await readMedia(db, stored.id))?.mime === 'image/webp' && (await readMedia(db, stored.id))!.data.equals(clean.data));
  ok('media ids that are not UUIDs (path traversal) read as nothing', (await readMedia(db, '../../etc/passwd')) === null && (await readMedia(db, '..%2f..%2fsecret')) === null && (await readMedia(db, 'x')) === null);
  ok('unknown media id reads as nothing', (await readMedia(db, crypto.randomUUID())) === null);
  await throwsStatus('requireOwnMedia rejects someone else\'s image', 403, () => requireOwnMedia(db, bob.id, stored.id));
  (await accounts.setAvatar(db, alice.id, stored.id));
  ok('a user can set their own avatar', (await accounts.getProfile(db, alice.id))!.avatarId === stored.id);
  await throwsStatus('a user cannot use another user\'s image as an avatar', 403, () => accounts.setAvatar(db, bob.id, stored.id));

  // =================================================================== account deletion
  const aliceThemes = (await themes.listOwnThemes(db, alice.id)).length;
  const aliceFiles = (await db.find('media', ['ownerId', '==', alice.id])).map((m) => m.id);
  const onDisk = (id: string) => existsSync(path.join(process.env.DATA_DIR!, 'uploads', `${id}.webp`));
  ok('alice has content before deletion', aliceThemes >= 3 && aliceFiles.length >= 2 && aliceFiles.every(onDisk));
  const bobSavedBefore = (await themes.listSaved(db, bob.id)).length;
  const files = (await accounts.deleteAccount(db, alice.id));
  ok('deleting an account removes the user, profile and ALL their themes and versions', !(await accounts.getUserById(db, alice.id)) && !(await accounts.getProfile(db, alice.id)) && (await themes.listOwnThemes(db, alice.id)).length === 0 && (await none('versions', 'themeId', d.id)) && (await none('names', 'to', alice.id)));
  ok('their uploaded files are deleted from disk', files.length === aliceFiles.length && !files.some(onDisk));
  ok('other users\' data is untouched', (await accounts.getProfile(db, bob.id))?.username === 'bobby' && (await themes.listOwnThemes(db, bob.id)).length === 16);
  ok('saves of the deleted creator\'s themes disappear from other libraries', (await themes.listSaved(db, bob.id)).length < bobSavedBefore || bobSavedBefore === 0, [bobSavedBefore, (await themes.listSaved(db, bob.id)).length]);
  ok('the moderation log is kept, with the actor intact', (await moderation.listModerationLog(db, mod.id)).length >= 3);
  ok('reports about deleted themes are gone, not dangling', (await none('reports', 'themeId', d.id)) && (await none('reports', 'themeId', d3.id)));
  ok('nothing of theirs is left', (await none('themes', 'ownerId', alice.id)) && (await none('media', 'ownerId', alice.id)) && (await none('saves', 'userId', alice.id)));
  // (a theme that was public leaves a small record so that it can still be reported, and its link stays its own: repo/gone.ts)
  const leftBehind = await db.get('goneThemes', d.id);
  ok('...but for the small record a public theme leaves (no stylesheet, no title), and its link, which no later theme gets', !!leftBehind && !('css' in leftBehind) && !('title' in leftBehind) && !(await none('slugs', 'to', d.id)), leftBehind);
  await throwsStatus('a deleted user is no longer authorized to do anything', 401, () => accounts.requireUser(db, alice.id));

  // =================================================================== helpers
  ok('normalizeTags lowercases, dedupes, strips junk and caps the count', normalizeTags(' Warm, WARM,paper!!,  a  b ,,'+ Array.from({ length: 20 }, (_, i) => `t${i}`).join(',')).length === 8 && normalizeTags('Warm, WARM')[0] === 'warm' && normalizeTags('Warm, WARM').length === 1);
  ok('slugify handles accents, symbols and empties', slugify('Crème Brûlée!!') === 'creme-brulee' && slugify('!!!') === 'theme' && slugify('a'.repeat(100)).length === 48);
  ok('slugify keeps a word with an apostrophe whole', slugify("Moonlit Writer's Study") === 'moonlit-writers-study');
  ok('compareVersions orders dotted versions', compareVersions('0.2.0', '0.10.0') < 0 && compareVersions('1.0', '1.0.0') === 0 && compareVersions('2.0.0', '1.9.9') > 0);

  // =================================================================== copyright notices
  const cp = await pubTheme(bob, { title: 'Borrowed Art' });
  const notice = { work: 'My painting, used as the background', name: 'Ada Painter', email: 'ada@example.com', contact: '555 010 0100', signature: ' ada  painter', goodFaith: true, perjury: true };
  const claims = (over: object, who = mod.id) => moderation.reportCopyright(db, who, cp.id, { ...notice, ...over });
  for (const [missing, over] of Object.entries({ work: { work: '' }, name: { name: '' }, 'a real email': { email: 'x' }, 'good faith': { goodFaith: false }, perjury: { perjury: false }, signature: { signature: 'Someone Else' } })) await throwsStatus(`a copyright notice without ${missing} is not one`, 400, () => claims(over));
  ok('...and hides nothing', (await themes.getPublishedThemeBySlug(db, cp.slug)) !== null);
  await throwsStatus('nor does one by someone who is not signed in', 401, () => claims({}, ''));
  ok('a real one hides the theme at once', (await claims({})).hidden && (await themes.getPublishedThemeBySlug(db, cp.slug)) === null && (await themes.getVersionPayload(db, cp.id)) === null);
  const cpOwn = await themes.getThemeForOwner(db, bob.id, cp.id);
  ok('its maker is told why, and cannot put it back', cpOwn.forCopyright && cpOwn.unpublishedBy === 'moderation' && !JSON.stringify(cpOwn).includes('ada@example.com'));
  await throwsStatus('(they cannot)', 403, () => themes.republishByOwner(db, bob.id, cp.id));
  const waiting = (await moderation.listReports(db, mod.id)).find((x) => x.themeId === cp.id)!;
  ok('a moderator sees the whole notice', waiting.hidden && waiting.claim?.name === 'Ada Painter' && waiting.claim.contact.includes('555'));
  const told: string[] = [];
  const { tellOfNotices } = await import('../web/src/lib/safety/worker');
  const tellDeps = { mail: async (_s: string, text: string, to: string) => void told.push(`${to} ${text}`), warn: () => undefined, siteUrl: 'https://x.example' };
  await tellOfNotices(db, { ...tellDeps, mail: async () => Promise.reject(new Error('down')) });
  await tellOfNotices(db, tellDeps);
  await tellOfNotices(db, tellDeps);
  ok('...and is emailed once, at the copyright address, without their private details', told.length === 1 && told[0].startsWith('copyright ') && !told[0].includes('555') && !told[0].includes('ada@example.com'), told);
  const cpQuiet = await pubTheme(bob, { title: 'Borrowed Photo' });
  await throwsStatus('a notice needs a phone number to reach them by, not only an email', 400, () => moderation.reportCopyright(db, mod.id, cpQuiet.id, { ...notice, contact: '' }));
  const cpCase = (await db.find('copyrightCases', ['themeId', '==', cp.id])).find((x) => x.status === 'notice')!;
  await copyright.dismissNotice(db, mod.id, cpCase.id, 'licensed');
  ok('found wrong (in its case): it is back, the report answered, and a new notice hides it again (each is its own case)', (await themes.getPublishedThemeBySlug(db, cp.slug)) !== null && !(await themes.getThemeForOwner(db, bob.id, cp.id)).forCopyright && (await db.get('reports', waiting.id))?.status === 'dismissed' && (await claims({})).hidden);
  await db.drop('reports');

  // =================================================================== at the same time
  const { first } = await import('../web/src/lib/stats');
  const joins = await Promise.all(Array.from({ length: 5 }, () => first(db, 'newcomer', 'joined')));
  ok('a first time is only one, however often it is asked at once', joins.filter(Boolean).length === 1 && !(await first(db, 'newcomer', 'joined')) && (await first(db, 'newcomer', 'previewed')), joins);
  const [n1, n2] = await Promise.allSettled([bob, mod].map((u) => accounts.updateProfile(db, u.id, { username: 'same_name', displayName: 'Someone', bio: '' })));
  ok('two people cannot take the same name at once', [n1, n2].filter((x) => x.status === 'fulfilled').length === 1);
  const rush = await Promise.all(Array.from({ length: 10 }, () => checkRateLimit(db, 'rush', 3, 60_000, t0)));
  ok('a limit holds when everything comes at once', rush.filter((r) => r.ok).length === 3);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error('TEST CRASHED', e);
  process.exit(2);
});
