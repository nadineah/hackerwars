// The chat's built-in behaviours: read from its answer, then made element edits (like the Claude box's), checked the
// same way, with what could not be done said.
import { behaviorEdits, readChatBehaviors, selectorsOf, type Found } from '../src/shared/chatBehaviors';
import type { VisualEdit } from '../src/shared/edits';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 600));
};

const target = (sel: string, tag: string) => ({ selectors: [sel], tag });
const found = new Map<string, Found | null>([
  ['#banner', { target: target('#banner', 'div'), label: 'Banner', origin: 'site', count: 1 }],
  ['#faq', { target: target('#faq', 'section'), label: 'FAQ', origin: 'site', count: 1 }],
  ['header', { target: target('header', 'header'), label: 'Header', origin: 'site', count: 1 }],
  ['.card', { target: target('#c1', 'div'), label: 'Card', origin: 'site', count: 3 }],
  ['.missing', null],
]);

const items = readChatBehaviors([
  { selector: '#banner', behavior: { type: 'dismiss', remember: true } },
  { selector: 'header', add: { kind: 'text', position: 'inside', css: { 'font-weight': '700' } }, behavior: { type: 'clock', format: 'time' } },
  { selector: '#faq', add: { kind: 'button', position: 'before', text: 'FAQ' }, behavior: { type: 'toggle', target: '#faq', startHidden: true } },
  { selector: '.card', behavior: { type: 'link', url: 'https://example.com' } },
  { selector: '.missing', behavior: { type: 'copy', text: 'hi' } },
  { selector: '#banner', behavior: { type: 'javascript', code: 'alert(1)' } },
  { selector: 'header', behavior: { type: 'clock' } },
]);
ok('read: a behaviour that is not a built-in one is dropped', items.length === 6 && !items.some((i) => i.behavior !== 'none' && i.behavior.type === 'javascript'), items);
ok('the page is asked about the elements and the parts behaviours name, once each', JSON.stringify(selectorsOf(items).sort()) === JSON.stringify(['#banner', '#faq', '.card', '.missing', 'header'].sort()), selectorsOf(items));

const r = behaviorEdits(items, found);
const by = (pred: (e: VisualEdit) => boolean) => r.edits.find(pred);
const close = by((e) => e.behavior?.type === 'dismiss');
ok('a behaviour on an element: an edit of that element, the chat\'s', !!close && close.target.selectors[0] === '#banner' && !close.insert && close.by === 'claude' && close.label === 'Banner', close);
const clock = by((e) => e.behavior?.type === 'clock');
ok('a live one on an added element: placed inside the header, with its styles', !!clock && clock.insert?.kind === 'text' && clock.insert.position === 'inside' && clock.css['font-weight'] === '700' && clock.label === 'Added Clock', clock);
const toggle = by((e) => e.behavior?.type === 'toggle');
ok('a show/hide button: added before the part, the part it shows and hides as a target', !!toggle && toggle.insert?.kind === 'button' && toggle.text === 'FAQ' && toggle.behavior?.type === 'toggle' && (toggle.behavior as any).target.selectors[0] === '#faq' && (toggle.behavior as any).startHidden === true, toggle);
ok('what could not be done is said: several matches, nothing found, a live one with no added element', r.problems.some((p) => /\.card finds 3 elements/.test(p)) && r.problems.some((p) => /nothing on the page matches \.missing/.test(p)) && r.problems.some((p) => /Clock: .*live ones need an added element/.test(p)) && r.edits.length === 3, r.problems);

// the chat changes and removes behaviours it sees (the box's too), by the edit's own selector
const each = behaviorEdits(readChatBehaviors([{ selector: '.card', add: { kind: 'text', position: 'after' }, behavior: { type: 'counter', label: 'Likes' } }]), found);
ok('an added element next to each one a selector finds', each.edits[0]?.insert?.each === '.card' && !each.problems.length, each);
const box: VisualEdit = { id: 'e1a2b3c4', target: target('#banner', 'div'), label: 'Banner', origin: 'site', css: { color: 'red' }, behavior: { type: 'dismiss', remember: false }, updatedAt: 1, by: 'claude' };
const changed = behaviorEdits(readChatBehaviors([{ selector: '[data-ww-e~="e1a2b3c4"]', behavior: { type: 'dismiss', remember: true } }]), new Map(), [box]);
ok('a behaviour changed through its edit\'s selector: the same edit, its styles kept', changed.edits.length === 1 && changed.edits[0].id === box.id && (changed.edits[0].behavior as any)?.remember === true && changed.edits[0].css.color === 'red', changed);
const removed = behaviorEdits(readChatBehaviors([{ selector: '[data-ww-e~="e1a2b3c4"]', remove: true }]), new Map(), [box]);
ok('remove: the behaviour goes, the edit\'s styles stay', removed.edits.length === 1 && !removed.edits[0].behavior && removed.edits[0].css.color === 'red', removed);
const gone = behaviorEdits(readChatBehaviors([{ selector: '[data-ww-e~="e9999999"]', remove: true }]), new Map(), [box]);
ok('an edit that does not exist: said, nothing changes', gone.edits[0] === box && /no longer exists/.test(gone.problems[0] ?? ''), gone);
const unsafe = behaviorEdits(readChatBehaviors([{ selector: '#banner', behavior: { type: 'link', url: 'javascript:alert(1)' } }]), found);
ok('settings are checked like everywhere else: a script address is not a link', !unsafe.edits.length && unsafe.problems.length === 1, unsafe);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
