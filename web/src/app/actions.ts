'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { endSession, session } from '@/lib/auth';
import { adminAuth } from '@/lib/firebase-admin';
import { clientIp, clientKey, guard, str, type ActionState } from '@/lib/action-utils';
import { closeAccount } from '@/lib/close-account';
import { removeFiles } from '@/lib/files';
import { acceptPicture } from '@/lib/pictures';
import { requireFineWords } from '@/lib/share';
import { audit } from '@/lib/review/records';
import { requirePublishing, submitTheme, withdrawSubmission } from '@/lib/review/pipeline';
import { requireModerator, setAvatar, updateProfile } from '@/lib/repo/accounts';
import { createReport, moderatorUnpublish, reportCopyright, resolveReport } from '@/lib/repo/moderation';
import { decideGone, reportGone } from '@/lib/repo/gone';
import * as themes from '@/lib/repo/themes';
import { enforceRateLimit, POLICY } from '@/lib/ratelimit';
import * as copyright from '@/lib/repo/copyright';
import * as inbox from '@/lib/repo/inbox';
import { fromLocal } from '@/lib/business-days';
import { db, siteUrl } from '@/lib/server';
import { contact } from '@/lib/contact';
import { feedbackMail, readFeedback } from '@/lib/feedback';
import { sendMail } from '@/lib/mail';
import { cleanEmail, confirmEmailChange, requestEmailChange } from '@/lib/email-change';
import { sendAccountMail } from '@/lib/account-mail';
import { safeNext } from '@/lib/next-url';
import { decide, escalateReport, logIncident, reportChildSafety, type Decision } from '@/lib/safety/incidents';
import { startDrill } from '@/lib/safety/worker';
import { requireSharing } from '@/lib/safety/ready';
import { note } from '@/lib/stats';
import { requireUserOrThrow } from '@/lib/session';
import { AppError, SEXUAL_CONTENT, VIOLENT_CONTENT, validateReportDetail } from '@/lib/validation';
import { getPublicCollectionById } from '@/lib/repo/collections';

// ------------------------------------------------------------------------------------------ saving

/** Adds/removes a published theme from the signed-in user's personal collection. */
export async function toggleSaveAction(themeId: string, slug: string, save: boolean): Promise<void> {
  const user = await requireUserOrThrow();
  await enforceRateLimit(db(), `save:user:${user.id}`, POLICY.save.limit, POLICY.save.windowMs);
  if (save) await themes.saveTheme(db(), user.id, themeId);
  else await themes.unsaveTheme(db(), user.id, themeId);
  revalidatePath(`/themes/${slug}`);
  revalidatePath('/library');
}

/**
 * Liking a collection likes each of its themes (and unliking it unlikes them): a collection is liked when all its
 * themes are, so nothing more is stored, and its place in Explore follows its themes' likes.
 */
export async function toggleCollectionLikeAction(collectionId: string, slug: string, like: boolean): Promise<void> {
  const user = await requireUserOrThrow();
  await enforceRateLimit(db(), `save:user:${user.id}`, POLICY.save.limit, POLICY.save.windowMs);
  const c = await getPublicCollectionById(db(), collectionId);
  if (!c) return;
  for (const t of c.themes) {
    if (like) await themes.saveTheme(db(), user.id, t.id);
    else await themes.unsaveTheme(db(), user.id, t.id);
    revalidatePath(`/themes/${t.slug}`);
  }
  revalidatePath(`/collections/${slug}`);
  revalidatePath('/library');
  revalidatePath('/explore');
}

// ------------------------------------------------------------------------------------------ reporting

