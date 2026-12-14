import { contact } from '../contact';
import { restoreDue } from '../repo/copyright';
import type { Db } from '../db';
import { getFile } from '../files';
import type { EvidenceFile, Incident } from '../tables';
import { BASES, sendTip, TipFailed, type Client, type Tip } from './cybertip';
import { detect, outcome, type Detection, type Detector } from './detect';
import { destroy, takeOut } from './evidence';
import { accountRecord, escalate, hashOf, logIncident, picturesOf, secure, statusOf, stopAccount, takeDown, whyKeep, YEAR } from './incidents';

/**
 * What has to be done about an incident and may have to be tried again: locking evidence away, looking for known
 * material in it, ending sign-ins, reporting to NCMEC, and telling the admins. It runs every few minutes; every step looks
 * at what was written down, so a step that was done is never done again, and one that failed is.
 */
export interface Deps {
  now(): number;
  detectors: Detector[];
  /** Ends all sign-ins of an account, and allows or stops new ones. */
  setSignIn(uid: string, allowed: boolean): Promise<void>;
  ncmec: (Client & { test: boolean }) | null;
  siteUrl: string;
  /** Sends the admins a message; null when email is not set up. */
  mail: ((subject: string, text: string, to: 'safety' | 'copyright' | 'support') => Promise<void>) | null;
  warn(message: string): void;
}

const MINUTE = 60_000;
const LEASE = 10 * MINUTE;
/** Waits between tries at reporting. */
const WAITS = [5, 15, 60, 180, 360].map((m) => m * MINUTE);
/** After so many failures, someone has to know. */
const ALARM = 3;
const DAY = 24 * 60 * MINUTE;

export async function runWorker(db: Db, deps: Deps): Promise<void> {
  await tellOfNotices(db, deps).catch((e: unknown) => deps.warn(`copyright notices: ${String(e)}`));
  // themes due back after a counter-notice (repo/copyright.ts): put back, or an urgent task says what is in the way
  await restoreDue(db, deps.siteUrl).catch((e: unknown) => deps.warn(`copyright restorations: ${String(e)}`));
  for (const i of await db.find('incidents', ['busy', '==', true], { limit: 200 })) await work(db, i.id, deps).catch((e: unknown) => deps.warn(`incident ${i.id}: ${String(e)}`));
}

/** Copyright notices wait for someone to look at them: they are told. */
export async function tellOfNotices(db: Db, deps: Pick<Deps, 'mail' | 'warn' | 'siteUrl'>): Promise<void> {
  if (!deps.mail) return;
  for (const r of await db.find('reports', ['tell', '==', true], { limit: 50 })) {
    try {
      const theme = await db.get('themes', r.themeId);
      await deps.mail(`Copyright notice about ${theme?.title ?? 'a theme'}`, [`Someone sent a copyright notice about “${theme?.title ?? r.themeId}”.`, theme?.status === 'published' ? 'It was NOT hidden.' : 'It is hidden until you decide.', '', `What they wrote: ${r.claim?.work ?? ''}`, '', `Look at it: ${deps.siteUrl}/moderation`].join('\n'), 'copyright');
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
    for (const step of [lockAwayTheme, lookForKnown, endSignIns, report, destroyEvidence, tell]) {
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

/** Something that was published: what it was, and its pictures. */
async function lockAwayTheme(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.evidence.state !== 'pending' || !i.themeId) return;
  const theme = await db.get('themes', i.themeId);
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

/** An admin said it can go; it goes only if that is still so. */
async function destroyEvidence(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.evidence.state !== 'destroying') return;
  const why = whyKeep(i, deps.now());
  if (why) return void (await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'quarantined' } }), `Evidence was not destroyed: ${why}`));
  await destroy(i.id, [...i.evidence.files.map((f) => f.name), 'record.json']);
  await change(db, i.id, (x) => ({ ...x, evidence: { ...x.evidence, state: 'destroyed' } }), 'Evidence destroyed');
}

// ------------------------------------------------------------------------------------------ known material

