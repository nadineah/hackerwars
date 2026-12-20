// Focus tools (shared/focus.ts, content/focusView.ts, the pomodoro and time_today behaviours): the timer's phases,
// the time kept per site and day, checked settings, and the behaviours drawn on a page.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://www.youtube.com/watch' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'Text', 'getComputedStyle', 'CSS', 'location']) g[k] = (dom.window as any)[k];
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
const store: Record<string, unknown> = {};
g.chrome = { storage: { local: { get: async (k: string | string[]) => Object.fromEntries((Array.isArray(k) ? k : [k]).map((x) => [x, store[x]])), set: async (o: Record<string, unknown>) => Object.assign(store, o) } } };

import { addTime, answerCounting, catchUp, cleanPomo, cleanTimes, countsHere, dayKey, freshPomo, minutesText, normalizeFocus, remaining, siteName, skip, startPause, TIME_DAYS, topSites, type PomoConfig } from '../src/shared/focus';
import { BEHAVIOR_FIELDS, cleanBehavior, describeBehavior } from '../src/shared/behaviors';
import { applyBehaviors } from '../src/content/behaviors';
import type { VisualEdit } from '../src/shared/edits';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const MIN = 60_000;
const C: PomoConfig = { focus: 25, rest: 5, longRest: 15, rounds: 2 };

// ---- the timer
const t0 = 1_000_000;
let s = startPause(freshPomo(), t0);
ok('a started focus counts down from its minutes', remaining(C, s, t0 + 10 * MIN) === 15 * MIN);
let c = catchUp(C, s, t0 + 26 * MIN);
ok('when focus ends the rest starts by itself, from the moment focus ended', c.ended.join() === 'focus' && c.state.phase === 'rest' && c.state.since === t0 + 25 * MIN && remaining(C, c.state, t0 + 26 * MIN) === 4 * MIN, c);
c = catchUp(C, c.state, t0 + 31 * MIN);
ok('…and when the rest ends, the next focus waits for a press', c.ended.join() === 'rest' && c.state.phase === 'focus' && c.state.round === 2 && c.state.since === null, c);
s = startPause(c.state, t0 + 40 * MIN);
c = catchUp(C, s, t0 + 66 * MIN);
ok('after the last round comes the long rest', c.state.phase === 'long' && c.state.round === 2, c);
c = catchUp(C, c.state, t0 + 90 * MIN);
ok('…and after it the cycle starts again at round 1, paused', c.state.phase === 'focus' && c.state.round === 1 && c.state.since === null, c);
c = catchUp(C, startPause(freshPomo(), t0), t0 + 300 * MIN);
ok('a tab closed for hours catches up without running on forever', c.state.since === null && c.ended.length === 2, c);
const paused = startPause(startPause(freshPomo(), t0), t0 + 5 * MIN);
ok('a pause keeps what has run', paused.since === null && paused.spent === 5 * MIN && remaining(C, paused, t0 + 50 * MIN) === 20 * MIN);
ok('skipping focus goes to the rest, paused', skip(C, freshPomo()).phase === 'rest' && skip(C, { ...freshPomo(), round: 2 }).phase === 'long');
ok('a kept state is checked', cleanPomo({ phase: 'evil', round: 99, spent: -5, since: 'x' }).phase === 'focus' && cleanPomo({ round: 99 }).round === 12 && cleanPomo({ spent: -5 }).spent === 0 && cleanPomo({ since: 'x' }).since === null);

// ---- settings
const f = normalizeFocus({ widget: true, track: 'yes', look: 'dragon', focus: 9999, rest: 0, corner: 'tl' });
ok('focus settings are checked: unknown looks, out-of-range minutes, non-true switches', f.widget && !f.track && f.look === 'tomato' && f.focus === 180 && f.rest === 1 && f.corner === 'tl' && f.chime, f);
ok('off unless switched on', !normalizeFocus(undefined).widget && !normalizeFocus(undefined).track);

