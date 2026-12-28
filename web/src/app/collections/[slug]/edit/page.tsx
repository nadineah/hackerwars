import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import CollectionForm from '@/components/CollectionForm';
import { COLLECTION_LIMITS, getCollectionFor, themesToChooseFrom } from '@/lib/repo/collections';
import { db } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Edit collection' };
export const dynamic = 'force-dynamic';

/** Its maker changes a collection: its name, its words, which themes are in it and in what order. */
export default async function EditCollection({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUserOrRedirect(`/collections/${slug}/edit`);
  const c = await getCollectionFor(db(), user, slug).catch(() => null);
  // (a moderator can look at any collection, but only its maker changes it)
  if (!c || c.ownerId !== user.id) notFound();
  const mine = await themesToChooseFrom(db(), user.id);
  return (
    <>
      <p className="muted small" style={{ margin: 0 }}><Link href="/library">My library</Link> / <Link href={`/collections/${c.slug}`}>{c.title}</Link></p>
      <h1 style={{ marginTop: 6 }}>Edit collection</h1>
      <CollectionForm
        id={c.id}
        title={c.title}
        description={c.description}
        chosen={c.all.map((t) => t.id)}
        choices={mine.map((t) => ({ id: t.id, title: t.title, siteName: t.siteName, previewMediaId: t.previewMediaId, isPublic: t.status === 'published' }))}
        limits={COLLECTION_LIMITS}
        cancelHref={`/collections/${c.slug}`}
      />
    </>
  );
}