export async function reportThemeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    // (admins report without limits: repo/moderation.ts createReport says the same for what their reports hide)
    if (user.role !== 'moderator') {
      const bucket = `report:user:${user.id}`;
      await enforceRateLimit(db(), bucket, POLICY.report.limit, POLICY.report.windowMs);
      await enforceRateLimit(db(), `${bucket}:day`, POLICY.reportDay.limit, POLICY.reportDay.windowMs);
    }
    if (str(fd, 'reason') === 'child-safety') {
      const { hidden } = await reportChildSafety(db(), user.id, str(fd, 'themeId'), str(fd, 'explanation'), str(fd, 'asset'));
      await note(db(), 'reported');
      // (a version an admin already looked into and gave back stays up: the report still reaches them)
      return { ok: hidden ? 'Thank you. This theme is hidden, and we’ll look into it.' : 'Thank you. We’ll look into it.' };
    }
    if (str(fd, 'reason') === 'copyright-notice') {
      const { hidden } = await reportCopyright(db(), user.id, str(fd, 'themeId'), { work: str(fd, 'work'), name: str(fd, 'name'), email: str(fd, 'email'), contact: str(fd, 'contact'), signature: str(fd, 'signature'), goodFaith: str(fd, 'goodFaith') === 'on', perjury: str(fd, 'perjury') === 'on' });
      await note(db(), 'reported');
      return { ok: hidden ? 'Thank you. This theme is hidden while we look at your notice.' : 'Thank you. We’ll look at your notice.' };
    }
    // "how" is the follow-up answer some reasons ask for (such as how a theme is sexual or inappropriate)
    const detail = [str(fd, 'how').trim().slice(0, 80), validateReportDetail(str(fd, 'detail'))].filter(Boolean).join(': ');
    // sexual, and violent or hateful, content hide the theme at once (within the reporter's allowance: repo/moderation.ts createReport)
    const how = str(fd, 'reason') === 'inappropriate' ? str(fd, 'how') : '';
    const hide = how === SEXUAL_CONTENT ? 'sexual' : how === VIOLENT_CONTENT ? 'violent' : null;
    const r = await createReport(db(), user.id, str(fd, 'themeId'), str(fd, 'reason'), detail, Date.now(), { hide });
    if (!r.duplicate) await note(db(), 'reported');
    if (r.hidden) return { ok: 'Thanks. This theme is hidden until we have looked at it.' };
    return { ok: r.duplicate ? 'You already reported this theme. A moderator will take a look.' : 'Thanks. A moderator will review this report.' };
  });
}

// ------------------------------------------------------------------------------------------ account

export async function updateProfileAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    await requireFineWords('a profile (a name and a few words about a person)', [str(fd, 'username'), str(fd, 'displayName'), str(fd, 'bio')].join('\n'));
    await updateProfile(db(), user.id, { username: str(fd, 'username'), displayName: str(fd, 'displayName'), bio: str(fd, 'bio') });
    revalidatePath('/account');
    return { ok: 'Profile saved.' };
  });
}

export async function uploadAvatarAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    const file = fd.get('avatar');
    if (!(file instanceof File) || file.size === 0) throw new AppError(400, 'Choose an image first.');
    const { id } = await acceptPicture(db(), user.id, Buffer.from(await file.arrayBuffer()), 'avatar', undefined, { ip: await clientIp() });
    await setAvatar(db(), user.id, id);
    revalidatePath('/account');
    return { ok: 'Avatar updated.' };
  });
}

export async function removeAvatarAction(): Promise<void> {
  const user = await requireUserOrThrow();
  await setAvatar(db(), user.id, null);
  revalidatePath('/account');
}

export async function deleteAccountAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    if (str(fd, 'confirm').trim().toLowerCase() !== 'delete') throw new AppError(400, 'Type "delete" to confirm.', 'confirm');
    const who = await session();
    // The sign-in is switched off first: nothing (the extension, another tab) can reach the server as them while their
    // records go, which would make a fresh account record. Switched back on if closing stops partway.
    if (who) {
      await adminAuth().updateUser(who.uid, { disabled: true });
      await adminAuth().revokeRefreshTokens(who.uid).catch(() => undefined);
    }
    try {
      await closeAccount(db(), user.id, { cancelPlan: str(fd, 'cancelPlan') === 'on' });
    } catch (e) {
      if (who) await adminAuth().updateUser(who.uid, { disabled: false }).catch(() => undefined);
      throw e;
    }
    if (who) await adminAuth().deleteUser(who.uid).catch((e) => console.error('[close account] sign-in left behind', e instanceof Error ? e.message : e));
  });
  if (state?.error) return state;
  await endSession();
  redirect('/goodbye');
}

// ------------------------------------------------------------------------------------------ publishing

function themeFields(fd: FormData) {
  return {
    title: str(fd, 'title'),
    description: str(fd, 'description'),
    tags: str(fd, 'tags'),
    appearance: str(fd, 'appearance'),
    compatNotes: str(fd, 'compatNotes'),
  };
}

