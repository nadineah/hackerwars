import sharp from 'sharp';
import { restoreDue } from '../repo/copyright';
import type { Db } from '../db';
import { getFile } from '../files';
import type { EvidenceFile, Incident } from '../tables';
import { mockNcmec } from './cybertip-mock';
import { BASES, sendTip, TipFailed, type Client, type Reporter, type Tip } from './cybertip';
import { detect, outcome, type Detection, type Detector } from './detect';
import { drawingsOf } from './drawings';
import { destroy, takeOut } from './evidence';
import { accountRecord, escalate, harmfulToReview, hashOf, logIncident, pauseSharing, picturesOf, recognised, secure, statusOf, stopAccount, takeDown, whyKeep, YEAR } from './incidents';

/**
 * What has to be done about an incident and may have to be tried again: locking evidence away, looking for known
 * material in it, ending sign-ins, reporting to NCMEC, and telling the admins. It runs every few minutes; every step looks
 * at what was written down, so a step that was done is never done again, and one that failed is.
 *
 * Reporting (docs/owner-actions-shield-ncmec.md): real incidents only ever go to NCMEC's production system, and only in
 * `live` mode; there, unless automatic reporting was explicitly switched on, each waits for an admin to send it. The
 * mock and NCMEC's test system only ever get drills (a harmless generated picture an admin asked for). Anything that
 * cannot be sent is marked for filing by hand at report.cybertip.org, and the admins are told until it is.
 */
export type NcmecMode = 'off' | 'mock' | 'test' | 'live';
export interface Deps {
  now(): number;
  detectors: Detector[];
  /** Ends all sign-ins of an account, and allows or stops new ones. */
  setSignIn(uid: string, allowed: boolean): Promise<void>;
  ncmec: (Client & { test: boolean; mode: Exclude<NcmecMode, 'off'>; automatic: boolean }) | null;
  /** Who NCMEC may contact (the NCMEC_REPORTER secret). */
  reporter: Reporter | null;
  siteUrl: string;
  /** Sends the admins a message; null when email is not set up. */
  mail: ((subject: string, text: string, to: 'safety' | 'copyright' | 'support') => Promise<void>) | null;
  /** Checks the providers' credentials without scanning or reporting anything (hourly; the dashboard shows it). */
  health?: () => Promise<Record<string, { ok: boolean; detail: string }>>;
  warn(message: string): void;
}

const MINUTE = 60_000;
const LEASE = 10 * MINUTE;
/** Waits between tries at reporting. */
const WAITS = [5, 15, 60, 180, 360].map((m) => m * MINUTE);
/** After so many failures, someone has to know. */
const ALARM = 3;
const DAY = 24 * 60 * MINUTE;
const HOUR = 60 * MINUTE;

export async function runWorker(db: Db, deps: Deps): Promise<void> {
  await checkHealth(db, deps).catch((e: unknown) => deps.warn(`provider health: ${String(e)}`));
  await tellOfNotices(db, deps).catch((e: unknown) => deps.warn(`copyright notices: ${String(e)}`));
  // themes due back after a counter-notice (repo/copyright.ts): put back, or an urgent task says what is in the way
  await restoreDue(db, deps.siteUrl).catch((e: unknown) => deps.warn(`copyright restorations: ${String(e)}`));
  for (const i of await db.find('incidents', ['busy', '==', true], { limit: 200 })) await work(db, i.id, deps).catch((e: unknown) => deps.warn(`incident ${i.id}: ${String(e)}`));
}

/** Once an hour: whether Shield and NCMEC accept our credentials (GET /v1/version, GET /status: nothing is sent). */
export async function checkHealth(db: Db, deps: Pick<Deps, 'health' | 'now'>, force = false): Promise<void> {
  if (!deps.health) return;
  const was = await db.get('config', 'safetyHealth');
  const last = Math.max(0, ...Object.values(was?.checks ?? {}).map((c) => c.at));
  if (!force && deps.now() - last < HOUR) return;
  const found = await deps.health();
  const at = deps.now();
  await db.tx(async (t) => t.set('config', { id: 'safetyHealth', checks: Object.fromEntries(Object.entries(found).map(([k, v]) => [k, { ok: v.ok, detail: v.detail.slice(0, 300), at }])) }));
}

