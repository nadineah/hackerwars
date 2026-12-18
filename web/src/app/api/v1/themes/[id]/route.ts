import { clientKey } from '@/lib/action-utils';
import { adminAuth } from '@/lib/firebase-admin';
import { checkRateLimit, POLICY } from '@/lib/ratelimit';
import { isSuspended, letIn } from '@/lib/repo/accounts';
import { getVersionPayload, getVersionSummary, hasDownloaded } from '@/lib/repo/themes';
import { db } from '@/lib/server';
import { first, note } from '@/lib/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Used by the browser extension, for PUBLISHED themes:
 *   GET  /api/v1/themes/{themeId}   -> what it is (anyone)
 *   POST /api/v1/themes/{themeId}   -> its CSS (someone signed in who has downloaded it, or with ?preview=1 anyone signed in)
 * ?version={versionId} asks for that exact version (retired ones stay fetchable). Unpublished, moderated, draft and
 * unknown themes all answer the same 404. No cookies are read or set; the extension checks everything again itself.
 */
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Max-Age': '86400',
  'X-Content-Type-Options': 'nosniff',
};
type Ctx = { params: Promise<{ id: string }> };
const json = (body: unknown, status: number, extra: Record<string, string> = {}): Response => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...HEADERS, ...extra } });
const ID = /^[0-9a-f-]{36}$/;

export const OPTIONS = (): Response => new Response(null, { status: 204, headers: HEADERS });

export const GET = (req: Request, ctx: Ctx): Promise<Response> =>
  answer(req, ctx, async (id, version) => {
    const s = await getVersionSummary(db(), id, version);
    return s ? json(s, 200, { 'Cache-Control': 'public, max-age=60' }) : null;
  });

export const POST = (req: Request, ctx: Ctx): Promise<Response> =>
  answer(req, ctx, async (id, version) => {
    const who = await allowed(req, id);
    if (who instanceof Response) return who;
    const p = await getVersionPayload(db(), id, version);
    if (p && who.previews) await Promise.all([note(db(), 'previews'), first(db(), who.previews, 'previewed')]);
    return p && json({ css: p.css }, 200);
  });

/** Why not, or (when it is for a preview) who previews it. */
async function allowed(req: Request, themeId: string): Promise<Response | { previews?: string }> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  // (a development site has no accounts to ask about)
  if (!token && process.env.NODE_ENV !== 'production') return {};
  // (checkRevoked: a "sign out everywhere" ends the extension's passes at once)
  const who = token ? await adminAuth().verifyIdToken(token, true).catch(() => null) : null;
  if (!who) return json({ error: 'sign_in' }, 401);
  if (new URL(req.url).searchParams.get('preview') !== '1') return (await hasDownloaded(db(), who.uid, themeId)) ? {} : json({ error: 'not_downloaded' }, 403);
  const fine = who.email && who.email_verified && (await letIn(db(), who.email)) && !(await isSuspended(db(), who.uid));
  return fine ? { previews: who.uid } : json({ error: 'not_open' }, 403);
}

async function answer(req: Request, ctx: Ctx, work: (id: string, version?: string) => Promise<Response | null>): Promise<Response> {
  const { id } = await ctx.params;
  const version = new URL(req.url).searchParams.get('version') ?? undefined;
  if (!ID.test(id) || (version !== undefined && !ID.test(version))) return json({ error: 'not_found' }, 404);
  try {
    const visitor = await clientKey();
    const now = await checkRateLimit(db(), `download:${visitor}`, POLICY.download.limit, POLICY.download.windowMs);
    const rl = now.ok ? await checkRateLimit(db(), `download-day:${visitor}`, POLICY.downloadDay.limit, POLICY.downloadDay.windowMs) : now;
    if (!rl.ok) return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(Math.ceil(rl.retryAfterMs / 1000)) });
    return (await work(id, version)) ?? json({ error: 'not_found' }, 404);
  } catch (e) {
    console.error('[api] theme', id, e);
    return json({ error: 'server_error' }, 500);
  }
}
