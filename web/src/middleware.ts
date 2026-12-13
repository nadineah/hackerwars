// Until launch, the library is for the people who may sign in (admins, testers, invited): everyone else only ever sees the
// waitlist page. Once the door is opened in the admin dashboard, every page is open to everyone.
import { NextResponse, type NextRequest } from 'next/server';
import { allowedBeforeLaunch, isOpenPath } from '@/lib/gate';
import { siteUrl } from '@/lib/server';

export async function middleware(req: NextRequest) {
  if (isOpenPath(req.nextUrl.pathname)) return NextResponse.next();
  if (await allowedBeforeLaunch(req.cookies.get('__session')?.value)) return NextResponse.next();
  return NextResponse.redirect(new URL('/', siteUrl()) /* behind Firebase Hosting the request's own origin is the function's */);
}

export const config = {
  runtime: 'nodejs',
  // pages only: pictures, API calls (the extension's, by unguessable id) and files go straight through
  matcher: ['/((?!_next/|api/|media/|favicon|icon|apple-icon|.*\\.[a-z0-9]+$).*)'],
};
