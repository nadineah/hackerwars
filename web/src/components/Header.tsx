import Image from 'next/image';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import Nav from './Nav';
import ThemePick from './ThemePick';

export default async function Header() {
  const user = await currentUser();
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
              { href: '/account', label: 'Account', icon: 'account' },
            ]}
          />
        )}
        <ThemePick />
      </div>
    </header>
  );
}
