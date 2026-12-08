import { sameOrigin } from '@/lib/auth';
import { clientIp } from '@/lib/action-utils';
import { acceptPicture } from '@/lib/pictures';
import { MAX_UPLOAD_BYTES } from '@/lib/media';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';
import { AppError } from '@/lib/validation';

export const runtime = 'nodejs';

/** Artwork for a theme being shared: checked and kept, and answered with the fingerprint its CSS then names it by. */
export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (Number(req.headers.get('content-length')) > MAX_UPLOAD_BYTES) return Response.json({ error: 'That picture is too large.' }, { status: 413 });
  try {
    const { hash } = await acceptPicture(db(), user.id, Buffer.from(await req.arrayBuffer()), 'art', undefined, { ip: await clientIp() });
    return Response.json({ hash });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: e.status });
    console.error('[pictures]', e);
    return Response.json({ error: 'That picture could not be saved.' }, { status: 500 });
  }
}
