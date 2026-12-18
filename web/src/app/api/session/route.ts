import { sameOrigin, startSession, userFor, verifySignIn } from '@/lib/auth';
import { isSuspended, letIn } from '@/lib/repo/accounts';
import { db } from '@/lib/server';

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  const idToken = body && typeof body === 'object' && 'idToken' in body ? String(body.idToken) : '';
  const who = await verifySignIn(idToken);
  if (!who?.email) return new Response(null, { status: 401 });
  // before it opens, only people who were invited get any further
  if (!(await letIn(db(), who.email))) return Response.json({ code: 'not_open' }, { status: 403 });
  if (await isSuspended(db(), who.uid)) return Response.json({ code: 'suspended' }, { status: 403 });
  await userFor(db(), who);
  await startSession(idToken, who.uid, req.headers.get('user-agent') ?? '');
  return new Response(null, { status: 204 });
}
