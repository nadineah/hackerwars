/**
 * Behaviours on the page (docs/spec-behaviours.md): each element whose edit has one is wired up here, by the
 * extension's own code. Settings are plain values checked before (shared/behaviors.ts); text is always set as text.
 * Fields never get one, and the site's own links and buttons never get a link (they already go somewhere: another
 * destination there would be a trap). When the edit goes, so does what was wired up.
 */
import type { VisualEdit } from '../shared/edits';
import { CLOSED_KEY, FIELDS, INTERACTIVE, KEPT_KEY, LIVE_TYPES, type Behavior } from '../shared/behaviors';
import { resolveTarget } from './identity';
import { answerCounting, cleanPomo, countsHere, FOCUS_KEY, normalizeFocus, TIME_KEY } from '../shared/focus';
import { pomodoroView, readTimes, timeTodayView } from './focusView';

/** The site's own controls that already go somewhere when clicked. */
const GOES_SOMEWHERE = 'a[href],button,summary,[role="button"],[role="link"]';
const STYLE_ID = 'ww-behaviors';
const HIDDEN_ATTR = 'data-ww-hidden';
const CLOSED_ATTR = 'data-ww-closed';
/** On an element that does something when clicked (its type). */
const DO_ATTR = 'data-ww-do';
/** On an element that shows something of its own (its type). */
const LIVE_ATTR = 'data-ww-live';
/** On the parts a live element is made of (fill, controls, list, note, value). */
const PART_ATTR = 'data-ww-part';

type Of<T extends Behavior['type']> = Extract<Behavior, { type: T }>;

/** Behaviours that show words of their own on an element Claude added (the edit's text is not put back over them). */
export const ownsText = (e: VisualEdit): boolean => !!e.insert && !!e.behavior && (LIVE_TYPES.includes(e.behavior.type) || e.behavior.type === 'toggle');

/** What is wired up on each element, and how to undo it. */
const bound = new Map<Element, { key: string; off: () => void }>();

/** Wires up every element with a behaviour (els: the elements each edit marks now); undoes what is no longer wanted. */
export function applyBehaviors(edits: VisualEdit[], els: Map<string, Element[]>): void {
  const want = new Map<Element, VisualEdit>();
  for (const e of edits) {
    if (!e.behavior) continue;
    for (const el of els.get(e.id) ?? []) if (allowed(el, e)) want.set(el, e);
  }
  if (want.size) ensureStyle();
  for (const [el, b] of bound) {
    const w = want.get(el);
    if (!w || keyOf(w) !== b.key || !el.isConnected) {
      b.off();
      bound.delete(el);
    }
  }
  for (const [el, e] of want) if (!bound.has(el)) bound.set(el, { key: keyOf(e), off: bind(el as HTMLElement, e) });
}

/** Whether an element may have its edit's behaviour: what Web Whimsy added may have any. */
function allowed(el: Element, e: VisualEdit): boolean {
  if (e.insert) return true;
  if (el.closest(FIELDS)) return false;
  return e.behavior!.type !== 'link' || !el.closest(GOES_SOMEWHERE);
}

