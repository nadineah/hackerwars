import Image from 'next/image';
import Link from 'next/link';
import { currentUser } from '@/lib/session';
import Nav from './Nav';

export default async function Header() {
  const user = await currentUser();
  return (
    <header className="site-header">
      <div className="container">
        <Link href="/" className="brand" aria-label="Web Whimsy home" prefetch={false}>
          <Image src="/logo.png" alt="" width={34} height={34} priority />
          <span>Web Whimsy</span>
        </Link>
        <Nav
          links={[
            { href: '/explore', label: 'Explore', icon: 'explore' },
            ...(user
              ? ([
                  { href: '/library', label: 'Library', icon: 'library' },
                  { href: '/publish', label: 'Share', icon: 'publish' },
                  ...(user.role === 'moderator' ? ([{ href: '/moderation', label: 'Moderate', icon: 'moderation' }] as const) : []),
                ] as const)
              : []),
            { href: '/account', label: 'Account', icon: 'account' },
          ]}
        />
        <div className="theme-pick" role="group" aria-label="Theme">
          <button type="button" data-pick="light" aria-label="Light" title="Light" />
          <button type="button" data-pick="dark" aria-label="Dark" title="Dark" />
          <button type="button" data-pick="afterhours" aria-label="After Hours" title="After Hours" />
        </div>
      </div>
    </header>
  );
}
