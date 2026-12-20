/**
 * What the focus tools look like on a page (shared/focus.ts holds their logic): a pomodoro with a little drawing that
 * fills as time passes, and today's time per site. Used by the behaviours an AI can place in a design
 * (content/behaviors.ts: pomodoro, time_today) and by the floating widget (content/focusWidget.ts). Built from
 * nodes, text always as text; every part carries data-ww-part so a design can style it.
 */
import {
  catchUp, cleanTimes, dayKey, minutesText, progress, remaining, resetPhase, siteName, skip, startPause, topSites,
  type FocusLook, type Phase, type PomoConfig, type PomoState, type TimeStore,
} from '../shared/focus';

export const PART_ATTR = 'data-ww-part';
const SVG = 'http://www.w3.org/2000/svg';

export const part = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  n.setAttribute(PART_ATTR, name);
  if (text !== undefined) n.textContent = text;
  return n;
};
const svgEl = (tag: string, attrs: Record<string, string | number>): SVGElement => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};
const button = (text: string, label: string, onClick: () => void): HTMLButtonElement => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick();
  });
  return b;
};

/** A choice only a person can make: a click made by the page's own scripts is not an answer. */
const personButton = (text: string, onPress: () => void): HTMLButtonElement => {
  const b = part('button', 'choice', text);
  b.type = 'button';
  b.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.isTrusted) onPress();
  });
  return b;
};

/** The last line of today's list on a design: "Stop counting" (which also forgets what was counted here). */
const stopItem = (onStop: () => void): HTMLLIElement => {
  const li = part('li', 'stop');
  li.append(personButton('Stop counting', onStop));
  return li;
};

/** "24:05" */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---- the little drawing in the middle of the ring

const R = 26;
const RING = 2 * Math.PI * R;

/** The drawing for a look, centred on 32,32 inside the ring; `grow` (plant only) follows the progress. */
function face(look: FocusLook): { nodes: SVGElement[]; grow?: (p: number) => void } {
  switch (look) {
    case 'tomato': {
      const body = svgEl('circle', { cx: 32, cy: 34, r: 13, fill: '#ef6f5e' });
      const shine = svgEl('ellipse', { cx: 27, cy: 29, rx: 3.5, ry: 2.2, fill: '#fff', opacity: 0.45 });
      const leaf = svgEl('path', { d: 'M32 22l-6-3 4 4-5 1 6 1-2 5 3-4 3 4-2-5 6-1-5-1 4-4z', fill: '#5f9a4f' });
      return { nodes: [body, shine, leaf] };
    }
    case 'teacup': {
      const cup = svgEl('path', { d: 'M21 27h20v6a10 10 0 0 1-20 0z', fill: '#fbf3e6', stroke: '#c9a57f', 'stroke-width': 1.5 });
      const tea = svgEl('path', { d: 'M23 29h16v3a8 8 0 0 1-16 0z', fill: '#c98a5a' });
      const handle = svgEl('path', { d: 'M41 29a4 4 0 0 1 0 8', fill: 'none', stroke: '#c9a57f', 'stroke-width': 2 });
      const saucer = svgEl('ellipse', { cx: 31, cy: 43.5, rx: 13, ry: 2.6, fill: '#e9d8c0' });
      return { nodes: [saucer, cup, tea, handle] };
    }
    case 'plant': {
      const pot = svgEl('path', { d: 'M24 36h16l-2 10H26z', fill: '#d98b5f' });
      const rim = svgEl('rect', { x: 22.5, y: 33.5, width: 19, height: 4, rx: 2, fill: '#c7764c' });
      const stem = svgEl('path', { d: 'M32 34V24', stroke: '#5f9a4f', 'stroke-width': 2, 'stroke-linecap': 'round' });
      const l1 = svgEl('path', { d: 'M32 27c-6 0-9-3-9-7 5 0 9 2 9 7z', fill: '#7cbf6a' });
      const l2 = svgEl('path', { d: 'M32 25c5 0 8-3 8-7-5 0-8 3-8 7z', fill: '#5f9a4f' });
      const leaves = svgEl('g', {});
      leaves.append(stem, l1, l2);
      return {
        nodes: [leaves, rim, pot],
        grow: (p) => leaves.setAttribute('transform', `translate(32 34) scale(${(0.35 + 0.65 * p).toFixed(3)}) translate(-32 -34)`),
      };
    }
    case 'moon': {
      const moon = svgEl('path', { d: 'M38 22a12 12 0 1 0 4 19 10 10 0 1 1-4-19z', fill: '#f3d78a' });
      const star = svgEl('circle', { cx: 40, cy: 26, r: 1.4, fill: '#f3d78a' });
      return { nodes: [moon, star] };
    }
    default:
      return { nodes: [] };
  }
}