/** Reads the scope controls: "all" | "prefix" | "exact" plus one path per line. */
function scopeFields(fd: FormData) {
  const mode = str(fd, 'scopeMode');
  if (mode === 'all') return { mode: 'all' as const };
  const paths = str(fd, 'scopePaths').split(/\r?\n/).map((p) => p.trim()).filter(Boolean);
  return { mode: mode as 'prefix' | 'exact', paths };
}

export async function createDraftAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let newSlug: string | null = null;
  let nextStep = '';
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    await requireSharing(db(), await db().get('people', user.id));
    await enforceRateLimit(db(), `draft:user:${user.id}`, POLICY.draftSave.limit, POLICY.draftSave.windowMs);
    // (admins start as many as they need: the daily cap is against spam from ordinary accounts)
    if (user.role !== 'moderator') await enforceRateLimit(db(), `new-theme:user:${user.id}`, POLICY.newTheme.limit, POLICY.newTheme.windowMs, `You can start up to ${POLICY.newTheme.limit} new themes a day.`);
    const css = str(fd, 'css');
    const t = await themes.createDraft(
      db(),
      user.id,
      { ...themeFields(fd), hostname: str(fd, 'hostname') },
      { css, pathScope: scopeFields(fd), changeNotes: str(fd, 'changeNotes'), script: str(fd, 'script') },
    );
    newSlug = t.slug;
    nextStep = t.draft?.validationStatus === 'invalid' ? '' : '?step=2';
  });
  if (state?.error) return state;
  // saved: on to screenshots and review, unless the design has problems to fix first
  // (an import from the extension: its page then lets go of the copy kept for a reload, that one only)
  const from = str(fd, 'importedFrom');
  const imported = /^[A-Za-z0-9_-]{8,80}$/.test(from) ? `${nextStep ? '&' : '?'}imported=${from}` : '';
  redirect(`/themes/${newSlug}/edit${nextStep}${imported}`);
}

export async function saveThemeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    await enforceRateLimit(db(), `draft:user:${user.id}`, POLICY.draftSave.limit, POLICY.draftSave.windowMs);
    const id = str(fd, 'themeId');
    const was = await themes.getThemeForOwner(db(), user.id, id);
    const f = themeFields(fd);
    // a listing that is (or can be put back) in the gallery changes at once, so its words are read first; a draft's when it is published
    const words = [f.title, f.description, f.tags, f.compatNotes].map(String).join('\n');
    if (was.status !== 'draft' && words !== [was.title, was.description, was.tags.join(', '), was.compatNotes].join('\n')) await requireFineWords('the listing of a theme', words);
    await themes.updateMeta(db(), user.id, id, f);
    const t = await themes.saveDraftVersion(db(), user.id, id, { css: str(fd, 'css'), pathScope: scopeFields(fd), changeNotes: str(fd, 'changeNotes'), script: str(fd, 'script') });
    revalidatePath('/themes/[slug]/edit', 'page');
    const v = t.draft;
    if (v && v.validationStatus === 'invalid') return { error: `Saved, but the CSS has ${v.validationReport.errors.length} problem(s) to fix before publishing.` };
    return { ok: 'Saved.' };
  });
}

export async function uploadPreviewAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    const themeId = str(fd, 'themeId');
    const role = str(fd, 'role');
    const file = fd.get('image');
    if (!(file instanceof File) || file.size === 0) throw new AppError(400, 'Choose an image first.');
    // Ownership is checked BEFORE spending effort on the image.
    await themes.getThemeForOwner(db(), user.id, themeId);
    await requireFineWords('a few words about a picture', str(fd, 'alt'));
    // (checked by the automatic checks now; the maker confirms nothing private is in it when submitting: publishAction)
    const { id } = await acceptPicture(db(), user.id, Buffer.from(await file.arrayBuffer()), 'preview', undefined, { ip: await clientIp() });
    await themes.addPreview(db(), user.id, themeId, id, role as 'before' | 'after' | 'extra', str(fd, 'alt'));
    revalidatePath('/themes/[slug]/edit', 'page');
    // (no automatic check can tell what is private, so every screenshot gets the reminder)
    return { ok: 'Screenshot added.' };
  });
}

export async function removePreviewAction(themeId: string, previewId: string): Promise<void> {
  const user = await requireUserOrThrow();
  await themes.removePreview(db(), user.id, themeId, previewId);
  revalidatePath('/themes/[slug]/edit', 'page');
}

