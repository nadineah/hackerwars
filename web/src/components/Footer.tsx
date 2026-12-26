import Link from 'next/link';
import { connection } from 'next/server';
import { contact } from '@/lib/contact';
import { db } from '@/lib/server';
import { currentUser } from '@/lib/session';

/**
 * The footer, for people who are signed in: the policies on one line, and our addresses small underneath, each with what
 * it is for. Signed out (the sign-in page, the policy pages) there is none: the pages link to each other themselves.
 */
export default async function Footer() {
  await connection(); // (not while the site is being built)
  if (!(await currentUser())) return null;
  // (no abuse address here: signed-in people report from the theme itself)
  const { support, waitlist } = await contact(db());
  const addresses = [
    { label: 'Help', email: support },
    { label: 'Say hello', email: waitlist },
  ].filter((a, i, all) => all.findIndex((b) => b.email === a.email) === i);
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-top">
          <span className="footer-brand">Web Whimsy</span>
          <nav aria-label="Footer" className="footer-links">
            <Link href="/install">Install the extension</Link>
            <Link href="/community-guidelines">Community guidelines</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/copyright">Copyright / DMCA</Link>
            <Link href="/feedback">Feedback</Link>
          </nav>
        </div>
        <p className="footer-contact">
          {addresses.map((a, i) => (
            <span key={a.email}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              {a.label} <a href={`mailto:${a.email}`}>{a.email}</a>
            </span>
          ))}
        </p>
        <p className="footer-legal">© {new Date().getFullYear()} WEB WHIMSY LLC</p>
      </div>
    </footer>
  );
}
