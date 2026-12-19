import { newId, type Db, type Reads } from '../db';
import type { GoneTheme } from '../tables';
import { AppError, cleanText, notFound } from '../validation';
import { requireModerator, requireUser } from './accounts';
import { log } from './moderation';

/**
 * Themes that were public and are gone (deleted by their maker, or with their maker's account). Of each a small record
 * stays: which theme it was, the fingerprints of its pictures, when, and a one-way mark of its maker's address. No
 * picture, no stylesheet, no name, no address. It is there so that someone who still has the theme installed and finds
 * something wrong in it can tell us, and we can then stop those exact pictures from ever being uploaded again and see
 * whether its maker has an account now.
 */

/** A removed theme by its id, its old link, or the last part of that link. */
export async function findGone(db: Reads, ref: unknown): Promise<GoneTheme | null> {
  const text = String(ref ?? '').trim().slice(0, 300);
  if (!text) return null;
  const last = decodeURIComponent(text.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() ?? '');
  for (const id of new Set([text, last])) {
    const byId = /^[0-9a-f-]{36}$/.test(id) ? await db.get('goneThemes', id) : null;
    if (byId) return byId;
  }
  return (await db.find('goneThemes', ['slug', '==', last], { limit: 1 }))[0] ?? null;
}

const REASON = 'child-safety';
const PAUSE = (themeId: string): string => `gone:${themeId}`;

/** Someone who has a removed theme tells us what they found in it. The same person's word about the same theme is one report. */
export async function reportGone(db: Db, reporterId: string | null, ref: unknown, explanationInput: unknown, now = Date.now()): Promise<{ id: string; duplicate: boolean }> {
  const explanation = cleanText(explanationInput, 1000);
  if (explanation.length < 10) throw new AppError(400, 'Please say in a few words what you saw.', 'explanation');
  await requireUser(db, reporterId);
  const gone = await findGone(db, ref);
  if (!gone) throw notFound('That theme');
  return db.tx(async (t) => {
    const open = (await t.find('reports', ['themeId', '==', gone.id])).filter((r) => r.gone && r.status === 'open' && r.reporterId === reporterId);
    if (open.length) return { id: open[0].id, duplicate: true };
    const id = newId();
    t.set('reports', { id, themeId: gone.id, reporterId, reason: REASON, detail: explanation, status: 'open', createdAt: now, resolvedBy: null, resolvedAt: null, resolutionNote: null, gone: true });
    return { id, duplicate: false };
  });
}

/** The accounts of a removed theme's maker that exist now: the one that made it, and any other of the same address. */
async function makersNow(db: Reads, gone: GoneTheme): Promise<string[]> {
  const uids = new Set<string>();
  if (gone.uid && (await db.get('people', gone.uid))) uids.add(gone.uid);
  for (const mark of gone.marks) {
    const held = (await db.get('claims', mark))?.uid;
    if (held && (await db.get('people', held))) uids.add(held);
    for (const a of await db.find('accounts', ['claimKey', '==', mark], { limit: 20 })) if (await db.get('people', a.id)) uids.add(a.id);
  }
  return [...uids];
}

export interface GoneReportView {
  themeId: string;
  slug: string;
  hostname: string;
  publishedAt: number | null;
  deletedAt: number;
  pictures: number;
  blocked: boolean;
  /** Accounts of its maker that exist now. */
  makers: { uid: string; username: string; paused: boolean }[];
  reports: { id: string; detail: string; reporter: string | null; createdAt: number }[];
}

/** For the moderators: removed themes someone reported, newest first. */
export async function listGoneReports(db: Reads, moderatorId: string | null): Promise<GoneReportView[]> {
  await requireModerator(db, moderatorId);
  const open = (await db.find('reports', ['gone', '==', true], { limit: 1000 })).filter((r) => r.status === 'open');
  // (one that is blocked stays in sight, reports or none, so that the block can be lifted)
  const blocked = await db.find('goneThemes', ['blockedAt', '>', 0], { limit: 500 });
  const out: GoneReportView[] = [];
  for (const themeId of new Set([...open.map((r) => r.themeId), ...blocked.map((g) => g.id)])) {
    const gone = await db.get('goneThemes', themeId);
    if (!gone) continue;
    const mine = open.filter((r) => r.themeId === themeId).sort((a, b) => b.createdAt - a.createdAt);
    const makers = await Promise.all((await makersNow(db, gone)).map(async (uid) => {
      const p = await db.get('people', uid);
      return { uid, username: p?.username ?? '', paused: !!p?.sharingPaused };
    }));
    const reports = await Promise.all(mine.map(async (r) => ({ id: r.id, detail: r.detail, reporter: (await db.get('people', r.reporterId ?? ''))?.username ?? null, createdAt: r.createdAt })));
    out.push({ themeId, slug: gone.slug, hostname: gone.hostname, publishedAt: gone.publishedAt, deletedAt: gone.deletedAt, pictures: gone.pictures.length, blocked: !!gone.blockedAt, makers, reports });
  }
  return out.sort((a, b) => (b.reports[0]?.createdAt ?? 0) - (a.reports[0]?.createdAt ?? 0));
}

