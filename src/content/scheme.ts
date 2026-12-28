import { pageTone } from './extract';

/**
 * The browser's own parts (scroll bars, the insides of fields, check boxes, date pickers) in the design's light or
 * dark, with no AI. A site made for light tells the browser nothing, or "light": when a design turns the page dark,
 * its scroll bars stay pale strips down a dark page. Here the page is measured as it shows now, and the browser is
 * told which it is. Only `color-scheme` is set, never the scroll bars' own colours: those would bring back scroll bars
 * a site has hidden or made thin on purpose.
 *
 * Frames keep the site's own word. A frame is a page of its own, and its colours do not follow ours: when the page
 * around it says dark and the frame says light, the browser lays a solid white sheet under the frame. Under a
 * see-through frame that covers the window (Google Docs' Share dialog) that sheet hid the whole page. With the
 * site's own word on them, frames are drawn as they were before the design (owner, 2026-12-28). The rule has no
 * weight of its own, so a rule of the site or of a theme wins.
 */

const STYLE_ID = 'ww-scheme-style';
let queued = false;

function decide(): void {
  queued = false;
  const old = document.getElementById(STYLE_ID);
  // (measured without our own word on it: what the site and the design say by themselves)
  old?.remove();
  if (!document.body) return;
  let tone: 'light' | 'dark';
  try {
    tone = pageTone().tone;
  } catch {
    // (a page that cannot be measured keeps the site's own word)
    return;
  }
  const said = getComputedStyle(document.documentElement).colorScheme || 'normal';
  // the browser draws light unless it is told dark first ("dark", "dark light")
  const drawn = /^dark\b/.test(said.trim()) ? 'dark' : 'light';
  if (drawn === tone) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.setAttribute('data-ww', '');
  const sites = /^[a-z -]+$/.test(said.trim()) ? said.trim() : 'normal';
  style.textContent = `html{color-scheme:${tone} !important}:where(iframe){color-scheme:${sites}}`;
  (document.head ?? document.documentElement).appendChild(style);
}

/** After a design is applied or changed: decided once the page has drawn it. */
export function syncScheme(): void {
  if (queued) return;
  queued = true;
  setTimeout(decide, 50);
}

/** No design shows: the site's own word stands. */
export function clearScheme(): void {
  document.getElementById(STYLE_ID)?.remove();
}