// ---- time per site
let times = {};
for (let i = 0; i < TIME_DAYS + 3; i++) times = addTime(times, `2026-11-${String(10 + i).padStart(2, '0')}`, 'www.a.com', 60);
ok(`only the last ${TIME_DAYS} days are kept`, Object.keys(times).length === TIME_DAYS && !('2026-11-10' in times));
times = addTime(addTime(addTime({}, '2026-12-13', 'www.youtube.com', 600), '2026-12-13', 'news.b.org', 120), '2026-12-13', 'www.youtube.com', 30);
ok('time adds up per site, most first', JSON.stringify(topSites(times, '2026-12-13', 5)) === '[["www.youtube.com",630],["news.b.org",120]]');
ok('the store read back is checked: no odd days, hosts or values', JSON.stringify(cleanTimes({ 'not a day': { a: 1 }, '2026-12-13': { 'a.com': 'x', 'b.com': -1, 'c.com': 12.6 } })) === '{"2026-12-13":{"c.com":13}}');
ok('words for people', minutesText(30) === 'under a minute' && minutesText(12 * 60) === '12 min' && minutesText(65 * 60) === '1 h 5 min' && minutesText(120 * 60) === '2 h' && siteName('www.youtube.com') === 'youtube.com');
ok('a day is the person\'s own day', /^\d{4}-\d{2}-\d{2}$/.test(dayKey(Date.now())));

// ---- as behaviours (settings from a model are plain values, checked)
const none = () => null;
const pb = cleanBehavior({ type: 'pomodoro', focus: 50, rest: '10', look: 'plant', focusWords: '  Deep   work ', restWords: '', chime: false, code: 'alert(1)' }, true, none);
ok('a pomodoro behaviour keeps only checked settings', JSON.stringify(pb) === JSON.stringify({ type: 'pomodoro', focus: 50, rest: 10, longRest: 15, rounds: 4, look: 'plant', focusWords: 'Deep work', restWords: 'Rest', chime: false }), pb);
ok('live ones only on elements Web Whimsy added', cleanBehavior({ type: 'pomodoro' }, false, none) === null && cleanBehavior({ type: 'time_today' }, false, none) === null);
const tb = cleanBehavior({ type: 'time_today', top: 50, words: 'Today on this site' }, true, none);
ok('time_today: at most 10 sites', JSON.stringify(tb) === JSON.stringify({ type: 'time_today', top: 10, words: 'Today on this site' }), tb);
ok('both have fields for the panel and a description', BEHAVIOR_FIELDS.pomodoro.length === 8 && BEHAVIOR_FIELDS.time_today.length === 2 && /focus timer/.test(describeBehavior(pb!)) && /today/.test(describeBehavior(tb!)));

