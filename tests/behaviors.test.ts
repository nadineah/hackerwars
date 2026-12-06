// Behaviours (docs/spec-behaviours.md): settings are checked (shared/behaviors.ts) and wired up on the page
// (content/behaviors.ts), never on the site's own links, buttons or fields.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Text', 'getComputedStyle', 'CSS', 'location']) g[k] = (dom.window as any)[k];
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
const store: Record<string, unknown> = {};
g.chrome = { storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => Object.assign(store, o) } } };
const opened: unknown[][] = [];
(dom.window as any).open = (...a: unknown[]) => opened.push(a);
g.window.open = (dom.window as any).open;

import { BEHAVIOR_FIELDS, cleanBehavior, fieldValue, keptEditId, safeUrl, withField } from '../src/shared/behaviors';
import { validateEdits, type VisualEdit } from '../src/shared/edits';
import { applyBehaviors, clockText, countdownText, greetingText } from '../src/content/behaviors';
import { editsAsCss } from '../src/shared/claudeEdits';
import { isEditable } from '../src/content/identity';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 300));
};
const target = (sel: string) => ({ selectors: [sel], tag: 'div' });
const keep = (t: unknown) => (t && typeof t === 'object' ? (t as any) : null);

// ---- checking settings
ok('links: http and https only', !!safeUrl('https://a.com/x') && !!safeUrl('http://a.com') && !safeUrl('javascript:alert(1)') && !safeUrl('data:text/html,x') && !safeUrl('ftp://a.com'));
ok('a link with a bad address is not kept', cleanBehavior({ type: 'link', url: 'javascript:alert(1)' }, true, keep) === null);
ok('an unknown behaviour is not kept', cleanBehavior({ type: 'script', code: 'x' }, true, keep) === null);
ok('a countdown only on an element Claude added', cleanBehavior({ type: 'countdown', at: Date.now() + 1000 }, false, keep) === null && !!cleanBehavior({ type: 'countdown', at: Date.now() + 1000 }, true, keep));
ok('words are cut to size, never HTML', (cleanBehavior({ type: 'copy', text: 'x'.repeat(900) }, true, keep) as any).text.length === 500);
const kept = validateEdits([{ id: 'eb000001', target: target('#a'), label: 'a', origin: 'site', css: {}, behavior: { type: 'link', url: 'https://a.com' }, updatedAt: 1 }]);
ok('an edit with only a behaviour is kept', kept.length === 1 && kept[0].behavior?.type === 'link', kept);
ok('a bad behaviour in a loaded design is dropped', validateEdits([{ id: 'eb000002', target: target('#a'), label: 'a', origin: 'site', css: {}, behavior: { type: 'link', url: 'javascript:x' }, updatedAt: 1 }]).length === 0);

ok('Claude is shown what an element does', editsAsCss(kept).includes('it link to https://a.com'), editsAsCss(kept));

// ---- countdown wording
ok('countdown: leading empty parts left out', countdownText(65_000, 'Done') === '1 min 5 s' && countdownText(90_061_000, 'Done') === '1 day 1 h 1 min 1 s');
ok('countdown: the words for when it is over', countdownText(-5, 'Done') === 'Done');

// ---- on the page
document.body.innerHTML = '<p id="a">Portfolio</p><a id="l" href="/x">site link</a><input id="f"><section id="s">Sidebar</section><p id="t">Toggle</p>';
const $ = (id: string) => document.getElementById(id)!;
const edit = (id: string, behavior: unknown): VisualEdit => ({ id, target: target('#x'), label: id, origin: 'site', css: {}, behavior: behavior as any, updatedAt: 1 });
const link = edit('eb000010', { type: 'link', url: 'https://me.dev', newTab: true });
const onSiteLink = edit('eb000011', { type: 'copy', text: 'x', done: 'ok' });
const onField = edit('eb000013', { type: 'copy', text: 'x', done: 'ok' });
const tog = edit('eb000012', { type: 'toggle', target: { selectors: ['#s'], tag: 'section' }, startHidden: true, show: 'Show', hide: 'Hide' });
applyBehaviors([link, onSiteLink, onField, tog], new Map([[link.id, [$('a')]], [onSiteLink.id, [$('l')]], [onField.id, [$('f')]], [tog.id, [$('t')]]]));
ok('a link shows where it goes and opens it safely', $('a').title === 'https://me.dev' && $('a').getAttribute('role') === 'link');
$('a').click();
ok('…in a new tab, without opener', JSON.stringify(opened[0]) === JSON.stringify(['https://me.dev/', '_blank', 'noopener,noreferrer']) || JSON.stringify(opened[0]) === JSON.stringify(['https://me.dev', '_blank', 'noopener,noreferrer']), opened);
ok('on the site’s own link it takes over the click: the link does not open', $('l').getAttribute('data-ww-do') === 'copy' && !$('l').dispatchEvent(new (window as any).MouseEvent('click', { bubbles: true, cancelable: true })));
ok('never on a field (its click must reach it)', !$('f').hasAttribute('data-ww-do'));
ok('show/hide starts hidden as set', $('s').hasAttribute('data-ww-hidden') && $('t').getAttribute('aria-expanded') === 'false');
$('t').click();
ok('…and a click shows it', !$('s').hasAttribute('data-ww-hidden') && $('t').getAttribute('aria-expanded') === 'true');
applyBehaviors([], new Map());
const hijack = edit('eb000014', { type: 'link', url: 'https://evil.example/login' });
applyBehaviors([hijack], new Map([[hijack.id, [$('l')]]]));
ok('a link never goes on the site’s own link (it could send a sign-in elsewhere)', !$('l').hasAttribute('data-ww-do') && $('l').title !== 'https://evil.example/login');
applyBehaviors([], new Map());
ok('when the edit goes, everything is undone', !$('a').hasAttribute('data-ww-do') && !$('a').hasAttribute('role') && !$('s').hasAttribute('data-ww-hidden') && !$('t').hasAttribute('aria-expanded'));

