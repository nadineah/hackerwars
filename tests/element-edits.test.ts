// Claude and the editor on the same element edits: shown to Claude as CSS, its rules for them read back into the edits,
// the safety net's values applied; and the version helpers that keep hand edits in the history.
import { applyClaims, editsAsCss, takeEditRules } from '../src/shared/claudeEdits';
import type { VisualEdit } from '../src/shared/edits';
import { appliedMessages, designHistoryNote, editChanges, editsSinceVersion, hasStart, historyLabel, versionCount, versionName, versionNumber } from '../src/shared/revisions';
import type { ChatMessage, Conversation } from '../src/shared/types';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};

const edit = (id: string, css: Record<string, string>, more: Partial<VisualEdit> = {}): VisualEdit => ({ id, target: { selectors: ['h1'], tag: 'h1' }, label: 'Heading', origin: 'site', css, updatedAt: 1, ...more });
const h = edit('e1a2b3c4', { color: '#333', padding: '24px' });
const card = edit('e9f8d7c6', { 'box-shadow': '0 2px 8px black' }, { label: 'Card', by: 'claude', target: { selectors: ['.card'], tag: 'div', all: '.card' } });
const before = edit('e5555555', { content: '"★"' }, { label: 'Decoration', target: { selectors: ['h1'], tag: 'h1', pseudo: '::before' } });

// ---------- what Claude sees
const shown = editsAsCss([h, card]);
ok('each edit is one rule with the selector the page uses, what it is and who changed it last', shown.includes('[data-ww-e~="e1a2b3c4"] /* Heading, by user */ { color: #333; padding: 24px }') && shown.includes('/* Card, by Claude */'), shown);
ok('one short line of instruction, nothing more', shown.split('\n')[0].startsWith('/* Element edits') && shown.split('\n').length === 3, shown);
ok('no element edits: nothing is added', editsAsCss([]) === '' && editsAsCss(undefined) === '');
const long = editsAsCss([edit('e1a2b3c4', { color: 'red', 'background-image': `url("data:image/png;base64,${'A'.repeat(200)}")` })]);
ok('a long value is not shown (so it can never be copied back cut short); it is named instead', !long.includes('AAAA') && long.includes('also background-image (long, not shown)'), long);
const many = editsAsCss(Array.from({ length: 35 }, (_, i) => edit(`e${(0x100000 + i).toString(16)}`, { color: 'red' })));
ok('at most 30 are shown; the rest are said to stay as they are', many.split('\n').length === 32 && many.includes('5 more element edits not shown'), many.split('\n').length);

// ---------- Claude's rules read back
const css = `body{color:red}\n[data-ww-e~="e1a2b3c4"] { color: #1d4ed8 !important; padding: revert-layer }\n.x{margin:0}`;
const r = takeEditRules(css, [h, card]);
ok('a rule for an edit changes it: new values set, revert-layer takes one out', r.edits[0].css.color === '#1d4ed8' && !('padding' in r.edits[0].css), r.edits[0]);
ok("the changed edit is Claude's now; the other edit is untouched", r.edits[0].by === 'claude' && r.edits[1] === card);
ok('the rule leaves the stylesheet; everything else stays', !r.css.includes('data-ww-e') && r.css.includes('body{color:red}') && r.css.includes('.x{margin:0}'), r.css);
ok('the values it set or took out are known (the safety net leaves them alone)', r.touched.has('e1a2b3c4|color') && r.touched.has('e1a2b3c4|padding'));
const copied = takeEditRules(`[data-ww-e~="e1a2b3c4"] /* Heading, by user */ { color: #333; padding: 24px }`, [h]);
ok('a rule copied unchanged (a full redesign repeating the block) changes nothing', copied.edits[0] === h && !copied.touched.size && copied.css === '');
const all = takeEditRules(`[data-ww-e~="e1a2b3c4"] { all: revert-layer }`, [h, card]);
ok('all: revert-layer clears the edit', all.edits.length === 1 && all.edits[0].id === card.id, all.edits);
const unknown = takeEditRules(`[data-ww-e~="e0000000"] { color: red } p{color:blue}`, [h]);
ok('a rule for an edit that does not exist is dropped', unknown.edits[0] === h && !unknown.css.includes('e0000000') && unknown.css.includes('p{color:blue}'), unknown.css);
const nested = `@media (max-width: 600px) { [data-ww-e~="e1a2b3c4"] { color: red } }\n[data-ww-e~="e1a2b3c4"] p { color: red }`;
const routedNested = takeEditRules(nested, [h]);
ok('rules inside @media stay in the stylesheet; a rule for what is inside the element becomes one of its rules', routedNested.css.trim() === '@media (max-width: 600px) { [data-ww-e~="e1a2b3c4"] { color: red } }' && routedNested.edits[0].rules?.[0]?.selector === '& p' && routedNested.edits[0].rules[0].css.color === 'red', routedNested);
const pseudo = takeEditRules(`[data-ww-e~="e5555555"]::before { content: "✦" }\n[data-ww-e~="e5555555"] { color: red }`, [before]);
ok('a decoration edit is changed through its own pseudo-element; the plain selector is not it', pseudo.edits[0].css.content === '"✦"' && !('color' in pseudo.edits[0].css), pseudo.edits[0]);
const evil = takeEditRules(`[data-ww-e~="e1a2b3c4"] { color: red; background: url(https://evil.example/x.png) }`, [h]);
ok('values are cleaned like the editor’s: a remote image is refused', evil.edits[0].css.color === 'red' && !('background' in evil.edits[0].css), evil.edits[0].css);
const spaced = takeEditRules('[data-ww-e~="e9f8d7c6"] { box-shadow: 0  2px   8px  black }', [h, card]);
ok('a value written with other spacing is the same value: no change, no new author', spaced.edits[1] === card && !spaced.touched.size, spaced.edits[1]);
ok('a stylesheet with no edit rules comes back as it was', takeEditRules('a { color: red }  ', [h]).css === 'a { color: red }  ');