/** The ring with its drawing; `set(p)` fills the ring (0–1). */
function ringFace(look: FocusLook): { el: SVGElement; set: (p: number) => void } {
  const svg = svgEl('svg', { viewBox: '0 0 64 64', width: 56, height: 56, 'aria-hidden': 'true' });
  svg.setAttribute(PART_ATTR, 'face');
  const track = svgEl('circle', { cx: 32, cy: 32, r: R, fill: 'none', stroke: 'currentColor', 'stroke-width': 4, opacity: 0.18 });
  const fill = svgEl('circle', { cx: 32, cy: 32, r: R, fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': `0 ${RING}`, transform: 'rotate(-90 32 32)' });
  const f = face(look);
  svg.append(track, fill, ...f.nodes);
  return {
    el: svg,
    set: (p) => {
      fill.setAttribute('stroke-dasharray', `${(RING * p).toFixed(2)} ${RING.toFixed(2)}`);
      f.grow?.(p);
    },
  };
}

// ---- a soft two-note chime (no file, no network)

let audio: AudioContext | null = null;
export function chime(): void {
  try {
    if (document.visibilityState !== 'visible') return;
    audio ??= new AudioContext();
    const t = audio.currentTime;
    for (const [i, f] of [660, 880].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.18);
      g.gain.linearRampToValueAtTime(0.12, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.9);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 1);
    }
  } catch {
    /* no sound: the words still change */
  }
}

// ---- the pomodoro

export interface PomoWords {
  focus: string;
  rest: string;
}
export const DEFAULT_WORDS: PomoWords = { focus: 'Focus', rest: 'Rest' };

export interface PomoView {
  root: HTMLElement;
  draw: (now: number) => void;
  /** A state that changed elsewhere (another tab). */
  take: (s: PomoState) => void;
}

/**
 * A pomodoro. `save` keeps the state (on this device); `initial` is what was kept, read later (null: fresh).
 * The words say what the phase is; the ring fills; the dots are the rounds.
 */
export function pomodoroView(o: { config: PomoConfig; look: FocusLook; words: PomoWords; chime: boolean; save: (s: PomoState) => void }): PomoView {
  let state: PomoState = { phase: 'focus', round: 1, spent: 0, since: null };
  const root = part('div', 'pomodoro');
  root.setAttribute('role', 'timer');
  const ring = ringFace(o.look);
  const text = part('div', 'text');
  const label = part('span', 'phase');
  const value = part('span', 'value');
  const dots = part('span', 'rounds');
  const controls = part('span', 'controls');
  const go = button('▶', 'Start', () => change(startPause(state, Date.now())));
  const next = button('⏭', 'Skip to the next part', () => change(skip(o.config, state)));
  const again = button('↺', 'Start this part again', () => change(resetPhase(state)));
  controls.append(go, next, again);
  text.append(label, value, dots, controls);
  root.append(ring.el, text);

  const phaseWords = (p: Phase) => (p === 'focus' ? o.words.focus : p === 'rest' ? o.words.rest : `Long ${o.words.rest.toLowerCase()}`);
  const change = (s: PomoState) => {
    state = s;
    o.save(state);
    draw(Date.now());
  };
  const draw = (now: number) => {
    const caught = catchUp(o.config, state, now);
    if (caught.ended.length) {
      state = caught.state;
      o.save(state);
      if (o.chime) chime();
    }
    const running = state.since !== null;
    const set = (n: Node & { textContent: string | null }, s: string) => n.textContent !== s && (n.textContent = s);
    set(label, running || state.spent ? phaseWords(state.phase) : state.phase === 'focus' && state.round === 1 ? `Ready to ${o.words.focus.toLowerCase()}?` : `Next: ${phaseWords(state.phase).toLowerCase()}`);
    set(value, clock(remaining(o.config, state, now)));
    set(dots, Array.from({ length: o.config.rounds }, (_, i) => (i < state.round - (state.phase === 'focus' ? 1 : 0) ? '●' : '○')).join(' '));
    dots.setAttribute('aria-label', `Round ${state.round} of ${o.config.rounds}`);
    ring.set(progress(o.config, state, now));
    root.setAttribute('data-ww-phase', state.phase);
    root.toggleAttribute('data-ww-running', running);
    set(go, running ? '❚❚' : '▶');
    go.title = running ? 'Pause' : 'Start';
    go.setAttribute('aria-label', go.title);
    root.setAttribute('aria-label', `${phaseWords(state.phase)}: ${clock(remaining(o.config, state, now))} left`);
  };
  const take = (s: PomoState) => {
    state = s;
    draw(Date.now());
  };
  draw(Date.now());
  return { root, draw, take };
}

