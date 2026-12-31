import type { Metadata } from 'next';
import Link from 'next/link';
import ShareFromExtension from '@/components/ShareFromExtension';
import ThemeForm from '@/components/ThemeForm';
import { Stepper } from '@/components/Stepper';
import { extensionIds } from '@/lib/server';
import { requireUserOrRedirect } from '@/lib/session';

export const metadata: Metadata = { title: 'Share a theme' };
export const dynamic = 'force-dynamic';

export default async function Publish({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const sp = await searchParams;
  const draft = typeof sp.draft === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(sp.draft) ? sp.draft : undefined;
  const me = await requireUserOrRedirect(draft ? `/publish?draft=${draft}` : '/publish');
  return (
    <div className={draft ? 'narrow stack' : 'stack'} style={{ margin: '0 auto' }}>
      <h1>Share a theme</h1>
      {draft ? (
        <>
          <Stepper current={0} steps={[{ label: 'Save changes' }, { label: 'Submit for review' }, { label: 'Sent for review' }]} />
          <p className="muted">
            Name your theme, add a few details and save it. Then add screenshots and submit it for review. Your theme stays private until it’s approved. Please read the <Link href="/community-guidelines">community guidelines</Link> first.
          </p>
          <ThemeForm importDraftId={draft} importFor={me.id} extensionIds={extensionIds()} />
        </>
      ) : (
        <ShareFromExtension extensionIds={extensionIds()} />
      )}
    </div>
  );
}
