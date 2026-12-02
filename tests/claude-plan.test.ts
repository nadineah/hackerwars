// The Claude box (docs/spec-claude-box.md): Claude's answer read and checked (changes, the selection, new elements,
// follow-ups), turned into items for the page, drawn pictures cleaned, decorations built, repeating elements placed
// next to each element like one, and a conversation per selection.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://b.com/p' });
const g = globalThis as any;
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Text', 'getComputedStyle', 'CSS', 'DOMParser', 'XMLSerializer']) g[k] = (dom.window as any)[k];
if (!g.CSS?.escape) g.CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
g.chrome = { storage: { local: { get: async () => ({}) } } };

import { MAX_ADD_ELEMENTS, acts, addedFor, followUpLook, conversationKey, conversationText, decorationCss, decorationPseudo, planItems, planUpdates, readPlan, type PlanScope } from '../src/shared/claudePlan';
import { cleanSvg, svgDataUrl } from '../src/shared/svgPicture';
import { addElement, validateEdits, type VisualEdit } from '../src/shared/edits';
import { buildTarget } from '../src/content/identity';
import { render, setAppliedEdits } from '../src/content/editLayer';

let fails = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (!cond) fails++;
  console.log(cond ? 'ok  ' : 'FAIL', name, cond ? '' : JSON.stringify(extra)?.slice(0, 400));
};
const SCOPE: PlanScope = { targets: ['similar', 'page', 'r1', 'r3', 'r7', 'e12'], hasSelection: true, canPlaceNext: true, names: [], painting: false, final: false, behavior: (v) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined) };
const read = (raw: unknown, over: Partial<PlanScope> = {}) => readPlan(raw, { ...SCOPE, ...over });
const el = (over: Record<string, unknown> = {}) => ({ kind: 'text', place: 'r1', position: 'after', text: 'Hi', declarations: 'color: red', ...over });
const SVG = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#c33"/></svg>';

// ---- changes: only targets it was given
const ch = read({ changes: [
  { target: 'selection', state: 'normal', declarations: 'background: #234; color: #fff;' },
  { target: 'r3', state: 'normal', declarations: 'background: #234;' },
  { target: 'similar', state: 'hover', declarations: 'background: #345;' },
  { target: 'e99', state: 'normal', declarations: 'color: red;' },
  { target: 'page', state: 'normal', declarations: '' },
] });
ok('changes to the selection, an outline part and the others like it; one it was not given is dropped', ch.changes.map((c) => `${c.target}:${c.state}`).join() === 'selection:normal,r3:normal,similar:hover', ch.changes);
ok('with nothing selected, there is no "selection" to change', !read({ changes: [{ target: 'selection', state: 'normal', declarations: 'color: red' }] }, { hasSelection: false }).changes.length);

// ---- the selection itself
const sel = read({ pictures: [{ id: 'star', svg: SVG }, { id: 'unused', svg: SVG }], selection: { picture: { id: 'star', as: 'decoration', spot: 'bottom-left', size: '2em' }, text: '  Shorter   title ', move: { to: 'e12', position: 'before' }, remove: true } });
ok('a picture on it (one it made, how and where), its words trimmed, a move, removing it', sel.selection.picture?.as === 'decoration' && sel.selection.picture.spot === 'bottom-left' && sel.selection.picture.size === '2em' && sel.pictures.length === 1 && sel.selection.text === 'Shorter title' && sel.selection.move?.to === 'e12' && sel.selection.remove === true, sel);
ok('a decoration size it cannot use becomes 48px (8–400 px only)', read({ pictures: [{ id: 'a', svg: SVG }], selection: { picture: { id: 'a', as: 'decoration', size: '900px' } } }).selection.picture?.size === '48px');
ok('an unknown "as" is a background; an unknown spot is the top right', (() => { const x = read({ pictures: [{ id: 'a', svg: SVG }], selection: { picture: { id: 'a', as: 'wallpaper', spot: 'middle' } } }).selection.picture; return x?.as === 'background' && x.spot === 'top-right'; })());
ok('no picture it did not make; a move only to a ref it was given', !read({ selection: { picture: { id: 'ghost', as: 'background' } } }).selection.picture && !read({ selection: { move: { to: 'e9', position: 'before' } } }).selection.move && !read({ selection: { move: { to: 'similar', position: 'before' } } }).selection.move);
ok('with nothing selected, nothing happens to a selection', !Object.keys(read({ selection: { text: 'x', remove: true } }, { hasSelection: false }).selection).length);