const keyOf = (e: VisualEdit) => `${e.id}|${JSON.stringify(e.behavior)}`;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  const p = (name: string) => `[${PART_ATTR}="${name}"]`;
  st.textContent = [
    `[${DO_ATTR}]{cursor:pointer}[${HIDDEN_ATTR}],[${CLOSED_ATTR}]{display:none!important}`,
    // a part that is hidden stays hidden, whatever a design's CSS gives it (a design styling [data-ww-part="note"] as a
    // box would otherwise show an empty one)
    `[${PART_ATTR}][hidden]{display:none!important}`,
    // a bar: the element is the track, its text colour the bar
    `${p('fill')}{display:block;height:100%;min-height:4px;width:0;background:currentColor;border-radius:inherit;transition:width .4s ease}`,
    `[${LIVE_ATTR}="scroll_progress"] ${p('fill')}{transition:none}`,
    `${p('value')}{font-variant-numeric:tabular-nums;font-weight:600}`,
    `${p('controls')}{display:inline-flex;gap:.4em;margin-left:.6em;vertical-align:middle}`,
    `${p('controls')} button{font:inherit;color:inherit;cursor:pointer;min-width:2.2em;padding:.15em .5em;border:1px solid currentColor;border-radius:6px;background:transparent}`,
    `${p('list')}{list-style:none;margin:0;padding:0;display:grid;gap:.35em}`,
    // the focus timer and today's time (content/focusView.ts): a design may restyle every part
    `${p('pomodoro')}{display:flex;gap:.8em;align-items:center}${p('face')}{flex:none;width:3.6em;height:3.6em}${p('text')}{display:grid;gap:.1em}${p('phase')}{font-weight:600;opacity:.85}${p('pomodoro')} ${p('value')}{font-size:1.8em;line-height:1.1}${p('rounds')}{font-size:.7em;letter-spacing:.2em}${p('pomodoro')} ${p('controls')}{margin:.3em 0 0}`,
    `${p('today')}{display:grid;gap:.4em}${p('note')}{font-size:.85em;opacity:.75}${p('choices')}{display:flex;gap:.5em;flex-wrap:wrap}${p('choice')}{font:inherit;font-size:.9em;color:inherit;cursor:pointer;padding:.2em .8em;border:1px solid currentColor;border-radius:999px;background:transparent}${p('open')}{justify-self:start;font:inherit;color:inherit;cursor:pointer;padding:.15em .7em;border:1px solid currentColor;border-radius:999px;background:transparent}${p('today')} li{display:grid;grid-template-columns:minmax(5em,8em) 1fr auto;gap:.6em;align-items:center}${p('bar')}{height:.4em;border-radius:.4em;background:currentColor;opacity:.6;width:calc(var(--ww-share) * 100%)}${p('today')} li[data-ww-here]{font-weight:700}`,
    `${p('list')} label{display:flex;gap:.55em;align-items:baseline;cursor:pointer}`,
    `${p('list')} input:checked+span{text-decoration:line-through;opacity:.65}`,
    `${p('note')}{display:block;box-sizing:border-box;width:100%;min-height:5em;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;padding:.5em;resize:vertical}`,
  ].join('');
  (document.head ?? document.documentElement).append(st);
}

