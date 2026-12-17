import { createHash } from 'node:crypto';
import { newId, type Db, type Reads, type Tx } from '../db';
import { requireModerator, requireUser } from '../repo/accounts';
import { touchGallery } from '../repo/gallery';
import { holdsOn } from '../repo/holds';
import { putTheme, unpublishByModerator } from '../repo/themes';
import type { EvidenceFile, Incident, Theme } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { isCsam, onlyTest, type Detection } from './detect';
import { hasOwnBucket, lockAway } from './evidence';

/**
 * Child safety incidents: what happens when known child sexual abuse material is recognised, when something seems to be,
 * and when someone says something is (docs/child-safety.md). The three are never mixed up: see Incident.classification.
 * Access is cut off here and at once; everything that may have to be tried again is the worker's (worker.ts). Whoever
 * runs the site only ever sees what was written down, never the material.
 */
const HOUR = 3_600_000;
export const YEAR = 365 * 24 * HOUR;

export const hashOf = (kind: 'sha256' | 'md5', data: Buffer): string => createHash(kind).update(data).digest('hex');

export type Status = 'USER_REPORTED' | 'ACCESS_RESTRICTED' | 'CSAM_SUSPECTED' | 'KNOWN_CSAM_MATCH' | 'KNOWN_HARMFUL_MATCH' | 'PROVIDER_TEST' | 'REPORTING_ASSESSMENT_REQUIRED' | 'REPORT_PENDING' | 'REPORT_SUBMITTED' | 'REPORT_FAILED' | 'EVIDENCE_RETENTION_ACTIVE' | 'LEGAL_HOLD' | 'CLOSED';

/** Recognised by a known-material provider (not the provider's test media): never given back, never published. */
export const recognised = (i: Pick<Incident, 'classification'>): boolean => i.classification === 'known_match' || i.classification === 'known_harmful';

/**
 * Known harmful material that every provider recognised only as a near match (an edited or similar picture), never an
 * exact one. Only then can an admin let the account share again, with a written reason: an exact match stays for good.
 * (A match whose kind is not known counts as exact.)
 */
export function nearOnly(i: Pick<Incident, 'classification' | 'scan'>): boolean {
  const matches = i.scan.results.filter((r) => r.result === 'match' && !r.test);
  return i.classification === 'known_harmful' && matches.length > 0 && matches.every((r) => r.matchType === 'near');
}

/** Known harmful material whose report waits for an admin's review: they send it, or record why it is not reportable. */
export const harmfulToReview = (i: Pick<Incident, 'classification' | 'report'>): boolean => i.classification === 'known_harmful' && i.report.state === 'pending' && !i.report.approvedBy;

/**
 * What an incident is, from what the providers said: their test media is a drill; Shield's "csam" (or a provider that only
 * knows CSAM) is known CSAM; Shield's "harmful-abusive-material" is known harmful material: reported by default, but only
 * once an admin has reviewed it (never automatically), and its account's sharing is paused, never suspended.
 */
export function classify(found: Detection[]): 'known_match' | 'known_harmful' | 'provider_test' {
  return onlyTest(found) ? 'provider_test' : isCsam(found) ? 'known_match' : 'known_harmful';
}

/** One word for where it is; the parts each keep their own state. */
export function statusOf(i: Incident): Status {
  if (i.classification === 'provider_test') return i.open ? 'PROVIDER_TEST' : 'CLOSED';
  if (i.report.state === 'failed') return 'REPORT_FAILED';
  if (harmfulToReview(i)) return 'KNOWN_HARMFUL_MATCH';
  if (i.report.state === 'pending' || i.report.state === 'finishing') return 'REPORT_PENDING';
  if (i.evidence.legalHold) return 'LEGAL_HOLD';
  if (i.report.state === 'submitted') return !i.open ? 'CLOSED' : i.evidence.state === 'quarantined' ? 'EVIDENCE_RETENTION_ACTIVE' : 'REPORT_SUBMITTED';
  if (!i.open) return 'CLOSED';
  if (i.classification === 'known_match') return 'KNOWN_CSAM_MATCH';
  if (i.classification === 'known_harmful') return 'KNOWN_HARMFUL_MATCH';
  if (i.classification === 'suspected') return 'REPORTING_ASSESSMENT_REQUIRED';
  return i.access === 'restricted' ? 'ACCESS_RESTRICTED' : 'USER_REPORTED';
}