/** Copyright notices, and themes a report of sexual content hid, wait for someone to look at them: they are told. */
export async function tellOfNotices(db: Db, deps: Pick<Deps, 'mail' | 'warn' | 'siteUrl'>): Promise<void> {
  if (!deps.mail) return;
  for (const r of await db.find('reports', ['tell', '==', true], { limit: 50 })) {
    try {
      const theme = await db.get('themes', r.themeId);
      if (r.claim) await deps.mail(`Copyright notice about ${theme?.title ?? 'a theme'}`, [`Someone sent a copyright notice about “${theme?.title ?? r.themeId}”.`, r.status !== 'open' ? `It was already handled (${r.status === 'actioned' ? 'taken down' : 'not acted on'}): see its case.` : theme?.status === 'published' ? 'It was NOT hidden.' : 'It is hidden until you decide.', '', `What they wrote: ${r.claim?.work ?? ''}`, '', `Look at it: ${deps.siteUrl}/moderation`].join('\n'), 'copyright');
      // (no picture, and no link to one: the moderation page shows it to admins)
      else await deps.mail(`Theme hidden after a report (${r.hideKind === 'violent' ? 'violent, hateful or disturbing' : 'sexual content'}): ${theme?.title ?? 'a theme'}`, [`Someone reported “${theme?.title ?? r.themeId}” for ${r.hideKind === 'violent' ? 'violent, hateful or disturbing content' : 'nudity or sexual content'}, and it is hidden until you decide.`, '', `What they wrote: ${r.detail}`, '', 'If it involves a child, use “It involves a child” on the report: never download or forward it.', '', `Look at it: ${deps.siteUrl}/moderation?status=open`].join('\n'), 'safety');
      await db.tx(async (t) => {
        const last = await t.get('reports', r.id);
        if (last) t.set('reports', { ...last, tell: false });
      });
    } catch (e) {
      deps.warn(`copyright notice ${r.id}: ${String(e)}`);
    }
  }
}

/** Changes an incident as it is now, and says so in its log. */
async function change(db: Db, id: string, f: (i: Incident) => Incident, what = ''): Promise<Incident> {
  return db.tx(async (t) => {
    const next = f((await t.get('incidents', id))!);
    t.set('incidents', next);
    if (what) logIncident(t, id, 'system', what);
    return next;
  });
}
/** A try at reporting, for the dashboard's retry history (the last 20). */
const tried = (i: Incident, at: number, what: string): Incident['report'] => ({ ...i.report, tries: [...(i.report.tries ?? []), { at, what: what.slice(0, 200) }].slice(-20) });

export async function work(db: Db, id: string, deps: Deps): Promise<void> {
  const mine = await db.tx(async (t) => {
    const i = await t.get('incidents', id);
    if (!i || i.lease > deps.now()) return false;
    t.set('incidents', { ...i, lease: deps.now() + LEASE });
    return true;
  });
  if (!mine) return;
  try {
    // (each on its own: one that fails does not keep the others from being done)
    for (const step of [lockAwayEvidence, lookForKnown, endSignIns, report, destroyEvidence, tell]) {
      try {
        const i = await db.get('incidents', id);
        if (i) await step(db, i, deps);
      } catch (e) {
        deps.warn(`incident ${id}, ${step.name}: ${String(e)}`);
      }
    }
  } finally {
    await change(db, id, (i) => ({ ...i, lease: 0, busy: isBusy(i, deps) }));
  }
}

/** Whether anything is left to do. (An incident that was reported is kept an eye on until its evidence may go.) */
const isBusy = (i: Incident, deps: Deps): boolean =>
  i.evidence.state === 'pending' || i.evidence.state === 'destroying' || ['suspending', 'restoring', 'failed'].includes(i.account.state) || ['pending', 'finishing', 'failed'].includes(i.report.state) || (i.open && i.scan.state !== 'done') || (deps.mail !== null && i.told !== toTell(i)) || (i.open && i.evidence.state === 'failed');

// ------------------------------------------------------------------------------------------ evidence

/** Evidence is locked away only for what a provider recognised, or what an admin decided to report (incidents.ts). */
async function lockAwayEvidence(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.evidence.state !== 'pending' || i.drill) return;
  if (i.submissionId) return lockAwaySubmission(db, i, deps);
  if (i.themeId) return lockAwayTheme(db, i, deps);
  // an upload whose picture was not kept (only an AI check thought it might be): its record alone
  await secure(db, i.id, [{ name: 'record.json', data: Buffer.from(JSON.stringify({ incidentId: i.id, recordedAt: deps.now(), account: await accountRecord(db, i.uid), note: 'The upload itself was refused and not kept.' })) }], []);
}