/** "Submit for review": nothing is published here (lib/review). The worker runs the checks, within a minute. */
export async function publishAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let slug = '';
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    // what everyone will see: no automatic check can tell what is private, so the maker says they looked
    if (str(fd, 'private') !== 'on') throw new AppError(400, 'Confirm there is no personal information in the screenshots or the theme.');
    if (str(fd, 'terms') !== 'on') throw new AppError(400, 'Accept the terms and Community Guidelines to submit.');
    if (user.role !== 'moderator') await enforceRateLimit(db(), `publish:user:${user.id}`, POLICY.publish.limit, POLICY.publish.windowMs);
    slug = (await themes.getThemeForOwner(db(), user.id, str(fd, 'themeId'))).slug;
    await submitTheme(db(), user.id, str(fd, 'themeId'), { permissionConfirmed: str(fd, 'permission') === 'on', acceptTerms: str(fd, 'terms') === 'on' });
    // (the checks are run by the worker, within a minute: not here, where the CPU is slowed once the page is answered)
    revalidatePath('/themes/[slug]/edit', 'page');
    revalidatePath('/library');
  });
  if (state?.error) return state;
  // step 3: the confirmation
  redirect(`/themes/${slug}/edit?step=3`);
}

/** The maker takes back a submission that is still waiting for review. */
export async function withdrawAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  await withdrawSubmission(db(), user.id, str(fd, 'submissionId'));
  revalidatePath('/themes/[slug]/edit', 'page');
  revalidatePath('/library');
}

/** One notice closed with its ×: not shown again. */
export async function dismissNoticeAction(id: string): Promise<void> {
  const user = await requireUserOrThrow();
  await db().tx(async (t) => {
    const n = await t.get('notices', id);
    if (n && n.userId === user.id) t.set('notices', { ...n, read: true, dismissed: true });
  });
  revalidatePath('/account');
}

/** Marks someone's notices about their themes as read. */
export async function readNoticesAction(): Promise<void> {
  const user = await requireUserOrThrow();
  const unread = (await db().find('notices', ['userId', '==', user.id])).filter((n) => !n.read);
  if (unread.length) await db().tx(async (t) => unread.forEach((n) => t.set('notices', { ...n, read: true })));
  revalidatePath('/account');
}

export async function unpublishAction(themeId: string): Promise<void> {
  const user = await requireUserOrThrow();
  await themes.unpublishByOwner(db(), user.id, themeId);
  await db().tx(async (t) => audit(t, { adminId: user.id, action: 'unpublished', targetType: 'theme', targetId: themeId, before: 'published', after: 'unpublished', reason: '', userText: '' }));
  revalidatePath('/library');
  revalidatePath('/themes/[slug]/edit', 'page');
}

export async function republishAction(themeId: string): Promise<void> {
  const user = await requireUserOrThrow();
  // (its approved version comes back as it was; a restricted person cannot bring it back either)
  await requirePublishing(db(), user.id);
  await themes.republishByOwner(db(), user.id, themeId);
  await db().tx(async (t) => audit(t, { adminId: user.id, action: 'republished', targetType: 'theme', targetId: themeId, before: 'unpublished', after: 'published', reason: '', userText: '' }));
  revalidatePath('/library');
  revalidatePath('/themes/[slug]/edit', 'page');
}

export async function deleteThemeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    if (str(fd, 'confirm').trim().toLowerCase() !== 'delete') throw new AppError(400, 'Type "delete" to confirm.', 'confirm');
    await removeFiles(await themes.deleteTheme(db(), user.id, str(fd, 'themeId')));
  });
  if (state?.error) return state;
  redirect('/library?deleted=1');
}

// ------------------------------------------------------------------------------------------ moderation

/** Someone who still has a theme that is no longer in the library tells us what they found in it (repo/gone.ts). */
export async function reportGoneThemeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    if (user.role !== 'moderator') {
      const bucket = `report:user:${user.id}`;
      await enforceRateLimit(db(), bucket, POLICY.report.limit, POLICY.report.windowMs);
      await enforceRateLimit(db(), `${bucket}:day`, POLICY.reportDay.limit, POLICY.reportDay.windowMs);
    }
    const r = await reportGone(db(), user.id, str(fd, 'themeId'), str(fd, 'explanation'));
    if (!r.duplicate) await note(db(), 'reported');
    return { ok: 'Thank you. We have your report and will look into it.' };
  });
}

