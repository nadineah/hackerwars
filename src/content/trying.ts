import type { Design } from '../shared/types';

/**
 * Trying out a theme from the library on the real website. It is only ever in this page's memory: reloading, or going
 * to another page, ends it. A small bar says so, with the way to get the theme or stop.
 */
export interface Trying {
  design: Design;
  /** Where it can be downloaded. */
  page: string;
  /** When it ends by itself (a preview from the website: a minute, on every page of the site its tab goes to). */
  until?: number;
  /** Its script runs too: the person said so on this bar, for this preview. */
  effects?: boolean;
}
/** How long after someone clicked or typed a change of address is their going to another page (not the site tidying up its own). */
const GOING_MS = 5000;

let now: Trying | null = null;
let at = '';
/** One that was ended stays ended on this page. */
let ended = '';
let bar: HTMLElement | null = null;
let clock: ReturnType<typeof setInterval> | undefined;
const address = (): string => location.pathname + location.search;

export const tried = (): Design | null => now?.design ?? null;

export function startTrying(t: Trying, changed: () => void): void {
  if (now?.design.id === t.design.id || ended === t.design.id) return;
  endTrying();
  now = t;
  at = address();
  const stop = () => {
    // (ended by the person, or its minute is over: the background forgets the preview, so it does not come back on
    // the site's next page, and a script let run for it stops. Not when the page is merely left for another of the
    // site: the preview, and the yes to its script, hold for its whole minute)
    if (t.until) void chrome.runtime.sendMessage({ type: 'ww:try:end' }).catch(() => undefined);
    endTrying();
    changed();
  };
  showBar(t, stop);
  // (its minute over: the bar fades, then the look goes)
  if (t.until) {
    clock = setInterval(() => {
      if (Date.now() < t.until!) return;
      clearInterval(clock);
      fade?.();
      setTimeout(stop, 700);
    }, 500);
  }
  changed();
}

/** Takes it away; true if there was one. */
export function endTrying(): boolean {
  clearInterval(clock);
  fade = null;
  bar?.remove();
  bar = null;
  const was = now !== null;
  ended = now?.design.id ?? ended;
  now = null;
  return was;
}

