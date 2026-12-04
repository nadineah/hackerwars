// The chat's Claude and the Claude box (Edit Mode) work on the same element edits: each finds what the other made
// and can change it. The box's edits (styles and its rules for what is inside an element) are shown to the chat as CSS
// with the edit's selector; the chat changes them by writing CSS for those selectors, which goes into the edits (not
// its own stylesheet, where it would lose: edits always sit on top).
import { editsAsCss, takeEditRules } from '../src/shared/claudeEdits';
import { EDIT_LIFT, compileEdits, upsertEdit, validateEdits, type VisualEdit } from '../src/shared/edits';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 500));
};

// what the Claude box made in Edit Mode: a pink chip bar, and a rule for its chips on hover
const base = { target: { selectors: ['#chips'], tag: 'div' }, label: 'Chip bar', origin: 'site' as const };
let edits: VisualEdit[] = upsertEdit([], base, { 'background-color': 'pink' }, { by: 'claude', rules: [{ selector: '& .chip:hover', css: { color: 'red' } }] }).edits;
const id = edits[0].id;
const m = `[data-ww-e~="${id}"]`;

// ---- the chat finds the box's work
const seen = editsAsCss(edits);
ok('the chat sees the box\'s style change with the edit\'s selector', seen.includes(`${m} /* Chip bar, by Claude */ { background-color: pink }`), seen);
ok('…and its rule for what is inside the element', seen.includes(`${m} .chip:hover /* a rule of this edit`) && seen.includes('color: red'), seen);
ok('…and is told how to change them', seen.includes('write a rule for exactly its selector'), seen.slice(0, 300));

// ---- the chat changes the box's work
const chatCss = `body { color: #222 }\n${m} { background-color: #e0f0ff }\n${m} .chip:hover { color: green }\n${m}:hover .icon { opacity: .5 }`;
let r = takeEditRules(chatCss, edits);
const e1 = r.edits[0];
ok('the chat\'s rule for the edit\'s selector changes its style (marked as Claude\'s)', e1.css['background-color'] === '#e0f0ff' && e1.by === 'claude', e1);
ok('its rule for the same inside selector replaces the box\'s rule (not a second one)', e1.rules?.length === 2 && e1.rules.find((x) => x.selector === '& .chip:hover')?.css.color === 'green', e1.rules);
ok('a new inside rule (a state of the element itself) is added to the edit', e1.rules?.some((x) => x.selector === '&:hover .icon' && x.css.opacity === '.5'), e1.rules);
ok('those rules leave the chat\'s stylesheet; the rest of it stays', r.css.trim() === 'body { color: #222 }' && !r.css.includes(id), r.css);
edits = r.edits;

r = takeEditRules(`${m} .chip:hover { }`, edits);
ok('an empty rule takes the inside rule out', !r.edits[0].rules?.some((x) => x.selector === '& .chip:hover') && r.edits[0].rules?.length === 1, r.edits[0].rules);

r = takeEditRules(`${m} + p { color: red }\n[data-ww-e~="e999999"] .x { color: red }`, edits);
ok('a rule stepping outside the element, or for an edit that does not exist, changes no edit', JSON.stringify(r.edits) === JSON.stringify(edits), r.edits);

// ---- the box finds the chat's work (the same edits: what it reads in Edit Mode, and compiled on the page)
const after = validateEdits(takeEditRules(chatCss, edits).edits);
const css = compileEdits(after);
ok('the chat\'s changes are kept edits (they survive saving and loading)', after[0].css['background-color'] === '#e0f0ff' && after[0].rules?.length === 2, after[0]);
ok('…compiled on the page with the edit\'s marker, over the design (the weight of three ids)', css.includes(`${m}[data-ww-e][data-ww-e]${EDIT_LIFT} .chip:hover`) && css.includes(`${m}[data-ww-e][data-ww-e]${EDIT_LIFT}{background-color:#e0f0ff !important`), css);

// ---- the box changes the chat's edit: its rule for the same selector replaces the chat's (the box writes the whole set)
const boxAgain = upsertEdit(after, { ...base, editId: id }, {}, { by: 'claude', rules: [...(after[0].rules ?? []).filter((x) => x.selector !== '& .chip:hover'), { selector: '& .chip:hover', css: { color: 'purple' } }] }).edits;
ok('the box\'s change to the chat\'s rule is what the chat sees next', editsAsCss(boxAgain).includes('color: purple') && !editsAsCss(boxAgain).includes('color: green'), editsAsCss(boxAgain));

// ---- an element added by hand: the chat finds it (and is told not to add another) and can restyle it
const added = upsertEdit([], { target: { selectors: ['#hero'], tag: 'div' }, label: 'Button', origin: 'site' }, { color: 'red' }, { by: 'user' }).edits;
added[0] = { ...added[0], insert: { kind: 'button', position: 'after' }, text: 'Join' };
const addedM = `[data-ww-e~="${added[0].id}"]`;
ok('an element added in Edit Mode is shown to the chat', editsAsCss(added).includes(`${addedM} /* Button, by user; an element the user ADDED`), editsAsCss(added));
ok('…and the chat can restyle it', takeEditRules(`${addedM} { color: navy }`, added).edits[0].css.color === 'navy');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
