import { pictureHashes } from '../../../../../../../theme-core/src';
import { adminAuth } from '@/lib/firebase-admin';
import { readMedia } from '@/lib/media';
import { requireModerator } from '@/lib/repo/accounts';
import { payloadOf } from '@/lib/repo/themes';
import { db } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * For moderators trying a submitted theme in their own browser (the extension's review preview), before it is public:
 *   POST /api/v1/review/{submissionId}  (Bearer: a moderator's Firebase sign-in)
 * -> the submitted version as the extension takes any theme (checked there again, hash and all), and its pictures.
 * Anyone else gets the same 404 as for a submission that does not exist.
 */
const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization',
  'Access-Control-Max-Age': '86400',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};
const json = (body: unknown, status: number): Response => Response.json(body, { status, headers: HEADERS });
const ID = /^[0-9a-f-]{36}$/;

export const OPTIONS = (): Response => new Response(null, { status: 204, headers: HEADERS });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  // (checkRevoked: a "sign out everywhere" ends the extension's passes at once)
  const who = token ? await adminAuth().verifyIdToken(token, true).catch(() => null) : null;
  if (!who) return json({ error: 'sign_in' }, 401);
  try {
    await requireModerator(db(), who.uid);
  } catch {
    return json({ error: 'not_found' }, 404);
  }
  if (!ID.test(id)) return json({ error: 'not_found' }, 404);
  try {
    const sub = await db().get('submissions', id);
    const [t, v] = sub ? await Promise.all([db().get('themes', sub.themeId), db().get('versions', sub.versionId)]) : [null, null];
    const payload = t && v ? await payloadOf(db(), t, v, sub!.createdAt) : null;
    if (!payload) return json({ error: 'not_found' }, 404);
    const pictures: { hash: string; data: string }[] = [];
    for (const hash of pictureHashes(payload.css)) {
      const p = await db().get('pictures', hash);
      const m = p && (await readMedia(db(), p.mediaId));
      if (!m) return json({ error: 'picture_missing' }, 409);
      pictures.push({ hash, data: m.data.toString('base64') });
    }
    return json({ payload, pictures }, 200);
  } catch (e) {
    console.error('[api] review preview', id, e);
    return json({ error: 'server_error' }, 500);
  }
}