/** Something alleged: is any of it known? (Never asked of the general AI.) */
async function lookForKnown(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (i.scan.state === 'done' || i.evidence.state !== 'quarantined') return;
  if (!deps.detectors.length) {
    if (i.scan.state !== 'off') await change(db, i.id, (x) => ({ ...x, scan: { ...x.scan, state: 'off' } }), 'No service that recognises known material is set up yet');
    return;
  }
  const results: Detection[] = [];
  for (const f of i.evidence.files) results.push(...(await detect(await takeOut(i.id, f.name), deps.detectors)));
  const found = outcome(results);
  if (found !== 'match') {
    const state = found === 'error' ? 'error' : 'done';
    return void (await change(db, i.id, (x) => ({ ...x, scan: { state, results } }), state === 'done' ? 'Nothing known was recognised (which does not mean the report is wrong)' : 'The services that recognise known material could not be asked; trying again'));
  }
  await db.tx(async (t) => {
    const x = (await t.get('incidents', i.id))!;
    t.set('incidents', escalate(x, results));
    await takeDown(t, x.themeId, x.id, deps.now());
    await stopAccount(t, x.uid);
    logIncident(t, x.id, 'system', `Known material recognised (${results.filter((r) => r.result === 'match').map((r) => r.provider).join(', ')}): theme taken down, account suspended`);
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
  known_match: 'KNOWN CONTENT MATCH: a hash-matching service recognised at least one file as known child sexual abuse material.',
  suspected: 'SUSPECTED, NOT A KNOWN CONTENT MATCH: an automated general content check flagged this as possibly involving a child, and the provider decided to report it.',
  allegation: 'USER ALLEGATION, NOT A KNOWN CONTENT MATCH: a user of the website reported this, and the provider decided to report it.',
};

interface Recorded {
  account?: { email?: string; username?: string; displayName?: string };
  upload?: { ip?: string; at?: number };
  reports?: { detail?: string }[];
  theme?: { slug?: string };
}

/** Built from what was locked away, so that it is right even if the account is gone by now. */
export async function tipFor(i: Incident, reporter: Tip['reporter'], siteUrl: string): Promise<Tip> {
  const r = JSON.parse((await takeOut(i.id, 'record.json')).toString('utf8')) as Recorded;
  const said = (r.reports ?? []).map((x) => x.detail).filter(Boolean);
  return {
    words: [WORDS[i.classification], 'No person at the provider has viewed the files.', ...i.scan.results.map((d) => `${d.provider}: ${d.result}${d.ref ? ` (${d.ref})` : ''}`), ...(said.length ? [`What users wrote: ${said.join(' | ')}`] : []), `Provider reference: ${i.id}`].join('\n'),
    at: i.createdAt,
    url: i.access === 'never_public' || !r.theme?.slug ? null : `${siteUrl}/themes/${r.theme.slug}`,
    reporter,
    person: { id: i.uid, screenName: r.account?.username ?? '', displayName: r.account?.displayName ?? '', email: r.account?.email ?? '', ip: r.upload?.ip ?? '', ipAt: r.upload?.at ?? null, disabled: i.account.state === 'suspended' },
    files: i.evidence.files.map((f) => ({ name: f.name, md5: f.md5, sha256: f.sha256, uploadedAt: f.uploadedAt, public: f.public, read: () => takeOut(i.id, f.name) })),
  };
}

async function report(db: Db, i: Incident, deps: Deps): Promise<void> {
  if (!['pending', 'finishing', 'failed'].includes(i.report.state) || deps.now() < i.report.nextTry) return;
  const failed = async (error: string, again: boolean) => {
    const attempts = i.report.attempts + 1;
    // it goes on being tried, but past a few times (or when it cannot get better by itself) someone is told
    const state = !again || attempts >= ALARM ? 'failed' : null;
    await change(db, i.id, (x) => ({ ...x, report: { ...x.report, state: state ?? x.report.state, error: error.slice(0, 300), attempts, nextTry: deps.now() + (again ? WAITS[Math.min(attempts - 1, WAITS.length - 1)] : DAY) } }), i.report.error === error ? '' : `Not reported: ${error}`);
  };
  if (i.evidence.state !== 'quarantined') return failed('The evidence is not locked away yet', i.evidence.state === 'pending');
  if (!deps.ncmec) return failed('Reporting to NCMEC is not set up: file it by hand at report.cybertip.org', false);
  const c = await db.get('config', 'safety');
  if (!c?.firstName || !c.lastName) return failed('There is no reporting contact yet: add one on the incidents page', false);
  try {
    const { test } = deps.ncmec;
    const tip = await tipFor(i, { firstName: c.firstName, lastName: c.lastName, email: (await contact(db)).safety }, deps.siteUrl);
    const number = await sendTip(deps.ncmec, tip, { openId: i.report.openId, finishing: i.report.state === 'finishing' || !!i.report.finishing }, async (p) => void (await change(db, i.id, (x) => ({ ...x, report: { ...x.report, openId: p.openId, finishing: p.finishing, state: p.finishing ? 'finishing' : 'pending' } }))));
    await change(db, i.id, (x) => ({ ...x, report: { ...x.report, state: 'submitted', id: number, by: 'api', test, error: '', submittedAt: deps.now() }, evidence: { ...x.evidence, until: deps.now() + YEAR } }), `Reported to NCMEC${test ? '’s TEST system (not a real report)' : ''}: ${number}`);
  } catch (e) {
    await failed(e instanceof Error ? e.message : String(e), !(e instanceof TipFailed) || e.again);
  }
}

// ------------------------------------------------------------------------------------------ telling the admins

/** What there is to tell: a new message is sent whenever this changes. */
const toTell = (i: Incident): string => [statusOf(i), i.classification, i.evidence.state, i.account.state, i.report.state, i.report.id, i.reports].join('|');
const urgent = (i: Incident): boolean => i.report.state === 'failed' || i.evidence.state === 'failed' || i.account.state === 'failed';

const CLASSES: Record<Incident['classification'], string> = { known_match: 'Known material (recognised by its fingerprint)', suspected: 'Suspected (general AI check), not confirmed', allegation: 'A user’s allegation, not confirmed' };
const SOURCES: Record<Incident['source'], string> = { hash: 'Fingerprint matching on upload', ai: 'General AI check', user_report: 'User report' };

/** Only facts about the incident: never a picture, or a way to one. */
export function message(i: Incident): { subject: string; text: string } {
  const errors = [i.report.error, i.evidence.error, i.account.error].filter(Boolean);
  return {
    subject: `${urgent(i) ? 'URGENT: ' : ''}Web Whimsy child safety incident ${i.id.slice(0, 8)}`,
    text: [
      `Incident: ${i.id}`, `Status: ${statusOf(i)}`, `Found by: ${SOURCES[i.source]}`, `Classification: ${CLASSES[i.classification]}`, `Account: ${i.uid}`, `Theme: ${i.themeId ?? 'none'}`, `When: ${new Date(i.createdAt).toISOString()}`,
      `Evidence: ${i.evidence.state}${i.evidence.until ? `, kept until at least ${new Date(i.evidence.until).toISOString().slice(0, 10)}` : ''}`, `Account status: ${i.account.state}`,
      `NCMEC report: ${i.report.state}${i.report.id ? `, number ${i.report.id}` : ''}${i.report.test ? ' (TEST SYSTEM: NOT A REAL REPORT)' : ''}`,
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

/** As set up (safety.config.json and secrets). */
export function ncmecFrom(env: NodeJS.ProcessEnv): Deps['ncmec'] {
  const where = env.SAFETY_NCMEC;
  if ((where !== 'test' && where !== 'live') || !env.NCMEC_USER || !env.NCMEC_PASSWORD) return null;
  return { base: BASES[where], user: env.NCMEC_USER, password: env.NCMEC_PASSWORD, test: where === 'test' };
}
