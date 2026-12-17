'use client';

import Link from 'next/link';

/** Something went wrong on the server while showing a page: said plainly, with a way on (instead of the framework's bare error text). */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="narrow stack" style={{ margin: '48px auto', textAlign: 'center' }}>
      <h1>Something went wrong</h1>
      <p className="muted">That did not work, and nothing you saved before is lost. Try again, or go back a step.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn" onClick={() => reset()}>
          Try again
        </button>
        <Link className="btn secondary" href="/library">
          My library
        </Link>
      </div>
      {error.digest && <p className="muted small">Reference: {error.digest}</p>}
    </div>
  );
}