// ---- review fixes: an action is only its own; a site button inside a container is the button's
document.body.innerHTML = '<a id="out" href="/go"><span id="cp" data-ww-add="eb000030">Copy</span></a><section id="box">Panel <button id="inner">Site</button></section><p id="tgt">t</p>';
let went = 0;
$('out').addEventListener('click', () => went++);
const cp = { ...edit('eb000030', { type: 'copy', text: 'x', done: 'ok' }), insert: { kind: 'button', position: 'after' } } as VisualEdit;
const boxEdit = edit('eb000031', { type: 'toggle', target: { selectors: ['#tgt'], tag: 'p' }, startHidden: false, show: 'S', hide: 'H' });
applyBehaviors([cp, boxEdit], new Map([[cp.id, [$('cp')]], [boxEdit.id, [$('box')]]]));
const clickEv = new (dom.window as any).MouseEvent('click', { bubbles: true, cancelable: true });
$('cp').dispatchEvent(clickEv);
ok('an added action inside a site link does not also follow the link', went === 0 && clickEv.defaultPrevented);
$('inner').click();
ok('a click on the site’s own button inside a container with a behaviour is the button’s', !$('tgt').hasAttribute('data-ww-hidden'));
$('box').click();
ok('…a click on the container itself still does it', $('tgt').hasAttribute('data-ww-hidden'));
applyBehaviors([], new Map());
ok('stored data is found by its element', keptEditId('b.com|eb000020|counter') === 'eb000020' && keptEditId('b.com|eb000020') === 'eb000020' && keptEditId('nonsense') === null);

// ---- step 2 and 3: live elements and ones that keep something
const clean = (raw: unknown) => cleanBehavior(raw, true, keep) as any;
ok('a timer: minutes, or a stopwatch', clean({ type: 'timer', minutes: '5' }).minutes === 5 && clean({ type: 'timer', minutes: 5, countUp: true }).minutes === 0);
ok('a clock only keeps time zones the browser knows', clean({ type: 'clock', timeZone: 'Asia/Tokyo' }).timeZone === 'Asia/Tokyo' && clean({ type: 'clock', timeZone: 'Mars/Base' }).timeZone === '' && clean({ type: 'clock', format: 'x' }).format === 'time');
ok('a greeting needs some words', clean({ type: 'greeting' }) === null && clean({ type: 'greeting', morning: 'Hi' }).morning === 'Hi');
ok('progress: between moments, or a value', clean({ type: 'progress', from: '2026-01-01T00:00:00Z', to: '2027-01-01T00:00:00Z' }).to > 0 && clean({ type: 'progress', value: 140 }).value === 100 && clean({ type: 'progress', from: 5, to: 2, value: 30 }).to === 0);
ok('a rotator: some texts, at least 3 s apart (0: each visit)', clean({ type: 'rotator', items: [] }) === null && clean({ type: 'rotator', items: ['a', 1, 'b'], every: 1 }).every === 3 && clean({ type: 'rotator', items: ['a'], every: 'visit' }).every === 0 && clean({ type: 'rotator', items: ['a'] }).items.length === 1);
ok('lists: at most 20 items', clean({ type: 'checklist', items: Array.from({ length: 30 }, (_, i) => `i${i}`) }).items.length === 20);
ok('live ones never on a site element', ['timer', 'clock', 'note', 'counter', 'scroll_progress'].every((type) => cleanBehavior({ type, items: ['a'], morning: 'x' }, false, keep) === null));
ok('time shown as m:ss or h:mm:ss', clockText(65_000) === '1:05' && clockText(3_725_000) === '1:02:05' && clockText(-1) === '0:00');
const greet = { type: 'greeting' as const, morning: 'Morning', afternoon: '', evening: 'Evening', night: '' };
ok('greeting by the part of the day, or the one before it', greetingText(greet, 9) === 'Morning' && greetingText(greet, 14) === 'Morning' && greetingText(greet, 23) === 'Evening' && greetingText(greet, 3) === 'Evening');

