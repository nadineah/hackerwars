import { endSession, sameOrigin, session, startSession, userFor, verifySignIn } from '@/lib/auth';
import { isSuspended, letIn } from '@/lib/repo/accounts';
import { db, extensionIds } from '@/lib/server';

/**
 * The extension in this browser signed out: the website does too, when it is signed in as the same person (`uid`).
 * From this site, or from the extension itself (its own origin; the extension sends the website's cookie).
 */
export async function DELETE(req: Request): Promise<Response> {
  const origin = req.headers.get('origin') ?? '';
  if (!sameOrigin(req) && !extensionIds().some((id) => origin === `chrome-extension://${id}`)) return new Response(null, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  const uid = body && typeof body === 'object' && 'uid' in body ? String(body.uid) : '';
  const who = await session();
  if (who && uid && who.uid === uid) await endSession();
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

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
