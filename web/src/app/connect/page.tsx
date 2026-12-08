import type { Metadata } from 'next';
import ConnectExtension from '@/components/ConnectExtension';
import { requireUserOrRedirect } from '@/lib/session';
import { extensionIds } from '@/lib/server';

export const metadata: Metadata = { title: 'Connect the extension' };
export const dynamic = 'force-dynamic';

/** Where the extension sends people to sign in. `state` proves the extension asked. */
export default async function Connect({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const state = (await searchParams).state ?? '';
  if (!/^[0-9a-f-]{36}$/.test(state)) return <div className="sign-in-page"><h1>Open this from the extension</h1><p className="muted">Click “Sign in” in the Web Whimsy side panel.</p></div>;
  const user = await requireUserOrRedirect(`/connect?state=${state}`);
  return <ConnectExtension email={user.email} state={state} extensionIds={extensionIds()} />;
}