/** A submission held by review: exactly what was submitted (its screenshots, pictures and drawings), never the live theme. */
async function lockAwaySubmission(db: Db, i: Incident, deps: Deps): Promise<void> {
  const s = await db.get('submissions', i.submissionId!);
  const version = s ? await db.get('versions', s.versionId) : null;
  if (!s || !version) return void (await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'failed', error: 'The submission is gone' } }), 'Evidence could not be locked away: the submission is gone'));
  const drawings = new Map(drawingsOf(version.css).map((svg) => [hashOf('sha256', Buffer.from(svg)).slice(0, 32), svg]));
  const items: { name: string; data: Buffer }[] = [];
  const files: EvidenceFile[] = [];
  const missing: string[] = [];
  for (const a of s.assets) {
    const media = a.kind === 'drawing' ? null : await db.get('media', a.ref);
    const data = a.kind === 'drawing' ? (drawings.has(a.ref) ? Buffer.from(drawings.get(a.ref)!) : null) : await getFile(a.ref);
    if (!data) {
      missing.push(`${a.kind}:${a.ref}`);
      continue;
    }
    const sha256 = hashOf('sha256', data);
    const name = `file-${files.length}-${sha256.slice(0, 16)}`;
    items.push({ name, data });
    files.push({ name, sha256, md5: hashOf('md5', data), bytes: data.length, what: a.kind, uploadedAt: media?.createdAt ?? s.createdAt, public: false });
  }
  const theme = await db.get('themes', s.themeId);
  const record = { incidentId: i.id, recordedAt: deps.now(), account: await accountRecord(db, i.uid), submission: s, version, theme: theme ? { id: theme.id, slug: theme.slug, title: theme.title, status: theme.status } : null, missing };
  await secure(db, i.id, [...items, { name: 'record.json', data: Buffer.from(JSON.stringify(record)) }], files);
}

/** Something that was published: what it was, and its pictures. */
async function lockAwayTheme(db: Db, i: Incident, deps: Deps): Promise<void> {
  const theme = await db.get('themes', i.themeId!);
  if (!theme) return void (await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'failed', error: 'The theme is gone' } }), 'Evidence could not be locked away: the theme is gone'));
  const items: { name: string; data: Buffer }[] = [];
  const files: EvidenceFile[] = [];
  const missing: string[] = [];
  for (const mediaId of await picturesOf(db, theme)) {
    const [media, data] = [await db.get('media', mediaId), await getFile(mediaId)];
    if (!media || !data) {
      missing.push(mediaId);
      continue;
    }
    const sha256 = hashOf('sha256', data);
    const name = `file-${files.length}-${sha256.slice(0, 16)}`;
    items.push({ name, data });
    files.push({ name, sha256, md5: hashOf('md5', data), bytes: data.length, what: media.hash ? 'art' : 'preview', uploadedAt: media.createdAt, public: i.access !== 'never_public' });
  }
  const versions = await db.many('versions', theme.versions.map((v) => v.id));
  const reports = (await db.find('reports', ['themeId', '==', theme.id])).filter((r) => r.incidentId === i.id);
  const record = { incidentId: i.id, recordedAt: deps.now(), account: await accountRecord(db, i.uid), theme, versions: [...versions.values()], reports, missing };
  await secure(db, i.id, [...items, { name: 'record.json', data: Buffer.from(JSON.stringify(record)) }], files);
}

/** An admin said it can go; it goes only if that is still so (and the bucket's retention policy agrees). */
async function destroyEvidence(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.evidence.state !== 'destroying') return;
  const why = whyKeep(i, deps.now());
  if (why) return void (await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'quarantined' } }), `Evidence was not destroyed: ${why}`));
  try {
    await destroy(i.id, [...i.evidence.files.map((f) => f.name), 'record.json']);
  } catch (e) {
    return void (await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'quarantined', error: String(e).slice(0, 200) } }), `Evidence was not destroyed (the storage refused, e.g. its retention policy): ${String(e).slice(0, 200)}`));
  }
  await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'destroyed' } }), 'Evidence destroyed');
}

