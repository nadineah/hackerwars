// Theme review (web/src/lib/review): nothing public without an admin's approval of the exact package, the checks and
// what they may and may not claim, the admin's actions and their audit trail, and what the maker is told.
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-review-'));

import { testDb } from './support/library-db';
import { anAdmin, letShare, testDeps } from './support/review';
import * as accounts from '../web/src/lib/repo/accounts';
import * as moderation from '../web/src/lib/repo/moderation';
import * as themes from '../web/src/lib/repo/themes';
import { processImage, storeMedia } from '../web/src/lib/media';
import { themePicture } from '../web/src/lib/pictures';
import * as admin from '../web/src/lib/review/admin';
import { RUN } from '../web/src/lib/review/checks';
import { stubHashProvider, type HashProvider } from '../web/src/lib/review/hash';
import { devMockModerator, openAiModerator, readModeration, type Moderator } from '../web/src/lib/review/openai';
import * as pipeline from '../web/src/lib/review/pipeline';
import { DEFAULT_SETTINGS, TERMS_VERSION, moderationSettings, settingsFrom } from '../web/src/lib/review/policy';
import { sendNotices } from '../web/src/lib/review/worker';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const why = async (fn: () => unknown): Promise<string> => {
  try {
    await fn();
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const status = async (fn: () => unknown): Promise<number> => {
  try {
    await fn();
    return 0;
  } catch (e) {
    return e instanceof AppError ? e.status : -1;
  }
};

const DRAWING = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Ccircle cx='5' cy='5' r='4' fill='%23c33'/%3E%3C/svg%3E")`;
const png = (color: string) => sharp({ create: { width: 640, height: 400, channels: 3, background: color } }).png().toBuffer();

(async () => {
  const db = testDb();
  const boss = await accounts.createUser(db, { email: 'boss@example.com' });
  const helper = await accounts.createUser(db, { email: 'helper@example.com' });
  const sam = await accounts.createUser(db, { email: 'sam@example.com' });
  const rae = await accounts.createUser(db, { email: 'rae@example.com' });
  await db.put('config', { id: 'admins', emails: ['boss@example.com', 'helper@example.com'] });
  await letShare(db, sam.id);
  await letShare(db, rae.id);
  ok('(the first admin approves in these tests)', (await anAdmin(db)) === boss.id);
  const deps = testDeps();
  const yes = { permissionConfirmed: true };

  let n = 0;
  const shot = async (owner: string) => (await storeMedia(db, owner, await processImage(await png(`#${(0x203040 + 977 * ++n).toString(16).slice(-6)}`), 'preview'))).id;
  const art = async (owner: string) => {
    const img = await processImage(await png(`#${(0x405060 + 1311 * ++n).toString(16).slice(-6)}`), 'art');
    const hash = createHash('sha256').update(img.data).digest('hex');
    await storeMedia(db, owner, img, hash);
    return hash;
  };
  const meta = (title: string, more: Record<string, unknown> = {}) => ({ title, description: 'Soft paper tones.', hostname: 'en.wikipedia.org', tags: ['paper', 'themed'], appearance: 'light', ...more });
  const draft = async (owner: string, title: string, css: string, more: Record<string, unknown> = {}) => {
    const t = await themes.createDraft(db, owner, meta(title, more), { css, pathScope: { mode: 'all' } });
    await themes.addPreview(db, owner, t.id, await shot(owner), 'after', 'With the theme');
    return t;
  };
  const live = async (slug: string) => themes.getPublishedThemeBySlug(db, slug);
  const run = async (id: string, d = deps) => (await pipeline.processSubmission(db, id, d), (await db.get('submissions', id))!);
  const approve = (id: string, overrides = {}, who = boss.id) => db.get('submissions', id).then((s) => admin.approveSubmission(db, who, id, { packageHash: s!.packageHash, overrides }));
  const audits = async (action: string) => (await db.find('adminActions', null)).filter((a) => a.action.startsWith(action)).length;
  const notices = async (userId: string) => (await db.find('notices', ['userId', '==', userId])).map((x) => x.kind);

  // ---- terms, before the first submission
  const pic = await art(sam.id);
  const t1 = await draft(sam.id, 'Paper Trail', `body{background:#faf6ee ${DRAWING};color:#3b2f3f}main{background-image:url("ww-pic:${pic}")}`);
  ok('the submission terms are asked for before the first submission', /accept the submission policy/.test(await why(() => pipeline.submitTheme(db, sam.id, t1.id, yes))));
  const s1 = await pipeline.submitTheme(db, sam.id, t1.id, { ...yes, acceptTerms: true });
  ok('...and their version and time are recorded', (await db.get('people', sam.id))?.publishingTerms?.version === TERMS_VERSION);

  // ---- 1. nothing public without approval; 2. it appears in the queue
  ok('1. submitted: not public, not installable, its pictures not served', !(await live('paper-trail')) && (await themes.getVersionPayload(db, t1.id)) === null && (await themePicture(db, pic)) === null && s1.status === 'SUBMITTED');
  ok('the maker is told it was received', (await notices(sam.id)).includes('received'));
  ok('one submission at a time per theme', /already has a submission waiting/.test(await why(() => pipeline.submitTheme(db, sam.id, t1.id, yes))));
  const r1 = await run(s1.id);
  ok('2. after the checks it waits for a person, in the queue', r1.status === 'PENDING_REVIEW' && (await admin.listQueue(db, boss.id)).some((q) => q.id === s1.id), r1.summary);
  ok('every check ran and left its own record', Object.keys(r1.summary).length === 8 && (await db.find('checkRuns', ['submissionId', '==', s1.id])).length === 8);
  // (the eighth is the script security review: this theme has no script, so it passes at once: theme-script-review.test.ts)
  ok('a theme with no JavaScript passes the script check at once', r1.summary.script === 'PASSED');
  ok('validation, security, assets and technical passed', ['validation', 'security', 'assets', 'technical'].every((c) => r1.summary[c as 'validation'] === 'PASSED'), r1.summary);
  ok('13. every picture was screened for known material (a pretend provider), and the stub says NOT_CONFIGURED, never a pass', r1.summary.hash === 'PASSED' && (await stubHashProvider.screen(Buffer.from('x'), 'image/png')).state === 'NOT_CONFIGURED' && stubHashProvider.stub);
  ok('still not public after the checks', !(await live('paper-trail')));
  // 19. what an admin sees of the pictures is made on the server, as plain WebP (no SVG is ever served to the dashboard)
  const made = await db.find('reviewAssets', ['submissionId', '==', s1.id]);
  const { getFile } = await import('../web/src/lib/files');
  const first = await getFile(made.find((a) => a.kind === 'drawing')!.id);
  ok('19. the drawing in its CSS is rendered to a WebP picture for review (screenshot and picture too)', made.length === 3 && !!first && first.subarray(0, 4).toString() === 'RIFF' && first.subarray(8, 12).toString() === 'WEBP', made.map((m) => m.kind));
  await pipeline.processSubmission(db, s1.id, deps);
  ok('21. running it again does nothing twice (no new check records)', (await db.find('checkRuns', ['submissionId', '==', s1.id])).length === 8);

  // ---- 18. nobody else can see or decide
  ok('18. non-admins cannot see the queue, a submission, or decide', (await status(() => admin.listQueue(db, sam.id))) === 403 && (await status(() => admin.submissionDetail(db, rae.id, s1.id))) === 403 && (await status(() => approve(s1.id, {}, sam.id))) === 403 && (await status(() => admin.overview(db, rae.id))) === 403);
  ok('...nor the audit trail or notes', (await status(() => admin.addNote(db, sam.id, 'submission', s1.id, 'hello'))) === 403);

  // ---- approve: exactly this package
  ok('a stale or replayed approval (another package) is refused', /different version/.test(await why(() => admin.approveSubmission(db, boss.id, s1.id, { packageHash: 'x'.repeat(64) }))));
  const a1 = await approve(s1.id);
  const p1 = await live('paper-trail');
  ok('approved: published, its pictures served, installable', a1.status === 'PUBLISHED' && !!p1 && (await themePicture(db, pic)) !== null && (await themes.getVersionPayload(db, t1.id))?.versionId === s1.versionId);
  ok('the maker is told', (await notices(sam.id)).includes('published'));
  ok('21. publishing twice publishes once', (await admin.publishApproved(db, boss.id, s1.id)).status === 'PUBLISHED' && (await db.get('themes', t1.id))!.versions.filter((v) => v.state === 'published').length === 1);
  ok('20. the approval and the publication are in the audit trail', (await audits('approved')) === 1 && (await audits('published')) === 1);

  // ---- 4–7. an update
  await themes.updateMeta(db, sam.id, t1.id, { title: 'Paper Trail Deluxe', description: 'Even softer.', tags: ['paper'], appearance: 'light' });
  ok('a published theme’s listing edits wait in its working copy', (await live('paper-trail'))?.title === 'Paper Trail' && (await themes.getThemeForOwner(db, sam.id, t1.id)).title === 'Paper Trail Deluxe');
  await themes.saveDraftVersion(db, sam.id, t1.id, { css: 'body{background:#fff4e0;color:#3b2f3f}', pathScope: { mode: 'all' }, changeNotes: 'warmer' });
  const s2 = await pipeline.submitTheme(db, sam.id, t1.id, yes);
  ok('an update is marked as one, with the version it would replace', s2.type === 'update' && s2.previousVersionId === s1.versionId && s2.versionNumber === 2);
  await run(s2.id);
  ok('4. the update does not replace the live version before approval', (await themes.getVersionPayload(db, t1.id))?.versionId === s1.versionId && (await live('paper-trail'))?.title === 'Paper Trail');
  ok('...and the version waiting cannot be downloaded by asking for it', (await themes.getVersionPayload(db, t1.id, s2.versionId)) === null);
  // 7. frozen: editing after submitting makes a new draft; the submitted one never changes
  const frozen = (await db.get('versions', s2.versionId))!;
  await themes.saveDraftVersion(db, sam.id, t1.id, { css: 'body{background:#000}', pathScope: { mode: 'all' } });
  await themes.updateMeta(db, sam.id, t1.id, { title: 'Paper Trail Night', description: 'Dark.', tags: [], appearance: 'dark' });
  ok('7. editing after submitting makes a new draft: the submitted version is unchanged', JSON.stringify(await db.get('versions', s2.versionId)) === JSON.stringify(frozen) && (await db.get('themes', t1.id))!.versions.some((v) => v.state === 'draft' && v.version === 3));
  ok('...the admin still sees exactly what was submitted', (await admin.submissionDetail(db, boss.id, s2.id)).sub.meta.title === 'Paper Trail Deluxe' && (await admin.submissionDetail(db, boss.id, s2.id)).css.includes('#fff4e0'));
  ok('the comparison shows what changed', (await admin.submissionDetail(db, boss.id, s2.id)).previous?.version === 1);
  await db.put('versions', { ...frozen, css: 'body{background:red}' });
  ok('7. a version changed behind its back cannot be approved', /no longer matches/.test(await why(() => approve(s2.id))));
  await db.put('versions', frozen);
  // 5. rejecting it keeps the live one
  ok('rejecting needs a category and both explanations', (await status(() => admin.rejectSubmission(db, boss.id, s2.id, { category: 'quality', internal: '', userText: 'Not quite' }))) === 400);
  await admin.rejectSubmission(db, boss.id, s2.id, { category: 'quality', internal: 'Muddy contrast on links', userText: 'The links are hard to read on the new background.' });
  ok('5. rejecting an update keeps the published version as it was', (await live('paper-trail'))?.title === 'Paper Trail' && (await themes.getVersionPayload(db, t1.id))?.versionId === s1.versionId && (await db.get('submissions', s2.id))?.status === 'REJECTED');
  ok('...the maker is told why (not the internal note)', (await db.find('notices', ['userId', '==', sam.id])).some((x) => x.kind === 'rejected' && (x.message ?? '').includes('hard to read') && !(x.message ?? '').includes('Muddy') && !x.text.includes('Muddy')));
  // 6. a new update, approved: exactly that version, and its listing as submitted
  await themes.updateMeta(db, sam.id, t1.id, { title: 'Paper Trail Night', description: 'Dark and calm.', tags: ['paper'], appearance: 'dark' });
  const s3 = await pipeline.submitTheme(db, sam.id, t1.id, yes);
  await run(s3.id);
  await themes.updateMeta(db, sam.id, t1.id, { title: 'Something Later', description: 'Later edit.', tags: [], appearance: 'dark' });
  await approve(s3.id);
  const p3 = await live('paper-trail');
  ok('6. approving an update publishes exactly the reviewed version and listing', (await themes.getVersionPayload(db, t1.id))?.versionId === s3.versionId && p3?.title === 'Paper Trail Night' && p3.description === 'Dark and calm.');
  ok('...edits made after submitting stay in the working copy', (await themes.getThemeForOwner(db, sam.id, t1.id)).title === 'Something Later');
  ok('...the version before is retired, the submission before superseded', (await db.get('themes', t1.id))!.versions.find((v) => v.id === s1.versionId)?.state === 'retired' && (await db.get('submissions', s1.id))?.status === 'SUPERSEDED');

  // ---- 3, 12. flags and provider errors
  const t2 = await draft(rae.id, 'Loud Lines', 'body{color:#222}', { description: 'flag-me please' });
  await pipeline.acceptTerms(db, rae.id);
  const s4 = await run((await pipeline.submitTheme(db, rae.id, t2.id, yes)).id);
  ok('3. a flagged submission is listed, flagged, with its findings', s4.flagged && s4.categories.includes('harassment') && (await admin.listQueue(db, boss.id, { flagged: '1' })).some((q) => q.id === s4.id) && (await admin.submissionDetail(db, boss.id, s4.id)).latest.text?.findings.some((f) => f.code === 'flag-harassment'));
  ok('...it comes first in the queue', (await admin.listQueue(db, boss.id))[0].id === s4.id);
  ok('approving past a flag needs a written reason', /Write why/.test(await why(() => approve(s4.id))));
  await approve(s4.id, { text: 'A pun about lines, not harassment.' });
  ok('...given one, it is approved, and the exception is recorded', (await db.get('submissions', s4.id))?.status === 'PUBLISHED' && (await audits('override')) === 1);

  const broken: Moderator = { ...devMockModerator(), name: 'Broken provider', moderate: async () => ({ result: 'ERROR', categories: [], model: 'x', error: 'The provider answered 500.' }) };
  const t3 = await draft(rae.id, 'Quiet Notes', 'body{color:#333}');
  const s5 = await run((await pipeline.submitTheme(db, rae.id, t3.id, yes)).id, testDeps({ moderator: broken }));
  ok('12. a provider error is visible to admins', s5.status === 'CHECK_ERROR' && s5.checkErrors && (await admin.submissionDetail(db, boss.id, s5.id)).latest.text?.error === 'The provider answered 500.' && (await admin.overview(db, boss.id, testDeps())).counts.find((c) => c.label === 'Check errors')!.n >= 1);
  ok('...and it cannot be approved without a recorded exception', /Write why/.test(await why(() => approve(s5.id))));
  await admin.rerunChecks(db, boss.id, s5.id, ['text', 'images']);
  const s5b = await run(s5.id);
  ok('8. rerunning keeps the old results and adds new ones, publishing nothing', s5b.status === 'PENDING_REVIEW' && (await db.find('checkRuns', ['submissionId', '==', s5.id])).filter((r) => r.check === 'text').length === 2 && !(await live('quiet-notes')));
  const unconfigured = openAiModerator(undefined);
  ok('without an API key, moderation says NOT_CONFIGURED (never a pass)', (await unconfigured.moderate({ kind: 'text', text: 'hi', label: 'x' }, {})).result === 'NOT_CONFIGURED');
  ok('an answer with no categories, or odd ones, is never a pass', readModeration({ results: [{ flagged: false, categories: {} }] }, 'x', {}).result === 'ERROR' && readModeration({ results: [{ flagged: false, categories: { sexual: 'no' } }] }, 'x', {}).result === 'ERROR');
  ok('a provider answer is read strictly', readModeration({}, 'x', {}).result === 'ERROR' && readModeration({ results: [{ flagged: false, categories: { sexual: false }, category_scores: { sexual: 0.6 } }] }, 'x', { sexual: 0.5 }).result === 'FLAGGED');

  // ---- 11. security failures cannot be approved past
  const t4 = await draft(rae.id, 'Sneaky Import', 'body{color:#111}');
  const s6 = await pipeline.submitTheme(db, rae.id, t4.id, yes);
  const v6 = (await db.get('versions', s6.versionId))!;
  const { versionHash } = await import('../theme-core/src');
  const { packageHashNow } = await import('../web/src/lib/review/package');
  const bad = { ...v6, css: '@import url(https://evil.example/x.css);body{color:#111}' };
  bad.hash = await versionHash({ hostname: bad.hostname, pathScope: bad.pathScope, css: bad.css, formatVersion: bad.formatVersion });
  await db.put('versions', bad);
  await db.put('submissions', { ...(await db.get('submissions', s6.id))!, packageHash: packageHashNow(s6, bad) });
  const r6 = await run(s6.id);
  ok('11. unsafe CSS fails the security check, as blocking', r6.summary.security === 'FAILED' && r6.blocking);
  ok('...and no exception can approve it', /cannot be overridden/.test(await why(() => approve(s6.id, { security: 'Looks fine to me honestly', validation: 'Fine too, trust me', text: 'whatever reason here' }))));

  // ---- 14. requiring hash matching
  await admin.updateSettings(db, boss.id, { requireHashMatching: false });
  ok('14. hash matching is always required: not even the highest role can switch it off', (await moderationSettings(db)).requireHashMatching && settingsFrom({ requireHashMatching: false }).requireHashMatching);
  const t5 = await draft(rae.id, 'Gentle Mist', 'body{color:#444}');
  const asked = { images: 0 };
  const counting = { ...devMockModerator(), moderate: async (input: Parameters<ReturnType<typeof devMockModerator>['moderate']>[0], th: Parameters<ReturnType<typeof devMockModerator>['moderate']>[1]) => (input.kind === 'image' && asked.images++, devMockModerator().moderate(input, th)) };
  const s7 = await run((await pipeline.submitTheme(db, rae.id, t5.id, yes)).id, testDeps({ hash: stubHashProvider, moderator: counting }));
  ok('14. with no provider, it cannot be published, and no exception can approve it', s7.summary.hash === 'NOT_CONFIGURED' && /cannot be overridden|hash matching is required/.test(await why(() => approve(s7.id, { hash: 'I looked at the pictures myself', images: 'I looked at them myself too' }))) && !(await live('gentle-mist')));
  ok('...and its pictures were never sent to general moderation', s7.summary.images === 'SKIPPED' && asked.images === 0, s7.summary);
  ok('security checks cannot be switched off in settings', settingsFrom({ required: [] }).required.includes('security') && settingsFrom({ required: [] }).required.includes('validation'));

  // ---- 15. quarantine (a provider that recognises a picture: a stand-in, as no real one is configured)
  const recognises: HashProvider = { name: 'Test provider', version: 't', configured: true, stub: false, health: async () => ({ ok: true, detail: '' }), screen: async () => ({ state: 'MATCH', ref: 'ref-1', error: '', classification: 'csam', matchType: 'exact', test: false, meta: null }) };
  const t6 = await draft(rae.id, 'Held Theme', 'body{color:#555}');
  const s8 = await run((await pipeline.submitTheme(db, rae.id, t6.id, yes)).id, testDeps({ hash: recognises }));
  ok('15. a recognised picture quarantines the submission', s8.status === 'QUARANTINED' && s8.restricted && !!s8.incidentId && !!(await db.get('incidents', s8.incidentId!)));
  ok('...out of the ordinary queue and detail page', !(await admin.listQueue(db, boss.id, { status: 'all' })).some((q) => q.id === s8.id) && (await status(() => admin.submissionDetail(db, boss.id, s8.id))) === 404);
  ok('...it cannot be approved', /restricted safety hold|not waiting/.test(await why(() => approve(s8.id))));
  ok('...its pictures are held from everyone, and its maker can no longer publish', (await db.find('reviewAssets', ['submissionId', '==', s8.id])).every((a) => a.held) && (await status(() => pipeline.requirePublishing(db, rae.id))) === 403);
  ok('...known CSAM: the incident is to be reported (by the safety worker, as its settings allow), the account suspended', (await db.get('incidents', s8.incidentId!))?.report.state === 'pending' && (await db.get('incidents', s8.incidentId!))?.submissionId === s8.id && (await db.get('incidents', s8.incidentId!))?.evidence.state === 'pending');
  ok('...its maker is shown "under review", nothing more', (await pipeline.reviewStateFor(db, rae.id, t6.id)).submission?.status === 'PENDING_REVIEW');
  await db.put('people', { ...(await db.get('people', rae.id))!, sharingPaused: null });
  await db.tx(async (t) => t.remove('accounts', rae.id));

  // ---- 8–10. restricting publishing
  const t7 = await draft(rae.id, 'Waiting Room', 'body{color:#666}');
  const s9 = await run((await pipeline.submitTheme(db, rae.id, t7.id, yes)).id);
  ok('restricting needs a reason and a confirmation', (await status(() => admin.restrictPublishing(db, boss.id, rae.id, { kind: 'indefinite', reason: 'Repeated spam submissions', confirm: '' }))) === 400);
  await admin.restrictPublishing(db, boss.id, rae.id, { kind: 'temporary', days: 7, reason: 'Repeated spam submissions', confirm: 'on' });
  const t8 = await themes.createDraft(db, rae.id, meta('Private One'), { css: 'body{color:#777}', pathScope: { mode: 'all' } });
  ok('8. a restricted person cannot submit new themes', (await status(() => pipeline.submitTheme(db, rae.id, t8.id, yes))) === 403);
  await themes.saveDraftVersion(db, rae.id, t2.id, { css: 'body{color:#123}', pathScope: { mode: 'all' } });
  ok('8. ...or updates to published ones', (await status(() => pipeline.submitTheme(db, rae.id, t2.id, yes))) === 403);
  ok('9. their private themes still work: they can create and edit them', (await themes.saveDraftVersion(db, rae.id, t8.id, { css: 'body{color:#888}', pathScope: { mode: 'all' } })).draft?.css.includes('#888') === true);
  ok('9. ...their account and plan are not touched, and their published theme stays up', (await db.get('accounts', rae.id)) === null && !!(await live('loud-lines')));
  ok('their waiting submission cannot be approved meanwhile', /restricted/.test(await why(() => approve(s9.id))));
  ok('they are told', (await notices(rae.id)).includes('restricted'));
  await admin.restorePublishing(db, boss.id, rae.id, { reason: 'Talked it through by email' });
  ok('10. restoring publishes nothing by itself', (await db.get('submissions', s9.id))?.status === 'PENDING_REVIEW' && !(await live('waiting-room')) && (await notices(rae.id)).includes('restored'));
  ok('a temporary restriction ends by itself', (await import('../web/src/lib/review/records')).activeRestriction({ id: 'x', restriction: { kind: 'temporary', reason: '', since: 0, until: 1000, by: '' }, history: [] }, 2000) === null);

  // ---- changes requested, withdrawing
  await admin.requestChanges(db, boss.id, s9.id, { userText: 'Please add a before screenshot too.' });
  ok('changes requested: the maker is told what to change', (await db.get('submissions', s9.id))?.status === 'CHANGES_REQUESTED' && (await pipeline.reviewStateFor(db, rae.id, t7.id)).submission?.userText.includes('before screenshot') === true);
  const s10 = await pipeline.submitTheme(db, rae.id, t7.id, yes);
  ok('...and can send it again (a new, frozen version)', s10.versionNumber === 2 && s10.versionId !== s9.versionId);
  await pipeline.withdrawSubmission(db, rae.id, s10.id);
  ok('withdrawing: the version stays frozen, the theme is free for another submission', (await db.get('submissions', s10.id))?.status === 'WITHDRAWN' && (await db.get('themes', t7.id))!.pendingSubmissionId === null);
  ok('only its maker can withdraw it', (await status(() => pipeline.withdrawSubmission(db, sam.id, s9.id))) === 404);

  // ---- 16, 17. reports, suspending, removing
  const rep = await moderation.createReport(db, sam.id, t2.id, 'inappropriate', 'Sexual or inappropriate: it is rude');
  ok('16. an ordinary report goes to the moderation queue, hiding nothing', !rep.hidden && !!(await live('loud-lines')) && (await moderation.listReports(db, boss.id)).some((r) => r.id === rep.id) && (await admin.overview(db, boss.id, testDeps())).counts.find((c) => c.label === 'Open user reports')!.n === 1);
  ok('reports need an account', (await status(() => moderation.createReport(db, null, t2.id, 'broken', 'It breaks'))) === 401);
  await admin.suspendTheme(db, boss.id, t2.id, { reason: 'Checking the report', confirm: 'on' });
  ok('an admin can hide it at once', !(await live('loud-lines')));
  await moderation.resolveReport(db, boss.id, rep.id, 'dismiss', 'Not rude');
  ok('...and put it back', !!(await live('loud-lines')));
  await admin.unpublishTheme(db, boss.id, t2.id, { reason: 'Copied from another site', userText: 'It copies another theme without permission.', confirm: 'on' });
  ok('17. removed: no longer listed or installable, and its maker is told', !(await live('loud-lines')) && (await themes.getVersionPayload(db, t2.id)) === null && (await status(() => themes.saveTheme(db, sam.id, t2.id))) === 404 && (await notices(rae.id)).includes('removed'));

  // ---- 22. a publication that fails keeps the version that was live
  const t9 = await draft(sam.id, 'Second Paper', 'body{color:#999}');
  const s11 = await run((await pipeline.submitTheme(db, sam.id, t9.id, yes)).id);
  await approve(s11.id);
  await themes.saveDraftVersion(db, sam.id, t9.id, { css: 'body{color:#aaa}', pathScope: { mode: 'all' } });
  const s12 = await run((await pipeline.submitTheme(db, sam.id, t9.id, yes)).id);
  await db.put('submissions', { ...(await db.get('submissions', s12.id))!, status: 'APPROVED' });
  const th = (await db.get('themes', t9.id))!;
  await db.put('themes', { ...th, versions: th.versions.map((v) => (v.id === s12.versionId ? { ...v, state: 'withdrawn' as const } : v)) });
  const failed = await admin.publishApproved(db, boss.id, s12.id);
  ok('22. a failed publication keeps the published version, and says why', failed.status === 'APPROVED' && !!failed.error && (await themes.getVersionPayload(db, t9.id))?.versionId === s11.versionId && !!(await db.get('submissions', s12.id))?.publishError);

  // ---- 20, 23, 24. the audit trail, notices, privacy
  ok('20. every decision is in the audit trail', (await Promise.all(['approved', 'published', 'rejected', 'changes requested', 'publishing restricted', 'publishing restored', 'theme suspended', 'theme removed', 'rerun checks', 'override', 'publish-failed'].map(audits))).every((x) => x > 0));
  await admin.addNote(db, boss.id, 'submission', s9.id, 'Maker seems new: be kind.');
  const seenByMaker = JSON.stringify([await pipeline.reviewStateFor(db, rae.id, t7.id), await pipeline.noticesFor(db, rae.id)]);
  ok('24. internal notes and reasons never reach the maker', !seenByMaker.includes('be kind') && !seenByMaker.includes('Repeated spam') && !seenByMaker.includes('Copied from another site') && !seenByMaker.includes('harassment'));
  ok('...admins see them', (await admin.submissionDetail(db, boss.id, s9.id)).notes.some((x) => x.text.includes('be kind')));
  const mailed: string[] = [];
  await sendNotices(db, 'https://webwhimsy.example', async (m) => void mailed.push(`${m.to}|${m.subject}`));
  ok('23. notices are emailed once, when email is set up', mailed.some((m) => m.startsWith('sam@example.com|')) && (await sendNotices(db, 'https://webwhimsy.example', async () => void mailed.push('again'))) === 0);

  // ---- 25. the rest still works
  await throwsDirect();
  async function throwsDirect() {
    const t10 = await draft(sam.id, 'Direct', 'body{color:#bbb}');
    ok('25. a regular account cannot publish without review', (await status(() => themes.publish(db, sam.id, t10.id, yes))) === 403);
    const studio = await accounts.ensureOfficialAccount(db, { email: 'studio@example.com', username: 'studio', displayName: 'Studio', bio: '' });
    const t11 = await themes.createDraft(db, studio.userId, meta('Studio Theme'), { css: 'body{color:#ccc}', pathScope: { mode: 'all' } });
    await themes.addPreview(db, studio.userId, t11.id, await shot(studio.userId), 'after', '');
    await themes.publish(db, studio.userId, t11.id, yes);
    ok('25. the official library (seed script) still publishes directly', !!(await live('studio-theme')));
    ok('25. installing a published theme still works', (await themes.getVersionPayload(db, t1.id))?.css.includes('#fff') === true || (await themes.getVersionPayload(db, t1.id)) !== null);
  }
  // ---- after a crash, and two workers at once (Codex review)
  const t12 = await draft(sam.id, 'Crash Test', 'body{color:#13a}');
  const s13 = await pipeline.submitTheme(db, sam.id, t12.id, yes);
  // a pass recorded a known match, then stopped before deciding: the submission is left PROCESSING with nothing queued
  await db.put('checkRuns', { id: `${s13.id}:hash:1`, submissionId: s13.id, check: 'hash', run: 1, name: 'Known-CSAM hash matching', provider: 'Test provider', providerVersion: 't', policyVersion: 'p', result: 'FAILED', startedAt: 1, finishedAt: 2, findings: [], categories: [], error: '', retries: 0, assetIds: [], blocking: true, costUsd: 0, known: { ref: 'r', provider: 'Test provider' } });
  await db.put('submissions', { ...(await db.get('submissions', s13.id))!, status: 'PROCESSING', queued: [], lease: 0 });
  const r13 = await run(s13.id);
  ok('a submission left processing with nothing queued is finished on the next pass, not stranded', r13.status !== 'PROCESSING');
  ok('a match recorded before a crash is not lost: it is quarantined', r13.status === 'QUARANTINED' && !!r13.incidentId);
  await db.put('people', { ...(await db.get('people', sam.id))!, sharingPaused: null });
  await db.tx(async (t) => t.remove('accounts', sam.id));
  const t13 = await draft(sam.id, 'Two Workers', 'body{color:#14b}');
  const s14 = await pipeline.submitTheme(db, sam.id, t13.id, yes);
  const both = await Promise.all([pipeline.processSubmission(db, s14.id, deps), pipeline.processSubmission(db, s14.id, deps)]);
  ok('two workers at once: one does the work, each check runs once', both.filter(Boolean).length === 1 && (await db.find('checkRuns', ['submissionId', '==', s14.id])).length === 8 && (await db.get('submissions', s14.id))?.status === 'PENDING_REVIEW', both);
  // a screenshot shared with a theme that is deleted stays, while a waiting submission uses it
  const shared = await shot(sam.id);
  const t14 = await draft(sam.id, 'Keeps Shot', 'body{color:#15c}');
  await themes.addPreview(db, sam.id, t14.id, shared, 'extra', '');
  const t15 = await draft(sam.id, 'Goes Away', 'body{color:#16d}');
  await themes.addPreview(db, sam.id, t15.id, shared, 'extra', '');
  const s15 = await run((await pipeline.submitTheme(db, sam.id, t14.id, yes)).id);
  await themes.deleteTheme(db, sam.id, t15.id);
  ok('deleting another theme keeps a screenshot a waiting submission uses', !!(await db.get('media', shared)) && (await approvalBlocked(s15.id)) === '');
  await db.put('media', { ...(await db.get('media', shared))!, heldBy: 'x' });
  ok('a package with a missing or held file cannot be approved', /missing or held/.test(await approvalBlocked(s15.id)));
  await db.put('media', { ...(await db.get('media', shared))!, heldBy: null });
  // a publication retried after the maker was restricted
  await db.put('submissions', { ...(await db.get('submissions', s15.id))!, status: 'APPROVED' });
  await admin.restrictPublishing(db, boss.id, sam.id, { kind: 'indefinite', reason: 'Checking something first', confirm: 'on' });
  const retried = await admin.publishApproved(db, boss.id, s15.id);
  ok('retrying a publication rechecks the maker: restricted since, it is not published', retried.status === 'APPROVED' && /restricted/.test(retried.error) && !(await live('keeps-shot')));
  await admin.restorePublishing(db, boss.id, sam.id, { reason: 'Checked, all fine now' });
  async function approvalBlocked(id: string): Promise<string> {
    return (await admin.approvalProblems(db, (await db.get('submissions', id))!, {})).blocking.join(' | ');
  }

  ok('the defaults require every check, hash matching included', DEFAULT_SETTINGS.required.length === 7 && DEFAULT_SETTINGS.required.includes('script') && DEFAULT_SETTINGS.requireHashMatching);
  void RUN;

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
