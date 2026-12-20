/**
 * The floating focus widget (no longer offered in Settings since 2026-12-19: one switched on before is switched off at the update, shared/focus.ts parkFocus): a small round button in
 * a corner of the window that opens into a pomodoro and, when time tracking is on, today's time per site. One timer
 * for every tab (shared/focus.ts FOCUS_STATE_KEY): started on one site, it keeps running on the next. It sits in its
 * own shadow root, so the page's styles cannot reach it and its styles cannot reach the page.
 */
import { catchUp, cleanPomo, FOCUS_KEY, FOCUS_STATE_KEY, freshPomo, normalizeFocus, remaining, TIME_KEY, type FocusSettings, type PomoState } from '../shared/focus';
import { clock, pomodoroView, readTimes, timeTodayView, DEFAULT_WORDS } from './focusView';
import { FOCUS_COVERS } from './focusCovers';

const ACCENT: Record<FocusSettings['look'], [string, string]> = {
  tomato: ['#d9594a', '#fff4f1'],
  teacup: ['#a86f48', '#fbf4ea'],
  plant: ['#4f8a4a', '#f2f7ee'],
  moon: ['#5b5aa6', '#f3f2fb'],
  plain: ['#3f4a5a', '#f4f5f7'],
};

const CSS = (accent: string, paper: string) => `
:host{all:initial}
.box{position:fixed;z-index:2147483600;font:500 13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#2c2a30;color-scheme:light}
.box[data-corner="br"]{right:18px;bottom:18px}.box[data-corner="bl"]{left:18px;bottom:18px}
.box[data-corner="tr"]{right:18px;top:72px}.box[data-corner="tl"]{left:18px;top:72px}
.pill{display:flex;align-items:center;gap:6px;height:44px;padding:0 12px 0 4px;border:0;border-radius:999px;background:${paper};color:${accent};box-shadow:0 6px 20px rgba(30,20,40,.18),0 0 0 1px rgba(30,20,40,.08);cursor:pointer;font:inherit;font-weight:700;font-variant-numeric:tabular-nums}
.pill:hover{transform:translateY(-1px)}
.pill svg{width:38px;height:38px}
.card{width:296px;overflow:hidden;border-radius:20px;background:${paper};box-shadow:0 14px 40px rgba(30,20,40,.22),0 0 0 1px rgba(30,20,40,.08)}
.top{display:flex;justify-content:space-between;align-items:flex-start;height:99px;padding:12px 10px 0 16px;box-sizing:border-box;background:var(--cover) center/cover no-repeat}
.inner{padding:12px 14px 10px}
.top b{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#4a4248;margin-top:4px}
.top button{border:0;background:rgba(255,255,255,.55);color:#4a4248;margin-left:4px;cursor:pointer;font:inherit;font-size:15px;padding:2px 6px;border-radius:8px}
.top button:hover{background:rgba(255,255,255,.85)}
[data-ww-part="pomodoro"]{display:flex;gap:12px;align-items:center;color:${accent}}
[data-ww-part="face"]{flex:none;width:64px;height:64px}
[data-ww-part="text"]{display:grid;gap:2px;min-width:0}
[data-ww-part="phase"]{color:#5d5763;font-weight:600}
[data-ww-part="value"]{font-size:28px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:#2c2a30}
[data-ww-part="rounds"]{font-size:10px;letter-spacing:.2em;color:${accent}}
[data-ww-part="controls"]{display:flex;gap:6px;margin-top:4px}
[data-ww-part="controls"] button{min-width:34px;height:28px;border-radius:999px;border:1.5px solid ${accent};background:transparent;color:${accent};cursor:pointer;font:inherit;font-weight:700}
[data-ww-part="controls"] button:first-child{background:${accent};color:#fff}
[data-ww-part="controls"] button:hover{filter:brightness(1.08)}
button:focus-visible{outline:2.5px solid ${accent};outline-offset:2px}
[data-ww-part="today"]{margin-top:12px;padding-top:10px;border-top:1px dashed rgba(30,20,40,.15);display:grid;gap:6px}
[data-ww-part="today"]>[data-ww-part="value"]{font-size:13px;font-weight:600;color:#3d3842;letter-spacing:0}
[data-ww-part="open"]{justify-self:start;border:0;background:rgba(0,0,0,.05);border-radius:999px;padding:3px 10px;cursor:pointer;font:inherit;font-size:12px;color:#3d3842}
[data-ww-part="list"]{list-style:none;margin:0;padding:0;display:grid;gap:5px}
[data-ww-part="list"] li{display:grid;grid-template-columns:96px 1fr auto;gap:8px;align-items:center;font-size:12px}
[data-ww-part="list"] li[data-ww-here] [data-ww-part="site"]{font-weight:700}
[data-ww-part="site"]{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-ww-part="bar"]{height:6px;border-radius:6px;background:${accent};opacity:.75;width:calc(var(--ww-share) * 100%)}
[data-ww-part="mins"]{color:#6b6470;font-variant-numeric:tabular-nums}
[hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){.pill:hover{transform:none}}
`;

let host: HTMLElement | null = null;
let ticker = 0;
let unlisten: (() => void) | null = null;

