import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Account deleted', robots: { index: false } };

export default function Goodbye() {
  return (
    <div className="sign-in-page">
      <h1>Your account is deleted</h1>
      <p className="muted">Everything in it is gone, and you won’t be charged again. Thanks for trying Web Whimsy.</p>
      <Link className="btn secondary" href="/explore">Explore themes</Link>
    </div>
  );
}