// ------------------------------------------------------------------------------------------ known material

/**
 * Something alleged or suspected: is any of it known? (Never asked of a general AI.) What was locked away is scanned;
 * otherwise the theme's pictures where they are (nothing is copied to the evidence bucket unless something is recognised).
 */
async function lookForKnown(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.scan.state === 'done' || i.drill) return;
  const pictures: Buffer[] = [];
  if (i.evidence.state === 'quarantined') for (const f of i.evidence.files) pictures.push(await takeOut(i.id, f.name));
  else if (i.evidence.state === 'none' && i.themeId) {
    const theme = await db.get('themes', i.themeId);
    for (const id of theme ? await picturesOf(db, theme) : []) {
      const data = await getFile(id);
      if (data) pictures.push(data);
    }
  } else return;
  if (!deps.detectors.length) {
    if (i.scan.state !== 'off') await change(db, i.id, (x) => ({ ...x, scan: { ...x.scan, state: 'off' } }), 'No service that recognises known material is set up yet');
    return;
  }
  const results: Detection[] = [];
  for (const p of pictures) results.push(...(await detect(p, deps.detectors)));
  const found = outcome(results);
  if (found !== 'match') {
    const state = found === 'error' ? 'error' : 'done';
    return void (await change(db, i.id, (x) => ({ ...x, scan: { state, results } }), state === 'done' ? `Nothing known was recognised in ${pictures.length === 1 ? '1 picture' : `${pictures.length} pictures`} (which does not mean the report is wrong)` : 'The services that recognise known material could not be asked; trying again'));
  }
  await db.tx(async (t) => {
    const x = (await t.get('incidents', i.id))!;
    const next = escalate(x, results);
    t.set('incidents', next);
    if (!recognised(next)) return void logIncident(t, x.id, 'system', 'Only the provider’s test media was recognised: nothing else done');
    await takeDown(t, x.themeId, x.id, deps.now());
    // known CSAM: suspended; known harmful material: sharing paused (escalate says which)
    if (next.account.state === 'suspending') await stopAccount(t, x.uid);
    else if (next.account.state === 'sharing_paused') await pauseSharing(t, x.uid, x.id);
    logIncident(t, x.id, 'system', `Known material recognised (${results.filter((r) => r.result === 'match').map((r) => `${r.provider}: ${r.classification ?? 'match'}${r.matchType ? `, ${r.matchType} match` : ''}`).join(', ')}): theme taken down, ${next.account.state === 'suspending' ? 'account suspended' : 'sharing paused'}`);
  });
}

// ------------------------------------------------------------------------------------------ the account

async function endSignIns(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (!['suspending', 'restoring', 'failed'].includes(i.account.state)) return;
  const allowed = i.account.state === 'restoring';
  try {
    await deps.setSignIn(i.uid, allowed);
    await change(db, i.id, (x) => ({ ...x, account: { state: allowed ? 'active' : 'suspended', error: '' } }), allowed ? 'The account can sign in again' : 'All sign-ins of the account were ended');
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
    if (i.account.error !== error) await change(db, i.id, (x) => ({ ...x, account: { state: allowed ? 'restoring' : 'failed', error } }), `The account’s sign-ins could not be changed: ${error}`);
  }
}

// ------------------------------------------------------------------------------------------ the report

const WORDS: Record<Incident['classification'], string> = {
  known_match: 'KNOWN CONTENT MATCH: a hash-matching service (Project Arachnid Shield) recognised at least one file as known child sexual abuse material.',
  known_harmful: 'KNOWN CONTENT MATCH (HARMFUL/ABUSIVE): a hash-matching service (Project Arachnid Shield) recognised at least one file as known harmful or abusive material involving a child, and the provider decided to report it.',
  provider_test: 'TEST: the hash-matching service recognised its own test media. NOT A REAL REPORT.',
  suspected: 'SUSPECTED, NOT A KNOWN CONTENT MATCH: an automated general content check flagged this as possibly involving a child, and the provider decided to report it.',
  allegation: 'USER ALLEGATION, NOT A KNOWN CONTENT MATCH: a user of the website reported this, and the provider decided to report it.',
};
const DRILL_WORDS = 'TEST DRILL, NOT A REAL REPORT: a harmless generated picture (a plain colour), sent to test the reporting integration.';

