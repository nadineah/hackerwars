import { sameOrigin, startSession, userFor } from '@/lib/auth';
import { db } from '@/lib/server';

export async function POST(req: Request): Promise<Response> {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const body: unknown = await req.json().catch(() => null);
  const idToken = body && typeof body === 'object' && 'idToken' in body ? String(body.idToken) : '';
  const who = await startSession(idToken);
  if (!who) return new Response(null, { status: 401 });
  userFor(db(), who);
  return new Response(null, { status: 204 });
}