export function logIncident(t: Tx, incidentId: string, who: string, what: string): void {
  t.set('incidentLog', { id: newId(), incidentId, who, what: what.slice(0, 500), at: Date.now() });
}

/**
 * A new incident. Only what a provider recognised is locked away in the evidence bucket from the start; anything else is
 * locked away only if an admin decides to report it (decide 'report'). Known CSAM and known harmful material are to be
 * reported (harmful material once an admin has reviewed it: harmfulToReview); everything else waits for an admin's
 * assessment; the provider's test media is never reported.
 */
export function fresh(over: Pick<Incident, 'id' | 'source' | 'classification' | 'uid' | 'themeId' | 'versionId' | 'access'> & { submissionId?: string | null }, now: number): Incident {
  const c = over.classification;
  return {
    submissionId: null,
    ...over,
    createdAt: now,
    open: true,
    busy: true,
    lease: 0,
    reports: 0,
    account: { state: 'active', error: '' },
    evidence: { state: recognised(over) ? 'pending' : 'none', files: [], place: '', until: null, legalHold: false, error: '' },
    scan: { state: 'pending', results: [] },
    report: { state: recognised(over) ? 'pending' : c === 'provider_test' ? 'not_required' : 'assessment', id: '', openId: '', by: '', test: false, attempts: 0, nextTry: 0, error: '', submittedAt: null, tries: [] },
    told: '',
    toldAt: 0,
  };
}

/** Stops an account at once: it can do nothing more, and nothing of theirs is shown. (The worker also ends their sign-ins.) */
export async function stopAccount(t: Tx, uid: string): Promise<void> {
  const a = (await t.get('accounts', uid)) ?? { id: uid };
  t.set('accounts', { ...a, frozen: true });
  touchGallery(t);
}
export async function pauseSharing(t: Tx, uid: string, incidentId: string | null): Promise<void> {
  const p = await t.get('people', uid);
  if (p) t.set('people', { ...p, sharingPaused: incidentId });
}

/** The account as it is now, for the record (it may be gone by the time anyone asks). */
export async function accountRecord(db: Reads, uid: string): Promise<Record<string, unknown>> {
  const p = await db.get('people', uid);
  return { uid, email: p?.email ?? '', username: p?.username ?? '', displayName: p?.displayName ?? '', joinedAt: p?.createdAt ?? null };
}

/** Locks material and its record away, and writes down whether that worked. */
export async function secure(db: Db, incidentId: string, items: { name: string; data: Buffer }[], files: EvidenceFile[]): Promise<boolean> {
  let error = '';
  for (let i = 0; i < 3; i++) {
    try {
      for (const x of items) await lockAway(incidentId, x.name, x.data);
      error = '';
      break;
    } catch (e) {
      error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    }
  }
  await db.tx(async (t) => {
    const i = await t.get('incidents', incidentId);
    if (!i || i.evidence.state === 'quarantined') return;
    t.set('incidents', { ...i, busy: true, evidence: { ...i.evidence, state: error ? 'failed' : 'quarantined', files, place: hasOwnBucket() ? 'dedicated' : 'fallback', error } });
    logIncident(t, incidentId, 'system', error ? `Evidence could not be locked away: ${error}` : `Evidence locked away (${files.length} files)`);
  });
  return !error;
}

export interface Upload {
  uid: string;
  kind: string;
  /** Exactly as it was sent. */
  original: Buffer;
  ip: string;
}

/**
 * A picture being uploaded is known material (`hash`), or the general AI check thinks it may be (`ai`). Nobody has seen
 * it and it is not kept for use; it is locked away as it was sent. The same one again is the same incident.
 */