/** Wires one element; returns what undoes it. */
function bind(el: HTMLElement, e: VisualEdit): () => void {
  const b = e.behavior!;
  if (LIVE_TYPES.includes(b.type)) return bindLive(el, e);
  const offs: (() => void)[] = [];
  let act: () => void = () => undefined;
  switch (b.type) {
    case 'link':
      el.setAttribute('role', 'link');
      el.title = b.url; // where it goes, before it is clicked
      act = () => {
        if (b.newTab) window.open(b.url, '_blank', 'noopener,noreferrer');
        else location.assign(b.url);
      };
      break;
    case 'scroll_to':
      el.setAttribute('role', 'button');
      act = () => {
        if (b.to === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
        else resolveTarget(b.to)[0]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      break;
    case 'copy':
      el.setAttribute('role', 'button');
      act = () => void navigator.clipboard?.writeText(b.text).then(() => flash(el, b.done), () => flash(el, 'Could not copy'));
      break;
    case 'toggle': {
      el.setAttribute('role', 'button');
      let hidden = b.startHidden;
      const show = () => {
        for (const t of resolveTarget(b.target)) t.toggleAttribute(HIDDEN_ATTR, hidden);
        el.setAttribute('aria-expanded', String(!hidden));
        if (e.insert) el.textContent = hidden ? b.show : b.hide;
      };
      show();
      act = () => {
        hidden = !hidden;
        show();
      };
      offs.push(() => {
        for (const t of resolveTarget(b.target)) t.removeAttribute(HIDDEN_ATTR);
        el.removeAttribute('aria-expanded');
      });
      break;
    }
    case 'dismiss': {
      el.title = 'Click to close';
      const key = `${location.host}|${e.id}`;
      if (b.remember) void closedOnes().then((s) => s.has(key) && el.isConnected && el.toggleAttribute(CLOSED_ATTR, true));
      act = () => {
        el.toggleAttribute(CLOSED_ATTR, true);
        if (b.remember) void remember(key);
      };
      offs.push(() => el.removeAttribute(CLOSED_ATTR));
      break;
    }
  }
  el.setAttribute(DO_ATTR, b.type);
  if (!el.hasAttribute('tabindex')) {
    el.tabIndex = 0;
    offs.push(() => el.removeAttribute('tabindex'));
  }
  // a click on something of the site's inside it (a button in a container that toggles) is that thing's, not this
  const theirs = (ev: Event) => ((ev.target as Element | null)?.closest?.(INTERACTIVE) ?? el) !== el && el.contains((ev.target as Element).closest(INTERACTIVE));
  // and this one's action is only its own: never also the link or button of the site it sits in
  // first, before the site's own handlers on the element (a link or button of the site it now does this instead of)
  const only = (ev: Event) => {
    ev.preventDefault();
    ev.stopImmediatePropagation();
  };
  const click = (ev: MouseEvent) => {
    if (theirs(ev)) return;
    only(ev);
    act();
  };
  const key = (ev: KeyboardEvent) => {
    if ((ev.key !== 'Enter' && ev.key !== ' ') || theirs(ev)) return;
    only(ev);
    act();
  };
  el.addEventListener('click', click, true);
  el.addEventListener('keydown', key, true);
  return () => {
    el.removeEventListener('click', click, true);
    el.removeEventListener('keydown', key, true);
    el.removeAttribute(DO_ATTR);
    if (b.type === 'link') el.removeAttribute('title');
    if (b.type !== 'dismiss' || !el.hasAttribute(CLOSED_ATTR)) el.removeAttribute('role');
    for (const off of offs) off();
  };
}

// ---- live elements: their content is made here (as nodes, text as text) and taken out again when unbound

/** How a live element is drawn: what it is made of, a redraw (once a second while on screen), and what else undoes it. */
interface Live {
  nodes: Node[];
  draw?: (now: number) => void;
  off?: () => void;
}

function bindLive(el: HTMLElement, e: VisualEdit): () => void {
  const b = e.behavior!;
  const keyFor = `${location.host}|${e.id}|${b.type}`;
  const live = makeLive(el, b, keyFor);
  el.replaceChildren(...live.nodes);
  el.setAttribute(LIVE_ATTR, b.type);
  // their controls are theirs: a click there is not also the site's (an added element can sit inside a site's link)
  const own = (ev: Event) => {
    const t = ev.target as Element | null;
    if (!t?.closest?.(`[${PART_ATTR}]`)) return;
    ev.stopPropagation();
    // nor its default (a link around it opening): except a tick, which is the click's own default
    if (!t.closest('label, input')) ev.preventDefault();
  };
  el.addEventListener('click', own);
  live.draw?.(Date.now());
  if (live.draw) startTicking(el, live.draw);
  return () => {
    stopTicking(el);
    live.off?.();
    el.removeEventListener('click', own);
    el.removeAttribute(LIVE_ATTR);
    for (const n of live.nodes) if (n.parentNode === el) el.removeChild(n);
  };
}

const part = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.setAttribute(PART_ATTR, name);
  if (text !== undefined) n.textContent = text;
  return n;
};
const control = (text: string, label: string, onClick: () => void): HTMLButtonElement => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = text;
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.addEventListener('click', onClick);
  return btn;
};
/** Shows some words, changed only when they change. */
const words = (): [Text, (s: string) => void] => {
  const t = document.createTextNode('');
  return [t, (s) => t.data !== s && (t.data = s)];
};
/** The page's language, for dates and times. */
const pageLang = (): string | undefined => document.documentElement.lang || undefined;

