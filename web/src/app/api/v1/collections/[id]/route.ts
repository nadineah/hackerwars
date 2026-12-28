import { clientKey } from '@/lib/action-utils';
import { checkRateLimit, POLICY } from '@/lib/ratelimit';
import { getPublicCollectionById } from '@/lib/repo/collections';
import { getVersionSummary } from '@/lib/repo/themes';
import { db } from '@/lib/server';
import type { CollectionSummary } from '../../../../../../../theme-core/src';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Used by the browser extension to apply a collection: GET /api/v1/collections/{collectionId} says what it is (anyone):
 * its name, its maker, and the themes of it that are public now, in order, each as GET /api/v1/themes/{id} gives it
 * (never its CSS). A private, hidden or unknown collection answers the same 404. The extension checks each theme as it
 * checks a single one: nothing here is trusted by it.
 */
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status: number, extra: Record<string, string> = {}): Response => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...HEADERS, ...extra } });

export const OPTIONS = (): Response => new Response(null, { status: 204, headers: HEADERS });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'not_found' }, 404);
  try {
    const rl = await checkRateLimit(db(), `download:${await clientKey()}`, POLICY.download.limit, POLICY.download.windowMs);
    if (!rl.ok) return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(Math.ceil(rl.retryAfterMs / 1000)) });
    const c = await getPublicCollectionById(db(), id);
    if (!c) return json({ error: 'not_found' }, 404);
    const themes = (await Promise.all(c.themes.map((t) => getVersionSummary(db(), t.id)))).flatMap((s) => s ?? []);
    const body: CollectionSummary = { collectionId: c.id, slug: c.slug, title: c.title, creator: { username: c.creator.username }, themes };
    return json(body, 200, { 'Cache-Control': 'public, max-age=60' });
  } catch (e) {
    console.error('[api] collection', id, e);
    return json({ error: 'server_error' }, 500);
  }
}