export async function uploadIncident(db: Db, u: Upload, source: 'hash' | 'ai', results: Detection[], now = Date.now()): Promise<string> {
  const sha256 = hashOf('sha256', u.original);
  const id = hashOf('sha256', Buffer.from(`${source}|${u.uid}|${sha256}`)).slice(0, 32);
  const classification = source === 'hash' ? classify(results) : 'suspected';
  const what = { known_match: 'Known CSAM recognised in an upload', known_harmful: 'Known harmful or abusive material recognised in an upload', provider_test: 'The provider’s TEST media recognised in an upload (a drill: nothing is reported)', suspected: 'The general AI check thought an upload may involve a child', allegation: '' }[classification];
  let made = false;
  await db.tx(async (t) => {
    if (await t.get('incidents', id)) return;
    made = true;
    const i = fresh({ id, source, classification, uid: u.uid, themeId: null, versionId: null, access: 'never_public' }, now);
    i.scan = { state: 'done', results };
    i.account.state = classification === 'known_match' ? 'suspending' : classification === 'provider_test' ? 'active' : 'sharing_paused';
    t.set('incidents', i);
    logIncident(t, id, 'system', `${what} (${results.map((r) => `${r.provider}: ${r.classification ?? r.result}`).join(', ') || 'no hash provider'}), sha256 ${sha256}: ${{ suspending: 'account suspended', active: 'nothing else done', sharing_paused: 'sharing paused' }[i.account.state as 'suspending' | 'active' | 'sharing_paused']}`);
    if (i.account.state === 'suspending') await stopAccount(t, u.uid);
    else if (i.account.state === 'sharing_paused') await pauseSharing(t, u.uid, id);
  });
  // only what a provider recognised is locked away (never what only an AI check thought, nor test media)
  if (made && recognised({ classification })) {
    const files: EvidenceFile[] = [{ name: `file-0-${sha256.slice(0, 16)}`, sha256, md5: hashOf('md5', u.original), bytes: u.original.length, what: u.kind, uploadedAt: now, public: false }];
    const record = { incidentId: id, recordedAt: now, account: await accountRecord(db, u.uid), upload: { ip: u.ip, at: now, kind: u.kind }, detections: results };
    await secure(db, id, [{ name: files[0].name, data: u.original }, { name: 'record.json', data: Buffer.from(JSON.stringify(record)) }], files);
  }
  return id;
}

/** Words someone tried to share that the general AI check thinks involve a child. (Kept in the restricted log, not as evidence.) */
export async function wordsIncident(db: Db, uid: string, themeId: string, text: string, now = Date.now()): Promise<string> {
  const id = hashOf('sha256', Buffer.from(`words|${uid}|${themeId}|${text}`)).slice(0, 32);
  await db.tx(async (t) => {
    if (await t.get('incidents', id)) return;
    const i = fresh({ id, source: 'ai', classification: 'suspected', uid, themeId, versionId: null, access: 'never_public' }, now);
    i.scan.state = 'done';
    i.account.state = 'sharing_paused';
    t.set('incidents', i);
    logIncident(t, id, 'system', `The general AI check thought a theme may involve a child: sharing paused. The words: ${text.slice(0, 400)}`);
    await pauseSharing(t, uid, id);
  });
  return id;
}

/** Every uploaded picture a theme shows or brings along. */
export async function picturesOf(t: Reads, theme: Theme): Promise<string[]> {
  const ids = [...theme.previewIds];
  for (const hash of theme.pictures) {
    const p = await t.get('pictures', hash);
    if (p) ids.push(p.mediaId);
  }
  return [...new Set(ids)];
}

/** Cuts off all access to a theme's pictures, for everyone, its maker and moderators too; or gives back what this incident cut off. */
async function holdPictures(t: Tx, theme: Theme, incidentId: string, hold: boolean): Promise<void> {
  for (const id of await picturesOf(t, theme)) {
    const m = await t.get('media', id);
    if (m && (hold ? !m.heldBy : m.heldBy === incidentId)) t.set('media', { ...m, heldBy: hold ? incidentId : null });
  }
}

/** Someone says a theme shows a child being sexually abused. It is out of sight at once. */
export async function reportChildSafety(db: Db, reporterId: string, themeId: string, explanationInput: unknown, assetInput: unknown, now = Date.now()): Promise<{ incidentId: string; hidden: boolean }> {
  const explanation = cleanText(explanationInput, 1000);
  if (explanation.length < 10) throw new AppError(400, 'Please say in a few words what you saw.', 'explanation');
  await requireUser(db, reporterId);
  return db.tx(async (t) => {
    const theme = await t.get('themes', themeId);
    // (one that is hidden already, by this or by an ordinary report, can still be reported: it is held from then on)
    if (!theme || (theme.status !== 'published' && !theme.heldBy && theme.hiddenAt === null)) throw notFound('That theme');
    const { id, hidden } = await holdForChildSafety(t, theme, reporterId, now);
    const asset = theme.previews.some((p) => p.mediaId === assetInput) ? String(assetInput) : null;
    t.set('reports', { id: newId(), themeId, reporterId, reason: 'child-safety', detail: explanation, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null, resolutionNote: null, incidentId: id, asset });
    return { incidentId: id, hidden };
  });
}