// ---- on the page
void (async () => {
const added = (id: string, behavior: unknown): VisualEdit => ({ id, target: { selectors: [`#${id}`], tag: 'div' }, css: {}, insert: { tag: 'div', position: 'beforeend', parent: { selectors: ['body'], tag: 'body' } }, behavior } as unknown as VisualEdit);
document.body.innerHTML = '<div id="e1a2b3c4"></div><div id="e5d6e7f8"></div>';
const p1 = document.getElementById('e1a2b3c4')!;
const p2 = document.getElementById('e5d6e7f8')!;
store['ww-time'] = { [dayKey(Date.now())]: { 'www.youtube.com': 1500, 'mail.c.com': 300 } };
store['ww-focus'] = { track: true };
applyBehaviors([added('e1a2b3c4', pb), added('e5d6e7f8', tb)], new Map([['e1a2b3c4', [p1]], ['e5d6e7f8', [p2]]]));
await new Promise((r) => setTimeout(r, 30));
const value = p1.querySelector('[data-ww-part="value"]')?.textContent;
ok('a pomodoro on the page: ring, words, time, rounds and its buttons', !!p1.querySelector('[data-ww-part="face"] circle') && value === '50:00' && p1.querySelectorAll('[data-ww-part="controls"] button').length === 3 && /Ready to deep work/.test(p1.textContent ?? ''), p1.textContent);
(p1.querySelector('[data-ww-part="controls"] button') as HTMLButtonElement).click();
await new Promise((r) => setTimeout(r, 450));
const keptAll = store['ww-kept'] as Record<string, any> | undefined;
const keptState = keptAll && Object.entries(keptAll).find(([k]) => k.endsWith('|pomodoro'))?.[1];
ok('starting it keeps its state on this device (a reload carries on)', !!keptState && typeof keptState.since === 'number', keptAll);
ok('time today on the page: this site\'s minutes and a closed list of today\'s sites', /Today on this site: 25 min/.test(p2.textContent ?? '') && (p2.querySelector('[data-ww-part="list"]') as HTMLElement).hidden && p2.querySelectorAll('[data-ww-part="list"] li:not([data-ww-part="stop"])').length === 2 && !!p2.querySelector('li[data-ww-here]') && /Stop counting/.test(p2.querySelector('[data-ww-part="stop"]')?.textContent ?? ''), p2.textContent);
store['ww-focus'] = { track: false };
document.body.innerHTML = '<div id="e9a9b9c9"></div>';
const p3 = document.getElementById('e9a9b9c9')!;
applyBehaviors([added('e9a9b9c9', tb)], new Map([['e9a9b9c9', [p3]]]));
await new Promise((r) => setTimeout(r, 30));
ok('not agreed to yet: the design asks, and lists nothing', /Count your time on this site\?/.test(p3.textContent ?? '') && /in this browser only/.test(p3.textContent ?? '') && !p3.querySelector('li'), p3.textContent);
const choice = (name: string) => [...p3.querySelectorAll('[data-ww-part="choice"]')].find((x) => x.textContent === name) as HTMLButtonElement | undefined;
ok('...with Count my time and No thanks', !!choice('Count my time') && !!choice('No thanks'));
choice('Count my time')!.click();
await new Promise((r) => setTimeout(r, 30));
ok('...a click made by a script is not an answer', normalizeFocus(store['ww-focus']).sites.length === 0 && /Count your time/.test(p3.textContent ?? ''));

// the person's answer (a real click calls answerCounting)
store['ww-time'] = { [dayKey(Date.now())]: { 'www.youtube.com': 600, 'news.example': 300 } };
await answerCounting('www.youtube.com', true);
const yes = normalizeFocus(store['ww-focus']);
ok('yes: this site is counted, and no other', countsHere(yes, 'www.youtube.com') && !countsHere(yes, 'news.example') && !yes.track);
await answerCounting('www.youtube.com', false);
const no = normalizeFocus(store['ww-focus']);
ok('no (or Stop counting): not counted, not asked again, and what was counted here is forgotten', !countsHere(no, 'www.youtube.com') && no.declined.includes('www.youtube.com') && store['ww-time'][dayKey(Date.now())]['www.youtube.com'] === undefined && store['ww-time'][dayKey(Date.now())]['news.example'] === 300, store['ww-time']);
document.body.innerHTML = '<div id="e9a9b9d0"></div>';
const p4 = document.getElementById('e9a9b9d0')!;
applyBehaviors([added('e9a9b9d0', tb)], new Map([['e9a9b9d0', [p4]]]));
await new Promise((r) => setTimeout(r, 30));
ok('...the design then says it is not counting, with Turn on', /Not counting time here/.test(p4.textContent ?? '') && [...p4.querySelectorAll('[data-ww-part="choice"]')].some((x) => x.textContent === 'Turn on'), p4.textContent);
ok('an old count-everything switch is still honoured', countsHere(normalizeFocus({ track: true }), 'any.example'));
ok('site lists are checked', normalizeFocus({ sites: ['ok.example', 'bad host', 3, 'ok.example'] }).sites.join() === 'ok.example');

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
})();
