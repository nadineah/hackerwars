import Image from 'next/image';
import Link from 'next/link';
import { GearIcon, LibraryIcon, PageIcon, SparkleIcon } from '../../../src/sidepanel/Icons';
import { redirect } from 'next/navigation';
import { endSession } from '@/lib/auth';
import { getProfile } from '@/lib/repo/accounts';
import { currentUser } from '@/lib/session';
import { db } from '@/lib/server';

export default async function Header() {
  const user = await currentUser();
  const profile = user ? await getProfile(db(), user.id) : null;

  async function signOutAction() {
    'use server';
    await endSession();
    redirect('/');
  }

  return (
    <header className="site-header">
      <div className="container">
        <Link href="/" className="brand" aria-label="Web Whimsy home">
          <Image src="/logo.png" alt="" width={34} height={34} priority />
          <span>Web Whimsy</span>
        </Link>
        <nav className="nav" aria-label="Main">
          <Link href="/explore"><PageIcon size={18} />Explore</Link>
          {user ? (
            <>
              <Link href="/library"><LibraryIcon size={18} />My library</Link>
              <Link href="/publish"><SparkleIcon size={18} />Publish</Link>
              {user.role === 'moderator' && <Link href="/moderation">Moderation</Link>}
              <Link href="/settings"><GearIcon size={18} />{profile?.displayName ?? 'Account'}</Link>
              <form action={signOutAction}>
                <button type="submit" className="linklike">Sign out</button>
              </form>
            </>
          ) : (
            <>
              <Link href="/install">Get the extension</Link>
              <Link href="/sign-in" className="btn small">Sign in</Link>
            </>
          )}
        </nav>
        <div className="theme-pick" role="group" aria-label="Theme">
          <button type="button" data-pick="light" aria-label="Light" title="Light" />
          <button type="button" data-pick="dark" aria-label="Dark" title="Dark" />
          <button type="button" data-pick="afterhours" aria-label="After Hours" title="After Hours" />
        </div>
      </div>
    </header>
  );
}
