import type { Design } from '../shared/types';

/**
 * Trying out a theme from the library on the real website. It is only ever in this page's memory: reloading, or going
 * to another page, ends it. A small bar says so, with the way to get the theme or stop.
 */
export interface Trying {
  design: Design;
  /** Where it can be downloaded. */
  page: string;
}
/** How long after someone clicked or typed a change of address is their going to another page (not the site tidying up its own). */
const GOING_MS = 5000;

let now: Trying | null = null;
let at = '';
/** One that was ended stays ended on this page. */
let ended = '';
let bar: HTMLElement | null = null;
const address = (): string => location.pathname + location.search;

export const tried = (): Design | null => now?.design ?? null;

export function startTrying(t: Trying, changed: () => void): void {
  if (now?.design.id === t.design.id || ended === t.design.id) return;
  endTrying();
  now = t;
  at = address();
  showBar(t, () => {
    endTrying();
    changed();
  });
  changed();
}

/** Takes it away; true if there was one. */
export function endTrying(): boolean {
  bar?.remove();
  bar = null;
  const was = now !== null;
  ended = now?.design.id ?? ended;
  now = null;
  return was;
}

/** The address may have changed: true if that ended it. */
export function leftTrying(lastAction: number): boolean {
  if (!now || address() === at) return false;
  at = address();
  return Date.now() - lastAction < GOING_MS && endTrying();
}

const STYLE = `
.bar { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); max-width: calc(100vw - 32px); box-sizing: border-box; display: flex; align-items: center; gap: 14px; padding: 9px 10px 9px 18px; border-radius: 999px; background: #2b2631; color: #fff; font: 500 14px/1.3 Figtree, system-ui, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.35); pointer-events: auto; }
.bar span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar small { font-size: 13px; opacity: .75; }
a, button { flex: none; font: inherit; border: 0; border-radius: 999px; cursor: pointer; }
a { padding: 8px 16px; background: #b9a4f5; color: #1b1530; font-weight: 600; text-decoration: none; }
button { width: 34px; height: 34px; padding: 0; background: transparent; color: inherit; font-size: 20px; line-height: 1; }
a:hover { background: #c9b8f8; }
button:hover { background: rgba(255,255,255,.14); }
a:focus-visible, button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@media (max-width: 620px) { .bar small { display: none; } }`;

function showBar(t: Trying, stop: () => void): void {
  // (named as the rest of what Web Whimsy puts on a page, which themes and readability leave alone)
  bar = document.createElement('ww-act');
  bar.setAttribute('data-ww', 'act');
  bar.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;pointer-events:none!important;display:block!important;';
  const root = bar.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  const box = document.createElement('div');
  box.className = 'bar';
  box.setAttribute('role', 'status');
  const words = document.createElement('span');
  const hint = document.createElement('small');
  hint.textContent = ' · gone when you reload or leave this page';
  words.append(`Previewing ${t.design.name}`, hint);
  const get = document.createElement('a');
  get.href = t.page;
  get.target = '_blank';
  get.rel = 'noopener';
  get.textContent = 'Get this theme';
  const x = document.createElement('button');
  x.type = 'button';
  x.textContent = '×';
  x.title = 'Stop previewing';
  x.setAttribute('aria-label', x.title);
  x.addEventListener('click', stop);
  box.append(words, get, x);
  root.append(style, box);
  document.documentElement.append(bar);
}