// ---- new elements
ok(`at most ${MAX_ADD_ELEMENTS} new elements`, read({ elements: Array.from({ length: 20 }, () => el()) }).elements.length === MAX_ADD_ELEMENTS);
const places = read({ elements: [el({ place: 'r7' }), el({ place: 'each:r3', every: 5 }), el({ place: 'each:selected' }), el({ place: 'nowhere' }), el({ place: 'r2' }), el({ place: 'free', every: 5 })] });
ok('places: refs it was given, each like one (with every), the selection, floating; others are left out', places.elements.map((e) => e.place).join() === 'r7,each:r3,each:selected,free' && places.elements[1].every === 5 && places.elements[3].every === undefined, places.elements);
ok('"selected" only when something can go next to the selection', !read({ elements: [el({ place: 'selected' })] }, { canPlaceNext: false }).elements.length);
ok('no url() in a new element (a picture comes from "picture")', !('background' in read({ elements: [el({ declarations: 'background: url(https://x.y/a.png); color: red' })] }).elements[0].css));
const pics = read({ elements: [el({ kind: 'picture', picture: 'panda' }), el({ kind: 'picture', picture: 'ghost' })], pictures: [{ id: 'panda', svg: SVG, paint: { prompt: 'a panda' } }, { id: 'unused', svg: SVG }] });
ok('a picture element without its picture is left out; unused pictures too; a picture has no words', pics.elements.length === 1 && pics.pictures.length === 1 && 'svg' in pics.pictures[0] && pics.elements[0].text === '', pics);
const painted = read({ elements: [el({ kind: 'picture', picture: 'panda' })], pictures: [{ id: 'panda', svg: SVG, paint: { prompt: 'a panda', shape: 'wide' } }] }, { painting: true });
ok('with Paint pictures on, a described picture is painted', 'paint' in painted.pictures[0] && (painted.pictures[0] as any).paint.shape === 'wide' && (painted.pictures[0] as any).paint.transparent === true);

// ---- asking to see more first
ok('it can ask to see more around the selection: then nothing else is used', read({ need_context: ['parents'] }).need.join() === 'parents');
ok('…not when it also acts, not on the second call, not without a selection', !read({ need_context: ['parents'], changes: [{ target: 'page', state: 'normal', declarations: 'color: red' }] }).need.length && !read({ need_context: ['parents'] }, { final: true }).need.length && !read({ need_context: ['parents'] }, { hasSelection: false }).need.length);
ok('an answer that does nothing', !acts(read({ reply: 'Hm.' })) && acts(read({ selection: { remove: true } })));

// ---- the plan as items for the page
let ids = 0;
const newId = () => `ecccccc${++ids}`;
const refs = { r1: 't1', r3: 't3', r7: 't7' };
const plan = read({ elements: [el({ place: 'r7' }), el({ place: 'each:r3', every: 4 }), el({ place: 'free' }), el({ place: 'selected', position: 'inside' }), el({ kind: 'picture', picture: 'p', place: 'r1' })], pictures: [{ id: 'p', svg: SVG }] });
const made = planItems(plan, { selectedId: 's1', refs, tokens: { p: 'ww-asset-art:0123456789ab' }, newId });
ok('places as tree ids; each repeats; free floats; the selection by its id', made.items.length === 5 && JSON.stringify(made.items[0].at) === '{"id":"t7"}' && JSON.stringify(made.items[1].repeat) === '{"every":4}' && made.items[2].at === 'free' && !made.items[2].repeat && JSON.stringify(made.items[3].at) === '{"id":"s1"}' && made.items[3].position === 'inside', made);
ok('a picture element shows its stored picture, fitted', made.items[4].kind === 'image' && /ww-asset-art:0123456789ab/.test(made.items[4].css!['background-image']) && made.items[4].css!['background-size'] === 'contain');
const missing = planItems(plan, { selectedId: null, refs: { r7: 't7' }, tokens: {}, newId });
ok('one whose place or picture is missing is left out, and counted', missing.items.length === 2 && missing.skipped === 3, missing);

