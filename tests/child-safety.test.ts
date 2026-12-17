// Child safety incidents. Only harmless pictures (plain colours), a pretend detector and a pretend NCMEC are ever used.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'ww-safety-'));
import { testDb } from './support/library-db';
import { closeAccount } from '../web/src/lib/close-account';
import { acceptPicture, themePicture } from '../web/src/lib/pictures';
import type { Verdict } from '../web/src/lib/picture-check';
import * as accounts from '../web/src/lib/repo/accounts';
import * as moderation from '../web/src/lib/repo/moderation';
import * as themes from '../web/src/lib/repo/themes';
import { fileXml, reportXml, sendTip, type Tip } from '../web/src/lib/safety/cybertip';
import { detect, outcome, photoDna, type Detector } from '../web/src/lib/safety/detect';
import { drawingsPicture, forReview, isAnimated, spread } from '../web/src/lib/safety/drawings';
import * as evidence from '../web/src/lib/safety/evidence';
import * as incidents from '../web/src/lib/safety/incidents';
import { readiness } from '../web/src/lib/safety/ready';
import { message, runWorker, startDrill, type Deps } from '../web/src/lib/safety/worker';
import { readMedia } from '../web/src/lib/media';
import { publishViaReview } from './support/review';
import type { Incident } from '../web/src/lib/tables';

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
let shade = 0;
const square = () => sharp({ create: { width: 640, height: 400, channels: 3, background: { r: ++shade % 256, g: 80, b: 120 } } }).png().toBuffer();
const fine: Verdict = { ok: true, reason: 'fine', mayBePrivate: false };
const DAY = 86_400_000;

