import Link from 'next/link';
import { connection } from 'next/server';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';

export default async function Footer() {
  await connection(); // (not while the site is being built)
  const { support, safety, waitlist } = await contact(db());
  return (
    <footer className="site-footer">
      <div className="container">
        <span>Web Whimsy: make the internet yours.</span>
        <nav aria-label="Footer">
          <Link href="/install">Install the extension</Link>
          <Link href="/community-guidelines">Community guidelines</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/copyright">Copyright / DMCA</Link>
          {[...new Set([support, safety, waitlist])].map((email) => <a key={email} href={`mailto:${email}`}>{email}</a>)}
        </nav>
      </div>
    </footer>
  );
}
