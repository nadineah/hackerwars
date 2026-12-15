import { getFile } from '@/lib/files';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * A picture made for theme review (lib/review/checks.ts): admins only, never one held for safety. It is a WebP the
 * server drew or re-encoded itself, served so that the browser cannot treat it as anything else.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const nothing = new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const user = await currentUser();
  if (!user || user.role !== 'moderator') return nothing;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return nothing;
  const a = await db().get('reviewAssets', id);
  if (!a || a.held) return nothing;
  const sub = await db().get('submissions', a.submissionId);
  if (!sub || sub.restricted) return nothing;
  const data = await getFile(id);
  if (!data) return nothing;
  return new Response(new Uint8Array(data), {
    headers: { 'content-type': 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline' },
  });
}