function makeLive(el: HTMLElement, b: Behavior, keyFor: string): Live {
  switch (b.type) {
    case 'countdown': {
      const [t, set] = words();
      return { nodes: [t], draw: (now) => set(countdownText(b.at - now, b.ended)) };
    }
    case 'clock': {
      const [t, set] = words();
      const opts: Intl.DateTimeFormatOptions = b.format === 'date' ? { dateStyle: 'full' } : b.format === 'both' ? { dateStyle: 'medium', timeStyle: 'short' } : { timeStyle: 'short' };
      let fmt: Intl.DateTimeFormat;
      try {
        fmt = new Intl.DateTimeFormat(pageLang(), { ...opts, ...(b.timeZone ? { timeZone: b.timeZone } : {}) });
      } catch {
        fmt = new Intl.DateTimeFormat(undefined, opts);
      }
      return { nodes: [t], draw: (now) => set(fmt.format(now)) };
    }
    case 'greeting': {
      const [t, set] = words();
      return { nodes: [t], draw: (now) => set(greetingText(b, new Date(now).getHours())) };
    }
    case 'rotator': {
      const [t, set] = words();
      const n = b.items.length;
      if (!b.every) {
        set(b.items[Math.floor(Math.random() * n)]); // a new one each visit
        return { nodes: [t] };
      }
      return { nodes: [t], draw: (now) => set(b.items[Math.floor(now / 1000 / b.every) % n]) };
    }
    case 'progress':
    case 'scroll_progress': {
      const fill = part('span', 'fill');
      el.setAttribute('role', 'progressbar');
      el.setAttribute('aria-valuemin', '0');
      el.setAttribute('aria-valuemax', '100');
      const set = (pct: number) => {
        const v = Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10;
        fill.style.width = `${v}%`;
        el.setAttribute('aria-valuenow', String(Math.round(v)));
      };
      const offRole = () => ['role', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow'].forEach((a) => el.removeAttribute(a));
      if (b.type === 'scroll_progress') {
        let frame = 0;
        const read = () => {
          frame = 0;
          const room = document.documentElement.scrollHeight - window.innerHeight;
          set(room > 0 ? (window.scrollY / room) * 100 : 100);
        };
        const later = () => (frame ||= requestAnimationFrame(read));
        window.addEventListener('scroll', later, { passive: true });
        window.addEventListener('resize', later, { passive: true });
        read();
        return {
          nodes: [fill],
          off: () => {
            window.removeEventListener('scroll', later);
            window.removeEventListener('resize', later);
            if (frame) cancelAnimationFrame(frame);
            offRole();
          },
        };
      }
      if (!b.to) {
        set(b.value);
        return { nodes: [fill], off: offRole };
      }
      return { nodes: [fill], draw: (now) => set(((now - b.from) / (b.to - b.from)) * 100), off: offRole };
    }
    case 'timer':
      return timerLive(b);
    case 'counter':
      return counterLive(b, keyFor);
    case 'checklist':
      return checklistLive(b, keyFor);
    case 'note':
      return noteLive(b, keyFor);
    case 'pomodoro':
      return pomodoroLive(b, keyFor);
    case 'time_today':
      return timeTodayLive(b);
  }
  return { nodes: [] };
}

/** A focus timer in a design: its state is kept on this device, so a reload (or the next visit) carries on. */
function pomodoroLive(b: Of<'pomodoro'>, key: string): Live {
  const view = pomodoroView({ config: b, look: b.look, words: { focus: b.focusWords, rest: b.restWords }, chime: b.chime, save: (s) => keep(key, s) });
  void kept(key).then((v) => v && view.take(cleanPomo(v)));
  return { nodes: [view.root], draw: view.draw };
}

/** Today's time on this site (and today's sites), read again every 15 seconds while it is on screen. */
function timeTodayLive(b: Of<'time_today'>): Live {
  const host = location.hostname;
  let counting: 'on' | 'ask' | 'off' | null = null;
  // (asked here, the first time: only the person's own click answers, and only this site is counted)
  const make = (c: 'on' | 'ask' | 'off') => timeTodayView({ top: b.top, words: b.words, host, counting: c, answer: (yes) => void answerCounting(host, yes).then(() => refresh(Date.now()), () => undefined) });
  let view = make('off');
  const box = document.createElement('div');
  box.append(view.root);
  let last = 0;
  const refresh = async (now: number) => {
    last = now;
    try {
      const s = normalizeFocus((await chrome.storage.local.get(FOCUS_KEY))[FOCUS_KEY]);
      const next = countsHere(s, host) ? 'on' : s.declined.includes(host) ? 'off' : 'ask';
      if (next !== counting) {
        counting = next;
        const made = make(next);
        view.root.replaceWith(made.root);
        view = made;
      }
    } catch {
      /* the extension was reloaded: keep what shows */
    }
    view.show(await readTimes(TIME_KEY), now);
  };
  void refresh(Date.now());
  return { nodes: [box], draw: (now) => now - last >= 15_000 && void refresh(now) };
}

/** The words for this part of the day (5–12 morning, 12–17 afternoon, 17–22 evening, else night), or the nearest set. */
export function greetingText(b: Of<'greeting'>, hour: number): string {
  const order = ['morning', 'afternoon', 'evening', 'night'] as const;
  const now = hour >= 5 && hour < 12 ? 0 : hour >= 12 && hour < 17 ? 1 : hour >= 17 && hour < 22 ? 2 : 3;
  for (let i = 0; i < 4; i++) {
    const w = b[order[(now + 4 - i) % 4]];
    if (w) return w;
  }
  return '';
}

/** A timer (counting down from its minutes) or a stopwatch: start/pause and reset. It runs while the page is open. */
function timerLive(b: Of<'timer'>): Live {
  const shown = part('span', 'value');
  const [t, set] = words();
  shown.append(t);
  const total = b.minutes * 60_000;
  let spent = 0;
  let since: number | null = null;
  const go = control('▶', 'Start', () => {
    if (since === null) {
      if (total && spent >= total) spent = 0; // after it ran out, start again from the top
      since = Date.now();
    } else {
      spent += Date.now() - since;
      since = null;
    }
    draw(Date.now());
  });
  const reset = control('↺', 'Reset', () => {
    spent = 0;
    since = since === null ? null : Date.now();
    draw(Date.now());
  });
  const controls = part('span', 'controls');
  controls.append(go, reset);
  const draw = (now: number) => {
    const ran = spent + (since === null ? 0 : now - since);
    if (total && ran >= total) {
      spent = total;
      since = null;
      set(b.ended);
    } else set(clockText(total ? total - ran : ran));
    const running = since !== null;
    go.textContent = running ? '❚❚' : '▶';
    go.setAttribute('aria-label', running ? 'Pause' : 'Start');
    go.title = running ? 'Pause' : 'Start';
  };
  return { nodes: [shown, controls], draw };
}

/** "4:05", "1:02:09": minutes and seconds (and hours), rounded up while counting down. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function counterLive(b: Of<'counter'>, key: string): Live {
  const value = part('span', 'value', '0');
  let n = 0;
  const show = () => (value.textContent = String(n));
  const by = (d: number) => {
    n += d;
    show();
    keep(key, n);
  };
  void kept(key).then((v) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      n = v;
      show();
    }
  });
  const controls = part('span', 'controls');
  controls.append(control('−', 'Less', () => by(-b.step)), control('+', 'More', () => by(b.step)));
  const nodes: Node[] = [];
  if (b.label) nodes.push(document.createTextNode(`${b.label} `));
  nodes.push(value, controls);
  return { nodes };
}

/** Items to tick off; the ticks are kept by their words, so an item changed later starts unticked. */
function checklistLive(b: Of<'checklist'>, key: string): Live {
  const ul = part('ul', 'list');
  const ticked = new Set<string>();
  const boxes = b.items.map((item) => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    const words = document.createElement('span');
    words.textContent = item;
    box.addEventListener('change', () => {
      if (box.checked) ticked.add(item);
      else ticked.delete(item);
      keep(key, [...ticked]);
    });
    label.append(box, words);
    li.append(label);
    ul.append(li);
    return [item, box] as const;
  });
  void kept(key).then((v) => {
    if (!Array.isArray(v)) return;
    for (const x of v) if (typeof x === 'string') ticked.add(x);
    for (const [item, box] of boxes) box.checked = ticked.has(item);
  });
  return { nodes: [ul] };
}

