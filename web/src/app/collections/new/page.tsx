import Link from 'next/link';
import type { Metadata } from 'next';
import CollectionForm from '@/components/CollectionForm';
import { COLLECTION_LIMITS, themesToChooseFrom } from '@/lib/repo/collections';
import { db } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'New collection' };
export const dynamic = 'force-dynamic';

export default async function NewCollection() {
  const user = await requireUserOrRedirect('/collections/new');
  const mine = await themesToChooseFrom(db(), user.id);
  return (
    <>
      <p className="muted small" style={{ margin: 0 }}><Link href="/library">My library</Link> / Collections</p>
      <h1 style={{ marginTop: 6 }}>New collection</h1>
      <p className="muted" style={{ marginTop: -8, maxWidth: 720 }}>Bundle themes you have published, such as one look made for several websites. People can then apply them all in one go.</p>
      <CollectionForm
        choices={mine.map((t) => ({ id: t.id, title: t.title, siteName: t.siteName, previewMediaId: t.previewMediaId, isPublic: t.status === 'published' }))}
        limits={COLLECTION_LIMITS}
        cancelHref="/library"
      />
    </>
  );
}
