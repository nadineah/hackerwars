/**
 * Web Whimsy clicking and typing on the page to test a design (docs: the interact tool's click and type). Only when
 * Claude needs it: the first time on a site the person is asked on the page (Allow once, Always on this site, Don't
 * allow), with a short warning the very first time. While it acts, a glowing frame and a bar with Stop show it, and
 * the tab's title is marked. Settings can turn it off.
 */

import { ACT_KEY, type ActChange, type ActPrefs } from '../shared/act';

const COLOR = '#8a63d2';
let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;
/** For this request only: allowed once, or not allowed (not asked again until the request ends). */
let once = false;
let denied = false;
/** The person pressed Stop: nothing more is done until the request ends. */
let stopped = false;
let titleWas: string | null = null;
let stopFn: (() => void) | null = null;
/** The open permission box's answer (closed as "Don't allow" when its request ends). */
let answerAsk: ((v: 'once' | 'always' | 'no') => void) | null = null;
/** Bumped when a request ends: a permission answered after that does not let the old request act. */
let requestGen = 0;

const STYLE = `
:host { all: initial; }
.frame { position: fixed; inset: 0; pointer-events: none; box-shadow: inset 0 0 0 3px ${COLOR}, inset 0 0 22px 4px color-mix(in srgb, ${COLOR} 45%, transparent); animation: glow 1.6s ease-in-out infinite alternate; }
@keyframes glow { from { opacity: .65; } to { opacity: 1; } }
.bar { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 14px; border-radius: 999px; background: ${COLOR}; color: #fff; font: 600 13px/1.3 system-ui, sans-serif; box-shadow: 0 6px 20px rgba(40,30,60,.3); pointer-events: auto; }
.bar button, .ask button { font: 600 12.5px/1 system-ui, sans-serif; border-radius: 999px; padding: 7px 12px; cursor: pointer; border: 1.5px solid ${COLOR}; }
.bar button { background: #fff; color: ${COLOR}; border-color: #fff; }
.ask { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); box-sizing: border-box; padding: 16px; border-radius: 14px; background: #fffaf6; color: #2b2631; border: 2px solid ${COLOR}; box-shadow: 0 12px 36px rgba(40,30,60,.3); font: 500 13.5px/1.45 system-ui, sans-serif; pointer-events: auto; }
.ask h2 { margin: 0 0 6px; font: 700 15px/1.3 system-ui, sans-serif; }
.ask p { margin: 0 0 8px; }
.ask ul { margin: 0 0 10px; padding-left: 18px; color: #5a5262; font-size: 12.5px; }
.ask .row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; margin-top: 10px; }
.ask .main { background: ${COLOR}; color: #fff; }
.ask .plain { background: #fff; color: ${COLOR}; }
`;

function mount(): ShadowRoot {
  if (root && host?.isConnected) return root;
  host = document.createElement('ww-act');
  host.setAttribute('data-ww', 'act');
  host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;';
  // closed, and only real clicks count (below): the page's own scripts can't press Allow or Stop
  root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  root.append(style);
  document.documentElement.append(host);
  return root;
}

async function prefs(): Promise<ActPrefs> {
  try {
    return ((await chrome.storage.local.get(ACT_KEY))[ACT_KEY] as ActPrefs | undefined) ?? {};
  } catch {
    return {};
  }
}
/** Changed by the background, one change at a time (see shared/act.ts). */
async function savePrefs(change: ActChange): Promise<void> {
  await chrome.runtime.sendMessage({ type: 'ww:act', change }).catch(() => undefined);
}

/** How long an unanswered question holds a design up (then: not allowed, and the design carries on without). */
const ASK_MS = 45_000;

/**
 * The person is asked on the page; resolves with their answer (no answer in ASK_MS: not allowed). The side panel is told
 * while the question is open, so someone looking there knows the design is waiting for them, and where.
 */