/** A moderator's decision about a reported theme that is gone: block its pictures and pause its maker, lift that, or dismiss. */
export async function decideGoneAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const action = str(fd, 'action');
  const r = await guard(async () => void (await decideGone(db(), user.id, str(fd, 'themeId'), action === 'block' || action === 'lift' ? action : 'dismiss', str(fd, 'note'))));
  revalidatePath('/moderation');
  if (r?.error) redirect(`/moderation?status=open&problem=${encodeURIComponent(r.error)}`);
}

export async function resolveReportAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const action = str(fd, 'action') === 'unpublish' ? 'unpublish' : 'dismiss';
  await resolveReport(db(), user.id, str(fd, 'reportId'), action, str(fd, 'note'));
  revalidatePath('/moderation');
}

/** A report that turns out to involve a child: it becomes a child safety incident (held from everyone; NCMEC on an admin's say). */
export async function escalateReportAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  let incidentId = '';
  const r = await guard(async () => void ({ incidentId } = await escalateReport(db(), user.id, str(fd, 'reportId'), str(fd, 'note'))));
  if (incidentId) redirect(`/moderation/incidents/${encodeURIComponent(incidentId)}`);
  redirect(`/moderation?status=open${r?.error ? `&problem=${encodeURIComponent(r.error)}` : ''}`);
}

export async function incidentAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'incidentId');
  const r = await guard(async () => decide(db(), user.id, id, str(fd, 'what') as Decision, str(fd, 'text')));
  redirect(`/moderation/incidents/${encodeURIComponent(id)}${r?.error ? `?problem=${encodeURIComponent(r.error)}` : ''}`);
}

/** A reporting drill: a harmless generated picture, sent only to the mock or NCMEC's test system (safety/worker.ts). */
export async function drillAction(): Promise<void> {
  const user = await requireUserOrThrow();
  const me = await requireModerator(db(), user.id);
  const mode = process.env.SAFETY_NCMEC;
  if (mode !== 'mock' && mode !== 'test') redirect(`/moderation/incidents?problem=${encodeURIComponent('Drills need reporting in mock or test mode (safety.config.json).')}`);
  const id = await startDrill(db(), me.email);
  redirect(`/moderation/incidents/${id}`);
}

/** Whether sharing is open to everyone. */
export async function safetySettingsAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  await requireModerator(db(), user.id);
  await db().tx(async (t) => {
    // (who NCMEC may contact is the NCMEC_REPORTER secret now, not kept here)
    const was = await t.get('config', 'safety');
    t.set('config', { ...(was ?? {}), id: 'safety', open: str(fd, 'open') === 'on' });
    logIncident(t, 'settings', user.email, `Safety settings changed (sharing with everyone: ${str(fd, 'open') === 'on' ? 'allowed' : 'not allowed'})`);
  });
  redirect('/moderation/incidents');
}

export async function moderatorUnpublishAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  await moderatorUnpublish(db(), user.id, str(fd, 'themeId'), str(fd, 'note'));
  revalidatePath('/moderation');
}


// ------------------------------------------------------------------------------------------ copyright cases (repo/copyright.ts)

/** A moderator's decision on a copyright case. */
export async function copyrightCaseAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'caseId');
  const r = await guard(async () => {
    const what = str(fd, 'what');
    if (what === 'takedown') await copyright.confirmTakedown(db(), user.id, id, siteUrl());
    else if (what === 'ask') await copyright.askClaimant(db(), user.id, id);
    else if (what === 'dismiss') await copyright.dismissNotice(db(), user.id, id, str(fd, 'note'));
    else if (what === 'withdraw') await copyright.withdraw(db(), user.id, id);
    else if (what === 'accept') await copyright.acceptCounter(db(), user.id, id);
    else if (what === 'court') await copyright.courtNotice(db(), user.id, id, str(fd, 'note'));
    else if (what === 'return') await copyright.returnCounter(db(), user.id, id, str(fd, 'note'));
    else if (what === 'update') await copyright.updateNotice(db(), user.id, id, { work: str(fd, 'work'), name: str(fd, 'name'), email: str(fd, 'email'), contact: str(fd, 'contact'), location: str(fd, 'location'), goodFaith: str(fd, 'goodFaith') === 'on', perjury: str(fd, 'perjury') === 'on', signature: str(fd, 'signature'), reference: str(fd, 'reference') });
    else if (what === 'restore' || what === 'keep_down') await copyright.decide(db(), user.id, id, what, str(fd, 'note'));
    else throw new AppError(400, 'Unknown action.');
  });
  revalidatePath('/moderation');
  if (r?.error) redirect(`/moderation?problem=${encodeURIComponent(r.error)}#copyright`);
}