/** The address may have changed: true if that ended it. */
export function leftTrying(lastAction: number): boolean {
  // (one that has its minute stays through the site's pages)
  if (!now || now.until || address() === at) return false;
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
button.fx { width: auto; height: auto; padding: 7px 14px; border: 1px solid rgba(255,255,255,.45); font-size: 14px; font-weight: 600; }
.ask { position: fixed; left: 50%; bottom: 80px; transform: translateX(-50%); width: min(470px, calc(100vw - 32px)); box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 16px; background: #1b1530; color: #fff; font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; box-shadow: 0 12px 40px rgba(0,0,0,.45); pointer-events: auto; }
.ask[hidden] { display: none; }
.ask p { margin: 0; }
.ask .warn { font-size: 13px; opacity: .8; }
.ask .need { font-size: 13.5px; font-weight: 600; color: #ff9a9a; }
.ask .need[hidden] { display: none; }
.ask .need button { display: inline; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
.ask .need.wiggle { animation: ww-wiggle .5s ease; }
@keyframes ww-wiggle { 0%, 100% { transform: none; } 15% { transform: translateX(-7px); } 30% { transform: translateX(6px); } 45% { transform: translateX(-5px); } 60% { transform: translateX(4px); } 80% { transform: translateX(-2px); } }
@media (prefers-reduced-motion: reduce) { .ask .need.wiggle { animation: none; outline: 2px solid #ff9a9a; outline-offset: 4px; border-radius: 6px; } }
.ask .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px; }
.ask button { width: auto; height: auto; padding: 8px 14px; font-size: 14px; border: 1px solid rgba(255,255,255,.35); }
.ask button.go { background: #b9a4f5; color: #1b1530; font-weight: 600; border-color: transparent; }
.ask button:disabled { opacity: .6; }
@media (max-width: 620px) { .bar small { display: none; } }`;

/** Fades the bar out (a preview whose minute is over). */
let fade: (() => void) | null = null;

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
  // (a theme with a script: its effects run in the preview once the person says so, here)
  let effectsOn = !!t.effects;
  if (t.until) {
    // (a preview with its minute: how long is left, counted down)
    const left = () => {
      const s = Math.max(0, Math.ceil((t.until! - Date.now()) / 1000));
      // (a theme with a script: a preview shows its look only, since a script never runs before the person approves it.
      // Said on the bar, so its missing effects are no surprise: the owner, 2026-12-29)
      const effects = !t.design.script?.code ? '' : effectsOn ? ' · effects on' : ' · look only';
      hint.textContent = `${effects} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`;
    };
    left();
    const tick = setInterval(() => (bar ? left() : clearInterval(tick)), 1000);
    box.style.transition = 'opacity .6s ease';
    fade = () => void (box.style.opacity = '0');
  } else hint.textContent = ' · gone when you reload or leave this page';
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
  let fx: HTMLButtonElement | null = null;
  const script = t.design.script;
  if (t.until && script?.code && !effectsOn) {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, cls?: string) => {
      const e = document.createElement(tag);
      e.textContent = text;
      if (cls) e.className = cls;
      return e;
    };
    const ask = make('div', '', 'ask');
    ask.hidden = true;
    const says = make('p', '');
    says.append(make('b', 'What its creator says: '), script.about || 'nothing was said.');
    const warn = make('p', 'A script can read and change this page. Web Whimsy’s reviewers approved this exact script: a check, not a guarantee that it is safe.', 'warn');
    // Chrome's own switch is off: said in red as soon as the box opens (and again when the person comes back from
    // Chrome's page), with a way there; pressing Run without it shakes this line
    const need = make('p', '', 'need');
    need.hidden = true;
    const toSwitch = make('button', 'Allow User Scripts');
    toSwitch.type = 'button';
    toSwitch.addEventListener('click', () => void chrome.runtime.sendMessage({ type: 'ww:try:switch' }).catch(() => undefined));
    need.append('Chrome does not let scripts run yet. Turn on ', toSwitch, ' for Web Whimsy, then press Run.');
    const look = () => void chrome.runtime.sendMessage({ type: 'ww:try:allowed' }).then((ok: unknown) => (need.hidden = ok === true), () => undefined);
    const lookAgain = () => (bar && !ask.hidden ? look() : undefined);
    window.addEventListener('focus', lookAgain);
    document.addEventListener('visibilitychange', lookAgain);
    const run = make('button', 'Run for this preview', 'go');
    const read = make('button', 'Read the script');
    const no = make('button', 'No thanks');
    for (const b of [run, read, no]) b.type = 'button';
    const row = make('div', '', 'row');
    row.append(run, read, no);
    ask.append(make('b', 'Try this theme’s interactive effects too?'), says, warn, need, row);
    fx = make('button', 'Try its effects', 'fx');
    fx.type = 'button';
    fx.addEventListener('click', () => {
      ask.hidden = !ask.hidden;
      if (!ask.hidden) look();
    });
    no.addEventListener('click', () => (ask.hidden = true));
    read.addEventListener('click', () => void chrome.runtime.sendMessage({ type: 'ww:try:scriptRead' }).catch(() => undefined));
    run.addEventListener('click', async () => {
      run.disabled = true;
      const r: unknown = await chrome.runtime.sendMessage({ type: 'ww:try:script' }).catch(() => 'no');
      if (r === 'on') {
        effectsOn = true;
        ask.remove();
        fx?.remove();
        return;
      }
      if (r === 'unreadable') warn.textContent = 'The script could not be read, so nothing of it started.';
      else {
        need.hidden = false;
        need.classList.remove('wiggle');
        void need.offsetWidth; // (so that the shake plays each time)
        need.classList.add('wiggle');
      }
      run.disabled = false;
    });
    root.append(ask);
  }
  box.append(words, ...(fx ? [fx] : []), get, x);
  root.append(style, box);
  document.documentElement.append(bar);
}
