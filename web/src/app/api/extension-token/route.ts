import { sameOrigin, session } from '@/lib/auth';
import { adminAuth } from '@/lib/firebase-admin';
import { currentUser } from '@/lib/session';

/** A one-time pass that signs the extension in as the person signed in here. It is only good for an hour, and once used is not needed again. */
export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const who = await session();
  if (!who || !(await currentUser())) return new Response(null, { status: 401 });
  return Response.json({ token: await adminAuth().createCustomToken(who.uid) }, { headers: { 'cache-control': 'no-store' } });
}
