/** Light or dark (public/theme.js does it). The homepage uses these same buttons: site/build.mjs. */
export default function ThemePick() {
  return (
    <div className="theme-pick" role="group" aria-label="Theme">
      <button type="button" data-pick="light" aria-label="Light" title="Light">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect width="40" height="40" fill="#bfe3ff" />
          <path d="M20 3v5M20 24v5M7 16h5M28 16h5M11 7l3.5 3.5M25.5 21.500l3.5 3.500M29 7l-3.5 3.500M14.5 21.500l-3.5 3.5" stroke="#f5a623" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="20" cy="16" r="6.5" fill="#ffd34d" />
          <path d="M0 33q8-7 18-1t22-3v11H0z" fill="#8ccf8a" />
          <path d="M22 28a4 4 0 0 1 7-3a4 4 0 0 1 6 3z" fill="#fff" />
        </svg>
      </button>
      <button type="button" data-pick="dark" aria-label="Dark" title="Dark">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect width="40" height="40" fill="#232552" />
          <path d="M24 6a10 10 0 1 0 8 16a8.5 8.5 0 0 1-8-16z" fill="#ffeeb5" />
          <path d="M10 8l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1zM31 9l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8z" fill="#fff" />
          <path d="M0 34q8-7 18-2t22-3v11H0z" fill="#12132f" />
        </svg>
      </button>
    </div>
  );
}