function ask(site: string, warn: boolean): Promise<'once' | 'always' | 'no'> {
  const r = mount();
  const box = document.createElement('div');
  box.className = 'ask';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Web Whimsy wants to click and type');
  const h = document.createElement('h2');
  h.textContent = 'Let Web Whimsy click and type here?';
  const p = document.createElement('p');
  p.textContent = `To test your design on ${site}, Web Whimsy wants to click things and type into fields (like a search box). It never submits forms, follows links away, buys, posts or deletes, and puts what it typed back.`;
  box.append(h, p);
  if (warn) {
    const ul = document.createElement('ul');
    for (const t of ['It can make mistakes.', 'Pages can contain text that tries to trick it.', 'Don’t allow it on banking, email or other sensitive sites.', 'You can press Stop (or Esc) at any time.']) {
      const li = document.createElement('li');
      li.textContent = t;
      ul.append(li);
    }
    box.append(ul);
  }
  const row = document.createElement('div');
  row.className = 'row';
  const btn = (label: string, cls: string) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = cls;
    row.append(b);
    return b;
  };
  const no = btn('Don’t allow', 'plain');
  const onceB = btn('Allow once', 'plain');
  const always = btn(`Always on ${site}`, 'main');
  box.append(row);
  r.append(box);
  const tell = (open: boolean) => void chrome.runtime.sendMessage({ type: 'ww:asking', site, open, until: Date.now() + ASK_MS }).catch(() => undefined);
  tell(true);
  return new Promise((resolve) => {
    const done = (v: 'once' | 'always' | 'no') => {
      clearTimeout(timer);
      box.remove();
      tell(false);
      if (answerAsk === done) answerAsk = null;
      resolve(v);
    };
    answerAsk = done;
    const timer = setTimeout(() => done('no'), ASK_MS);
    no.onclick = (e) => e.isTrusted && done('no');
    onceB.onclick = (e) => e.isTrusted && done('once');
    always.onclick = (e) => e.isTrusted && done('always');
  });
}

/**
 * May Web Whimsy click and type here now? Asks the first time on a site (only when Claude needs it). True, or the
 * reason it may not (said to Claude).
 */
export async function mayAct(): Promise<true | string> {
  // the request this is for: checked again after every wait (it may end, or be stopped, meanwhile)
  const gen = requestGen;
  const ended = () => gen !== requestGen || stopped;
  if (stopped) return 'Not done: the user pressed Stop. Do not click or type again in this request.';
  if (denied) return 'Not done: the user did not allow clicking and typing on this site. Do not try again in this request.';
  const p = await prefs();
  if (ended()) return 'Not done: the request ended or was stopped.';
  if (p.off) return 'Not done: clicking and typing is turned off in Settings.';
  const site = location.hostname;
  if (once || p.sites?.includes(site)) return true;
  const answer = await ask(site, !p.warned);
  // the request ended while the box was open: nothing is done for it, whatever the answer
  if (ended()) return 'Not done: the request ended before clicking and typing was allowed.';
  if (answer === 'no') {
    denied = true;
    return 'Not done: the user did not allow clicking and typing on this site. Do not try again in this request.';
  }
  if (answer === 'always') await savePrefs({ allowSite: true });
  else {
    once = true;
    await savePrefs({ warned: true });
  }
  if (ended()) return 'Not done: the request ended or was stopped.';
  return true;
}

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && e.isTrusted) stop();
};

function stop(): void {
  const fn = stopFn;
  stopFn = null;
  hideActing();
  fn?.(); // what was tried goes back (this ends the acting, which starts it afresh)
  stopped = true; // …but nothing more is done until the request ends
}

/** Web Whimsy is acting: the glowing frame, the bar with Stop, and a mark on the tab's title. stop: puts it all back. */
export function showActing(onStop: () => void): void {
  stopFn = onStop;
  const r = mount();
  if (!r.querySelector('.frame')) {
    const frame = document.createElement('div');
    frame.className = 'frame';
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('role', 'status');
    const t = document.createElement('span');
    t.textContent = '✦ Web Whimsy is clicking and typing to test the design';
    const b = document.createElement('button');
    b.textContent = 'Stop';
    b.onclick = (e) => e.isTrusted && stop();
    bar.append(t, b);
    r.append(frame, bar);
    window.addEventListener('keydown', onKey, true);
  }
  if (titleWas === null) {
    titleWas = document.title;
    document.title = `✦ ${document.title}`;
  }
}

function hideActing(): void {
  root?.querySelector('.frame')?.remove();
  root?.querySelector('.bar')?.remove();
  window.removeEventListener('keydown', onKey, true);
  if (titleWas !== null) {
    if (document.title.startsWith('✦ ')) document.title = titleWas;
    titleWas = null;
  }
}

/**
 * Claude left its test: the frame and bar go. requestDone: the request ended, so what was allowed or stopped for it is
 * forgotten (a Stop holds for the rest of the request, even if Claude leaves and tries again).
 */
export function endActing(requestDone = false): void {
  hideActing();
  stopFn = null;
  if (!requestDone) return;
  requestGen++;
  answerAsk?.('no'); // a permission box still open: closed (counted as "Don't allow")
  once = false;
  denied = false;
  stopped = false;
}