interface Recorded {
  account?: { email?: string; username?: string; displayName?: string };
  upload?: { ip?: string; at?: number };
  reports?: { detail?: string }[];
  theme?: { slug?: string };
}

/** Built from what was locked away, so that it is right even if the account is gone by now. */
export async function tipFor(i: Incident, reporter: Reporter, siteUrl: string): Promise<Tip> {
  if (i.drill) return drillTip(i, reporter);
  const r = JSON.parse((await takeOut(i.id, 'record.json')).toString('utf8')) as Recorded;
  const said = (r.reports ?? []).map((x) => x.detail).filter(Boolean);
  return {
    words: [WORDS[i.classification], 'No person at the provider has viewed the files.', ...i.scan.results.filter((d) => d.result !== 'clear').map((d) => `${d.provider}: ${d.classification ?? d.result}${d.matchType ? ` (${d.matchType} match)` : ''}${d.meta?.sha256 ? `, sha256 ${d.meta.sha256}` : ''}`), ...(said.length ? [`What users wrote: ${said.join(' | ')}`] : []), `Provider reference: ${i.id}`].join('\n'),
    at: i.createdAt,
    url: i.access === 'never_public' || !r.theme?.slug ? null : `${siteUrl}/themes/${r.theme.slug}`,
    reporter,
    person: { id: i.uid, screenName: r.account?.username ?? '', displayName: r.account?.displayName ?? '', email: r.account?.email ?? '', ip: r.upload?.ip ?? '', ipAt: r.upload?.at ?? null, disabled: i.account.state === 'suspended' },
    files: i.evidence.files.map((f) => ({ name: f.name, md5: f.md5, sha256: f.sha256, uploadedAt: f.uploadedAt, public: f.public, read: () => takeOut(i.id, f.name) })),
  };
}

/** A drill: made-up account details and one plain-coloured picture, generated now (never stored). */
async function drillTip(i: Incident, reporter: Reporter): Promise<Tip> {
  const picture = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 120, g: 160, b: 220 } } }).png().toBuffer();
  return {
    words: `${DRILL_WORDS}\nProvider reference: ${i.id}`,
    at: i.createdAt,
    url: null,
    reporter,
    person: { id: `drill-${i.id.slice(0, 8)}`, screenName: 'drill-account', displayName: 'Test drill (not a real person)', email: '', ip: '', ipAt: null, disabled: false },
    files: [{ name: 'drill.png', md5: hashOf('md5', picture), sha256: hashOf('sha256', picture), uploadedAt: i.createdAt, public: false, read: async () => picture }],
  };
}

/** The same account's same files, already reported (not as a test): sent once only. */
async function reportedBefore(db: Db, i: Incident): Promise<Incident | null> {
  const mine = new Set(i.evidence.files.map((f) => f.sha256));
  if (!mine.size || i.drill) return null;
  const theirs = await db.find('incidents', ['uid', '==', i.uid]);
  return theirs.find((x) => x.id !== i.id && !x.drill && x.report.state === 'submitted' && !x.report.test && [...mine].every((h) => x.evidence.files.some((f) => f.sha256 === h))) ?? null;
}