/**
 * The incident for a theme someone says shows a child (one per version: the same version reported again is the same
 * incident), and its pictures held from everyone at once, admins too. A version that was looked into and given back is
 * not taken away again, but someone is told. (Searches before it writes, as a transaction must.)
 */
async function holdForChildSafety(t: Tx, theme: Theme, by: string, now: number, how = 'Reported by a user'): Promise<{ id: string; hidden: boolean }> {
  const id = hashOf('sha256', Buffer.from(`theme|${theme.id}|${theme.currentVersionId}`)).slice(0, 32);
  const had = await t.get('incidents', id);
  const cleared = had?.access === 'restored';
  if (!cleared && !theme.heldBy) {
    await holdPictures(t, theme, id, true);
    putTheme(t, { ...theme, status: 'unpublished', unpublishedBy: 'moderation', hiddenAt: theme.hiddenAt ?? now, heldBy: id, updatedAt: now });
    touchGallery(t);
  }
  const i = had ?? fresh({ id, source: 'user_report', classification: 'allegation', uid: theme.ownerId, themeId: theme.id, versionId: theme.currentVersionId, access: 'restricted' }, now);
  // (a closed one is open again: a new report waits for an admin, on the dashboard too, even when nothing is hidden again)
  t.set('incidents', { ...i, open: true, busy: true, reports: i.reports + 1 });
  logIncident(t, id, by, cleared ? `${how} (this version was cleared before: not hidden again)` : `${how}: theme hidden, its pictures held`);
  return { id, hidden: !cleared };
}

/**
 * An admin looking at an ordinary report (say, of sexual content) finds that it involves a child: it becomes a child
 * safety incident. The theme and its pictures are held from everyone, the report leaves the ordinary queue, and the
 * incident page takes it from there (reporting to NCMEC only on an admin's say).
 */
export async function escalateReport(db: Db, adminId: string, reportId: string, noteInput: unknown, now = Date.now()): Promise<{ incidentId: string }> {
  const admin = await requireModerator(db, adminId);
  const note = cleanText(noteInput, 500);
  return db.tx(async (t) => {
    const r = await t.get('reports', reportId);
    if (!r) throw notFound('That report');
    if (r.status !== 'open' || r.incidentId || r.claim) throw new AppError(409, 'Only an open, ordinary report can be moved to child safety.');
    const theme = await t.get('themes', r.themeId);
    if (!theme) throw notFound('That theme');
    // every other open ordinary report on it goes with it (the incident holds the theme from now on)
    const others = (await t.find('reports', ['themeId', '==', theme.id])).filter((x) => x.status === 'open' && !x.incidentId && !x.claim && x.id !== r.id);
    const { id } = await holdForChildSafety(t, theme, admin.email, now, `Moved from an ordinary report (${r.reason}) by an admin${note ? `: ${note}` : ''}`);
    for (const x of [r, ...others]) t.set('reports', { ...x, status: 'actioned', incidentId: id, resolvedBy: adminId, resolvedAt: now, resolutionNote: 'Moved to child safety' });
    t.set('modLog', { id: newId(), actorId: adminId, action: 'moved to child safety', themeId: theme.id, note: '', createdAt: now });
    return { incidentId: id };
  });
}

/** Known material was recognised in something that had only been alleged or suspected. */
export function escalate(i: Incident, results: Detection[]): Incident {
  const c = classify(results);
  if (c === 'provider_test') return { ...i, scan: { state: 'done', results: [...i.scan.results, ...results] } };
  // known CSAM: the account is suspended; known harmful material: only its sharing is paused (an account already
  // suspended stays so). Both are to be reported (harmful material once an admin has reviewed it).
  const account: Incident['account'] = c === 'known_match' ? { state: 'suspending', error: '' } : ['suspending', 'suspended', 'failed'].includes(i.account.state) ? i.account : { state: 'sharing_paused', error: '' };
  return { ...i, classification: c, evidence: i.evidence.state === 'none' ? { ...i.evidence, state: 'pending' } : i.evidence, scan: { state: 'done', results: [...i.scan.results, ...results] }, account, report: i.report.state === 'assessment' || i.report.state === 'not_required' ? { ...i.report, state: 'pending' } : i.report, access: i.access === 'never_public' ? i.access : 'removed', open: true, busy: true };
}