(async () => {
  const db = testDb();
  let clock = Date.now();
  await db.put('config', { id: 'admins', emails: ['admin@example.com'] });
  await db.put('config', { id: 'door', open: true, emails: ['maker@example.com', 'second@example.com', 'third@example.com', 'fourth@example.com', 'fifth@example.com'] });
  const admin = await accounts.createUser(db, { email: 'admin@example.com' });
  const fan = await accounts.createUser(db, { email: 'fan@example.com' });

  // ---- a pretend detector, and a pretend NCMEC that behaves as its documentation says
  let sees: 'match' | 'clear' | 'down' = 'clear';
  let askedAi = 0;
  const detector: Detector = { name: 'Pretend', check: async () => { if (sees === 'down') throw new Error('out of order'); return { match: sees === 'match', ref: 'ref1' }; } };
  const ai = (v: Verdict) => async () => (askedAi++, v);
  const ncmec = { next: 1000, calls: [] as string[], bodies: [] as string[], reports: new Map<string, 'open' | 'finished' | 'retracted'>(), fail: '' as string, code: 1000, loseAnswerTo: '' };
  const ncmecFetch = (async (url: string, init: { body?: string | FormData; headers: Record<string, string> }) => {
    const p = url.replace('https://ncmec.example', '');
    ncmec.calls.push(p);
    if (typeof init.body === 'string') ncmec.bodies.push(init.body);
    const answer = (code: number, more = '') => new Response(`<?xml version="1.0"?><reportResponse><responseCode>${code}</responseCode><responseDescription>x</responseDescription>${more}</reportResponse>`);
    if (ncmec.fail === 'network') throw new Error('offline');
    if (ncmec.fail === 'nonsense') return new Response('<html>All good, success!</html>');
    if (ncmec.fail === p) return answer(ncmec.code);
    const id = init.body instanceof FormData ? String(init.body.get('id')) : '';
    const state = ncmec.reports.get(id);
    let out = answer(0);
    if (p === '/submit') {
      const made = String(ncmec.next++);
      ncmec.reports.set(made, 'open');
      out = answer(0, `<reportId>${made}</reportId>`);
    } else if (p === '/upload') {
      const data = Buffer.from(await ((init.body as FormData).get('file') as Blob).arrayBuffer());
      out = answer(0, `<reportId>${id}</reportId><fileId>f1</fileId><hash>${incidents.hashOf('md5', data)}</hash>`);
    } else if (p === '/finish' || p === '/retract') {
      if (!state) return answer(5001);
      if (state !== 'open') return answer(state === 'finished' ? 5102 : 5101);
      ncmec.reports.set(id, p === '/finish' ? 'finished' : 'retracted');
    }
    if (ncmec.loseAnswerTo === p) {
      ncmec.loseAnswerTo = '';
      throw new Error('connection lost');
    }
    return out;
  }) as unknown as typeof fetch;
  const finished = () => [...ncmec.reports.values()].filter((s) => s === 'finished').length;

  const mails: { subject: string; text: string }[] = [];
  const signIns: string[] = [];
  let signInDown = false;
  const deps: Deps = {
    now: () => clock,
    detectors: [detector],
    setSignIn: async (uid, allowed) => { if (signInDown) throw new Error('auth is down'); signIns.push(`${uid} ${allowed}`); },
    ncmec: { base: 'https://ncmec.example', user: 'u', password: 'p', fetch: ncmecFetch, test: false, mode: 'live', automatic: true },
    reporter: null,
    siteUrl: 'https://site.example',
    mail: async (subject, text) => void mails.push({ subject, text }),
    warn: () => undefined,
  };
  const worker = (over: Partial<Deps> = {}) => runWorker(db, { ...deps, ...over });
  const all = () => db.find('incidents', null);
  const the = async (id: string) => (await db.get('incidents', id))!;
  const stored = (id: string, name: string) => existsSync(path.join(process.env.DATA_DIR!, 'quarantine', id, name));
  const upload = (uid: string, pic: Buffer, v: Verdict = fine, services: Detector[] = [detector]) => acceptPicture(db, uid, pic, 'avatar', ai(v), { ip: '203.0.113.5', services });
  const settle = (id: string, what: incidents.Decision, text = '') => incidents.decide(db, admin.id, id, what, text, clock);

  // ---- detection
  ok('an unexpected answer from a detector is a failure, never "nothing found"', (await Promise.all(['{}', '{"Status":{"Code":3000}}', '{"Status":{"Code":3000},"IsMatch":"false"}', '{"Status":{"Code":3004},"IsMatch":false}'].map((b) => why(() => photoDna('k', (async () => new Response(b)) as unknown as typeof fetch).check(Buffer.from('x')))))).every(Boolean));
  let tries = 0;
  const flaky: Detector = { name: 'Flaky', check: async () => { if (++tries < 3) throw new Error('x'); return { match: false, ref: '' }; } };
  ok('a detector that fails is asked again', outcome(await detect(await square(), [flaky], 1)) === 'clear' && tries === 3);
  ok('several: one match is a match, one failure is not a pass', outcome(await detect(await square(), [flaky, { name: 'M', check: async () => ({ match: true, ref: '' }) }], 1)) === 'match' && outcome([{ provider: 'a', result: 'clear', ref: '', at: 0 }, { provider: 'b', result: 'error', ref: '', at: 0 }]) === 'error' && outcome([]) === 'off');

  // ---- uploads
  const maker = await accounts.createUser(db, { email: 'maker@example.com' });
  ok('an ordinary picture is kept', !!(await upload(maker.id, await square())).id && (await all()).length === 0);
  sees = 'down';
  askedAi = 0;
  ok('a detector out of order: not kept, nothing opened', /try again/.test(await why(async () => upload(maker.id, await square(), fine, [{ ...detector }]))) && askedAi === 0 && (await all()).length === 0);
  sees = 'match';
  const bad = await square();
  const said = await why(() => upload(maker.id, bad));
  const [known] = await all();
  ok('known material: refused without saying why, and the general AI never sees it', /choose another/.test(said) && !/child|illegal/i.test(said) && askedAi === 0, said);
  ok('...the account is stopped at once, and it will be reported', known.classification === 'known_match' && known.report.state === 'pending' && (await accounts.isSuspended(db, maker.id)) && incidents.statusOf(known) === 'REPORT_PENDING');
  ok('...exactly what was sent is locked away, and nowhere else', known.evidence.state === 'quarantined' && readFileSync(path.join(process.env.DATA_DIR!, 'quarantine', known.id, known.evidence.files[0].name)).equals(bad) && (await db.find('media', null)).length === 1);
  await why(() => incidents.uploadIncident(db, { uid: maker.id, kind: 'avatar', original: bad, ip: '' }, 'hash', []));
  ok('the same again is the same incident', (await all()).length === 1);

  // ---- reporting
  await worker({ ncmec: null });
  let i = await the(known.id);
  ok('not set up: never said to be reported; someone is told, urgently', incidents.statusOf(i) === 'REPORT_FAILED' && i.report.id === '' && mails.some((m) => m.subject.startsWith('URGENT') && /by hand/.test(m.text)), i.report);
  ok('sign-ins were ended', signIns.includes(`${maker.id} false`) && i.account.state === 'suspended');
  const toldBefore = mails.length;
  await worker({ ncmec: null });
  ok('...and is not told again for the same thing', mails.length === toldBefore);
  clock += DAY + 1;
  await worker({ ncmec: null });
  ok('...but is every day, while it is not fixed', mails.length > toldBefore);
  await settle(known.id, 'retry');
  await worker();
  ok('without a reporting contact it waits for one', /contact/.test((await the(known.id)).report.error));
  deps.reporter = { firstName: 'Ada', lastName: 'Example', email: 'safety@example.com', phone: '555-0100', countryCallingCode: '+1' };
  for (const [trouble, code] of [['network', 0], ['nonsense', 0], ['/submit', 1000], ['/upload', 1111], ['/finish', 1000]] as const) {
    Object.assign(ncmec, { fail: trouble, code });
    await settle(known.id, 'retry');
    await worker();
    ok(`trouble (${trouble}) is not mistaken for success`, (await the(known.id)).report.state !== 'submitted' && finished() === 0);
  }
  ncmec.fail = '';
  ncmec.loseAnswerTo = '/finish';
  await settle(known.id, 'retry');
  await worker();
  ok('NCMEC’s last answer is lost: we do not know yet', (await the(known.id)).report.state !== 'submitted' && finished() === 1);
  await settle(known.id, 'retry');
  await worker();
  i = await the(known.id);
  ok('...trying again finds it was done: one report, with its number', i.report.state === 'submitted' && ncmec.reports.get(i.report.id) === 'finished' && finished() === 1, i.report);
  ok('the evidence is kept for a year from then', i.evidence.until === clock + incidents.YEAR && incidents.statusOf(i) === 'EVIDENCE_RETENTION_ACTIVE');
  const calls = ncmec.calls.length;
  await Promise.all([worker(), worker()]);
  await worker();
  ok('run as often as you like, it is reported once', ncmec.calls.length === calls && finished() === 1);
  const xml = ncmec.bodies.find((b) => b.includes('<report '))!;
  ok('the report says what it is, that nobody looked, and whose', xml.includes('KNOWN CONTENT MATCH') && xml.includes('No person at the provider has viewed') && xml.includes('maker@example.com') && xml.includes('203.0.113.5') && xml.includes('<email>safety@example.com</email>') && ncmec.bodies.some((b) => b.includes('<fileViewedByEsp>false</fileViewedByEsp>')));
  const tip: Tip = { words: 'a < b & "c" \u0000', at: 0, url: null, reporter: { firstName: 'x', lastName: 'y', email: 'z' }, person: { id: '<evil>', screenName: '</report>', displayName: '', email: '', ip: '', ipAt: null, disabled: true }, files: [] };
  ok('nothing someone typed can break out of it', !reportXml(tip).includes('<evil>') && reportXml(tip).split('</report>').length === 2 && !reportXml(tip).includes('\u0000') && fileXml('1', '2', { name: '"><x', md5: 'a', sha256: 'b', uploadedAt: null, public: false }).includes('&quot;&gt;&lt;x'));
  const wrong = await why(() => sendTip({ base: 'https://ncmec.example', user: 'u', password: 'p', fetch: (async () => new Response('<r><responseCode>4100</responseCode></r>')) as unknown as typeof fetch }, tip, { openId: '', finishing: false }, async () => undefined));
  ok('a refused report says so', /4100/.test(wrong));

  // ---- a suspension that fails
  sees = 'match';
  const second = await accounts.createUser(db, { email: 'second@example.com' });
  await why(async () => upload(second.id, await square()));
  const s = (await all()).find((x) => x.uid === second.id)!;
  signInDown = true;
  await worker();
  ok('sign-ins that cannot be ended: the account is stopped all the same, and it is said', (await the(s.id)).account.state === 'failed' && (await accounts.isSuspended(db, second.id)) && message(await the(s.id)).text.includes('auth is down'));
  ok('...and it is reported all the same', (await the(s.id)).report.state === 'submitted');
  signInDown = false;
  await worker();
  ok('...and tried again until it works', (await the(s.id)).account.state === 'suspended');

  // ---- the general AI check only suspects
  sees = 'clear';
  const third = await accounts.createUser(db, { email: 'third@example.com' });
  const odd = await square();
  await why(() => upload(third.id, odd, { ok: false, reason: 'child_safety', mayBePrivate: false }));
  const sus = (await all()).find((x) => x.uid === third.id)!;
  const reportsBefore = finished();
  await worker();
  ok('the general AI check only suspects: not reported or suspended by itself, and nothing goes to the evidence bucket', sus.classification === 'suspected' && incidents.statusOf(await the(sus.id)) === 'REPORTING_ASSESSMENT_REQUIRED' && sus.evidence.state === 'none' && sus.evidence.files.length === 0 && !existsSync(path.join(process.env.DATA_DIR!, 'quarantine', sus.id)) && finished() === reportsBefore && !(await accounts.isSuspended(db, third.id)));
  ok('...they cannot share meanwhile, or delete their account', /turned off/.test(await why(async () => upload(third.id, await square()))) && /can’t be deleted/.test(await why(() => closeAccount(db, third.id, { cancelPlan: false }))));
  ok('evidence cannot be destroyed while it is undecided', (await why(() => settle(sus.id, 'destroy'))) !== '');
  await settle(sus.id, 'restore', 'A beach holiday');
  ok('found to be nothing: they can share again', (await the(sus.id)).open === false && !!(await upload(third.id, await square())).id);
  ok('...and there is nothing kept to destroy', /nothing to destroy/.test(await why(() => settle(sus.id, 'destroy', 'nothing'))));

  // ---- someone reports a theme
  const { LICENSES } = await import('../theme-core/src');
  const fourth = await accounts.createUser(db, { email: 'fourth@example.com' });
  const theme = async (title: string, owner = fourth.id) => {
    const art = await acceptPicture(db, owner, await square(), 'art', ai(fine), { services: [detector] });
    const t = await themes.createDraft(db, owner, { title, description: '', hostname: 'github.com', tags: [], appearance: 'light', license: LICENSES[0].id }, { css: `body{background:url("ww-pic:${art.hash}")}`, pathScope: { mode: 'all' } });
    const pic = await acceptPicture(db, owner, await square(), 'preview', ai(fine), { services: [detector] });
    await themes.addPreview(db, owner, t.id, pic.id, 'after', '');
    await publishViaReview(db, owner, t.id, { permissionConfirmed: true });
    await db.drop('counts');
    return { id: t.id, slug: t.slug, art: art.hash, pic: pic.id };
  };
  const t1 = await theme('First Theme');
  const live = async (slug: string) => (await themes.getPublishedThemeBySlug(db, slug)) !== null;
  const seen = async (t: typeof t1) => [await live(t.slug), (await themePicture(db, t.art)) !== null, await themes.mediaVisibleTo(db, t.pic, null), await themes.mediaVisibleTo(db, t.pic, { id: fourth.id, role: 'user' }), await themes.mediaVisibleTo(db, t.pic, { id: admin.id, role: 'moderator' }), (await readMedia(db, t.pic)) !== null];
  ok('(it can be seen)', (await seen(t1)).every(Boolean), await seen(t1));
  ok('a report has to say something', (await why(() => incidents.reportChildSafety(db, fan.id, t1.id, 'bad', ''))) !== '');
  const { incidentId } = await incidents.reportChildSafety(db, fan.id, t1.id, 'The preview shows something terrible', t1.pic, clock);
  ok('it takes an account to report', (await why(() => incidents.reportChildSafety(db, '', t1.id, 'The preview shows something terrible', ''))) !== '');
  ok('reported, it is out of everyone’s sight at once: its maker’s and the admin’s too', !(await seen(t1)).some(Boolean), await seen(t1));
  ok('...it never appears among ordinary reports, which show pictures', (await moderation.listReports(db, admin.id, 'all')).length === 0);
  ok('...and cannot be deleted, or put back', (await why(() => themes.deleteTheme(db, fourth.id, t1.id))) !== '' && (await why(() => themes.republishByOwner(db, fourth.id, t1.id))) !== '' && (await why(() => closeAccount(db, fourth.id, { cancelPlan: false }))) !== '');
  await incidents.reportChildSafety(db, fan.id, t1.id, 'I saw it as well, please help', '', clock);
  ok('a second report is the same incident', (await all()).filter((x) => x.themeId === t1.id).length === 1 && (await the(incidentId)).reports === 2);
  sees = 'down';
  await worker();
  i = await the(incidentId);
  ok('an allegation is scanned where it is, not copied to the evidence bucket; a detector out of order is asked again later', i.evidence.state === 'none' && !existsSync(path.join(process.env.DATA_DIR!, 'quarantine', incidentId)) && i.scan.state === 'error', i);
  sees = 'clear';
  await worker();
  i = await the(incidentId);
  ok('nothing recognised: it stays hidden, nobody is suspended, nothing is reported by itself', i.scan.state === 'done' && i.access === 'restricted' && !(await accounts.isSuspended(db, fourth.id)) && i.report.state === 'assessment' && incidents.statusOf(i) === 'ACCESS_RESTRICTED');
  ok('the emails hold facts only', mails.length > 3 && mails.every((m) => !/\/media\/|data:image|ww-pic|quarantine[/]|https?:\/\//.test(m.text) && m.text.includes('Incident: ')), mails.at(-1));
  ok('only an admin decides', (await why(() => incidents.decide(db, fan.id, incidentId, 'restore', ''))) !== '' && (await why(() => incidents.listIncidents(db, fan.id))) !== '');
  ok('it cannot be closed undecided', (await why(() => settle(incidentId, 'close'))) !== '');
  await settle(incidentId, 'restore', 'It is a cartoon cat');
  ok('found to be nothing: all of it is back', (await seen(t1)).every(Boolean) && (await the(incidentId)).access === 'restored', await seen(t1));
  const again = await incidents.reportChildSafety(db, fan.id, t1.id, 'Reporting the very same thing again', '', clock);
  ok('that version reported again: someone is told, but it is not hidden again', (await live(t1.slug)) && (await the(incidentId)).reports === 3 && (await the(incidentId)).busy);
  ok('...the reporter is not told it is hidden, and the incident waits for an admin again', !again.hidden && (await the(incidentId)).open, again);

  // ---- an allegation that turns out to be known
  const t2 = await theme('Second Theme');
  const second2 = await incidents.reportChildSafety(db, fan.id, t2.id, 'This is a picture of abuse', '', clock);
  sees = 'match';
  await worker();
  await worker();
  clock += 6 * 60_000;
  await worker();
  i = await the(second2.incidentId);
  ok('reported, and then recognised: locked away only now, taken down, suspended, reported', i.evidence.state === 'quarantined' && i.evidence.files.length === 2 && i.classification === 'known_match' && i.access === 'removed' && (await accounts.isSuspended(db, fourth.id)) && i.report.state === 'submitted' && i.account.state === 'suspended', i);
  ok('it cannot be given back, or the account let in', (await why(() => settle(i.id, 'restore'))) !== '' && (await why(() => settle(i.id, 'unsuspend'))) !== '');
  ok('nothing of theirs is shown any more', !(await live(t1.slug)) && !(await live(t2.slug)));

  // ---- keeping evidence
  ok('evidence is not destroyed before the year is over', /year/.test(await why(() => settle(i.id, 'destroy'))) && stored(i.id, 'record.json'));
  await settle(i.id, 'hold', 'Police request 12');
  clock += incidents.YEAR + DAY;
  ok('...nor after it, under a legal hold', /legal hold/.test(await why(() => settle(i.id, 'destroy'))) && incidents.statusOf(await the(i.id)) === 'LEGAL_HOLD');
  await settle(i.id, 'release');
  await settle(i.id, 'destroy', 'kept long enough');
  await settle(i.id, 'hold', 'one more request, just in time');
  await worker();
  ok('...a hold that comes just in time still saves it', stored(i.id, 'record.json') && (await the(i.id)).evidence.state === 'quarantined');
  await settle(i.id, 'release');
  await settle(i.id, 'destroy', 'kept long enough');
  await worker();
  ok('...and can be after both', (await the(i.id)).evidence.state === 'destroyed' && !stored(i.id, 'record.json'));
  ok('evidence has no other way in or out', (await Promise.all(['../x', 'a/b', '..', 'X'].map((n) => why(() => evidence.takeOut('0123456789abcdef', n))))).every(Boolean) && !!(await why(() => evidence.takeOut('../../uploads', 'a'))));
  await evidence.lockAway('0123456789abcdef', 'x', Buffer.from('first'));
  await evidence.lockAway('0123456789abcdef', 'x', Buffer.from('second'));
  ok('what is locked away is never overwritten', (await evidence.takeOut('0123456789abcdef', 'x')).toString() === 'first');

  // ---- reported by hand, or on NCMEC's test system
  await db.put('accounts', { id: third.id });
  sees = 'clear';
  const t3 = await theme('Third Theme', third.id);
  const r3 = await incidents.reportChildSafety(db, fan.id, t3.id, 'Something that looks very wrong', '', clock);
  await worker();
  await settle(r3.incidentId, 'report', 'The description sounds real');
  await worker({ ncmec: { ...deps.ncmec!, mode: 'test', test: true } });
  ok('a real incident never goes to NCMEC’s test system: it is to be filed by hand', (await the(r3.incidentId)).report.state === 'failed' && /by hand/.test((await the(r3.incidentId)).report.error) && !ncmec.bodies.some((b) => b.includes('Something that looks very wrong')));
  await settle(r3.incidentId, 'retry');
  await worker();
  i = await the(r3.incidentId);
  ok('an admin can have an allegation reported, as what it is', i.classification === 'allegation' && i.report.state === 'submitted' && ncmec.bodies.some((b) => b.includes('USER ALLEGATION, NOT A KNOWN CONTENT MATCH') && b.includes('Something that looks very wrong')) && (await accounts.isSuspended(db, third.id)));
  ok('...locked away only once an admin decided to report it', i.evidence.state === 'quarantined' && i.report.approvedBy === 'admin@example.com' && !i.report.test);
  const drill = await startDrill(db, 'admin@example.com', clock);
  await worker({ ncmec: { ...deps.ncmec!, mode: 'test', test: true } });
  ok('a drill goes to the test system, and is never passed off as a report', (await the(drill)).report.state === 'submitted' && (await the(drill)).report.test && message(await the(drill)).text.includes('NOT A REAL REPORT') && ncmec.bodies.some((b) => b.includes('TEST DRILL, NOT A REAL REPORT')));
  ok('one reported through the API cannot be recorded as filed by hand as well', /reported already/.test(await why(() => settle(i.id, 'filed', '123456789'))));
  const fifth = await accounts.createUser(db, { email: 'fifth@example.com' });
  sees = 'match';
  await why(async () => upload(fifth.id, await square()));
  sees = 'clear';
  i = (await all()).find((x) => x.uid === fifth.id)!;
  await worker({ ncmec: null });
  ok('a made-up number is not taken', (await why(() => settle(i.id, 'filed', 'done!'))) !== '');
  await settle(i.id, 'filed', '123456789');
  ok('one filed by hand is written down as that', (await the(i.id)).report.by === 'hand' && (await the(i.id)).report.id === '123456789' && !(await the(i.id)).report.test);
  ok('everything that happened was written down', (await db.find('incidentLog', ['incidentId', '==', i.id])).some((l) => l.who === 'admin@example.com' && l.what.startsWith('filed')));

  // ---- who may share, before it is all in place
  await accounts.createUser(db, { id: 'anyone', email: 'anyone@example.com' });
  ok('until it is all in place, only invited people share, even if sign-ups are open', !(await readiness(db)).ready && /isn’t open/.test(await why(async () => upload('anyone', await square()))));
  Object.assign(process.env, { SAFETY_SECRETS: 'ARACHNID_SHIELD_USERNAME,ARACHNID_SHIELD_PASSWORD,NCMEC_PROD_USERNAME,NCMEC_PROD_PASSWORD,NCMEC_REPORTER,RESEND_API_KEY', SAFETY_NCMEC: 'test', EVIDENCE_BUCKET: 'x', SAFETY_WORKER: 'own' });
  ok('NCMEC’s test system is not enough', !(await readiness(db)).ready);
  process.env.SAFETY_NCMEC = 'live';
  const all1 = await readiness(db);
  await db.put('config', { id: 'safety', open: true, firstName: 'Ada', lastName: 'Example' });
  ok('in place, an admin still has to open it', all1.ready && !all1.open && (await readiness(db)).open && !!(await upload('anyone', await square())).id);
  delete process.env.EVIDENCE_BUCKET;

  // ---- drawings in the CSS
  const big = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'>${"<circle cx='5' cy='5' r='3' fill='red'/>".repeat(50)}</svg>`;
  const css = `a{background:url("data:image/svg+xml,${encodeURIComponent(big)}")}`;
  // a moving drawing could fade something in after the one moment a still picture sees: the checks see every part at once
  const fadeIn = "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><rect width='10' height='10' fill='red' opacity='0'><animate attributeName='opacity' to='1' begin='5s' dur='1s' fill='freeze'/></rect></svg>";
  const shown = async (svg: string) => (await sharp(Buffer.from(svg)).stats()).channels[3].mean; // how much of it is drawn (alpha)
  ok('a part a moving drawing fades in later is visible to the checks', (await shown(fadeIn)) < 5 && (await shown(forReview(fadeIn))) > 250 && isAnimated(fadeIn));
  const still = "<svg xmlns='http://www.w3.org/2000/svg'><rect width='4' height='4'/><style>@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}</style></svg>";
  ok('...and a still drawing (with the extension’s reduced-motion rule) is looked at as it is', !isAnimated(still) && forReview(still) === still);
  // ...or keep a shape outside its frame and slide it in: the checks see the whole drawing, and admins are told
  const slideIn = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><g><animateTransform attributeName='transform' type='translate' to='-100 0' begin='5s' dur='1s' fill='freeze'/><rect x='100' width='10' height='10' fill='red'/></g></svg>";
  const redIn = async (svg: string) => (await sharp(await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).png().toBuffer()).stats()).channels[1].min; // green 0 somewhere = red is drawn
  ok('a shape slid in from outside the frame is in the picture the checks see', (await redIn(slideIn)) > 200 && (await redIn(forReview(slideIn))) < 50 && spread(slideIn) > 2);
  ok('detailed drawings are looked at as a picture',(await sharp((await drawingsPicture(css))!).metadata()).format === 'webp' && (await drawingsPicture('a{color:red}')) === null);
  ok('(nothing ever went to ordinary places)', (await db.find('incidents', null)).every((x: Incident) => !JSON.stringify(x).includes('data:image')));

  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => (console.log('FAIL crashed', e), process.exit(1)));