async function report(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (!['pending', 'finishing', 'failed'].includes(i.report.state) || deps.now() < i.report.nextTry) return;
  const failed = async (error: string, again: boolean, wait?: number) => {
    const attempts = i.report.attempts + 1;
    // it goes on being tried, but past a few times (or when it cannot get better by itself) someone is told
    const state = !again || attempts >= ALARM ? 'failed' : null;
    await change(db, i.id, (x) => ({ ...x, report: { ...tried(x, deps.now(), error), state: state ?? x.report.state, error: error.slice(0, 300), attempts, nextTry: deps.now() + (wait ?? (again ? WAITS[Math.min(attempts - 1, WAITS.length - 1)] : DAY)) } }), i.report.error === error ? '' : `Not reported: ${error}`);
  };
  const waiting = async (error: string) => {
    if (i.report.error !== error) await change(db, i.id, (x) => ({ ...x, report: { ...tried(x, deps.now(), error), error, nextTry: deps.now() + HOUR } }), error);
  };
  const n = deps.ncmec;
  const HAND = 'file it by hand at report.cybertip.org, then record the number with “Filed by hand”';
  if (i.drill) {
    if (!n || n.mode === 'live') return failed(`Drills are only sent to the mock or to NCMEC’s test system (reporting is ${n?.mode ?? 'off'})`, false);
  } else if (harmfulToReview(i)) {
    // known harmful material: reported by default, but only once an admin has reviewed it, never automatically (and
    // nobody is nagged daily meanwhile: waiting is not a failure)
    return waiting('Waiting for an admin to review it: send it to NCMEC (or file it by hand), or record why it is not reportable');
  } else {
    // a real incident: production only
    if (!n) return failed(`Automatic reporting to NCMEC is switched off: ${HAND}`, false);
    if (n.mode !== 'live') return failed(`Reporting is in ${n.mode} mode, which only ever sends drills: ${HAND}`, false);
    if (!n.automatic && !i.report.approvedBy) return waiting('Waiting for an admin to send it to NCMEC (automatic production reporting is off), or to file it by hand');
    if (i.evidence.state !== 'quarantined') return failed('The evidence is not locked away yet', i.evidence.state === 'pending');
    const before = i.report.openId ? null : await reportedBefore(db, i);
    if (before) return void (await change(db, i.id, (x) => ({ ...x, report: { ...tried(x, deps.now(), `Already reported as ${before.report.id}`), state: 'submitted', id: before.report.id, by: before.report.by, test: false, mode: before.report.mode ?? 'live', error: '', submittedAt: before.report.submittedAt }, evidence: { ...x.evidence, until: Math.max(x.evidence.until ?? 0, (before.evidence.until ?? deps.now() + YEAR)) } }), `The same account’s same files were already reported (incident ${before.id}, NCMEC ${before.report.id}): not sent again`));
  }
  if (!deps.reporter) return failed('The reporting contact (the NCMEC_REPORTER secret) is not set', false);
  try {
    const tip = await tipFor(i, deps.reporter, deps.siteUrl);
    const number = await sendTip(n, tip, { openId: i.report.openId, finishing: i.report.state === 'finishing' || !!i.report.finishing }, async (p) => void (await change(db, i.id, (x) => ({ ...x, report: { ...tried(x, deps.now(), p.finishing ? `Opened ${p.openId}, files sent, finishing` : p.openId ? `Opened ${p.openId}` : 'An unfinished report was retracted'), openId: p.openId, finishing: p.finishing, state: p.finishing ? 'finishing' : 'pending', mode: n.mode } }))));
    const label = n.mode === 'live' ? '' : n.mode === 'mock' ? ' (MOCK: nothing was sent anywhere)' : ' (NCMEC’s TEST system: not a real report)';
    await change(db, i.id, (x) => ({ ...x, report: { ...tried(x, deps.now(), `Finished: ${number}${label}`), state: 'submitted', id: number, by: 'api', test: n.test, mode: n.mode, error: '', submittedAt: deps.now() }, evidence: i.drill ? x.evidence : { ...x.evidence, until: deps.now() + YEAR } }), `Reported to NCMEC${label}: ${number}`);
  } catch (e) {
    await failed(e instanceof Error ? e.message : String(e), !(e instanceof TipFailed) || e.again);
  }
}

// ------------------------------------------------------------------------------------------ telling the admins

/** What there is to tell: a new message is sent whenever this changes. */
const toTell = (i: Incident): string => [statusOf(i), i.classification, i.evidence.state, i.account.state, i.report.state, i.report.id, i.reports].join('|');
/** Known CSAM stays urgent until it is reported (or recorded as filed by hand). */
const urgent = (i: Incident): boolean => !i.drill && (i.report.state === 'failed' || i.evidence.state === 'failed' || i.account.state === 'failed' || (i.classification === 'known_match' && i.report.state !== 'submitted'));

const CLASSES: Record<Incident['classification'], string> = { known_match: 'Known CSAM (recognised by Arachnid Shield)', known_harmful: 'Known harmful or abusive material (recognised by Arachnid Shield; not classed as CSAM)', provider_test: 'The provider’s test media (a drill)', suspected: 'Suspected (general AI check), not confirmed', allegation: 'A user’s allegation, not confirmed' };
const SOURCES: Record<Incident['source'], string> = { hash: 'Fingerprint matching', ai: 'General AI check', user_report: 'User report' };

