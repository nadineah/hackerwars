import { trialCss } from './apply';
import { loadArtFor } from './art';
import { pageLookup } from './editor';
import { nameOf } from './pictureShows';

/**
 * How the AI works on a page beyond looking at it (docs/spec-claude-agent.md): trying CSS without saving it, going through
 * the whole page, watching something move, measuring many things. The background takes the pictures. Everything goes back.
 */
export interface Step {
  text: string;
  /** What to photograph. */
  shot?: { x: number; y: number; w: number; h: number; dpr: number; fine: boolean };
  /** The stops of a tour (where it scrolls to) or a film (milliseconds). */
  stops?: number[];
}
const TRIAL_MS = 10 * 60_000;
const DELAY = 600;
const MAX_STOPS = 6;
const painted = (ms = 60): Promise<void> => new Promise((done) => setTimeout(done, ms + 34));

// ---- CSS being tried
let trial: CSSStyleSheet | null = null;
let trialTimer = 0;

export function endTrial(): void {
  window.clearTimeout(trialTimer);
  if (trial) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== trial);
  trial = null;
}

async function tryCss(css: string): Promise<Step> {
  endTrial();
  if (!css.trim()) return { text: 'What you tried is off the page again.' };
  await loadArtFor(css);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(trialCss(css));
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  trial = sheet;
  // (whatever happens to the request, it does not stay)
  trialTimer = window.setTimeout(endTrial, TRIAL_MS);
  await painted(400);
  const { shot } = await pageLookup('screenshot', { view: true });
  return { text: 'On the page now, not saved:', shot };
}

// ---- going through the page
let wasAt: { el: Element; top: number } | null = null;

/** What scrolls: the page, or on some sites one big part of it. */
function scroller(): Element {
  const page = document.scrollingElement ?? document.documentElement;
  if (page.scrollHeight > innerHeight + 80) return page;
  let best: Element = page;
  let size = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (el.scrollHeight < el.clientHeight + 80 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (el.clientWidth * el.clientHeight > size) [best, size] = [el, el.clientWidth * el.clientHeight];
  }
  return best;
}

function tourStart(): Step {
  const el = scroller();
  wasAt = { el, top: el.scrollTop };
  const end = Math.max(0, el.scrollHeight - el.clientHeight);
  const screens = Math.ceil(end / (el.clientHeight * 0.9)) + 1;
  const n = Math.min(MAX_STOPS, screens);
  // a long page: its first screens as they follow each other, then further down, and its end
  const stops = Array.from({ length: n }, (_, i) => Math.round(screens <= MAX_STOPS ? (end * i) / Math.max(1, n - 1) : i < 3 ? i * el.clientHeight * 0.9 : end * ((i - 2) / (n - 3))));
  return { text: `The page is ${el.scrollHeight}px high (${screens} screens). From the top, at ${stops.join(', ')}px:`, stops };
}
async function tourAt(y: number): Promise<Step> {
  wasAt?.el.scrollTo({ top: y, behavior: 'instant' });
  await painted(500); // what loads as it comes into view
  return pageLookup('screenshot', { view: true });
}
function tourEnd(): void {
  wasAt?.el.scrollTo({ top: wasAt.top, behavior: 'instant' });
  wasAt = null;
}

// ---- watching it move
let film: { moving: Animation[]; area: Step['shot'] } | null = null;

/** Does something to the page under these rules, which are then gone again. */
async function under<T>(css: string, act: () => T | Promise<T>): Promise<T> {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    return await act();
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
  }
}

function find(selector: string): Element | null {
  try {
    return selector ? document.querySelector(selector) : null;
  } catch {
    return null;
  }
}

