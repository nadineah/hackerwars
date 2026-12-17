import Image from 'next/image';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import { db } from '@/lib/server';
import Nav from './Nav';
import ThemePick from './ThemePick';

export default async function Header() {
  const user = await currentUser();
  // what the moderators have said that has not been seen yet: shown on Account until it is opened
  const unread = user ? (await db().find('notices', ['userId', '==', user.id])).filter((n) => !n.read).length : 0;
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
              { href: '/library', label: 'Library', icon: 'library' },
              { href: '/publish', label: 'Share', icon: 'publish' },
              ...(user.role === 'moderator' ? ([{ href: '/moderation', label: 'Moderate', icon: 'moderation' }] as const) : []),
              { href: '/account', label: 'Account', icon: 'account', count: unread },
            ]}
          />
        )}
        <ThemePick />
      </div>
    </header>
  );
}