/** A task done; for an email, that it was sent from Zoho (with an optional note: when, or its reference). */
export async function taskDoneAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => copyright.markSent(db(), user.id, str(fd, 'taskId'), str(fd, 'note')));
  revalidatePath('/moderation');
  if (r?.error) redirect(`/moderation?problem=${encodeURIComponent(r.error)}#tasks`);
}

/** A notice that came by email, entered by a moderator (the theme is hidden at once). */
export async function copyrightFromEmailAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(async () => void (await copyright.openFromEmail(db(), user.id, str(fd, 'themeId'), { work: str(fd, 'work'), name: str(fd, 'name'), email: str(fd, 'email'), contact: str(fd, 'contact'), location: str(fd, 'location'), goodFaith: str(fd, 'goodFaith') === 'on', perjury: str(fd, 'perjury') === 'on', signature: str(fd, 'signature'), reference: str(fd, 'reference') }, fromLocal(str(fd, 'receivedAt'), process.env.DMCA_TIME_ZONE || undefined))));
  revalidatePath('/moderation');
  if (r?.error) redirect(`/moderation?problem=${encodeURIComponent(r.error)}#copyright`);
}

/** A counter-notice that came by email, entered by a moderator with the day it was received. */
export async function counterFromEmailAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(async () => void (await copyright.counterFromEmail(db(), user.id, str(fd, 'caseId'), counterFields(fd), fromLocal(str(fd, 'receivedAt'), process.env.DMCA_TIME_ZONE || undefined))));
  revalidatePath('/moderation');
  if (r?.error) redirect(`/moderation?problem=${encodeURIComponent(r.error)}#copyright`);
}

const counterFields = (fd: FormData): copyright.CounterInput => ({
  name: str(fd, 'name'), address: str(fd, 'address'), phone: str(fd, 'phone'), email: str(fd, 'email'), material: str(fd, 'material'), signature: str(fd, 'signature'),
  mistake: str(fd, 'mistake') === 'on', jurisdiction: str(fd, 'jurisdiction') === 'on', service: str(fd, 'service') === 'on',
});

/** The maker's own counter-notice, on their theme that was taken down. */
export async function counterNoticeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    await enforceRateLimit(db(), `counter:${user.id}`, 5, 3600_000);
    await copyright.submitCounter(db(), user.id, str(fd, 'caseId'), counterFields(fd));
    revalidatePath('/library');
    return { ok: 'Thank you. We’ve received your counter-notice, and will send it on to the person who complained.' };
  });
}

// ------------------------------------------------------------------------------------------ business inbox (repo/inbox.ts)

/** An admin's change to a message in the business inbox (never written back to Zoho). */
export async function inboxAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'id');
  const what = str(fd, 'what');
  const r = await guard(async () => {
    const change: inbox.InboxChange =
      what === 'category' ? { what, category: str(fd, 'category') }
      : what === 'link' ? { what, kind: str(fd, 'kind'), caseId: str(fd, 'caseId') }
      : what === 'replied' ? { what, note: str(fd, 'note') }
      : what === 'read' || what === 'unread' || what === 'archive' || what === 'unarchive' || what === 'unlink' ? { what }
      : (() => { throw new AppError(400, 'Unknown action.'); })();
    await inbox.changeMessage(db(), user.id, id, change);
  });
  revalidatePath('/moderation/inbox');
  const back = str(fd, 'back') || '/moderation/inbox';
  const safeBack = back.startsWith('/moderation/inbox') ? back : '/moderation/inbox';
  redirect(r?.error ? `/moderation/inbox?problem=${encodeURIComponent(r.error)}` : safeBack);
}

// ------------------------------------------------------------------------------------------ feedback

/**
 * The feedback form (/feedback): mailed to us, kept nowhere else. To the "hello" address for now (owner, 2026-12-26).
 * Open to everyone, so: a few an hour from one visitor, and a box people never see that programs fill in.
 */