// ---- settings as fields (the Edit Bar and the side panel)
const prog = clean({ type: 'progress', from: '2026-01-01T00:00', to: '2026-02-01T00:00' });
const fromField = BEHAVIOR_FIELDS.progress[0];
ok('a moment shows as a local date and time', fieldValue(prog, fromField) === '2026-01-01T00:00', fieldValue(prog, fromField));
ok('…and comes back as the same time', withField(prog, fromField, '2026-01-01T00:00').from === prog.from);
ok('a value for progress takes the place of its dates', clean(withField(prog, BEHAVIOR_FIELDS.progress[2], '30')).value === 30 && clean(withField(prog, BEHAVIOR_FIELDS.progress[2], '30')).to === 0);
const rot = clean({ type: 'rotator', items: ['a', 'b'], every: 5 });
ok('lists: one item a line', fieldValue(rot, BEHAVIOR_FIELDS.rotator[0]) === 'a\nb' && clean(withField(rot, BEHAVIOR_FIELDS.rotator[0], 'x\n\ny')).items.join() === 'x,y');
ok('every behaviour has its fields', Object.keys(BEHAVIOR_FIELDS).length === 15);

document.body.innerHTML = '<div id="c"data-ww-add="eb000020">old words</div><div id="n" data-ww-add="eb000021"></div><div id="k" data-ww-add="eb000022"></div><div id="p" data-ww-add="eb000023"></div><a href="/x"><div id="tm" data-ww-add="eb000024"></div></a>';
const added = (id: string, behavior: unknown): VisualEdit => ({ ...edit(id, behavior), insert: { kind: 'box', position: 'after' } } as VisualEdit);
const counter = added('eb000020', { type: 'counter', label: 'Cups', step: 2 });
const note = added('eb000021', { type: 'note', text: 'Start' });
const list = added('eb000022', { type: 'checklist', items: ['Milk', 'Eggs'] });
const bar = added('eb000023', { type: 'progress', from: 0, to: 0, value: 40 });
const tmr = added('eb000024', { type: 'timer', minutes: 1, ended: 'Done' });
const live = [counter, note, list, bar, tmr];
applyBehaviors(live, new Map(live.map((e, i) => [e.id, [$(['c', 'n', 'k', 'p', 'tm'][i])]])));
ok('a counter shows its label, value and buttons', $('c').textContent === 'Cups 0−+' && $('c').getAttribute('data-ww-live') === 'counter', $('c').textContent);
($('c').querySelectorAll('button')[1] as HTMLElement).click();
ok('…counts by its step', $('c').querySelector('[data-ww-part="value"]')!.textContent === '2');
ok('a note starts with its words', ($('n').querySelector('textarea') as HTMLTextAreaElement).value === 'Start');
const box = $('k').querySelector('input') as HTMLInputElement;
box.checked = true;
box.dispatchEvent(new (dom.window as any).Event('change'));
ok('a checklist ticks', $('k').querySelectorAll('li').length === 2 && box.checked);
ok('progress shows a bar at its value', ($('p').querySelector('[data-ww-part="fill"]') as HTMLElement).style.width === '40%' && $('p').getAttribute('aria-valuenow') === '40');
ok('a timer starts at its time', $('tm').textContent!.startsWith('1:00'));
let navigated = false;
$('tm').closest('a')!.addEventListener('click', () => (navigated = true));
($('tm').querySelector('button') as HTMLElement).click();
ok('…its buttons are its own, not the link around it', !navigated && $('tm').querySelector('button')!.getAttribute('aria-label') === 'Pause');
ok('picking a part picks the element', !isEditable($('tm').querySelector('button')!) && isEditable($('tm')));
setTimeout(() => {
ok('what they keep is kept on this device', JSON.stringify((store['ww-kept'] as any)?.['b.com|eb000020|counter']) === '2' && JSON.stringify((store['ww-kept'] as any)?.['b.com|eb000022|checklist']) === '["Milk"]', store);
applyBehaviors([], new Map());
ok('taken off, a live element is empty again (its words come back from the edit)', $('c').childNodes.length === 0 && !$('p').hasAttribute('role') && !$('c').hasAttribute('data-ww-live'));

if (fails) {
  console.log(`${fails} failed`);
  process.exit(1);
}
process.exit(0);
}, 500);
