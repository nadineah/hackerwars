/**
 * Counts the time spent on this site today, when the person said yes to it (asked by a design that shows "time today":
 * shared/focus.ts answerCounting). Only while the
 * tab is the one being looked at (visible and focused) and someone is there (a key, a click, a scroll or a moving
 * mouse in the last 3 minutes, or a video playing). Kept on this device only, as seconds per site name and day
 * (shared/focus.ts TIME_KEY); nothing about the page itself is kept, and nothing is sent anywhere.
 */
import { addTime, cleanTimes, countsHere, dayKey, FOCUS_KEY, normalizeFocus, TIME_KEY } from '../shared/focus';

const BEAT_MS = 5000;
const SAVE_MS = 30_000;
const AWAY_MS = 3 * 60_000;

let on = false;
let lastInput = Date.now();
let pending = 0;
let beat = 0;
let saver = 0;

const touched = () => (lastInput = Date.now());
const watching = (): boolean => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && v.readyState > 2);
const here = (): boolean => document.visibilityState === 'visible' && document.hasFocus() && (Date.now() - lastInput < AWAY_MS || watching());

async function save(): Promise<void> {
  const seconds = Math.round(pending / 1000);
  if (seconds < 1) return;
  pending -= seconds * 1000;
  try {
    const now = cleanTimes((await chrome.storage.local.get(TIME_KEY))[TIME_KEY]);
    await chrome.storage.local.set({ [TIME_KEY]: addTime(now, dayKey(Date.now()), location.hostname, seconds) });
  } catch {
    /* not kept this time: the extension was reloaded or storage is full */
  }
}

function start(): void {
  if (on) return;
  on = true;
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'scroll'] as const) window.addEventListener(ev, touched, { passive: true, capture: true });
  beat = window.setInterval(() => {
    if (here()) pending += BEAT_MS;
  }, BEAT_MS);
  saver = window.setInterval(() => void save(), SAVE_MS);
  // what was counted is kept when the tab is hidden or closed
  document.addEventListener('visibilitychange', flush);
  window.addEventListener('pagehide', flush);
}

function stop(): void {
  if (!on) return;
  on = false;
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'scroll'] as const) window.removeEventListener(ev, touched, { capture: true });
  window.clearInterval(beat);
  window.clearInterval(saver);
  document.removeEventListener('visibilitychange', flush);
  window.removeEventListener('pagehide', flush);
  pending = 0;
}

function flush(): void {
  if (document.visibilityState === 'hidden') void save();
}

/** Starts or stops counting as the setting says, now and whenever it changes. */
export function initTimeTracker(): void {
  if (!/^https?:$/.test(location.protocol) || window.top !== window) return;
  const follow = (raw: unknown) => (countsHere(normalizeFocus(raw), location.hostname) ? start() : stop());
  chrome.storage.local.get(FOCUS_KEY).then((r) => follow(r[FOCUS_KEY]), () => undefined);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[FOCUS_KEY]) follow(changes[FOCUS_KEY].newValue);
  });
}