export async function sendFeedbackAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const thanks = { ok: 'Your message is on its way to us. If you left an email address, we will answer there.' };
    if (str(fd, 'company').trim()) return thanks;
    await enforceRateLimit(db(), `feedback:${await clientKey()}`, 5, 60 * 60 * 1000, 'You have sent several messages in a short time. Please try again in an hour.');
    const f = readFeedback(Object.fromEntries(['kind', 'what', 'expected', 'where', 'often', 'email', 'version', 'browser', 'username'].map((k) => [k, str(fd, k)])));
    const { waitlist, support } = await contact(db());
    await sendMail(feedbackMail(f, waitlist, support));
    return thanks;
  });
}

// ------------------------------------------------------------------------------------------ changing one's email

async function emailChangeDeps() {
  const { support } = await contact(db());
  return {
    taken: (email: string) => adminAuth().getUserByEmail(email).then(() => true, () => false),
    send: sendMail,
    site: siteUrl(),
    from: support,
    updateSignIn: async (uid: string, email: string) => void (await adminAuth().updateUser(uid, { email, emailVerified: true })),
  };
}

/** Sends a confirmation link to the new address; nothing changes until it is opened. */
export async function requestEmailChangeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    await enforceRateLimit(db(), `email-change:${user.id}`, POLICY.emailChange.limit, POLICY.emailChange.windowMs);
    const email = await requestEmailChange(db(), user.id, str(fd, 'email'), await emailChangeDeps());
    return { ok: `We sent a link to ${email}. Open it within an hour to finish the change. Until then, nothing changes.` };
  });
}

/** From the link: the change is made (the button on the page, so a mail scanner opening the link changes nothing). */
export async function confirmEmailChangeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    await confirmEmailChange(db(), user.id, str(fd, 'k'), await emailChangeDeps());
    revalidatePath('/account');
  });
  if (state?.error) return state;
  // (the sign-in still names the old address: signing in again with the new one makes everything agree; if this browser
  // could not be signed out, they are told rather than sent to a sign-in that would let the old session straight back in)
  if (!(await endSession())) return { error: 'Your email address is changed. We couldn’t sign this browser out just now: sign out, then sign in again with your new address.' };
  redirect(`/sign-in?next=${encodeURIComponent('/account?email=changed')}`);
}

// ------------------------------------------------------------------------------------------ password sign-in emails

/** Our emails for a password sign-in (lib/account-mail.ts), from the support address. */
async function accountMailDeps(firebaseLink: () => Promise<string>) {
  const { support } = await contact(db());
  return { site: siteUrl(), from: support, firebaseLink, send: sendMail };
}

/** "Forgot password": a link to choose a new one. The same answer whether or not the address has an account. */
export async function sendPasswordResetAction(rawEmail: string, rawNext: string): Promise<ActionState> {
  return guard(async () => {
    const email = cleanEmail(rawEmail);
    await enforceRateLimit(db(), `password-reset:${await clientKey()}`, POLICY.signInEmail.limit, POLICY.signInEmail.windowMs, 'Too many tries. Wait a few minutes.');
    await enforceRateLimit(db(), `password-reset:${email}`, POLICY.signInEmail.limit, POLICY.signInEmail.windowMs, 'Too many tries. Wait a few minutes.');
    const auth = adminAuth();
    const known = await auth.getUserByEmail(email).then(() => true, () => false);
    if (known) await sendAccountMail(email, 'resetPassword', safeNext(rawNext, '/explore'), await accountMailDeps(() => auth.generatePasswordResetLink(email)));
    return { ok: `If there is an account for ${email}, we sent it a link to choose a new password.` };
  });
}

/** A new password account confirms its address: sent to the account the ID token belongs to (it is not let in yet). */
export async function sendConfirmationAction(idToken: string, rawNext: string): Promise<ActionState> {
  return guard(async () => {
    const auth = adminAuth();
    const who = await auth.verifyIdToken(String(idToken)).catch(() => null);
    if (!who?.email) throw new AppError(401, 'Please sign in again.');
    if (who.email_verified) return { ok: 'Your email is already confirmed. Sign in below.' };
    await enforceRateLimit(db(), `confirm-email:${who.uid}`, POLICY.signInEmail.limit, POLICY.signInEmail.windowMs, 'Too many tries. Wait a few minutes.');
    const email = who.email;
    await sendAccountMail(email, 'verifyEmail', safeNext(rawNext, '/explore'), await accountMailDeps(() => auth.generateEmailVerificationLink(email)));
    return { ok: `We sent a link to ${email}.` };
  });
}
