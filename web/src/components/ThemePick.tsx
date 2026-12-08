/** Light or dark (public/theme.js does it). The homepage uses these same buttons: site/build.mjs. */
export default function ThemePick() {
  return (
    <div className="theme-pick" role="group" aria-label="Theme">
      <button type="button" data-pick="light" aria-label="Light" title="Light">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <button type="button" data-pick="dark" aria-label="Dark" title="Dark">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path transform="translate(1.1 -1.1)" d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z" fill="currentColor" />
        </svg>
      </button>
    </div>
  );
}
