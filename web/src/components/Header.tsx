import Image from 'next/image';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { db } from '@/lib/server';
import { isAlert } from '@/lib/notices';
import Nav from './Nav';
import ThemePick from './ThemePick';

export default async function Header() {
  const user = await currentUser();
  // decisions about their themes not seen yet: counted on Account until the Notification Center is looked at
  const unread = user ? (await db().find('notices', ['userId', '==', user.id])).filter(isAlert).length : 0;
  return (
    <header className="site-header">
      <div className="container">
        <Link href="/" className="brand" aria-label="Web Whimsy home" prefetch={false}>
          <Image src="/logo.png" alt="" width={34} height={34} priority />
          <span>Web Whimsy</span>
        </Link>
        {/* (before launch, there is nothing here for visitors yet) */}
        {user && (
          <Nav
            links={[
              { href: '/explore', label: 'Explore', icon: 'explore' },
              { href: '/library', label: 'My themes', icon: 'library' },
              { href: '/publish', label: 'Share', icon: 'publish' },
              // (admins only: moderating, and the dashboard, which is a page of its own and asks them to sign in there)
              ...(user.role === 'moderator' ? ([{ href: '/moderation', label: 'Moderate', icon: 'moderation' }, { href: '/admin', label: 'Dashboard', icon: 'dashboard', outside: true }] as const) : []),
              { href: '/account', label: 'Account', icon: 'account', count: unread },
            ]}
          />
        )}
        <ThemePick />
      </div>
    </header>
  );
}
