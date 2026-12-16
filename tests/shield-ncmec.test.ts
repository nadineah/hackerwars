// Arachnid Shield (known-material detection) and NCMEC CyberTipline reporting, end to end through theme review and the
// safety worker. Only harmless pictures (plain colours, a red circle) and pretend services are ever used: a pretend Shield
// that answers as its OpenAPI spec says, and the built-in pretend NCMEC (cybertip-mock.ts). Nothing touches the network.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-shield-'));

import { testDb } from './support/library-db';
import { anAdmin, letShare, publishViaReview, testDeps } from './support/review';
import * as accounts from '../web/src/lib/repo/accounts';
import * as themes from '../web/src/lib/repo/themes';
import { isAnimated, looksLikeVideo, processImage, storeMedia } from '../web/src/lib/media';
import { acceptPicture } from '../web/src/lib/pictures';
import type { Verdict } from '../web/src/lib/picture-check';
import * as admin from '../web/src/lib/review/admin';
import { hashProviderFrom, shieldProvider, stubHashProvider } from '../web/src/lib/review/hash';
import { devMockModerator, moderatorFrom, type Moderator } from '../web/src/lib/review/openai';
import * as pipeline from '../web/src/lib/review/pipeline';
import { reportXml, reporterFrom, sendTip } from '../web/src/lib/safety/cybertip';
import { mockNcmec } from '../web/src/lib/safety/cybertip-mock';
import { detect, shieldDetector } from '../web/src/lib/safety/detect';
import * as incidents from '../web/src/lib/safety/incidents';
import { readScan, shieldClient, shieldFrom, waitFrom } from '../web/src/lib/safety/shield';
import { checkHealth, ncmecFrom, runWorker, startDrill, type Deps } from '../web/src/lib/safety/worker';
import { AppError } from '../web/src/lib/validation';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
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

// ---- a pretend Shield, answering as https://shield.projectarachnid.com/openapi.json (v1.1.0) says
type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | 'timeout' | 'network';
const answer = (classification: string, more: Record<string, unknown> = {}) => ({ status: 200, body: { size_bytes: 10, sha1_base32: 'MU2YYLTKVMSZYLLUO4CCCIAKSPNM4ISU', sha256_hex: '82C05DFC9AF1712721E621CC9338DF9D2DEF3F68BC8E302AE686B24C688223E4', classification, match_type: classification === 'no-known-match' ? null : 'exact', near_match_details: [], ...more } });
interface Seen { url: string; auth: string; type: string; bytes: number }
function pretendShield(reply: (n: number, seen: Seen) => Reply) {
  const seen: Seen[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    const s: Seen = { url, auth: h.get('authorization') ?? '', type: h.get('content-type') ?? '', bytes: init?.body ? (init.body as Uint8Array).byteLength : 0 };
    seen.push(s);
    if (url.endsWith('/v1/version')) return h.get('authorization') === `Basic ${Buffer.from('user:pass').toString('base64')}` ? Response.json({ last_updated_at: '2026-12-15T07:44:58Z' }) : Response.json({ detail: 'please supply your API username and password' }, { status: 401 });
    const r = reply(seen.filter((x) => x.url.endsWith('/v1/media')).length, s);
    if (r === 'timeout') throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    if (r === 'network') throw new TypeError('fetch failed');
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers ?? {}) } });
  }) as typeof fetch;
  const waits: number[] = [];
  const client = shieldClient({ username: 'user', password: 'pass', fetch: f, sleep: async (ms) => void waits.push(ms) });
  return { client, seen, waits };
}

const png = (color: string, w = 640, h = 400) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).png().toBuffer();
const DRAWING = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Ccircle cx='5' cy='5' r='4' fill='%23c33'/%3E%3C/svg%3E")`;
const fine: Verdict = { ok: true, reason: 'fine', mayBePrivate: false };