function mount(s: FocusSettings): void {
  unmount();
  const [accent, paper] = ACCENT[s.look];
  host = document.createElement('ww-focus');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = CSS(accent, paper);
  const box = document.createElement('div');
  box.className = 'box';
  box.dataset.corner = s.corner;
  shadow.append(style, box);

  let state: PomoState = freshPomo();
  const save = (st: PomoState) => {
    state = st;
    void chrome.storage.local.set({ [FOCUS_STATE_KEY]: st }).catch(() => undefined);
  };
  const pomo = pomodoroView({ config: s, look: s.look, words: DEFAULT_WORDS, chime: s.chime, save });
  const today = timeTodayView({ top: 6, words: 'Here today', host: location.hostname, counting: s.track ? 'on' : 'off' });

  const card = document.createElement('div');
  card.className = 'card';
  card.hidden = true;
  const top = document.createElement('div');
  top.className = 'top';
  const title = document.createElement('b');
  title.textContent = 'Focus';
  const actions = document.createElement('span');
  const corners: FocusSettings['corner'][] = ['br', 'bl', 'tl', 'tr'];
  const move = document.createElement('button');
  move.textContent = '⤢';
  move.title = 'Move to another corner';
  move.setAttribute('aria-label', move.title);
  move.addEventListener('click', () => {
    const next = corners[(corners.indexOf(box.dataset.corner as FocusSettings['corner']) + 1) % 4];
    box.dataset.corner = next;
    void chrome.storage.local.get(FOCUS_KEY).then((r) => chrome.storage.local.set({ [FOCUS_KEY]: { ...normalizeFocus(r[FOCUS_KEY]), corner: next } })).catch(() => undefined);
  });
  const close = document.createElement('button');
  close.textContent = '–';
  close.title = 'Fold away';
  close.setAttribute('aria-label', close.title);
  actions.append(move, close);
  top.append(title, actions);
  top.style.setProperty('--cover', `url("${FOCUS_COVERS[s.look] ?? FOCUS_COVERS.plain}")`);
  const inner = document.createElement('div');
  inner.className = 'inner';
  inner.append(pomo.root, today.root);
  card.append(top, inner);

  const pill = document.createElement('button');
  pill.className = 'pill';
  pill.setAttribute('aria-label', 'Open the focus timer');
  const pillFace = pomo.root.querySelector('svg')!.cloneNode(true) as SVGElement;
  const pillTime = document.createElement('span');
  pill.append(pillFace, pillTime);
  box.append(pill, card);

  const setOpen = (open: boolean) => {
    card.hidden = !open;
    pill.hidden = open;
    try {
      sessionStorage.setItem('ww-focus-open', open ? '1' : '');
    } catch {
      /* not remembered in this tab */
    }
  };
  pill.addEventListener('click', () => setOpen(true));
  close.addEventListener('click', () => setOpen(false));
  let startOpen = false;
  try {
    startOpen = sessionStorage.getItem('ww-focus-open') === '1';
  } catch {
    /* closed */
  }
  setOpen(startOpen);

  const draw = () => {
    const now = Date.now();
    pomo.draw(now);
    state = catchUp(s, state, now).state;
    const running = state.since !== null;
    pillTime.textContent = running ? clock(remaining(s, state, now)) : 'Focus';
    // the little ring on the button follows the big one
    const ring = pomo.root.querySelectorAll('svg circle')[1];
    const small = pillFace.querySelectorAll('circle')[1];
    if (ring && small) small.setAttribute('stroke-dasharray', ring.getAttribute('stroke-dasharray') ?? '');
    box.hidden = !!document.fullscreenElement;
  };
  const showTimes = () => void readTimes(TIME_KEY).then((t) => today.show(t, Date.now()));

  void chrome.storage.local.get(FOCUS_STATE_KEY).then((r) => {
    if (r[FOCUS_STATE_KEY]) {
      state = cleanPomo(r[FOCUS_STATE_KEY]);
      pomo.take(state);
    }
    draw();
  });
  showTimes();
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local') return;
    if (changes[FOCUS_STATE_KEY]) {
      state = cleanPomo(changes[FOCUS_STATE_KEY].newValue);
      pomo.take(state);
    }
    if (changes[TIME_KEY] && !card.hidden) showTimes();
  };
  chrome.storage.onChanged.addListener(changed);
  unlisten = () => chrome.storage.onChanged.removeListener(changed);
  ticker = window.setInterval(() => document.visibilityState === 'visible' && draw(), 1000);
  document.documentElement.append(host);
}

function unmount(): void {
  window.clearInterval(ticker);
  unlisten?.();
  unlisten = null;
  host?.remove();
  host = null;
}

/** Shows the widget when the setting says so (and follows the setting from then on). */
export function initFocusWidget(): void {
  if (!/^https?:$/.test(location.protocol) || window.top !== window) return;
  let last = '';
  const follow = (raw: unknown) => {
    const s = normalizeFocus(raw);
    const key = JSON.stringify(s);
    if (key === last) return;
    last = key;
    if (s.widget) {
      const go = () => mount(s);
      if (document.documentElement) go();
      else document.addEventListener('DOMContentLoaded', go, { once: true });
    } else unmount();
  };
  chrome.storage.local.get(FOCUS_KEY).then((r) => follow(r[FOCUS_KEY]), () => undefined);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[FOCUS_KEY]) follow(changes[FOCUS_KEY].newValue);
  });
}
