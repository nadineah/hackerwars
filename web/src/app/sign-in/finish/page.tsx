import type { Metadata } from 'next';
import FinishSignIn from '@/components/FinishSignIn';
import { safeNext } from '@/lib/next-url';

export const metadata: Metadata = { title: 'Signing you in', referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

export default async function Finish({ searchParams }: { searchParams: Promise<{ next?: string; continueUrl?: string }> }) {
  const sp = await searchParams;
  // (where to go on to comes back inside Firebase's continueUrl)
  let next = sp.next;
  if (!next && sp.continueUrl) next = URL.canParse(sp.continueUrl) ? (new URL(sp.continueUrl).searchParams.get('next') ?? undefined) : undefined;
  return <FinishSignIn next={safeNext(next)} />;
}