/** Only facts about the incident: never a picture, or a way to one. */
export function message(i: Incident): { subject: string; text: string } {
  const errors = [i.report.error, i.evidence.error, i.account.error].filter(Boolean);
  return {
    subject: `${urgent(i) ? 'URGENT: ' : ''}${i.drill ? '[DRILL] ' : ''}Web Whimsy child safety incident ${i.id.slice(0, 8)}`,
    text: [
      `Incident: ${i.id}`, ...(i.drill ? ['THIS IS A DRILL: nothing real is involved.'] : []), `Status: ${statusOf(i)}`, `Found by: ${SOURCES[i.source]}`, `Classification: ${CLASSES[i.classification]}`, `Account: ${i.uid}`, `Theme: ${i.themeId ?? 'none'}`, `When: ${new Date(i.createdAt).toISOString()}`,
      `Evidence: ${i.evidence.state}${i.evidence.until ? `, kept until at least ${new Date(i.evidence.until).toISOString().slice(0, 10)}` : ''}`, `Account status: ${i.account.state}`,
      `NCMEC report: ${i.report.state}${i.report.id ? `, number ${i.report.id}` : ''}${i.report.test ? ' (TEST OR MOCK: NOT A REAL REPORT)' : ''}`,
      ...(errors.length ? ['', 'Needs attention:', ...errors.map((e) => `- ${e}`)] : []),
      '', 'Open Moderation on the website to decide what to do. Do not look for, open or download the material.',
    ].join('\n'),
  };
}

async function tell(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (!deps.mail) return;
  // once for each change, and every day while something is wrong
  if (i.told === toTell(i) && !(urgent(i) && deps.now() - i.toldAt >= DAY)) return;
  const m = message(i);
  await deps.mail(m.subject, m.text, 'safety');
  await change(db, i.id, (x) => ({ ...x, told: toTell(i), toldAt: deps.now() }), 'The admins were emailed');
}

/**
 * As set up: safety.config.json says the mode (SAFETY_NCMEC) and whether production reporting is automatic
 * (SAFETY_NCMEC_AUTO=on); the credentials are secrets. `mock` is refused on the deployed website.
 */
export function ncmecFrom(env: Record<string, string | undefined>): Deps['ncmec'] {
  const mode = env.SAFETY_NCMEC;
  if (mode === 'mock') {
    if (env.K_SERVICE) return null;
    const m = mockNcmec();
    return { base: 'https://mock.invalid/ispws', user: 'mock', password: 'mock', fetch: m.fetch, test: true, mode, automatic: true };
  }
  if (mode === 'test' && env.NCMEC_TEST_USERNAME && env.NCMEC_TEST_PASSWORD) return { base: BASES.test, user: env.NCMEC_TEST_USERNAME, password: env.NCMEC_TEST_PASSWORD, test: true, mode, automatic: true };
  if (mode === 'live' && env.NCMEC_PROD_USERNAME && env.NCMEC_PROD_PASSWORD) return { base: BASES.live, user: env.NCMEC_PROD_USERNAME, password: env.NCMEC_PROD_PASSWORD, test: false, mode, automatic: env.SAFETY_NCMEC_AUTO === 'on' };
  return null;
}

/** Starts a reporting drill (an admin asked): only the mock or NCMEC's test system will ever get it. */
export async function startDrill(db: Db, adminEmail: string, now = Date.now()): Promise<string> {
  const id = hashOf('sha256', Buffer.from(`drill|${now}|${Math.random()}`)).slice(0, 32);
  await db.tx(async (t) => {
    t.set('incidents', {
      id, createdAt: now, open: true, busy: true, lease: 0, source: 'hash', classification: 'provider_test', uid: `drill-${id.slice(0, 8)}`, themeId: null, versionId: null, submissionId: null, drill: true, reports: 0, access: 'never_public',
      account: { state: 'active', error: '' }, evidence: { state: 'none', files: [], place: '', until: null, legalHold: false, error: '' }, scan: { state: 'done', results: [] },
      report: { state: 'pending', id: '', openId: '', by: '', test: true, approvedBy: adminEmail, attempts: 0, nextTry: 0, error: '', submittedAt: null, tries: [] },
      told: '', toldAt: 0,
    });
    logIncident(t, id, adminEmail, 'Reporting drill started (a harmless generated picture; only ever sent to the mock or NCMEC’s test system)');
  });
  return id;
}