// ---- drawn pictures, cleaned
const dirty = cleanSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10" onload="alert(1)"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><a href="https://x.y"><rect width="5" height="5"/></a><image href="https://x.y/a.png"/><use href="#c"/><circle id="c" r="3" fill="url(https://x.y/#g)" stroke="url(#g)"><animate attributeName="r" values="3;4;3" dur="2s" repeatCount="indefinite"/></circle><style>@import url(https://x.y/a.css); circle{animation:spin 2s infinite}</style></svg>`)!;
ok('scripts, event handlers, outside links and foreign content are taken out', !!dirty && !/script|onload|foreignObject|https:|<a\b|<image/i.test(dirty.svg), dirty?.svg);
ok('…references inside the picture, CSS and SMIL animation stay', /href="#c"/.test(dirty.svg) && /url\(#g\)/.test(dirty.svg) && /<animate/.test(dirty.svg) && /animation:spin/.test(dirty.svg), dirty.svg);
ok('people who ask for less motion: CSS animation stops, and a still version without SMIL is kept', /prefers-reduced-motion/.test(dirty.svg) && !!dirty.still && !/<animate/.test(dirty.still));
ok('its size comes from the viewBox', dirty.w === 20 && dirty.h === 10);
ok('a picture that draws nothing, or is not an SVG, is not used', cleanSvg('<svg viewBox="0 0 5 5"><script>x</script></svg>') === null && cleanSvg('<div>hi</div>') === null && cleanSvg('not svg') === null);
ok('…and is shown as a picture (a data address), never as markup', svgDataUrl(cleanSvg(SVG)!.svg).startsWith('data:image/svg+xml;base64,'));

// ---- decorations, built here
const corner = decorationCss('top-right', '48px', 'ww-asset-art:0123456789ab', true);
ok('a corner one takes no room and ignores the pointer; the element becomes its positioning box', corner.pseudo.position === 'absolute' && corner.pseudo['pointer-events'] === 'none' && !!corner.pseudo.top && !!corner.pseudo.right && corner.element.position === 'relative');
ok('…not when it already is one', !decorationCss('top-left', '48px', 'ww-asset-art:0123456789ab', false).element.position);
const words = decorationCss('before-words', '1.2em', 'ww-asset-art:0123456789ab', true);
ok('one before the words sits in the line', words.pseudo.display === 'inline-block' && words.pseudo['margin-right'] === '0.35em' && !words.pseudo.position && !Object.keys(words.element).length);
ok('their styles survive loading', validateEdits([{ id: 'e1234567', target: { selectors: ['#a'], tag: 'div', pseudo: '::after' }, label: 'Decoration', origin: 'site', css: corner.pseudo, updatedAt: 1 }])[0]?.css.content === '""');
ok('which ::before / ::after: the free one; before/after the words only on their own side', decorationPseudo('top-right', ['::before']) === '::before' && decorationPseudo('after-words', ['::before']) === null && decorationPseudo('before-words', ['::before', '::after']) === '::before' && decorationPseudo('top-left', []) === null);

// ---- repeating: one edit, a copy next to each element like one, also ones loaded later
document.body.innerHTML = '<main><div class="card">A</div><div class="card">B</div><div class="card">C</div></main>';
const first = document.querySelector('.card')!;
const { edits: rep, editId } = addElement([], buildTarget(first), 'image', 'after', { height: '40px' }, undefined, { each: 'div.card' });
const design = (edits: VisualEdit[]) => [{ id: 'd1', host: 'b.com', name: 'x', prompt: '', css: '', ops: [], enabled: true, createdAt: 1, updatedAt: 1, edits } as any];
setAppliedEdits(design(rep));
const copies = () => [...document.querySelectorAll(`[data-ww-add="${editId}"]`)];
ok('a copy after each one, all one edit (marked alike)', copies().length === 3 && document.querySelectorAll('.card').length === 3 && copies().every((c) => c.previousElementSibling?.classList.contains('card') && c.getAttribute('data-ww-e') === editId));
document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div class="card">D</div>');
render();
ok('one the page loads later gets a copy too, without asking again', copies().length === 4 && copies()[3].previousElementSibling?.textContent === 'D');
render();
ok('placing again changes nothing (no extra copies)', copies().length === 4);
const every = addElement([], buildTarget(first), 'image', 'after', {}, undefined, { each: 'div.card', every: 2 });
setAppliedEdits(design(every.edits));
ok('every 2nd one', document.querySelectorAll(`[data-ww-add="${every.editId}"]`).length === 2 && document.querySelectorAll(`[data-ww-add="${every.editId}"]`)[0].previousElementSibling?.textContent === 'B');
ok('a repeating place survives loading (and a bad pattern does not)', validateEdits(rep)[0].insert?.each === 'div.card' && !validateEdits([{ ...rep[0], insert: { kind: 'image', position: 'after', each: 'div{}' } }])[0]?.insert?.each);

// two added after the same place stay put
document.body.innerHTML = '<main><div class="card">A</div><div class="card">B</div></main>';
const firstCard = document.querySelector('.card')!;
const one = addElement([], buildTarget(firstCard), 'text', 'after', {}, 'one', undefined, 'ed000001');
const two = addElement(one.edits, buildTarget(firstCard), 'text', 'after', {}, 'two', undefined, 'ed000002');
setAppliedEdits(design(two.edits));
const nodes = () => [...document.querySelectorAll('[data-ww-add]')];
const before1 = nodes();
render();
render();
ok('two added after the same place keep their nodes (no replacing each other every render)', before1.length === 2 && nodes().every((n, i) => n === before1[i]), nodes().map((n) => n.textContent));
setAppliedEdits([]);

// ---- a conversation per selection, and follow-ups
ok('one conversation per element, group, set picked together, or the page', conversationKey({ id: 'n12' }) === 'n12' && conversationKey({ id: 'n12', multi: { group: '.card', ids: ['a'] } }) === 'group:.card' && conversationKey({ id: 'n1', multi: { ids: ['b', 'a'] } }) === conversationKey({ id: 'n2', multi: { ids: ['a', 'b'] } }) && conversationKey(null) === 'page');
const shownA = addElement([], buildTarget(first), 'image', 'after', { width: '40px', 'background-image': 'url("ww-asset-art:0123456789ab")' }, undefined, { each: 'div.card' }, 'eaaaaaa1');
const shownB = addElement(shownA.edits, buildTarget(first), 'text', 'before', { color: 'red' }, 'Hello there', undefined, 'eaaaaaa2');
ok('an added element keeps the id the panel chose', shownA.editId === 'eaaaaaa1' && shownB.editId === 'eaaaaaa2');
const turns = [
  { request: 'a panda after every card', reply: 'Drew a panda next to each card.', limits: '', added: ['eaaaaaa1'] },
  { request: 'and a greeting', reply: 'Added a greeting.', limits: '', added: ['eaaaaaa2', 'egone0001'] },
];
const sum = conversationText(turns, shownB.edits);
ok('the conversation: each request and reply, and what is still on the page by name', /1\. User: a panda after every card/.test(sum.text) && /You: Added a greeting/.test(sum.text) && sum.names.a1 === 'eaaaaaa1' && sum.names.a2 === 'eaaaaaa2' && !sum.names.a3, sum);
ok('…described in a few words (a picture, repeating; words and look)', /a1: picture, repeats next to each like it, look: .*width: 40px/.test(sum.text) && /a2: text, "Hello there", before its place, look: .*color: red/.test(sum.text), sum.text);
ok('what an element was added for, from any conversation', /a panda after every card/.test(addedFor('eaaaaaa1', { page: turns }) ?? '') && addedFor('enope0001', { page: turns }) === undefined);
const answer = { update: [{ name: 'a1', declarations: 'width: 80px; background: url(https://x.y/a.png)' }, { name: 'a9', declarations: 'color: blue' }, { name: 'a2', picture: 'star', text: 'Hi' }], remove: ['a3', 'a7'], pictures: [{ id: 'star', svg: SVG }] };
ok('with no conversation, nothing earlier can be changed or removed', (() => { const p = read(answer); return !p.updates.length && !p.remove.length; })());
const follow = read(answer, { names: ['a1', 'a2', 'a3'] });
ok('Claude changes or removes only what it was shown, by name (no url() in an update)', follow.updates.map((c) => c.name).join() === 'a1,a2' && !('background' in follow.updates[0].css) && follow.remove.join() === 'a3' && follow.pictures.length === 1, follow);
const upd = planUpdates(follow, { a1: 'eaaaaaa1', a2: 'eaaaaaa2', a3: 'eaaaaaa3' }, { star: 'ww-asset-art:aaaaaaaaaaaa' });
ok('the updates as edits: their ids, styles, a new picture and words', upd.changes.length === 2 && upd.changes[0].id === 'eaaaaaa1' && /ww-asset-art:aaaaaaaaaaaa/.test(upd.changes[1].css['background-image']) && upd.changes[1].text === 'Hi' && upd.remove.join() === 'eaaaaaa3', upd);

// ---- what Claude did, remembered: a follow-up sees it again as it is now
const memo = conversationText([{ request: 'make the buttons match', reply: 'Matched them.', limits: 'One could not be changed.', added: [], changed: 'e12 (Button · Save): background: #234', touched: ['12'], looked: ['children'] }, { request: 'they still do not match', reply: 'Fixed the last one.', limits: '', added: [], touched: ['12', '14'], looked: ['children', 'siblings'] }], []);
ok('the conversation says what was changed, and what could not be done', memo.text.includes('You changed: e12 (Button · Save): background: #234') && memo.text.includes('Not done: One could not be changed.'), memo.text);
const look = followUpLook([{ request: '', reply: '', limits: '', added: [], touched: ['12'], looked: ['children'] }, { request: '', reply: '', limits: '', added: [], touched: ['12', '14'], looked: ['children', 'siblings'] }]);
ok('a follow-up looks again at what was changed and looked at, once each', look.ids.join() === '12,14' && look.kinds.join() === 'children,siblings', look);
const byRef = read({ remove: ['r3', 'e12', 'e99', 'similar', 'a1'] });
ok('removing by a ref it was given (the panel removes only what Whimsy Web added)', byRef.removeRefs.join() === 'r3,e12' && !byRef.remove.length && acts(byRef), byRef);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