function noteLive(b: Of<'note'>, key: string): Live {
  const area = part('textarea', 'note');
  area.value = b.text;
  area.setAttribute('aria-label', 'Note');
  area.maxLength = 5000;
  let typed = false;
  area.addEventListener('input', () => {
    typed = true;
    keep(key, area.value.slice(0, 5000));
  });
  void kept(key).then((v) => {
    if (typeof v === 'string' && !typed) area.value = v;
  });
  return { nodes: [area] };
}

// ---- once a second, and only while on screen

const ticking = new Map<HTMLElement, (now: number) => void>();
const onScreen = new Set<Element>();
let timer = 0;
let watcher: IntersectionObserver | null = null;

function startTicking(el: HTMLElement, draw: (now: number) => void): void {
  ticking.set(el, draw);
  if (typeof IntersectionObserver !== 'undefined') {
    watcher ??= new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) {
          onScreen.add(en.target);
          ticking.get(en.target as HTMLElement)?.(Date.now()); // right when it comes into view
        } else onScreen.delete(en.target);
      }
    });
    watcher.observe(el);
  } else onScreen.add(el);
  if (!timer) timer = window.setInterval(tick, 1000);
}

function stopTicking(el: HTMLElement): void {
  if (!ticking.delete(el)) return;
  onScreen.delete(el);
  watcher?.unobserve(el);
  if (!ticking.size && timer) {
    window.clearInterval(timer);
    timer = 0;
  }
}

