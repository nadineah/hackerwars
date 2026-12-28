'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { guard, str, type ActionState } from '@/lib/action-utils';
import { enforceRateLimit, POLICY } from '@/lib/ratelimit';
import * as collections from '@/lib/repo/collections';
import { requirePublishing } from '@/lib/review/pipeline';
import { db } from '@/lib/server';
import { requireUserOrThrow } from '@/lib/session';
import { requireFineWords } from '@/lib/share';

function changed(slug?: string): void {
  revalidatePath('/library');
  revalidatePath('/collections');
  revalidatePath('/explore');
  if (slug) revalidatePath(`/collections/${slug}`);
}

/** Makes a collection, or saves the changes to one: its name, its description, and its themes in the order they were sent. */
export async function saveCollectionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let slug = '';
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    await enforceRateLimit(db(), `collection:user:${user.id}`, POLICY.collection.limit, POLICY.collection.windowMs);
    // (someone who may not share for now cannot put up a collection either)
    await requirePublishing(db(), user.id);
    const id = str(fd, 'id') || undefined;
    const input = { title: str(fd, 'title'), description: str(fd, 'description'), themeIds: fd.getAll('themeIds').map(String) };
    // its words are shown at once, so they are read first (only when they changed)
    const had = id ? (await collections.listOwnCollections(db(), user.id)).find((c) => c.id === id) : undefined;
    const said = [input.title.trim(), input.description.trim()].join('\n');
    if (!had || said !== [had.title, had.description].join('\n')) await requireFineWords('the name and description of a collection of website themes', said);
    slug = (await collections.saveCollection(db(), user.id, input, id)).slug;
    changed(slug);
  });
  if (state?.error) return state;
  redirect(`/collections/${slug}?saved=1`);
}

export async function collectionStatusAction(id: string, status: 'public' | 'private'): Promise<void> {
  const user = await requireUserOrThrow();
  if (status === 'public') await requirePublishing(db(), user.id);
  await collections.setCollectionStatus(db(), user.id, id, status);
  changed();
  revalidatePath('/collections/[slug]', 'page');
}

export async function deleteCollectionAction(fd: FormData): Promise<ActionState> {
  const state = await guard(async () => {
    const user = await requireUserOrThrow();
    await collections.deleteCollection(db(), user.id, str(fd, 'collectionId'));
    changed();
  });
  if (state?.error) return state;
  redirect('/library?collection=deleted');
}

export async function reportCollectionAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return guard(async () => {
    const user = await requireUserOrThrow();
    if (user.role !== 'moderator') {
      await enforceRateLimit(db(), `report:user:${user.id}`, POLICY.report.limit, POLICY.report.windowMs);
      await enforceRateLimit(db(), `report:user:${user.id}:day`, POLICY.reportDay.limit, POLICY.reportDay.windowMs);
    }
    await collections.reportCollection(db(), user.id, str(fd, 'collectionId'), str(fd, 'detail'));
    return { ok: 'Thank you. We’ll look into it.' };
  });
}

/** A moderator: makes a collection private, allows it again, or dismisses the reports of it. */
export async function moderateCollectionAction(fd: FormData): Promise<void> {
  const user = await requireUserOrThrow();
  const action = str(fd, 'action');
  if (action !== 'hide' && action !== 'show' && action !== 'dismiss') return;
  await collections.moderateCollection(db(), user.id, str(fd, 'collectionId'), action, str(fd, 'reason'));
  changed();
  revalidatePath('/collections/[slug]', 'page');
  revalidatePath('/moderation');
}