// ---------- the safety net's values
const claimed = applyClaims([h, card], [
  { id: 'e1a2b3c4', prop: 'color', value: 'rgb(29, 78, 216)' },
  { id: 'e1a2b3c4', prop: 'padding', value: '30px' },
  { id: 'e1a2b3c4', prop: 'margin', value: '9px' },
  { id: 'e0000000', prop: 'color', value: 'red' },
], new Set(['e1a2b3c4|padding']));
ok('a value the new stylesheet changed goes into the edit, as Claude’s', claimed[0].css.color === 'rgb(29,78,216)' && claimed[0].by === 'claude');
ok('a value the edit already has changes nothing', applyClaims([h], [{ id: 'e1a2b3c4', prop: 'color', value: '#333' }])[0] === h);
ok('values Claude set itself, properties the edit does not set and unknown edits are left alone', claimed[0].css.padding === '24px' && !('margin' in claimed[0].css) && claimed.length === 2);

// ---------- versions
const changes = editChanges([h, card], [{ ...h, css: { color: 'red', padding: '24px' } }, edit('e7777777', { margin: '0' }, { label: 'Logo' })]);
ok('what changed, one line per element (changed, new, removed)', JSON.stringify(changes) === JSON.stringify(['Heading: color', 'Logo: margin', 'Card: removed']), changes);
const msg = (m: Partial<ChatMessage>): ChatMessage => ({ id: Math.random().toString(36).slice(2), role: 'assistant', text: '', createdAt: 1, ...m });
const chat = (messages: ChatMessage[], revisionIndex?: number): Conversation => ({ id: 'c', host: 'b.com', title: 't', createdAt: 1, updatedAt: 1, messages, ...(revisionIndex !== undefined ? { revisionIndex } : {}) });
const v1 = msg({ text: 'Warm parchment.', snapshot: { css: 'a{}', ops: [], edits: [] } });
const v2 = msg({ kind: 'edits', snapshot: { css: 'a{}', ops: [], edits: [h] }, changes: ['Heading: color, padding'] });
const ask = msg({ role: 'user', text: 'add a subtle paper texture' });
const v3 = msg({ text: 'Added grain.', snapshot: { css: 'a{b:c}', ops: [], edits: [h] } });
const c = chat([msg({ role: 'user', text: 'cosy library' }), v1, v2, ask, v3], 1);
ok('hand edits differ from the applied version until they are in one', editsSinceVersion(c, [{ ...h, css: { color: 'red' } }]) && !editsSinceVersion(c, [{ ...h, updatedAt: 99, by: 'claude' }]));
const reordered = { ...h, target: { tag: 'h1', selectors: ['h1'] }, css: { padding: '24px', color: '#333' } } as VisualEdit;
ok('the same edit with its keys in another order is no change', !editsSinceVersion(chat([msg({ snapshot: { css: '', ops: [], edits: [h] } })]), [reordered]));
ok('a version saved before edits were kept has no baseline: its edits are not taken for new hand edits', !editsSinceVersion(chat([msg({ snapshot: { css: '', ops: [] } })]), [h]));
const note = designHistoryNote(c);
ok('the history note says which versions are hand edits', note.includes('Version 2 is hand edits made by the user in the editor.'), note);
ok('…and what was tried and undone, briefly', note.includes('Undone by the user: "add a subtle paper texture"'), note);
const sent = appliedMessages(c);
ok('hand-edit versions are not sent as messages; undone requests and replies are left out', sent.length === 2 && sent.every((m) => !m.kind) && !sent.includes(ask), sent.map((m) => m.text));

// ---------- the start: a welcome version, before anything was asked, has no number
const welcome = msg({ text: 'This is “My edits”, started by hand.', snapshot: { css: '', ops: [], edits: [] } });
const first = msg({ kind: 'edits', snapshot: { css: '', ops: [], edits: [h] }, changes: ['Heading: color, padding'] });
const reply = msg({ text: 'Darkened it.', snapshot: { css: 'a{}', ops: [], edits: [h] } });
const hand = chat([welcome, first, msg({ role: 'user', text: 'darker' }), reply]);
ok('a chat that begins with a welcome version has a start; one that begins with a request does not', hasStart(hand) && !hasStart(c));
ok('numbers count changes: the first hand edits are v1, the start has none', versionNumber(hand, 0) === null && versionNumber(hand, 1) === 1 && versionNumber(hand, 2) === 2 && versionCount(hand) === 2);
ok('without a start, the first version is 1 as before', versionNumber(c, 0) === 1 && versionCount(c) === 3);
ok('going back to it is named, never numbered', versionName(hand, 0) === 'the start' && versionName(hand, 2) === 'version 2');
const atStart = { ...hand, revisionIndex: 0 };
const startNote = designHistoryNote(atStart);
ok('Claude is told the page shows the start, and the numbers it sees match the chat', /shows the start of this chat/.test(startNote) && /changes of versions 1-2 are undone/.test(startNote) && /Version 1 is hand edits/.test(startNote), startNote);
ok('…and the welcome message is labelled as the start', historyLabel(atStart, welcome) === '[the start, the one applied now]' && historyLabel(hand, reply) === '[version 2, the one applied now]');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
