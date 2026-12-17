import Link from 'next/link';

/** A page that is not there (or not for you, such as someone's draft): said in the site's own words, with ways on. */
export default function NotFound() {
  return (
    <div className="narrow stack" style={{ margin: '48px auto', textAlign: 'center' }}>
      <h1>Page not found</h1>
      <p className="muted">This page does not exist, or it is not public. A theme that is still a draft or under review can only be seen by its maker, from their library.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link className="btn" href="/explore">
          Explore themes
        </Link>
        <Link className="btn secondary" href="/library">
          My library
        </Link>
      </div>
    </div>
  );
}
