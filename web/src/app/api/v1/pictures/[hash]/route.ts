import { clientKey } from '@/lib/action-utils';
import { themePicture } from '@/lib/pictures';
import { checkRateLimit, POLICY } from '@/lib/ratelimit';
import { db } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A picture of a PUBLISHED theme, for the extension, which checks it against its fingerprint. */
export async function GET(_req: Request, ctx: { params: Promise<{ hash: string }> }): Promise<Response> {
  const { hash } = await ctx.params;
  const headers = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
  if (!(await checkRateLimit(db(), `pictures:${await clientKey()}`, POLICY.pictureDownload.limit, POLICY.pictureDownload.windowMs)).ok) return new Response(null, { status: 429, headers });
  const data = await themePicture(db(), hash);
  if (!data) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(data), { headers: { ...headers, 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=60' } });
}