/** Takes a theme down for good. */
export async function takeDown(t: Tx, themeId: string | null, incidentId: string, now: number): Promise<void> {
  const theme = themeId ? await t.get('themes', themeId) : null;
  if (!theme) return;
  await holdPictures(t, theme, incidentId, true);
  unpublishByModerator(t, { ...theme, heldBy: incidentId }, now);
}

// ------------------------------------------------------------------------------------------ what an admin decides

export type Decision = 'report' | 'not_reportable' | 'remove' | 'restore' | 'retry' | 'hold' | 'release' | 'suspend' | 'unsuspend' | 'filed' | 'refer' | 'close' | 'destroy';

/** Why evidence may not be destroyed yet, or ''. */
export function whyKeep(i: Incident, now: number): string {
  if (i.evidence.legalHold) return 'There is a legal hold on it.';
  if (i.report.state === 'submitted') return i.evidence.until !== null && now >= i.evidence.until ? '' : 'The law requires keeping it for a year after reporting.';
  // (an allegation that nothing came of)
  return !i.open && i.access === 'restored' ? '' : 'It is kept while this is open, and for anything that was not cleared.';
}

export async function decide(db: Db, adminId: string, incidentId: string, what: Decision, textInput: unknown, now = Date.now()): Promise<void> {
  const admin = await requireModerator(db, adminId);
  const text = cleanText(textInput, 500);
  await db.tx(async (t) => {
    const was = await t.get('incidents', incidentId);
    if (!was) throw notFound('That incident');
    const theme = was.themeId ? await t.get('themes', was.themeId) : null;
    const found = was.themeId ? (await t.find('reports', ['themeId', '==', was.themeId])).filter((r) => r.incidentId === incidentId && r.status === 'open') : [];
    // what else holds the theme (a copyright case, another report): lifting this hold never lifts those (repo/holds.ts)
    const others = theme && what === 'restore' ? await holdsOn(t, theme, { incident: incidentId, reportIds: found.map((r) => r.id) }) : [];
    const i: Incident = { ...was, busy: true, report: { ...was.report }, evidence: { ...was.evidence }, account: { ...was.account } };
    const known = recognised(i);
    const reporting = ['pending', 'finishing', 'submitted', 'failed'].includes(i.report.state);
    const settle = (status: 'actioned' | 'dismissed') => found.forEach((r) => t.set('reports', { ...r, status, resolvedBy: adminId, resolvedAt: now, resolutionNote: text }));
    switch (what) {
      case 'report':
        if (i.classification === 'provider_test') throw new AppError(409, 'This is the provider’s test media: it is never reported.');
        // (known CSAM waiting for an admin to send it, where production reporting is not automatic, may be sent)
        if (reporting && !(i.report.state === 'pending' && !i.report.approvedBy)) throw new AppError(409, 'It is already being reported.');
        if (!text) throw new AppError(400, 'Say why you think it may be real.');
        Object.assign(i, { open: true, access: i.access === 'never_public' ? 'never_public' : 'removed' });
        i.report = { ...i.report, state: 'pending', nextTry: 0, approvedBy: admin.email };
        if (i.evidence.state === 'none') i.evidence = { ...i.evidence, state: 'pending' };
        await takeDown(t, was.themeId, incidentId, now);
        if (i.classification === 'known_harmful') {
          // reported, but the account is not suspended for it: its sharing stays paused (an admin can still suspend it)
          if (i.account.state === 'active') i.account = { state: 'sharing_paused', error: '' };
          if (i.account.state === 'sharing_paused') await pauseSharing(t, was.uid, incidentId);
        } else {
          i.account = { state: 'suspending', error: '' };
          await stopAccount(t, was.uid);
        }
        settle('actioned');
        break;
      case 'not_reportable':
        // known harmful material is reported by default: an admin who reviewed it and finds it not reportable says why
        if (!harmfulToReview(i)) throw new AppError(409, 'Only known harmful material waiting for review can be marked not reportable.');
        if (text.length < 20) throw new AppError(400, 'Write why it is not reportable (at least a sentence). It stays on the record.');
        i.report = { ...i.report, state: 'not_required', nextTry: 0, error: '' };
        break;
      case 'remove':
        if (!theme) throw notFound('That theme');
        i.access = 'removed';
        await takeDown(t, was.themeId, incidentId, now);
        settle('actioned');
        break;
      case 'restore':
        if (known || reporting) throw new AppError(409, 'Something that was recognised or reported cannot be given back.');
        i.open = false;
        i.report.state = 'not_required';
        if (i.account.state === 'sharing_paused') {
          i.account.state = 'active';
          await pauseSharing(t, was.uid, null);
        }
        if (theme?.heldBy === incidentId) {
          await holdPictures(t, theme, incidentId, false);
          if (others.length) putTheme(t, { ...theme, heldBy: null });
          else {
            putTheme(t, { ...theme, status: 'published', unpublishedBy: null, hiddenAt: null, heldBy: null, clearedVersionId: theme.currentVersionId });
            touchGallery(t);
          }
        }
        i.access = 'restored';
        settle('dismissed');
        break;
      case 'retry':
        Object.assign(i, { lease: 0 });
        i.report = { ...i.report, state: i.report.state === 'failed' ? (i.report.openId && i.report.finishing ? 'finishing' : 'pending') : i.report.state, nextTry: 0, error: '' };
        if (i.account.state === 'failed') i.account = { state: 'suspending', error: '' };
        if (i.evidence.state === 'failed' && was.themeId) i.evidence = { ...i.evidence, state: 'pending' };
        break;
      case 'hold':
      case 'release':
        i.evidence.legalHold = what === 'hold';
        break;
      case 'suspend':
        i.account = { state: 'suspending', error: '' };
        await stopAccount(t, was.uid);
        break;
      case 'unsuspend': {
        // recognised material keeps the account restricted for good, except known harmful material that was only ever a
        // near match: an admin who finds the match was a mistake may let it share again, saying why
        if (known && !nearOnly(i)) throw new AppError(409, 'An account with recognised material cannot be let back in here.');
        if (known && text.length < 20) throw new AppError(400, 'Write why the near match was a mistake (at least a sentence). It stays on the record.');
        const a = await t.get('accounts', was.uid);
        if (a) t.set('accounts', { ...a, frozen: false });
        await pauseSharing(t, was.uid, null);
        i.account = { state: 'restoring', error: '' };
        touchGallery(t);
        break;
      }
      case 'filed':
        // the fallback: someone filed it on NCMEC's website themselves
        if (!/^\d{4,20}$/.test(text)) throw new AppError(400, 'Enter the report number NCMEC gave you.');
        if (i.report.state === 'submitted' && !i.report.test) throw new AppError(409, 'It has been reported already.');
        i.report = { ...i.report, state: 'submitted', id: text, by: 'hand', test: false, error: '', submittedAt: now };
        i.evidence.until = now + YEAR;
        settle('actioned');
        break;
      case 'refer':
        if (!text) throw new AppError(400, 'Say who it was referred to.');
        break;
      case 'destroy': {
        const why = i.evidence.state === 'quarantined' ? whyKeep(i, now) : 'There is nothing to destroy.';
        if (why) throw new AppError(409, why);
        i.evidence.state = 'destroying'; // (the worker's: the website cannot touch it)
        break;
      }
      case 'close':
        if (i.access === 'restricted' || ['pending', 'finishing', 'failed'].includes(i.report.state)) throw new AppError(409, 'Decide about the theme and the report first.');
        if (i.classification === 'known_match' && i.report.state !== 'submitted') throw new AppError(409, 'Known CSAM has to be reported (or recorded as filed by hand) before this can be closed.');
        i.open = false;
        if (i.report.state === 'assessment') i.report.state = 'not_required';
        break;
    }
    t.set('incidents', i);
    logIncident(t, incidentId, admin.email, `${what}${text ? `: ${text}` : ''}`);
  });
}

export async function listIncidents(db: Reads, adminId: string): Promise<Incident[]> {
  await requireModerator(db, adminId);
  return db.find('incidents', null, { newest: 'createdAt', limit: 200 });
}
export async function incidentDetail(db: Reads, adminId: string, id: string) {
  await requireModerator(db, adminId);
  const incident = await db.get('incidents', id);
  if (!incident) return null;
  const log = (await db.find('incidentLog', ['incidentId', '==', id], { limit: 500 })).sort((a, b) => b.at - a.at);
  const reports = incident.themeId ? (await db.find('reports', ['themeId', '==', incident.themeId])).filter((r) => r.incidentId === id) : [];
  const theme = incident.themeId ? await db.get('themes', incident.themeId) : null;
  const person = await db.get('people', incident.uid);
  return { incident, log, reports, themeTitle: theme?.title ?? null, username: person?.username ?? null };
}