(async () => {
  // =========================================================================== the Shield client
  const pic = await png('#88aacc', 8, 8);
  {
    const s = pretendShield(() => answer('no-known-match'));
    const r = await s.client.scan(pic, 'image/png');
    ok('Shield: HTTP Basic auth, the raw picture as the body with its image type, to /v1/media', s.seen[0].url === 'https://shield.projectarachnid.com/v1/media' && s.seen[0].auth === `Basic ${Buffer.from('user:pass').toString('base64')}` && s.seen[0].type === 'image/png' && s.seen[0].bytes === pic.length);
    ok('Shield: no-known-match is NO_MATCH, with its hashes, status, tries and timing recorded', r.state === 'NO_MATCH' && r.classification === 'no-known-match' && r.sha256 === '82c05dfc9af1712721e621cc9338df9d2def3f68bc8e302ae686b24c688223e4' && r.httpStatus === 200 && r.attempts === 1 && r.at > 0, r);
  }
  for (const [c, test] of [['csam', false], ['harmful-abusive-material', false], ['test', true]] as const) {
    const r = await pretendShield(() => answer(c)).client.scan(pic, 'image/png');
    ok(`Shield: ${c} is a MATCH${test ? ' (the provider’s test media)' : ''}`, r.state === 'MATCH' && r.classification === c && r.test === test && r.matchType === 'exact', r);
  }
  {
    const r = await pretendShield(() => answer('no-known-match', { match_type: null, near_match_details: [{ timestamp: 1, sha1_base32: 'X', sha256_hex: 'Y', classification: 'csam' }] })).client.scan(pic, 'image/png');
    ok('Shield: a near match to known CSAM is a MATCH, even when the top answer says no-known-match', r.state === 'MATCH' && r.classification === 'csam' && r.matchType === 'near' && r.nearMatches[0] === 'csam', r);
  }
  const garbled = [{ status: 200, body: { classification: 'maybe' } }, { status: 200, body: { ...answer('no-known-match').body, classification: 'safe' } }, { status: 200, body: { ...answer('no-known-match').body, near_match_details: 'none' } }, { status: 200, body: 'not json' }, { status: 200 }] as Reply[];
  ok('Shield: an answer not exactly as documented is an ERROR, never a no-match', (await Promise.all(garbled.map((g) => pretendShield(() => g).client.scan(pic, 'image/png')))).every((r) => r.state === 'ERROR'));
  {
    const s = pretendShield((n) => (n === 1 ? { status: 429, headers: { ratelimit: '"burst";r=0;t=7' } } : n === 2 ? { status: 429, headers: { 'retry-after': '3' } } : answer('no-known-match')));
    const r = await s.client.scan(pic, 'image/png');
    ok('Shield: rate limited, it waits as long as asked (RateLimit t=, Retry-After) and tries again', r.state === 'NO_MATCH' && r.attempts === 3 && s.waits.join(',') === '7000,3000', { r, w: s.waits });
  }
  {
    const s = pretendShield(() => ({ status: 503, body: { detail: 'down' } }));
    const r = await s.client.scan(pic, 'image/png');
    ok('Shield: a service that stays down is an ERROR after 3 tries, with what it said', r.state === 'ERROR' && r.attempts === 3 && s.seen.length === 3 && r.httpStatus === 503 && /503: down/.test(r.error), r);
  }
  {
    const s = pretendShield(() => 'timeout');
    const r = await s.client.scan(pic, 'image/png');
    const n = pretendShield((k) => (k < 3 ? 'network' : answer('no-known-match')));
    const r2 = await n.client.scan(pic, 'image/png');
    ok('Shield: timeouts are tried again and end as an ERROR; a dropped connection that recovers is fine', r.state === 'ERROR' && /No answer within/.test(r.error) && s.seen.length === 3 && r2.state === 'NO_MATCH' && r2.attempts === 3, { r, r2 });
  }
  for (const code of [401, 403, 422]) {
    const s = pretendShield(() => ({ status: code, body: { detail: 'nope' } }));
    const r = await s.client.scan(pic, 'image/png');
    ok(`Shield: ${code} is an ERROR at once (asking again would not change it)`, r.state === 'ERROR' && s.seen.length === 1 && (code === 422 || /credentials were refused/.test(r.error)), r);
  }
  {
    const s = pretendShield(() => answer('no-known-match'));
    const v = await s.client.scan(pic, 'video/mp4');
    const e = await s.client.scan(Buffer.alloc(0), 'image/png');
    ok('Shield: a video, or nothing, is never sent', v.state === 'ERROR' && e.state === 'ERROR' && s.seen.length === 0);
    ok('Shield: credentials are checked without scanning anything (GET /v1/version)', (await s.client.version()).ok && !(await shieldClient({ username: 'user', password: 'wrong', fetch: (async (u: string, i?: RequestInit) => pretendShieldFetch(u, i)) as typeof fetch }).version()).ok);
  }
  ok('Shield: rate limit headers are read', waitFrom(new Headers({ ratelimit: '"burst";r=10000;t=0' })) === 0 && waitFrom(new Headers({ 'retry-after': '12' })) === 12_000 && waitFrom(new Headers()) === null);
  ok('Shield: readScan refuses an unknown match type', readScan({ ...answer('csam').body, match_type: 'fuzzy' }) === null);
  ok('Shield: set up only with both credentials', shieldFrom({}) === null && shieldFrom({ ARACHNID_SHIELD_USERNAME: 'u' }) === null && shieldFrom({ ARACHNID_SHIELD_USERNAME: 'u', ARACHNID_SHIELD_PASSWORD: 'p' }) !== null);
  ok('the review uses Shield when its credentials are set, and the stub (NOT_CONFIGURED) when not', hashProviderFrom({ ARACHNID_SHIELD_USERNAME: 'u', ARACHNID_SHIELD_PASSWORD: 'p' }).name === 'Arachnid Shield' && hashProviderFrom({}) === stubHashProvider);

  // ---- detection, as uploads and the worker use it
  {
    const s = pretendShield(() => answer('no-known-match'));
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><circle cx='5' cy='5' r='4' fill='red'/></svg>");
    const d = await detect(svg, [shieldDetector(s.client)]);
    ok('a drawing (SVG) is rasterized to a PNG before it is scanned', d[0].result === 'clear' && s.seen[0].type === 'image/png' && s.seen[0].bytes > 100, { d, seen: s.seen });
    const v = await detect(Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isomiso2', 'latin1'), [shieldDetector(s.client)]);
    ok('...anything that is not a picture is an error, and is not sent', v[0].result === 'error' && s.seen.length === 1);
  }

  // =========================================================================== uploads: no video, no animation
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42', 'latin1'), Buffer.alloc(16)]);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(16)]);
  const still = await png('#336699');
  const apng = (() => {
    const ihdrEnd = 8 + 8 + 13 + 4;
    const actl = Buffer.alloc(20);
    actl.writeUInt32BE(8, 0);
    actl.write('acTL', 4, 'latin1');
    actl.writeUInt32BE(2, 8);
    return Buffer.concat([still.subarray(0, ihdrEnd), actl, still.subarray(ihdrEnd)]);
  })();
  const webpAnim = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([30, 0, 0, 0]), Buffer.from('WEBPVP8X', 'latin1'), Buffer.from([10, 0, 0, 0, 0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0])]);
  ok('videos are recognised (MP4, WebM), still pictures are not', looksLikeVideo(mp4) && looksLikeVideo(webm) && !looksLikeVideo(still));
  ok('animated PNG and WebP are recognised, a still picture is not', isAnimated(apng) && isAnimated(webpAnim) && !isAnimated(still));
  ok('uploads refuse videos and animated pictures', (await Promise.all([mp4, webm, apng, webpAnim].map((b) => status(() => processImage(b, 'art'))))).every((c) => c === 415) && (await processImage(still, 'art')).mime === 'image/webp');

  // =========================================================================== theme review with Shield
  const db = testDb();
  const boss = await accounts.createUser(db, { email: 'boss@example.com' });
  const ivy = await accounts.createUser(db, { email: 'ivy@example.com' });
  const kit = await accounts.createUser(db, { email: 'kit@example.com' });
  const lou = await accounts.createUser(db, { email: 'lou@example.com' });
  await db.put('config', { id: 'admins', emails: ['boss@example.com'] });
  for (const u of [ivy, kit, lou]) await letShare(db, u.id);
  ok('(the admin approves)', (await anAdmin(db)) === boss.id);
  const yes = { permissionConfirmed: true };
  let n = 0;
  const shot = async (owner: string) => (await storeMedia(db, owner, await processImage(await png(`#${(0x203040 + 977 * ++n).toString(16).slice(-6)}`), 'preview'))).id;
  const art = async (owner: string) => {
    const img = await processImage(await png(`#${(0x405060 + 1311 * ++n).toString(16).slice(-6)}`), 'art');
    const hash = createHash('sha256').update(img.data).digest('hex');
    await storeMedia(db, owner, img, hash);
    return hash;
  };
  const draft = async (owner: string, title: string) => {
    const t = await themes.createDraft(db, owner, { title, description: 'Calm colours.', hostname: 'en.wikipedia.org', tags: ['calm'], appearance: 'light' }, { css: `body{background:#faf6ee ${DRAWING}}main{background-image:url("ww-pic:${await art(owner)}")}`, pathScope: { mode: 'all' } });
    await themes.addPreview(db, owner, t.id, await shot(owner), 'after', 'With the theme');
    return t;
  };
  const counting = () => {
    const asked = { images: 0, text: 0 };
    const m: Moderator = { ...devMockModerator(), moderate: async (input, th) => (input.kind === 'image' ? asked.images++ : asked.text++, devMockModerator().moderate(input, th)) };
    return { m, asked };
  };
  const run = async (id: string, deps = testDeps()) => (await pipeline.processSubmission(db, id, deps), (await db.get('submissions', id))!);
  const approve = (id: string, overrides = {}) => db.get('submissions', id).then((s) => admin.approveSubmission(db, boss.id, id, { packageHash: s!.packageHash, overrides }));
  const runsOf = async (id: string, check: string) => (await db.find('checkRuns', ['submissionId', '==', id])).filter((r) => r.check === check).sort((a, b) => b.run - a.run);
  await pipeline.acceptTerms(db, ivy.id);
  await pipeline.acceptTerms(db, kit.id);
  await pipeline.acceptTerms(db, lou.id);

  // ---- no match
  {
    const s = pretendShield(() => answer('no-known-match'));
    const c = counting();
    const t = await draft(ivy.id, 'Clear Skies');
    const sub = await run((await pipeline.submitTheme(db, ivy.id, t.id, yes)).id, testDeps({ hash: shieldProvider(s.client), moderator: c.m }));
    const [h] = await runsOf(sub.id, 'hash');
    ok('every picture is scanned: the screenshot and uploaded picture as stored (WebP), the drawing rasterized (PNG)', s.seen.length === 3 && s.seen.filter((x) => x.type === 'image/webp').length === 2 && s.seen.filter((x) => x.type === 'image/png').length === 1, s.seen.map((x) => x.type));
    ok('...each scan is recorded with its state, classification, status, tries and time (no picture, no link)', h.result === 'PASSED' && h.scans?.length === 3 && h.scans.every((x) => x.state === 'NO_MATCH' && x.classification === 'no-known-match' && x.httpStatus === 200 && x.attempts === 1 && x.at > 0 && !/https?:|data:/.test(JSON.stringify(x))), h.scans);
    ok('...and only then do the pictures go to general moderation', c.asked.images > 0 && sub.status === 'PENDING_REVIEW');
    ok('...where a person still has to approve it', (await approve(sub.id)).status === 'PUBLISHED');
  }

  // ---- Shield out of order, then back
  {
    let down = true;
    const s = pretendShield(() => (down ? { status: 503 } : answer('no-known-match')));
    const c = counting();
    const deps = testDeps({ hash: shieldProvider(s.client), moderator: c.m });
    const t = await draft(ivy.id, 'Storm Front');
    const sub = await run((await pipeline.submitTheme(db, ivy.id, t.id, yes)).id, deps);
    ok('Shield down: the check is an ERROR and the pictures are not sent to general moderation', sub.summary.hash === 'ERROR' && sub.summary.images === 'SKIPPED' && c.asked.images === 0, sub.summary);
    ok('...it cannot be approved, whatever reason is written', /cannot be overridden|required/.test(await why(() => approve(sub.id, { hash: 'Shield was down but it is fine', images: 'Looked at them myself' }))));
    down = false;
    await admin.rerunChecks(db, boss.id, sub.id, ['hash']);
    const again = await run(sub.id, deps);
    ok('...running the scan again (with general moderation after it) lets it through to a person', again.summary.hash === 'PASSED' && again.summary.images === 'PASSED' && c.asked.images > 0 && (await approve(sub.id)).status === 'PUBLISHED', again.summary);
  }

  // ---- not configured
  {
    const t = await draft(ivy.id, 'No Provider');
    const sub = await run((await pipeline.submitTheme(db, ivy.id, t.id, yes)).id, testDeps({ hash: stubHashProvider }));
    ok('no provider: NOT_CONFIGURED, and it cannot be published', sub.summary.hash === 'NOT_CONFIGURED' && /cannot be overridden|required/.test(await why(() => approve(sub.id, { hash: 'trust me, it is fine' }))));
  }

  // ---- known CSAM in a new theme
  const ncmec = mockNcmec('nu', 'np');
  const mails: string[] = [];
  const wdeps: Deps = { now: Date.now, detectors: [], setSignIn: async () => undefined, ncmec: { base: 'https://report.cybertip.org/ispws', user: 'nu', password: 'np', fetch: ncmec.fetch, test: false, mode: 'live', automatic: false }, reporter: { firstName: 'Test', lastName: 'Reporter', email: 'reporter@example.com', phone: '555-0100', countryCallingCode: '+1' }, siteUrl: 'https://site.example', mail: async (subject, text) => void mails.push(`${subject}\n${text}`), warn: () => undefined };
  const worker = (over: Partial<Deps> = {}) => runWorker(db, { ...wdeps, ...over });
  let csamSub = '';
  {
    const s = pretendShield((k) => (k === 2 ? answer('csam') : answer('no-known-match')));
    const c = counting();
    const t = await draft(kit.id, 'Bad Seed');
    const sub = await run((await pipeline.submitTheme(db, kit.id, t.id, yes)).id, testDeps({ hash: shieldProvider(s.client), moderator: c.m }));
    csamSub = sub.id;
    const i = (await db.get('incidents', sub.incidentId!))!;
    ok('known CSAM: scanning stops at the match, the submission is quarantined, nothing else runs', sub.status === 'QUARANTINED' && s.seen.length === 2 && sub.queued.length === 0 && c.asked.images === 0 && c.asked.text === 0 && (await runsOf(sub.id, 'images')).length === 0);
    ok('...a restricted incident: known CSAM, from this submission, its evidence to be locked away, to be reported, the account suspended', i.classification === 'known_match' && i.submissionId === sub.id && i.evidence.state === 'pending' && i.report.state === 'pending' && i.account.state === 'suspending' && (await accounts.isSuspended(db, kit.id)), i);
    ok('...the scan record says MATCH, but shows no picture', (await runsOf(sub.id, 'hash'))[0].scans?.some((x) => x.state === 'MATCH' && x.classification === 'csam') === true && (await db.find('reviewAssets', ['submissionId', '==', sub.id])).every((a) => a.held));
    ok('...no admin can approve or publish it', /restricted safety hold|not waiting/.test(await why(() => approve(sub.id, { hash: 'override please, I checked' }))) && (await status(() => admin.submissionDetail(db, boss.id, sub.id))) === 404);
    ok('...its maker sees only "under review"', (await pipeline.reviewStateFor(db, kit.id, t.id)).submission?.status === 'PENDING_REVIEW');
    await worker();
    const j = (await db.get('incidents', i.id))!;
    ok('the worker locks away exactly what was submitted (screenshot, picture, drawing) in evidence storage', j.evidence.state === 'quarantined' && j.evidence.files.length === 3 && existsSync(path.join(process.env.DATA_DIR!, 'quarantine', i.id, 'record.json')), j.evidence);
    ok('production reporting not automatic: it waits for an admin, nothing is sent', j.report.state === 'pending' && /Waiting for an admin/.test(j.report.error) && ncmec.calls.length === 0, j.report);
    ok('...and the admins are told, urgently, with facts only', mails.some((m) => m.startsWith('URGENT') && m.includes('Known CSAM')) && mails.every((m) => !/https?:\/\/(?!site\.example)|data:image|ww-pic/.test(m)));
    ok('...it cannot be given back, or the account let in', /cannot be given back/.test(await why(() => incidents.decide(db, boss.id, i.id, 'restore', 'looks fine'))) && (await why(() => incidents.decide(db, boss.id, i.id, 'unsuspend', 'x'))) !== '');
    await incidents.decide(db, boss.id, i.id, 'report', 'Recognised by Shield as known CSAM');
    await worker();
    const k = (await db.get('incidents', i.id))!;
    ok('an admin sends it: opened, files uploaded with their details, finished: confirmed with NCMEC’s number', k.report.state === 'submitted' && /^\d+$/.test(k.report.id) && k.report.approvedBy === 'boss@example.com' && k.report.mode === 'live' && !k.report.test && ncmec.calls.join(',') === '/submit,/upload,/fileinfo,/upload,/fileinfo,/upload,/fileinfo,/finish', { r: k.report, calls: ncmec.calls });
    ok('...the tries are recorded for the dashboard', (k.report.tries ?? []).some((x) => /Finished/.test(x.what)) && (k.report.tries ?? []).some((x) => /Waiting/.test(x.what)));
    const xml = ncmec.bodies.find((b) => b.includes('<report'))!;
    ok('...the report says what it is, who recognised it, that nobody looked, and who to contact', xml.includes('KNOWN CONTENT MATCH') && xml.includes('Project Arachnid Shield') && xml.includes('No person at the provider has viewed') && xml.includes('<phone type="Business" countryCallingCode="+1">555-0100</phone>') && xml.includes('<email>reporter@example.com</email>') && ncmec.bodies.some((b) => b.includes('<fileViewedByEsp>false</fileViewedByEsp>')));
    ok('...and the evidence is kept for a year', !!k.evidence.until && k.evidence.until > Date.now() + 364 * 86_400_000);
    const calls = ncmec.calls.length;
    await worker();
    await incidents.decide(db, boss.id, i.id, 'retry', '');
    await worker();
    ok('...it is reported once, however often the worker runs', ncmec.calls.length === calls && ncmec.reports.size === 1);
    ok('...and it cannot be closed before it is reported, but can after', (await why(() => incidents.decide(db, boss.id, i.id, 'close', ''))) === '');
  }

  // ---- the same files of the same account in a second incident: not reported twice
  {
    const first = (await db.find('incidents', ['submissionId', '==', csamSub]))[0];
    const copy = incidents.fresh({ id: 'f'.repeat(32), source: 'hash', classification: 'known_match', uid: first.uid, themeId: null, versionId: null, access: 'never_public' }, Date.now());
    await db.put('incidents', { ...copy, evidence: { ...first.evidence, until: null }, report: { ...copy.report, approvedBy: 'boss@example.com' } });
    const before = ncmec.calls.length;
    await worker();
    const d = (await db.get('incidents', copy.id))!;
    ok('the same account’s same files again: linked to the report already made, not sent twice', d.report.state === 'submitted' && d.report.id === first.report.id && ncmec.calls.length === before, d.report);
  }

  // ---- known harmful material in an update to a published theme
  {
    const t = await draft(lou.id, 'Old Faithful');
    await publishViaReview(db, lou.id, t.id, yes);
    await themes.saveDraftVersion(db, lou.id, t.id, { css: `body{background:#eee ${DRAWING}}`, pathScope: { mode: 'all' } });
    const s = pretendShield(() => answer('harmful-abusive-material'));
    const sub = await run((await pipeline.submitTheme(db, lou.id, t.id, yes)).id, testDeps({ hash: shieldProvider(s.client) }));
    const i = (await db.get('incidents', sub.incidentId!))!;
    ok('known harmful material in an update: quarantined, and the live version is taken down too', sub.status === 'QUARANTINED' && (await themes.getPublishedThemeBySlug(db, 'old-faithful')) === null && i.access === 'removed', i);
    ok('...to be reported by default, once an admin has reviewed it; evidence is locked away; sharing paused (not suspended)', i.classification === 'known_harmful' && i.report.state === 'pending' && !i.report.approvedBy && incidents.harmfulToReview(i) && i.evidence.state === 'pending' && i.account.state === 'sharing_paused' && !(await accounts.isSuspended(db, lou.id)), i);
    ok('...it cannot be given back', /cannot be given back/.test(await why(() => incidents.decide(db, boss.id, i.id, 'restore', 'looks fine'))));
    ok('...an exact match: the account can never be let share again', /cannot be let back in/.test(await why(() => incidents.decide(db, boss.id, i.id, 'unsuspend', 'I am sure this was a mistake, honestly'))));
    const calls = ncmec.calls.length;
    const told = mails.length;
    await worker({ ncmec: { ...wdeps.ncmec!, automatic: true } });
    const j = (await db.get('incidents', i.id))!;
    ok('...the worker never sends it before an admin has reviewed it, even with automatic reporting on', j.report.state === 'pending' && /review/.test(j.report.error) && ncmec.calls.length === calls && j.evidence.state === 'quarantined', j.report);
    ok('...and the admins are told once, not urgently', mails.slice(told).some((m) => m.includes(i.id.slice(0, 8)) && !m.startsWith('URGENT')) && !mails.slice(told).some((m) => m.startsWith('URGENT') && m.includes(i.id.slice(0, 8))));
    ok('...it cannot be closed while it waits for review', /Decide about the theme and the report/.test(await why(() => incidents.decide(db, boss.id, i.id, 'close', ''))));
    await incidents.decide(db, boss.id, i.id, 'report', 'Reviewed: recognised by Shield as known harmful material');
    await worker();
    const k = (await db.get('incidents', i.id))!;
    ok('an admin reviews it and sends it: reported to NCMEC, and the account is still only paused, not suspended', k.report.state === 'submitted' && k.report.approvedBy === 'boss@example.com' && ncmec.calls.length > calls && k.account.state === 'sharing_paused' && !(await accounts.isSuspended(db, lou.id)) && !!(await db.get('people', lou.id))?.sharingPaused, k.report);
    ok('...the report says it is known harmful material', ncmec.bodies.some((b) => b.includes('KNOWN CONTENT MATCH (HARMFUL/ABUSIVE)')));
  }

  // ---- known harmful material, only a near match: an admin may find it not reportable, and let the account share again
  {
    const nia = await accounts.createUser(db, { email: 'nia@example.com' });
    await letShare(db, nia.id);
    await pipeline.acceptTerms(db, nia.id);
    const s = pretendShield(() => answer('harmful-abusive-material', { match_type: 'near' }));
    const t = await draft(nia.id, 'Near Thing');
    const sub = await run((await pipeline.submitTheme(db, nia.id, t.id, yes)).id, testDeps({ hash: shieldProvider(s.client) }));
    const i = (await db.get('incidents', sub.incidentId!))!;
    ok('a near match to known harmful material: quarantined, the match recorded as near, sharing paused', sub.status === 'QUARANTINED' && i.classification === 'known_harmful' && i.scan.results[0]?.matchType === 'near' && incidents.nearOnly(i) && i.account.state === 'sharing_paused', i.scan);
    ok('..."not reportable" needs a real reason', /Write why/.test(await why(() => incidents.decide(db, boss.id, i.id, 'not_reportable', 'no'))));
    await incidents.decide(db, boss.id, i.id, 'not_reportable', 'Reviewed with counsel: an innocent edited picture, nothing reportable.');
    const j = (await db.get('incidents', i.id))!;
    ok('...marked not reportable after review: nothing is sent, the evidence stays', j.report.state === 'not_required' && !incidents.harmfulToReview(j) && j.evidence.state !== 'none');
    ok('...lifting the pause needs a real reason', /Write why/.test(await why(() => incidents.decide(db, boss.id, i.id, 'unsuspend', 'mistake'))));
    await incidents.decide(db, boss.id, i.id, 'unsuspend', 'Confirmed with C3P: the near match was a false positive.');
    ok('...an admin lets the account share again; the material stays down', !(await db.get('people', nia.id))?.sharingPaused && (await status(() => pipeline.requirePublishing(db, nia.id))) === 0 && /cannot be given back/.test(await why(() => incidents.decide(db, boss.id, i.id, 'restore', 'looks fine'))));
    ok('...and it can be closed', (await why(() => incidents.decide(db, boss.id, i.id, 'close', ''))) === '');
    // (only "not reportable" for known harmful material waiting for review)
    const csamIncident = (await db.find('incidents', ['submissionId', '==', csamSub]))[0].id;
    ok('known CSAM can never be marked not reportable', /Only known harmful/.test(await why(() => incidents.decide(db, boss.id, csamIncident, 'not_reportable', 'This is a long enough reason, but no.'))));
  }

  // ---- the provider's test media: a drill of the detection path
  {
    const tess = await accounts.createUser(db, { email: 'tess@example.com' });
    await letShare(db, tess.id);
    await pipeline.acceptTerms(db, tess.id);
    const s = pretendShield(() => answer('test'));
    const t = await draft(tess.id, 'Drill Theme');
    const sub = await run((await pipeline.submitTheme(db, tess.id, t.id, yes)).id, testDeps({ hash: shieldProvider(s.client) }));
    const i = (await db.get('incidents', sub.incidentId!))!;
    ok('the provider’s test media: held and never published, but never reported, nothing kept, nobody restricted', sub.status === 'QUARANTINED' && i.classification === 'provider_test' && i.report.state === 'not_required' && i.evidence.state === 'none' && i.account.state === 'active' && (await status(() => pipeline.requirePublishing(db, tess.id))) === 0);
    ok('...and it can never be sent to NCMEC', /never reported/.test(await why(() => incidents.decide(db, boss.id, i.id, 'report', 'please'))));
    // an upload of it
    const up = await why(() => acceptPicture(db, tess.id, still, 'art', async () => fine, { services: [shieldDetector(s.client)] }));
    const u = (await db.find('incidents', ['uid', '==', tess.id])).find((x) => x.source === 'hash' && !x.themeId)!;
    ok('...an upload of it is refused; a drill incident, nothing kept', up !== '' && u.classification === 'provider_test' && u.evidence.state === 'none' && !existsSync(path.join(process.env.DATA_DIR!, 'quarantine', u.id)));
  }

  // ---- uploads with Shield
  {
    const uma = await accounts.createUser(db, { email: 'uma@example.com' });
    await letShare(db, uma.id);
    const s = pretendShield(() => answer('csam'));
    let askedAi = 0;
    const said = await why(() => acceptPicture(db, uma.id, still, 'art', async () => (askedAi++, fine), { services: [shieldDetector(s.client)], ip: '203.0.113.9' }));
    const u = (await db.find('incidents', ['uid', '==', uma.id]))[0];
    ok('an upload Shield recognises as CSAM: refused, never shown to the AI check, locked away as sent, account suspended', said !== '' && askedAi === 0 && u.classification === 'known_match' && u.evidence.state === 'quarantined' && (await accounts.isSuspended(db, uma.id)));
    ok('...what Shield said is kept on the incident (classification, status, tries)', u.scan.results[0].classification === 'csam' && u.scan.results[0].meta?.httpStatus === 200);
    const down = pretendShield(() => ({ status: 500 }));
    const vic = await accounts.createUser(db, { email: 'vic@example.com' });
    await letShare(db, vic.id);
    ok('Shield down at upload: refused, try again later; nothing opened', /try again/.test(await why(async () => acceptPicture(db, vic.id, await png('#123456'), 'art', async () => fine, { services: [shieldDetector(down.client)] }))) && (await db.find('incidents', ['uid', '==', vic.id])).length === 0);
  }

  // =========================================================================== NCMEC
  ok('the reporting contact is read strictly from its secret', reporterFrom('{"firstName":"A","lastName":"B","email":"a@b.co","phone":"1","countryCallingCode":"+1"}')?.countryCallingCode === '+1' && reporterFrom('{"firstName":"A","lastName":"B","email":"nope"}') === null && reporterFrom('not json') === null && reporterFrom(undefined) === null);
  ok('reporting modes: off; mock only off the deployed website; test and live only with their own credentials', ncmecFrom({}) === null && ncmecFrom({ SAFETY_NCMEC: 'mock', K_SERVICE: 'library' }) === null && ncmecFrom({ SAFETY_NCMEC: 'mock' })?.mode === 'mock' && ncmecFrom({ SAFETY_NCMEC: 'test', NCMEC_PROD_USERNAME: 'u', NCMEC_PROD_PASSWORD: 'p' }) === null && ncmecFrom({ SAFETY_NCMEC: 'test', NCMEC_TEST_USERNAME: 'u', NCMEC_TEST_PASSWORD: 'p' })?.base === 'https://exttest.cybertip.org/ispws' && ncmecFrom({ SAFETY_NCMEC: 'live', NCMEC_PROD_USERNAME: 'u', NCMEC_PROD_PASSWORD: 'p' })?.automatic === false && ncmecFrom({ SAFETY_NCMEC: 'live', SAFETY_NCMEC_AUTO: 'on', NCMEC_PROD_USERNAME: 'u', NCMEC_PROD_PASSWORD: 'p' })?.automatic === true);
  {
    // a real incident is never sent to the mock or the test system
    const m = mockNcmec('mu', 'mp');
    const w = await accounts.createUser(db, { email: 'wen@example.com' });
    const real = incidents.fresh({ id: 'a'.repeat(32), source: 'hash', classification: 'known_match', uid: w.id, themeId: null, versionId: null, access: 'never_public' }, Date.now());
    await db.put('incidents', { ...real, evidence: { ...real.evidence, state: 'quarantined' } });
    await worker({ ncmec: { base: 'https://mock.invalid/ispws', user: 'mu', password: 'mp', fetch: m.fetch, test: true, mode: 'mock', automatic: true } });
    const r = (await db.get('incidents', real.id))!;
    ok('a real incident is never sent to the mock or NCMEC’s test system: it is to be filed by hand', r.report.state === 'failed' && /by hand/.test(r.report.error) && m.calls.length === 0, r.report);
    // drills: the whole reporting path, with a harmless generated picture
    const drill = await startDrill(db, 'boss@example.com');
    await worker({ ncmec: { base: 'https://mock.invalid/ispws', user: 'mu', password: 'mp', fetch: m.fetch, test: true, mode: 'mock', automatic: true } });
    const d = (await db.get('incidents', drill))!;
    ok('a drill goes through the whole reporting path on the mock, marked as not real', d.report.state === 'submitted' && d.report.test && d.report.mode === 'mock' && m.calls.join(',') === '/submit,/upload,/fileinfo,/finish' && m.bodies.some((b) => b.includes('TEST DRILL, NOT A REAL REPORT')), d.report);
    ok('...nothing of it is kept as evidence', d.evidence.state === 'none' && !existsSync(path.join(process.env.DATA_DIR!, 'quarantine', drill)));
    const live = await startDrill(db, 'boss@example.com');
    const before = ncmec.calls.length;
    await worker();
    ok('a drill is never sent to production', (await db.get('incidents', live))!.report.state === 'failed' && ncmec.calls.length === before);
    // the protocol, as documented: an unfinished report found again is retracted and sent again; a finished one is not
    const m2 = mockNcmec('a', 'b');
    const tip = { words: 'TEST', at: Date.now() - 1000, url: null, reporter: { firstName: 'A', lastName: 'B', email: 'a@example.com' }, person: { id: 'x', screenName: '', displayName: '', email: '', ip: '', ipAt: null, disabled: false }, files: [] };
    const c2 = { base: 'https://mock.invalid/ispws', user: 'a', password: 'b', fetch: m2.fetch };
    const firstTry = { openId: '', finishing: false };
    m2.failNext.set('/finish', 'network');
    await why(() => sendTip(c2, tip, firstTry, async (p) => void Object.assign(firstTry, p)));
    const n2 = await sendTip(c2, tip, firstTry, async (p) => void Object.assign(firstTry, p));
    ok('a report whose finishing was not confirmed is finished on the next try, not sent twice', [...m2.reports.values()].filter((r) => r.state === 'finished').length === 1 && m2.reports.size === 1 && n2 === [...m2.reports.keys()][0]);
    ok('wrong credentials are refused by the mock as by NCMEC', /understand|401/.test(await why(() => sendTip({ ...c2, password: 'no' }, tip, { openId: '', finishing: false }, async () => undefined))));
    ok('report XML escapes everything typed', !reportXml({ ...tip, words: '</report><x>' }).includes('</report><x>'));
  }

  // ---- provider health, hourly, read-only
  {
    let asked = 0;
    const health = async () => (asked++, { shield: { ok: true, detail: 'fine' }, ncmecProduction: { ok: true, detail: 'fine' } });
    let clock = Date.now();
    await checkHealth(db, { health, now: () => clock });
    await checkHealth(db, { health, now: () => clock + 60_000 });
    clock += 3_700_000;
    await checkHealth(db, { health, now: () => clock });
    const h = (await db.get('config', 'safetyHealth'))!;
    ok('provider credentials are checked at most hourly, and the result kept for the dashboard', asked === 2 && h.checks?.shield.ok === true && h.checks.ncmecProduction.at === clock, h);
  }

  // ---- OpenAI moderation has a key of its own
  ok('general moderation uses OPENAI_MODERATION_KEY only (never the theme-generation key)', !moderatorFrom({ OPENAI_API_KEY: 'sk-x' }).configured && moderatorFrom({ OPENAI_MODERATION_KEY: 'sk-y' }).configured);

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));

/** A fetch for the credential check with wrong credentials. */
async function pretendShieldFetch(url: string, init?: RequestInit): Promise<Response> {
  const ok = new Headers(init?.headers).get('authorization') === `Basic ${Buffer.from('user:pass').toString('base64')}`;
  return url.endsWith('/v1/version') && ok ? Response.json({ last_updated_at: 'x' }) : Response.json({ detail: 'no' }, { status: 401 });
}