/** How long one full cycle takes, for a line of help ("4 × 25 min with 5 min rests"). */
export const cycleWords = (c: PomoConfig): string => `${c.rounds} × ${c.focus} min, ${c.rest} min rests, then ${c.longRest} min`;

// ---- today's time

/** "12 min here today", and a list of today's sites under a button. `load` reads the store; `host` is this page's. */
/**
 * Today's time on this site. `counting`: 'on' shows it; 'ask' asks whether to count ("time today" on a design, the first
 * time); 'off' says it is not counted. `answer` (a design's): the person's yes or no, also "Turn on" and "Stop counting".
 */
export function timeTodayView(o: { top: number; words: string; host: string; counting: 'on' | 'ask' | 'off'; answer?: (yes: boolean) => void }): { root: HTMLElement; show: (store: TimeStore, now: number) => void } {
  const root = part('div', 'today');
  const line = part('span', 'value');
  const open = button('Today ▾', 'Show today’s sites', () => {
    const shown = list.hidden;
    list.hidden = !shown;
    open.textContent = shown ? 'Today ▴' : 'Today ▾';
    open.setAttribute('aria-expanded', String(shown));
  });
  open.setAttribute(PART_ATTR, 'open');
  open.setAttribute('aria-expanded', 'false');
  const list = part('ol', 'list');
  list.hidden = true;
  const note = part('span', 'note');
  const choices = part('div', 'choices');
  root.append(line, note, choices, open, list);
  const show = (store: TimeStore, now: number) => {
    note.hidden = choices.hidden = true;
    if (o.counting === 'ask') {
      line.textContent = 'Count your time on this site?';
      note.textContent = 'Web Whimsy keeps it in this browser only; nothing is sent anywhere.';
      choices.replaceChildren(personButton('Count my time', () => o.answer?.(true)), personButton('No thanks', () => o.answer?.(false)));
      note.hidden = choices.hidden = false;
      open.hidden = list.hidden = true;
      return;
    }
    if (o.counting === 'off') {
      line.textContent = 'Not counting time here.';
      if (o.answer) choices.replaceChildren(personButton('Turn on', () => o.answer?.(true)));
      choices.hidden = !o.answer;
      open.hidden = list.hidden = true;
      return;
    }
    open.hidden = false;
    const day = dayKey(now);
    const here = store[day]?.[o.host] ?? 0;
    line.textContent = `${o.words || 'Here today'}: ${minutesText(here)}`;
    const top = topSites(store, day, o.top);
    const most = top[0]?.[1] ?? 1;
    list.replaceChildren(
      ...(top.length
        ? top.map(([host, s]) => {
            const li = document.createElement('li');
            const name = part('span', 'site', siteName(host));
            const bar = part('span', 'bar');
            bar.style.setProperty('--ww-share', String(Math.max(0.04, s / most)));
            const mins = part('span', 'mins', minutesText(s));
            if (host === o.host) li.setAttribute('data-ww-here', '');
            li.append(name, bar, mins);
            return li;
          })
        : [part('li', 'empty', 'Nothing counted yet today.')]),
      // (stopping forgets what was counted here)
      ...(o.answer ? [stopItem(() => o.answer?.(false))] : []),
    );
  };
  return { root, show };
}

export const readTimes = async (key: string): Promise<TimeStore> => {
  try {
    return cleanTimes((await chrome.storage.local.get(key))[key]);
  } catch {
    return {};
  }
};
