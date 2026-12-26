'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { guard, str } from '@/lib/action-utils';
import * as admin from '@/lib/review/admin';
import { CHECKS } from '@/lib/review/policy';
import { db } from '@/lib/server';
import { requireUserOrThrow } from '@/lib/session';
import type { AdminNote, CheckType, ModerationSettings } from '@/lib/tables';
import { AppError } from '@/lib/validation';

/**
 * Theme Moderation's buttons. Each one checks again, on the server, that the caller is an admin (lib/review/admin.ts):
 * the page showing a button is never what allows it. After each, the admin is sent back with what happened.
 */
const back = (to: string, r: { error?: string } | null, ok: string): never => redirect(`${to}${to.includes('?') ? '&' : '?'}${r?.error ? `problem=${encodeURIComponent(r.error)}` : `done=${encodeURIComponent(ok)}`}`);
const subPage = (id: string) => `/moderation/themes/${encodeURIComponent(id)}`;

export async function approveAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'submissionId');
  const overrides = Object.fromEntries(CHECKS.map((c) => [c.type, str(fd, `override-${c.type}`)]).filter(([, v]) => v.trim())) as Partial<Record<CheckType, string>>;
  const r = await guard(async () => {
    const out = await admin.approveSubmission(db(), user.id, id, { packageHash: str(fd, 'packageHash'), overrides, note: str(fd, 'note'), scriptRead: str(fd, 'scriptRead') === 'on' });
    if (out.status !== 'PUBLISHED') throw new AppError(503, `Approved, but publishing failed: ${out.error} The published version is unchanged. Try “Publish again”.`);
  });
  revalidatePath('/moderation/themes');
  back(subPage(id), r, 'Approved and published.');
}

export async function retryPublishAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'submissionId');
  const r = await guard(async () => {
    const out = await admin.publishApproved(db(), user.id, id);
    if (out.status !== 'PUBLISHED') throw new AppError(503, `Publishing failed again: ${out.error}`);
  });
  back(subPage(id), r, 'Published.');
}

export async function rejectAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'submissionId');
  const r = await guard(() => admin.rejectSubmission(db(), user.id, id, { category: str(fd, 'category'), internal: str(fd, 'internal'), userText: str(fd, 'userText') }));
  revalidatePath('/moderation/themes');
  back(subPage(id), r, 'Rejected. Its maker has been told.');
}

export async function changesAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'submissionId');
  const r = await guard(() => admin.requestChanges(db(), user.id, id, { internal: str(fd, 'internal'), userText: str(fd, 'userText') }));
  revalidatePath('/moderation/themes');
  back(subPage(id), r, 'Changes requested. Its maker has been told.');
}

export async function rerunAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const id = str(fd, 'submissionId');
  const which = str(fd, 'check');
  const checks = which === 'all' ? CHECKS.map((c) => c.type) : [which as CheckType];
  const r = await guard(() => admin.rerunChecks(db(), user.id, id, checks));
  // (run by the worker within a minute, at full speed; the page follows along by itself)
  back(subPage(id), r, 'Checks queued to run again: they start within a minute.');
}

export async function restrictAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.restrictPublishing(db(), user.id, str(fd, 'userId'), { kind: str(fd, 'kind'), days: str(fd, 'days'), reason: str(fd, 'reason'), confirm: str(fd, 'confirm') }));
  back(str(fd, 'back') || '/moderation/themes/users', r, 'Their public publishing is restricted.');
}

export async function restoreAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.restorePublishing(db(), user.id, str(fd, 'userId'), { reason: str(fd, 'reason') }));
  back(str(fd, 'back') || '/moderation/themes/users', r, 'Their public publishing is restored. Nothing they sent before was published by this.');
}

export async function unpublishThemeAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.unpublishTheme(db(), user.id, str(fd, 'themeId'), { reason: str(fd, 'reason'), userText: str(fd, 'userText'), confirm: str(fd, 'confirm') }));
  revalidatePath('/explore');
  back(str(fd, 'back') || '/moderation/themes', r, 'The theme was removed from the public library.');
}

export async function revokeScriptAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.revokeScript(db(), user.id, str(fd, 'themeId'), { reason: str(fd, 'reason'), confirm: str(fd, 'confirm') }));
  revalidatePath('/explore');
  back(str(fd, 'back') || '/moderation/themes', r, 'The script is withdrawn. The theme stays published with its look.');
}

export async function suspendAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.suspendTheme(db(), user.id, str(fd, 'themeId'), { reason: str(fd, 'reason'), confirm: str(fd, 'confirm') }));
  revalidatePath('/explore');
  back(str(fd, 'back') || '/moderation/themes', r, 'The theme is hidden while you look into it.');
}

export async function reinstateAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.reinstateTheme(db(), user.id, str(fd, 'themeId'), { reason: str(fd, 'reason') }));
  revalidatePath('/explore');
  back(str(fd, 'back') || '/moderation/themes', r, 'The theme is back in the public library.');
}

export async function noteAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const r = await guard(() => admin.addNote(db(), user.id, str(fd, 'targetType') as AdminNote['targetType'], str(fd, 'targetId'), str(fd, 'text')));
  back(str(fd, 'back') || '/moderation/themes', r, 'Note saved.');
}

export async function settingsAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const n = (k: string) => (str(fd, k).trim() === '' ? undefined : Number(str(fd, k)));
  const patch: Partial<ModerationSettings> = {
    perDay: n('perDay'), outstanding: n('outstanding'), packageBytes: n('packageBytes'), assetBytes: n('assetBytes'), assets: n('assets'),
    timeoutMs: n('timeoutMs'), retries: n('retries'), reportsPerDay: n('reportsPerDay'), retentionDays: n('retentionDays'),
    notifyByEmail: str(fd, 'notifyByEmail') === 'on',
    required: CHECKS.map((c) => c.type).filter((c) => str(fd, `required-${c}`) === 'on'),
    thresholds: Object.fromEntries(str(fd, 'thresholds').split(/[\n,]/).map((l) => l.split('=').map((x) => x.trim())).filter((p) => p.length === 2 && p[0] && Number(p[1]) > 0).map(([k, v]) => [k, Number(v)])),
  };
  for (const k of Object.keys(patch) as (keyof ModerationSettings)[]) if (patch[k] === undefined) delete patch[k];
  const r = await guard(async () => void (await admin.updateSettings(db(), user.id, patch)));
  back('/moderation/themes/settings', r, 'Settings saved.');
}