async function filmStart(moment: string, selector: string, at: unknown): Promise<Step> {
  filmEnd();
  const el = find(selector);
  if (selector && !el) return { text: `Nothing matches "${selector}" right now.` };
  if (moment === 'hover' && !el) return { text: 'Name what to point at with a selector.' };
  let said = '';
  if (moment === 'hover') {
    // its transitions are held back while it is pointed at, so that they can be watched from their start
    said = await under(`*,*::before,*::after{transition-delay:${DELAY}ms!important}`, async () => (await pageLookup('interact', { action: 'hover', selector })).text);
  } else {
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // what played as the page opened starts again
    if (moment === 'load') await under('*,*::before,*::after{animation-name:none!important}', () => void document.documentElement.offsetWidth);
  }
  const moving = document.getAnimations().filter((a) => a.playState !== 'finished' && !(moment !== 'hover' && a instanceof CSSTransition));
  for (const a of moving) a.pause();
  const r = el?.getBoundingClientRect();
  const around = 48;
  const [x, y] = r ? [Math.max(0, r.left - around), Math.max(0, r.top - around)] : [0, 0];
  const area = { x, y, w: (r ? Math.min(innerWidth, r.right + around) : innerWidth) - x, h: (r ? Math.min(innerHeight, r.bottom + around) : innerHeight) - y, dpr: devicePixelRatio || 1, fine: !!r && r.width < 500 };
  film = { moving, area };
  const here = moving.filter((a) => !el || el === (a.effect as KeyframeEffect | null)?.target || el.contains((a.effect as KeyframeEffect | null)?.target ?? null));
  const asked = (Array.isArray(at) ? at : []).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 20_000).slice(0, MAX_STOPS);
  const stops = asked.length ? asked : moment === 'hover' ? [0, 120, 260, 600] : moment === 'load' ? [0, 250, 600, 1400] : [0, 800, 1600, 2400];
  if (!here.length) return { text: `${said ? `${said} ` : ''}Nothing moves${el ? ' there' : ''}.`, stops: stops.slice(-1) };
  return { text: `${here.length} moving: ${[...new Set(here.map((a) => (a instanceof CSSAnimation ? a.animationName : a instanceof CSSTransition ? a.transitionProperty : 'animation')))].slice(0, 12).join(', ')}. At ${stops.join(', ')}ms:`, stops };
}
async function filmAt(ms: number): Promise<Step> {
  for (const a of film?.moving ?? []) {
    try {
      a.currentTime = a instanceof CSSTransition ? DELAY + ms : ms;
    } catch {
      /* it has gone */
    }
  }
  await painted();
  const r = await pageLookup('screenshot', { view: true });
  return { text: '', ...(r.shot ? { shot: film?.area ?? r.shot } : {}) };
}
function filmEnd(): void {
  for (const a of film?.moving ?? []) {
    try {
      a.play();
    } catch {
      /* it has gone */
    }
  }
  film = null;
}

// ---- measuring
function measure(selector: string, properties: unknown): Step {
  let all: Element[];
  try {
    all = [...document.querySelectorAll(selector)];
  } catch {
    return { text: `"${selector.slice(0, 100)}" is not a selector.` };
  }
  const names = (Array.isArray(properties) ? properties : []).map(String).filter((p) => /^-{0,2}[a-z][a-z0-9-]*$/i.test(p)).slice(0, 10);
  const shown = all.map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0);
  const rows = shown.slice(0, 40).map(({ el, r }) => {
    const cs = getComputedStyle(el);
    return `${nameOf(el).slice(0, 60)} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}${names.map((p) => `; ${p}: ${cs.getPropertyValue(p).trim().slice(0, 90)}`).join('')}`;
  });
  return { text: `${all.length} match, ${shown.length} with a size${shown.length > 40 ? '; the first 40' : ''}:\n${rows.join('\n')}`.slice(0, 9000) };
}

/** A request is over: nothing of it stays. */
export function putBack(): void {
  endTrial();
  filmEnd();
  if (wasAt) tourEnd();
}

const words = (v: unknown, most = 400): string => (typeof v === 'string' ? v.trim().slice(0, most) : '');
export async function workbench(name: string, input: Record<string, unknown>): Promise<Step | null> {
  switch (name) {
    case 'try':
      return tryCss(words(input.css, 60_000));
    case 'tryEnd':
      endTrial();
      return { text: '' };
    case 'tour':
      return tourStart();
    case 'tourAt':
      return tourAt(Number(input.at) || 0);
    case 'tourEnd':
      tourEnd();
      return { text: '' };
    case 'film':
      return filmStart(words(input.moment, 10), words(input.selector), input.at);
    case 'filmAt':
      return filmAt(Number(input.at) || 0);
    case 'filmEnd':
      filmEnd();
      return { text: '' };
    case 'measure':
      return measure(words(input.selector), input.properties);
    default:
      return null;
  }
}
