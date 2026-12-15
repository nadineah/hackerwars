// A theme put on every page load from the very start, as the extension does (and as review.mjs's injector does): for
// Page.addScriptToEvaluateOnNewDocument. The extension's player marks go on first, then the theme as the last style sheet.
import path from 'node:path';
import { PLAYER_MARKER } from './extension.mjs';

/** `css` is the theme as the extension puts it on (asExtension). */
export const themeOnLoad = (css) => `(() => {
  const css = ${JSON.stringify(css)};
  const put = () => {
    const root = document.documentElement;
    if (!root || !document.head) return false;
    if (!window.__wwMarker) { ${PLAYER_MARKER}; }
    let s = document.getElementById('ww-theme');
    if (!s) { s = document.createElement('style'); s.id = 'ww-theme'; }
    if (s.textContent !== css) s.textContent = css;
    if (root.lastElementChild !== s) root.appendChild(s);
    return true;
  };
  if (!put()) { const o = new MutationObserver(() => { if (put()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  new MutationObserver(() => put()).observe(document.documentElement || document, { childList: true });
})()`;

/** Sites that show nothing useful signed out (Google Calendar, Pinterest). */
export const signedInSite = (site) => /pinterest|calendar/i.test(site);

/**
 * The hidden checks' own signed-in profile: the owner signed in to it once in a plain Chrome window, so it is a browser of
 * its own to Google and never shares the review window's sign-in (copying a live sign-in to another browser made Google
 * cancel it). One hidden Chrome at a time can use it.
 */
export const SWEEP_PROFILE = path.join(import.meta.dirname, '.cache/sweep-profile');