function tick(): void {
  const now = Date.now();
  for (const [el, draw] of ticking) if (onScreen.has(el) && el.isConnected) draw(now);
}

/** "3 days 4 h 12 min 5 s" (leading empty parts left out), or the words for when it is over. */
export function countdownText(ms: number, ended: string): string {
  if (ms <= 0) return ended;
  const s = Math.floor(ms / 1000);
  const parts: [number, string][] = [
    [Math.floor(s / 86400), Math.floor(s / 86400) === 1 ? 'day' : 'days'],
    [Math.floor((s % 86400) / 3600), 'h'],
    [Math.floor((s % 3600) / 60), 'min'],
    [s % 60, 's'],
  ];
  const first = parts.findIndex(([n]) => n > 0);
  return parts
    .slice(first < 0 ? 3 : first)
    .map(([n, u]) => `${n} ${u}`)
    .join(' ');
}

// ---- kept on this device: closed ones, and what counters, checklists and notes hold (not part of the design)

let closed: Promise<Set<string>> | null = null;
function closedOnes(): Promise<Set<string>> {
  return (closed ??= (async () => {
    try {
      const got = (await chrome.storage.local.get(CLOSED_KEY))[CLOSED_KEY];
      return new Set(Array.isArray(got) ? got.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set<string>();
    }
  })());
}
async function remember(key: string): Promise<void> {
  (await closedOnes()).add(key);
  try {
    // merged with what is stored now: another tab may have closed something meanwhile
    const now = (await chrome.storage.local.get(CLOSED_KEY))[CLOSED_KEY];
    const all = new Set([...(Array.isArray(now) ? now.filter((x): x is string => typeof x === 'string') : []), key]);
    await chrome.storage.local.set({ [CLOSED_KEY]: [...all].slice(-500) });
  } catch {
    /* not remembered: it shows again next time */
  }
}

const MAX_KEPT = 300;
let keptAll: Promise<Record<string, unknown>> | null = null;
let saving = 0;
function keptStore(): Promise<Record<string, unknown>> {
  return (keptAll ??= (async () => {
    try {
      const got = (await chrome.storage.local.get(KEPT_KEY))[KEPT_KEY];
      return got && typeof got === 'object' && !Array.isArray(got) ? (got as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  })());
}
async function kept(key: string): Promise<unknown> {
  return (await keptStore())[key];
}
/** Keeps a value (the latest first; the oldest go past the limit), written a moment later so typing is not slowed. */
/** Values changed here and not written yet. */
const unsaved = new Map<string, unknown>();
function keep(key: string, value: unknown): void {
  unsaved.set(key, value);
  void keptStore().then((all) => (all[key] = value));
  window.clearTimeout(saving);
  saving = window.setTimeout(() => void saveKept(), 400);
}
/**
 * Writes this tab's changes into what is stored now (another tab may have changed other values meanwhile), the latest
 * last, the oldest going past the limit.
 */
async function saveKept(): Promise<void> {
  const changes = [...unsaved];
  unsaved.clear();
  try {
    const now = (await chrome.storage.local.get(KEPT_KEY))[KEPT_KEY];
    const all: Record<string, unknown> = now && typeof now === 'object' && !Array.isArray(now) ? { ...(now as Record<string, unknown>) } : {};
    for (const [k, v] of changes) {
      delete all[k];
      all[k] = v;
    }
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_KEPT))) delete all[k];
    await chrome.storage.local.set({ [KEPT_KEY]: all });
  } catch {
    /* not kept: it starts as before next time */
  }
}

// ---- a short note by the element ("Copied!")

function flash(el: Element, text: string): void {
  const r = el.getBoundingClientRect();
  const tip = document.createElement('div');
  tip.textContent = text;
  tip.setAttribute('role', 'status');
  tip.style.cssText = `all:initial;position:fixed;z-index:2147483646;left:${Math.round(r.left)}px;top:${Math.round(Math.max(4, r.top - 30))}px;padding:4px 9px;border-radius:999px;background:#2b2631;color:#fff;font:600 12px/1.3 system-ui,sans-serif;pointer-events:none;`;
  document.documentElement.append(tip);
  window.setTimeout(() => tip.remove(), 1400);
}