/**
 * A moderator's decision about a reported removed theme. Nobody here can look at it (nothing of it is kept), so this
 * goes by the report alone:
 *  - block: its exact pictures can never be uploaded again, and its maker's accounts that exist now may not share
 *    (and cannot be deleted) until a moderator lifts that; the reports are closed as acted on.
 *  - lift: both are taken back.
 *  - dismiss: the reports are closed, nothing else.
 */
export async function decideGone(db: Db, moderatorId: string, themeId: string, action: 'block' | 'lift' | 'dismiss', noteInput: unknown, now = Date.now()): Promise<void> {
  await requireModerator(db, moderatorId);
  const note = cleanText(noteInput, 500);
  const gone = await db.get('goneThemes', themeId);
  if (!gone) throw notFound('That theme');
  const makers = await makersNow(db, gone);
  const whyOf = (id: string): string => `Removed theme ${id} reported for child safety`;
  const why = whyOf(themeId);
  // other removed themes that are blocked now: a picture they have too stays refused, and a maker of theirs stays paused
  const others = (await db.find('goneThemes', ['blockedAt', '>', 0], { limit: 500 })).filter((g) => g.id !== themeId);
  const otherMakers = new Map<string, string>();
  if (action === 'lift') for (const g of others) for (const uid of await makersNow(db, g)) if (!otherMakers.has(uid)) otherMakers.set(uid, g.id);
  await db.tx(async (t) => {
    const reports = (await t.find('reports', ['themeId', '==', themeId])).filter((r) => r.gone && r.status === 'open');
    const people = await Promise.all(makers.map((uid) => t.get('people', uid)));
    const refused = await Promise.all(gone.pictures.map((hash) => t.get('refusedPictures', hash)));
    if (action === 'block' && !gone.blockedAt) {
      // (one refused already, for whatever reason, stays refused for that reason: only what this block adds is its own)
      const added = gone.pictures.filter((_, i) => !refused[i]);
      for (const hash of added) t.set('refusedPictures', { id: hash, reason: why, createdAt: now });
      for (const p of people) if (p && !p.sharingPaused) t.set('people', { ...p, sharingPaused: PAUSE(themeId) });
      t.set('goneThemes', { ...gone, blockedAt: now, blockedPictures: added });
    } else if (action === 'lift') {
      const stillTheirs = new Set(others.flatMap((g) => g.pictures));
      for (const hash of gone.blockedPictures ?? []) {
        // (another blocked theme has the same picture: it stays refused, as that theme's from now on)
        const other = others.find((g) => g.pictures.includes(hash));
        if (other && stillTheirs.has(hash)) {
          other.blockedPictures = [...new Set([...(other.blockedPictures ?? []), hash])];
          t.set('goneThemes', other);
          t.set('refusedPictures', { id: hash, reason: whyOf(other.id), createdAt: now });
        } else if (refused[gone.pictures.indexOf(hash)]?.reason === why) t.remove('refusedPictures', hash);
      }
      // (paused for this theme: no longer, unless another blocked theme of theirs keeps them paused)
      for (const p of people) if (p && p.sharingPaused === PAUSE(themeId)) t.set('people', { ...p, sharingPaused: otherMakers.has(p.id) ? PAUSE(otherMakers.get(p.id)!) : null });
      t.set('goneThemes', { ...gone, blockedAt: null, blockedPictures: [] });
    }
    if (action !== 'lift') for (const r of reports) t.set('reports', { ...r, status: action === 'block' ? 'actioned' : 'dismissed', resolvedBy: moderatorId, resolvedAt: now, resolutionNote: note || null });
    log(t, moderatorId, `removed theme: ${action}`, null, `${themeId}${note ? `: ${note}` : ''}`, now);
  });
}
