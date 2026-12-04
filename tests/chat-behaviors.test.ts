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
ok('read: a behaviour that is not a built-in one is not used, and said', items.length === 7 && items.filter((i) => i.problem).length === 1 && /javascript" is not one of the built-in behaviours/.test(items.find((i) => i.problem)?.problem ?? ''), items);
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

// models sometimes send nested fields as JSON text: read the same; an unknown kind of element still adds one
const asText = readChatBehaviors(JSON.stringify([{ selector: 'header', add: JSON.stringify({ kind: 'chip', position: 'inside' }), behavior: JSON.stringify({ type: 'timer', countUp: true }) }]));
const fromText = behaviorEdits(asText, found);
ok('behaviours sent as JSON text are read like objects; an unknown element kind adds a text element', fromText.edits.length === 1 && fromText.edits[0].insert?.kind === 'text' && fromText.edits[0].behavior?.type === 'timer' && !fromText.problems.length, fromText);
const unreadable = behaviorEdits(readChatBehaviors([{ selector: 'header', behavior: 'tick please' }, { behavior: { type: 'clock' } }]), found);
ok('nothing is dropped silently: no behaviour, or no selector, is said', !unreadable.edits.length && unreadable.problems.length === 2 && /no behaviour given for header/.test(unreadable.problems[0]) && /without a selector/.test(unreadable.problems[1]), unreadable.problems);

// however the model writes the behaviour: in add, British spelling, just its type, or settings on the item itself
const shapes = [
  { selector: 'header', add: { kind: 'button', position: 'inside', behavior: { type: 'timer', countUp: true } } },
  { selector: 'header', add: { kind: 'button', position: 'inside' }, behaviour: { type: 'timer', countUp: true } },
  { selector: 'header', add: { kind: 'button', position: 'inside' }, behavior: 'clock' },
  { selector: 'header', add: { kind: 'button', position: 'inside' }, type: 'timer', countUp: true },
];
const read = shapes.map((x) => behaviorEdits(readChatBehaviors([x]), found));
ok('a behaviour is read in add, as behaviour, as just its type, or as settings on the item', read.every((r) => r.edits.length === 1 && !r.problems.length) && (read[3].edits[0].behavior as any)?.minutes === 0, read.map((r) => r.problems));
const told = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button' }, tick: true }]), found);
ok('one it still cannot read says which fields it sent', told.problems[0] === 'no behaviour given for header (it sent: selector, add, tick)', told.problems);

// the site's own links and buttons: a behaviour takes over their click (the logo can link elsewhere); fields never
const logo = new Map<string, Found | null>([['a#logo', { target: target('a#logo', 'a'), label: 'Link', origin: 'site', count: 1 }], ['input#search', { target: target('input#search', 'input'), label: 'Field', origin: 'site', count: 1, field: true }]]);
const onLogo = behaviorEdits(readChatBehaviors([{ selector: 'a#logo', behavior: { type: 'link', url: 'https://www.wikipedia.org/' } }]), logo);
ok('a behaviour on the site\'s own link is saved: the logo links to Wikipedia', onLogo.edits.length === 1 && (onLogo.edits[0].behavior as any)?.url === 'https://www.wikipedia.org/' && !onLogo.problems.length, onLogo.problems);
const onField = behaviorEdits(readChatBehaviors([{ selector: 'input#search', behavior: { type: 'copy', text: 'x' } }]), logo);
const inField = behaviorEdits(readChatBehaviors([{ selector: 'input#search', add: { kind: 'text', position: 'inside' }, behavior: { type: 'clock' } }]), logo);
ok('…but never on a field, or inside one: said, with what to do instead', !onField.edits.length && !inField.edits.length && /input#search is a field .* add an element before or after it/.test(onField.problems[0] ?? '') && inField.problems.length === 1, [onField.problems, inField.problems]);
const besideField = behaviorEdits(readChatBehaviors([{ selector: 'input#search', add: { kind: 'button', position: 'after', text: 'Clear' }, behavior: { type: 'copy', text: 'x' } }]), logo);
ok('…while an element added beside a field works', besideField.edits.length === 1 && !besideField.problems.length, besideField.problems);

// a behaviour as a list of one, or as words ("link: https://…"); one still unreadable is quoted in the message
const asList = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button', position: 'after', text: 'Wikipedia' }, behavior: [{ type: 'link', url: 'https://www.wikipedia.org/' }] }]), found);
const asWords = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button', position: 'after', text: 'Wikipedia' }, behavior: 'link: https://www.wikipedia.org/' }]), found);
ok('a behaviour as a list of one, or as its type and address in words', [asList, asWords].every((r) => r.edits.length === 1 && (r.edits[0].behavior as any)?.url === 'https://www.wikipedia.org/' && !r.problems.length), [asList.problems, asWords.problems]);
const quoted = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button' }, behavior: 'open wikipedia' }]), found);
ok('one it cannot read is quoted, so the shape can be seen', /behavior was string "open wikipedia"/.test(quoted.problems[0] ?? ''), quoted.problems);

// found by its type wherever it is: another field name with settings in "settings", or "Scroll to" as words
const other = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button', position: 'after', text: 'Wiki' }, does: { action: 'link', settings: { url: 'https://www.wikipedia.org/' } } }]), found);
const spaced = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button', position: 'after', text: 'Top' }, behavior: 'Scroll to top', to: 'top' }]), found);
ok('a behaviour under another name, with its settings in "settings"; a type written with spaces', other.edits[0]?.behavior?.type === 'link' && (other.edits[0].behavior as any).url === 'https://www.wikipedia.org/' && spaced.edits[0]?.behavior?.type === 'scroll_to', [other.problems, spaced.problems]);
const words = behaviorEdits(readChatBehaviors([{ selector: 'header', add: { kind: 'button', position: 'after', text: 'Copy' } }]), found);
ok('an element\'s own words are never taken for a behaviour ("Copy" is its text, not the copy behaviour)', !words.edits.length && /no behaviour given/.test(words.problems[0] ?? ''), words);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
